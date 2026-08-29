import { fail } from "@/lib/api"
import { readTable, marksTable, studentsTable, subjectsTable, assignmentsTable } from "@/lib/file-storage"
import { requireUser, AuthError } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { normalize } from "@/lib/validation"
import { studentsForAssignment } from "@/lib/permissions"
import { normalizeSemester } from "@/lib/semesters"
import { buildSubjectReport, type SubjectReport } from "@/lib/marks-report"
import {
  buildSubjectWorkbook,
  buildConsolidatedWorkbook,
  buildCOWorkbook,
  type WorkbookMeta,
  type ConsolidatedStudent,
} from "@/lib/export-workbook"
import type { Assignment, Student, Subject } from "@/lib/types"

const INSTITUTE = "AIAIMS ERP — Academic Marks Management System"

/** Build an assignment-like cohort descriptor from a subject's own fields. */
function subjectCohort(subject: Subject): Assignment {
  return {
    course: subject.course,
    semester: subject.semester,
    division: subject.division,
    academicYear: subject.academicYear,
    departmentId: subject.departmentId,
    departmentName: subject.departmentName,
  } as Assignment
}

function matchesSpecialization(spec: string, name: string | undefined, id: string | undefined): boolean {
  const target = spec.trim().toLowerCase()
  return (name ?? "").trim().toLowerCase() === target || (id ?? "").trim().toLowerCase() === target
}

/**
 * GET /api/exports/marks
 *   scope=subject (default)
 *     - subjectId=...            → single professional subject workbook
 *     - academicYear/semester/specialization/course → one sheet per matching subject
 *   scope=consolidated
 *     - academicYear/semester/specialization/course → one consolidated final-marks list
 *
 * Admin can export everything; staff can only export subjects assigned to them.
 */
export async function GET(req: Request) {
  try {
    const user = await requireUser()
    const { searchParams } = new URL(req.url)
    const scope = normalize(searchParams.get("scope")) || "subject"
    const fSubjectId = normalize(searchParams.get("subjectId"))
    const fYear = normalize(searchParams.get("academicYear"))
    const fSemester = normalize(searchParams.get("semester"))
    const fSpecialization = normalize(searchParams.get("specialization"))
    const fCourse = normalize(searchParams.get("course"))

    const [subjectsAll, students, marks, assignments] = await Promise.all([
      readTable(subjectsTable),
      readTable(studentsTable),
      readTable(marksTable),
      readTable(assignmentsTable),
    ])

    // Staff may only ever touch subjects assigned to them.
    let subjects = subjectsAll
    if (user.role === "Staff") {
      const assignedIds = new Set(assignments.filter((a) => a.staffId === user.staffId).map((a) => a.subjectId))
      subjects = subjectsAll.filter((s) => assignedIds.has(s.subjectId))
    }

    const meta: WorkbookMeta = {
      institute: INSTITUTE,
      generatedBy: `${user.fullName} (${user.role})`,
      generatedOn: new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }),
    }

    const subjectMatchesFilters = (subject: Subject): boolean => {
      if (fYear && subject.academicYear !== fYear) return false
      if (fSemester && normalizeSemester(subject.semester) !== normalizeSemester(fSemester)) return false
      if (fCourse && subject.course !== fCourse) return false
      if (fSpecialization && !matchesSpecialization(fSpecialization, subject.departmentName, subject.departmentId)) return false
      return true
    }

    // ------------------------------------------------------------------ //
    // Consolidated final-marks list                                      //
    // ------------------------------------------------------------------ //
    if (scope === "consolidated") {
      // Target students are selected by the academic filters.
      const targetStudents = students.filter((student) => {
        if (fYear && student.academicYear !== fYear) return false
        if (fSemester && normalizeSemester(student.semester) !== normalizeSemester(fSemester)) return false
        if (fCourse && student.course !== fCourse) return false
        if (fSpecialization && !matchesSpecialization(fSpecialization, student.departmentName, student.departmentId)) return false
        return true
      })
      if (targetStudents.length === 0) return fail("No students match the selected filters.", 404)
      const targetIds = new Set(targetStudents.map((s) => s.studentId))

      // Relevant subjects: any (allowed) subject whose cohort includes at least
      // one target student — this naturally captures common + specialization subjects.
      const relevantSubjects = subjects.filter((subject) => {
        if (fSemester && normalizeSemester(subject.semester) !== normalizeSemester(fSemester)) return false
        if (fYear && subject.academicYear && subject.academicYear !== fYear) return false
        return studentsForAssignment(students, subjectCohort(subject)).some((s) => targetIds.has(s.studentId))
      })
      if (relevantSubjects.length === 0) return fail("No subjects found for the selected filters.", 404)

      const reports = relevantSubjects
        .map((subject) => buildSubjectReport(subject, studentsForAssignment(students, subjectCohort(subject)), marks))
        .sort((a, b) => a.subject.subjectName.localeCompare(b.subject.subjectName))

      const subjectHeaders = reports.map((r) => ({
        subjectName: r.subject.subjectName,
        subjectCode: r.subject.subjectCode,
        finalMax: r.finalMax,
      }))

      const consolidated: ConsolidatedStudent[] = [...targetStudents]
        .sort((a, b) =>
          (a.rollNumber || "").localeCompare(b.rollNumber || "", undefined, { numeric: true }) ||
          a.studentName.localeCompare(b.studentName),
        )
        .map((student, index) => {
          let grandTotal = 0
          let grandMax = 0
          let backlogs = 0
          const subjectMarks = reports.map((report) => {
            const row = report.students.find((s) => s.studentId === student.studentId)
            const finalMarks = row?.finalMarks ?? null
            if (row?.hasMarks) {
              grandTotal += row.finalMarks ?? 0
              grandMax += report.finalMax
              if (row.result === "fail") backlogs += 1
            }
            return { finalMarks, finalMax: report.finalMax, result: row?.result ?? ("none" as const) }
          })
          return {
            serial: index + 1,
            rollNumber: student.rollNumber,
            enrollmentNumber: student.enrollmentNumber,
            studentName: student.studentName,
            semester: normalizeSemester(student.semester),
            specialization: student.departmentName || student.departmentId || "",
            subjectMarks,
            grandTotal,
            grandMax,
            percentage: grandMax > 0 ? (grandTotal / grandMax) * 100 : 0,
            backlogs,
          }
        })

      const titleParts = [
        fSpecialization || fCourse || "All Specializations",
        fSemester ? normalizeSemester(fSemester) : "All Semesters",
        fYear || "",
      ].filter(Boolean)
      const title = `Consolidated Result — ${titleParts.join(" · ")}`
      const buf = await buildConsolidatedWorkbook(title, subjectHeaders, consolidated, meta)

      await logAudit({
        userId: user.staffId,
        userName: user.fullName,
        role: user.role,
        action: "Excel Export",
        description: `Exported consolidated result (${consolidated.length} students, ${reports.length} subjects)`,
        ipAddress: clientIp(req),
      })

      return fileResponse(buf, `consolidated-result-${new Date().toISOString().slice(0, 10)}.xlsx`)
    }

    // ------------------------------------------------------------------ //
    // Per-subject professional workbook(s) — full marks or CO-wise        //
    // ------------------------------------------------------------------ //
    const isCO = scope === "co"
    let chosen: Subject[]
    if (fSubjectId) {
      const subject = subjects.find((s) => s.subjectId === fSubjectId)
      if (!subject) return fail("Subject not found or not accessible.", 404)
      chosen = [subject]
    } else {
      chosen = subjects.filter(subjectMatchesFilters)
    }
    if (chosen.length === 0) return fail("No subjects match the selected filters.", 404)

    const reports: SubjectReport[] = chosen
      .map((subject) => buildSubjectReport(subject, studentsForAssignment(students, subjectCohort(subject)), marks))
      .sort((a, b) => a.subject.subjectName.localeCompare(b.subject.subjectName))

    const buf = isCO ? await buildCOWorkbook(reports, meta) : await buildSubjectWorkbook(reports, meta)

    await logAudit({
      userId: user.staffId,
      userName: user.fullName,
      role: user.role,
      action: "Excel Export",
      description: `${isCO ? "Exported CO-wise marks" : "Exported marks"} for ${
        fSubjectId ? `${chosen[0].subjectName} (${chosen[0].subjectCode})` : `${chosen.length} subject(s)`
      }`,
      subjectId: fSubjectId || "",
      ipAddress: clientIp(req),
    })

    const stamp = new Date().toISOString().slice(0, 10)
    const prefix = isCO ? "co-marks" : "marks"
    const filename = fSubjectId
      ? `${prefix}-${(chosen[0].subjectCode || chosen[0].subjectName).replace(/[^a-zA-Z0-9]+/g, "-")}-${stamp}.xlsx`
      : `${prefix}-export-${stamp}.xlsx`
    return fileResponse(buf, filename)
  } catch (err) {
    if (err instanceof AuthError) return fail(err.message, err.status)
    console.log("[v0] export error:", err instanceof Error ? err.message : String(err))
    return fail("Failed to export marks", 500)
  }
}

function fileResponse(buf: Buffer, filename: string): Response {
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  })
}
