import { handle, ok, fail } from "@/lib/api"
import { readTable, mutateTable, assignmentsTable, subjectsTable, studentsTable, marksTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { makeId, nowParts } from "@/lib/ids"
import { validateMarks, normalize } from "@/lib/validation"
import { studentMatchesAssignment } from "@/lib/permissions"
import type { Mark } from "@/lib/types"

type InternalComponent = { componentId: string; componentName: string; maximumMarks: string; subcomponents?: { subcomponentId: string; subcomponentName: string; maximumMarks: string; co: string }[] }
function parseInternalComponents(value: unknown): InternalComponent[] {
  if (Array.isArray(value)) return value as InternalComponent[]
  if (typeof value !== "string" || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed as InternalComponent[] : []
  } catch {
    return []
  }
}

/**
 * Save & confirm a student's marks. This is the freeze action: on success the
 * record becomes Frozen and can no longer be edited by staff.
 *
 * Security is enforced entirely server-side — disabling inputs on the client is
 * never relied upon. Every branch re-verifies assignment ownership, cohort
 * membership, marks range, and current freeze state.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const staff = await requireRole("Staff")
    const body = await req.json().catch(() => ({}))
    const subjectId = normalize(body.subjectId)
    const studentId = normalize(body.studentId)
    const rawMarks = body.marks
    const componentValues = Array.isArray(body.componentValues) ? body.componentValues : []
    const assessments = Array.isArray(body.assessments) ? body.assessments : []
    const action = body.action === "save" ? "save" : "freeze"

    if (!subjectId || !studentId) return fail("Subject and student are required.")

    // 1. Staff must be assigned to this subject.
    const assignments = await readTable(assignmentsTable)
    const assignment = assignments.find((a) => a.staffId === staff.staffId && a.subjectId === subjectId)
    if (!assignment) return fail("You are not assigned to this subject.", 403)

    // 2. Student must belong to the assignment's cohort.
    const [subjects, students] = await Promise.all([readTable(subjectsTable), readTable(studentsTable)])
    const subject = subjects.find((s) => s.subjectId === subjectId)
    if (!subject) return fail("Subject not found.", 404)
    const student = students.find((s) => s.studentId === studentId)
    // Match against the SUBJECT's own cohort/department, exactly like the
    // staff assignments roster does. The raw assignment row's cohort fields can
    // diverge from the subject's (a subject assigned across multiple student
    // lists, or a stale department on the assignment), which would show a
    // student in the roster but wrongly reject them here. Deriving the cohort
    // from the subject keeps the display and the save perfectly consistent.
    const cohort = {
      ...assignment,
      course: subject.course,
      semester: subject.semester,
      division: subject.division,
      academicYear: subject.academicYear,
      departmentId: subject.departmentId,
      departmentName: subject.departmentName,
    }
    if (!student || !studentMatchesAssignment(student, cohort)) {
      return fail("This student does not belong to your assignment.", 403)
    }

    // 3. Marks must be valid against the subject maximum.
    const componentMarks = Array.isArray(rawMarks) ? rawMarks.map((value: unknown) => String(value)) : []
    if (assessments.length !== 2 || componentMarks.length !== assessments.length) return fail("Both assessments are required.")
    const allowedAssessments = ["internal-assessment", "end-semester-examination"]
    if (assessments.some((assessment: { componentId?: string }) => !allowedAssessments.includes(String(assessment.componentId)))) return fail("Only Internal Assessment and End Semester Examination are allowed.")
    const internalComponents = parseInternalComponents(subject.internalComponents)
    const endSemesterComponents = parseInternalComponents(subject.endSemesterComponents)
    const configuredInternalMaximum = subject.internalAssessmentMaximum || (internalComponents.length ? String(internalComponents.reduce((sum, component) => sum + Number(component.maximumMarks || 0), 0)) : "20")
    const configuredEndSemesterMaximum = subject.endSemesterMaximum || (endSemesterComponents.length ? String(endSemesterComponents.reduce((sum, component) => sum + Number(component.maximumMarks || 0), 0)) : String(Math.max(Number(subject.maximumMarks || "100") - Number(configuredInternalMaximum), 0)))
    const expectedMaximums: Record<string, string> = {
      "internal-assessment": configuredInternalMaximum,
      "end-semester-examination": configuredEndSemesterMaximum,
    }
    if (assessments.some((assessment: { componentId?: string; maximumMarks?: string }) => String(assessment.maximumMarks) !== expectedMaximums[String(assessment.componentId)])) return fail("Assessment maximums do not match the subject configuration.")
    const configuredByAssessment: Record<string, InternalComponent[]> = {
      "internal-assessment": internalComponents,
      "end-semester-examination": endSemesterComponents,
    }
    for (let index = 0; index < assessments.length; index += 1) {
      const maximumComponent = Number(assessments[index]?.maximumMarks)
      if (!Number.isFinite(maximumComponent) || maximumComponent <= 0) return fail(`Assessment ${index + 1} maximum marks must be positive.`)
      const configuredComponents = configuredByAssessment[String(assessments[index]?.componentId)] ?? []
      const submittedComponents: Array<{ componentId?: string; marks?: string; subcomponents?: Array<{ componentId?: string; marks?: string }> }> = Array.isArray(assessments[index]?.components) ? assessments[index].components : []
      if (configuredComponents.length && submittedComponents.length) {
        for (const configured of configuredComponents) {
          const submitted = submittedComponents.find((item: { componentId?: string }) => item.componentId === configured.componentId)
          if (!submitted) return fail(`Missing component ${configured.componentName}.`)
          const parentMaximum = Number(configured.maximumMarks)
          const parentMarks = Number(submitted.marks || 0)
          if (parentMarks > parentMaximum) return fail(`${configured.componentName} cannot exceed ${parentMaximum} marks.`)
          const subs = configured.subcomponents ?? []
          if (subs.length) {
            const submittedSubs = Array.isArray(submitted.subcomponents) ? submitted.subcomponents : []
            const subTotal = subs.reduce((sum, sub) => sum + Number(submittedSubs.find((item: { componentId?: string }) => item.componentId === sub.subcomponentId)?.marks || 0), 0)
            if (subTotal > parentMaximum) return fail(`Subcomponent marks for ${configured.componentName} cannot exceed ${parentMaximum}.`)
            for (const sub of subs) {
              const subMark = Number(submittedSubs.find((item: { componentId?: string }) => item.componentId === sub.subcomponentId)?.marks || 0)
              if (subMark > Number(sub.maximumMarks)) return fail(`${sub.subcomponentName} cannot exceed ${sub.maximumMarks} marks.`)
            }
          }
        }
      }
      if (!String(assessments[index]?.componentName ?? "").trim()) return fail(`Assessment ${index + 1} name is required.`)
      const marksError = validateMarks(componentMarks[index], maximumComponent)
      if (marksError) return fail(`Assessment ${index + 1}: ${marksError}`)
    }
    const marksValue = String(componentMarks.reduce((sum: number, value: string) => sum + Number(value), 0))
    const maximumValue = String(assessments.reduce((sum: number, assessment: { maximumMarks: string }) => sum + Number(assessment.maximumMarks), 0))
    if (Number(marksValue) > Number(maximumValue)) return fail("Total marks cannot exceed the configured maximum.")

    const { iso } = nowParts()

    // 4. Upsert under lock, rejecting any modification of a Frozen record.
    const res = await mutateTable<Mark, { error: string | null; frozen: boolean; mark?: Mark }>(marksTable, (rows) => {
      // Prefer the canonical total row so the freeze check and markId reuse are not
      // thrown off by a stale sibling component row that may hold a different status.
      const totalIdx = rows.findIndex((m) => m.subjectId === subjectId && m.studentId === studentId && m.componentId === "total")
      const idx = totalIdx !== -1 ? totalIdx : rows.findIndex((m) => m.subjectId === subjectId && m.studentId === studentId)
      if (idx !== -1 && rows[idx].status === "Frozen") {
        return { rows, result: { error: "These marks are frozen and cannot be edited.", frozen: true } }
      }
      const base: Mark = {
        markId: idx !== -1 ? rows[idx].markId : makeId("MRK"),
        studentId: student.studentId,
        rollNumber: student.rollNumber,
        enrollmentNumber: student.enrollmentNumber,
        studentName: student.studentName,
        subjectId: subject.subjectId,
        subjectName: subject.subjectName,
        subjectCode: subject.subjectCode,
        staffId: staff.staffId,
        staffName: staff.fullName,
        marks: marksValue,
        assessmentData: JSON.stringify(assessments.map((assessment: { componentId: string; componentName: string; maximumMarks: string }, index: number) => ({
          assessmentId: assessment.componentId,
          name: assessment.componentName,
          maximumMarks: assessment.maximumMarks,
          marks: componentMarks[index],
        }))),
        totalMarks: marksValue,
        componentId: "total",
        componentName: "Total",
        maximumMarks: maximumValue,
        status: action === "freeze" ? "Frozen" : "Pending",
        submittedDate: idx !== -1 && rows[idx].submittedDate ? rows[idx].submittedDate : iso,
        frozenDate: action === "freeze" ? iso : "",
        lastUpdated: iso,
      }
      const componentRows = (componentValues.length ? componentValues : assessments.map((assessment: { componentId: string; componentName: string; maximumMarks: string; subcomponents?: unknown[] }, index: number) => ({ ...assessment, marks: componentMarks[index] }))).map((component: { componentId: string; componentName: string; maximumMarks: string; marks: string; subcomponents?: unknown[] }) => ({
        ...base,
        markId: `${base.markId}-${component.componentId}`,
        marks: String(component.marks),
        componentId: component.componentId,
        componentName: component.componentName,
        componentMaximumMarks: component.maximumMarks,
        subcomponents: Array.isArray(component.subcomponents) ? component.subcomponents : [],
      }))
      const next = [...rows]
      // Supplementary (re-exam) rows live alongside the End Semester rows but are
      // managed by a separate endpoint. Preserve them across a regular save so
      // re-submitting Internal/End Semester marks never wipes a recorded re-exam.
      const supplementaryRows = rows.filter((mark: Mark) => mark.subjectId === subjectId && mark.studentId === studentId && !!mark.componentId && /^supplementary-\d+$/.test(mark.componentId))
      const existingIds = new Set(componentRows.map((mark: Mark) => mark.markId))
      const retained = next.filter((mark: Mark) => mark.subjectId !== subjectId || mark.studentId !== studentId || !mark.componentId || existingIds.has(mark.markId))
      const withoutCurrent = retained.filter((mark: Mark) => mark.subjectId !== subjectId || mark.studentId !== studentId)
      next.length = 0
      next.push(...withoutCurrent, ...componentRows, base, ...supplementaryRows)
      return { rows: next, result: { error: null as string | null, frozen: false, mark: base } }
    })
    if (res.error) return fail(res.error, 409)

    const ip = clientIp(req)
    await logAudit({
      userId: staff.staffId,
      userName: staff.fullName,
      role: "Staff",
      action: action === "freeze" ? "Marks Confirmation" : "Marks Entry",
      description: `${action === "freeze" ? "Frozen" : "Saved"} marks ${marksValue}/${subject.maximumMarks} for ${student.studentName} in ${subject.subjectName}`,
      studentId: student.studentId,
      subjectId: subject.subjectId,
      ipAddress: ip,
    })
    if (action === "freeze") {
      await logAudit({
        userId: staff.staffId,
        userName: staff.fullName,
        role: "Staff",
        action: "Marks Frozen",
        description: `Froze marks for ${student.studentName} in ${subject.subjectName}`,
        studentId: student.studentId,
        subjectId: subject.subjectId,
        ipAddress: ip,
      })
    }

    return ok({ message: action === "freeze" ? "Marks frozen." : "Marks saved." })
  })
}
