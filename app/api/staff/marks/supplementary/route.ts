import { handle, ok, fail } from "@/lib/api"
import { readTable, mutateTable, assignmentsTable, subjectsTable, studentsTable, marksTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { makeId, nowParts } from "@/lib/ids"
import { validateMarks, normalize } from "@/lib/validation"
import { studentMatchesAssignment } from "@/lib/permissions"
import type { Mark } from "@/lib/types"

type Comp = { componentId: string; componentName: string; maximumMarks: string }
function parseComponents(value: unknown): Comp[] {
  if (Array.isArray(value)) return value as Comp[]
  if (typeof value !== "string" || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? (parsed as Comp[]) : []
  } catch {
    return []
  }
}

/**
 * Record a supplementary (re-exam) attempt for a student who failed the End
 * Semester examination. A supplementary is a single re-exam score measured
 * against the End Semester maximum. Its marks REPLACE the End Semester score in
 * the final list (highlighted separately). Multiple attempts are allowed
 * (Supplementary 1, 2, 3 …) but a new attempt is only accepted while the
 * previous result is still below the 50% pass threshold.
 *
 * All eligibility and range checks are enforced server-side; the client UI is
 * never trusted.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const staff = await requireRole("Staff")
    const body = await req.json().catch(() => ({}))
    const subjectId = normalize(body.subjectId)
    const studentId = normalize(body.studentId)
    const attempt = Math.trunc(Number(body.attempt))
    const marksInput = String(body.marks ?? "")
    const action = body.action === "freeze" ? "freeze" : "save"

    if (!subjectId || !studentId) return fail("Subject and student are required.")
    if (!Number.isFinite(attempt) || attempt < 1 || attempt > 20) return fail("Invalid supplementary attempt number.")

    // 1. Staff must own the assignment.
    const assignments = await readTable(assignmentsTable)
    const assignment = assignments.find((a) => a.staffId === staff.staffId && a.subjectId === subjectId)
    if (!assignment) return fail("You are not assigned to this subject.", 403)

    // 2. Student must belong to the subject's cohort.
    const [subjects, students, marks] = await Promise.all([readTable(subjectsTable), readTable(studentsTable), readTable(marksTable)])
    const subject = subjects.find((s) => s.subjectId === subjectId)
    if (!subject) return fail("Subject not found.", 404)
    const student = students.find((s) => s.studentId === studentId)
    const cohort = {
      ...assignment,
      course: subject.course,
      semester: subject.semester,
      division: subject.division,
      academicYear: subject.academicYear,
      departmentId: subject.departmentId,
      departmentName: subject.departmentName,
    }
    if (!student || !studentMatchesAssignment(student, cohort)) return fail("This student does not belong to your assignment.", 403)

    // 3. Determine the End Semester maximum and pass mark (50%).
    const endComponents = parseComponents(subject.endSemesterComponents)
    const endMax = Number(
      subject.endSemesterMaximum ||
        (endComponents.length
          ? String(endComponents.reduce((sum, component) => sum + Number(component.maximumMarks || 0), 0))
          : String(Math.max(Number(subject.maximumMarks || "100") - Number(subject.internalAssessmentMaximum || "20"), 0))),
    )
    if (!(endMax > 0)) return fail("End Semester maximum is not configured for this subject.")
    const passMark = 0.5 * endMax

    // 4. Student must have End Semester marks entered and must have failed.
    const studentRows = marks.filter((m) => m.subjectId === subjectId && m.studentId === studentId)
    const endRows = studentRows.filter((m) => m.componentId && m.componentId.startsWith("end"))
    if (!endRows.length) return fail("Enter the End Semester marks for this student before adding a supplementary.")
    const endTotal = endRows.reduce((sum, m) => sum + Number(m.marks || 0), 0)
    if (endTotal >= passMark) return fail("This student passed the End Semester and is not eligible for a supplementary.")

    // 5. A new attempt is only allowed while the latest supplementary is still failing.
    const suppRows = studentRows
      .filter((m) => m.componentId && /^supplementary-\d+$/.test(m.componentId))
      .sort((a, b) => Number(a.componentId!.split("-")[1]) - Number(b.componentId!.split("-")[1]))
    const latestSupp = suppRows[suppRows.length - 1]
    if (latestSupp && Number(latestSupp.marks || 0) >= passMark && Number(latestSupp.componentId!.split("-")[1]) !== attempt) {
      return fail("This student has already cleared a supplementary; no further attempts are needed.")
    }
    const expectedAttempt = latestSupp ? Number(latestSupp.componentId!.split("-")[1]) + 1 : 1
    // Allow re-saving the latest attempt (edit) or adding exactly the next one.
    if (attempt !== expectedAttempt && !(latestSupp && attempt === Number(latestSupp.componentId!.split("-")[1]))) {
      return fail(`The next supplementary attempt should be number ${expectedAttempt}.`)
    }

    // 6. Range check against the End Semester maximum.
    const marksError = validateMarks(marksInput, endMax)
    if (marksError) return fail(`Supplementary: ${marksError}`)

    const { iso } = nowParts()
    const componentId = `supplementary-${attempt}`

    // 7. Upsert only the supplementary row; every other row is left untouched.
    const res = await mutateTable<Mark, { error: string | null; mark?: Mark }>(marksTable, (rows) => {
      const totalRow = rows.find((m) => m.subjectId === subjectId && m.studentId === studentId && m.componentId === "total")
      const baseId = totalRow ? totalRow.markId : makeId("MRK")
      const supMarkId = `${baseId}-${componentId}`
      const row: Mark = {
        markId: supMarkId,
        studentId: student.studentId,
        rollNumber: student.rollNumber,
        enrollmentNumber: student.enrollmentNumber,
        studentName: student.studentName,
        subjectId: subject.subjectId,
        subjectName: subject.subjectName,
        subjectCode: subject.subjectCode,
        staffId: staff.staffId,
        staffName: staff.fullName,
        marks: marksInput,
        componentId,
        componentName: `Supplementary ${attempt}`,
        componentMaximumMarks: String(endMax),
        totalMarks: marksInput,
        maximumMarks: String(endMax),
        status: action === "freeze" ? "Frozen" : "Pending",
        submittedDate: latestSupp && latestSupp.markId === supMarkId && latestSupp.submittedDate ? latestSupp.submittedDate : iso,
        frozenDate: action === "freeze" ? iso : "",
        lastUpdated: iso,
      }
      const next = rows.filter((m) => m.markId !== supMarkId)
      next.push(row)
      return { rows: next, result: { error: null, mark: row } }
    })
    if (res.error) return fail(res.error, 409)

    await logAudit({
      userId: staff.staffId,
      userName: staff.fullName,
      role: "Staff",
      action: action === "freeze" ? "Supplementary Confirmation" : "Supplementary Entry",
      description: `${action === "freeze" ? "Froze" : "Saved"} Supplementary ${attempt} marks ${marksInput}/${endMax} for ${student.studentName} in ${subject.subjectName}`,
      studentId: student.studentId,
      subjectId: subject.subjectId,
      ipAddress: clientIp(req),
    })

    return ok({ message: action === "freeze" ? "Supplementary marks frozen." : "Supplementary marks saved." })
  })
}
