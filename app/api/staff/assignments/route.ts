import { handle, ok } from "@/lib/api"
import { readTable, assignmentsTable, subjectsTable, studentsTable, marksTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"
import { studentsForAssignment } from "@/lib/permissions"
import type { Assignment } from "@/lib/types"

function parseComponents(value: unknown): { componentId: string; componentName: string; maximumMarks: string; subcomponents?: { subcomponentId: string; subcomponentName: string; maximumMarks: string; co: string }[] }[] {
  if (Array.isArray(value)) return value as { componentId: string; componentName: string; maximumMarks: string; subcomponents?: { subcomponentId: string; subcomponentName: string; maximumMarks: string; co: string }[] }[]
  if (typeof value !== "string" || !value.trim()) return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? parsed as { componentId: string; componentName: string; maximumMarks: string; subcomponents?: { subcomponentId: string; subcomponentName: string; maximumMarks: string; co: string }[] }[] : []
  } catch {
    return []
  }
}

// Returns the authenticated staff member's assignments, each expanded with the
// eligible students and their current marks. Staff never see unrelated cohorts.
export async function GET() {
  return handle(async () => {
    const staff = await requireRole("Staff")
    const [assignments, subjects, students, marks] = await Promise.all([
      readTable(assignmentsTable),
      readTable(subjectsTable),
      readTable(studentsTable),
      readTable(marksTable),
    ])

    const mine = assignments.filter((a) => a.staffId === staff.staffId)
    // A subject assigned across multiple student lists produces one assignment
    // row per list. Group those rows by subjectId so each subject appears
    // exactly once, and later union their rosters so every eligible student is
    // counted a single time regardless of how many lists the subject spans.
    const grouped = new Map<string, typeof mine>()
    for (const a of mine) {
      const bucket = grouped.get(a.subjectId)
      if (bucket) bucket.push(a)
      else grouped.set(a.subjectId, [a])
    }
    const data = Array.from(grouped.values()).map((group) => {
      const a = group[0]
      const subject = subjects.find((s) => s.subjectId === a.subjectId)
      const parsedInternalComponents = parseComponents(subject?.internalComponents)
      const maximumMarks = subject?.maximumMarks || ""
      const passingMarks = subject?.passingMarks || ""
      const parsedEndSemesterComponents = parseComponents(subject?.endSemesterComponents)
      const configuredComponents = parsedInternalComponents.length ? parsedInternalComponents : [{ componentId: "internal-assessment", componentName: "Internal Assessment", maximumMarks: subject?.internalAssessmentMaximum || "20" }]
      const configuredEndSemester = parsedEndSemesterComponents.length ? parsedEndSemesterComponents : [{ componentId: "end-semester-examination", componentName: "End Semester Examination", maximumMarks: subject?.endSemesterMaximum || String(Math.max(Number(maximumMarks || "100") - 20, 0)) }]
      const internalComponents = configuredComponents.map((component) => ({
        componentId: component.componentId,
        componentName: component.componentName,
        maximumMarks: component.maximumMarks,
        subcomponents: component.subcomponents?.map((sub) => ({ componentId: sub.subcomponentId, componentName: `${sub.subcomponentName} (${sub.co})`, maximumMarks: sub.maximumMarks })) || [],
        assessmentId: "internal-assessment",
      }))
      const assessments = [
        { componentId: "internal-assessment", componentName: "Internal Assessment", maximumMarks: String(internalComponents.reduce((sum, component) => sum + Number(component.maximumMarks), 0)), components: internalComponents },
        { componentId: "end-semester-examination", componentName: "End Semester Examination", maximumMarks: String(configuredEndSemester.reduce((sum, component) => sum + Number(component.maximumMarks), 0)), components: configuredEndSemester },
      ]
      // The roster is derived from the SUBJECT's own cohort/department, never
      // by mixing students across different assignment rows. This guarantees
      // that each subject shows exactly its own students. A "Common" subject
      // (subject.departmentId === "common") spans the whole cohort; any other
      // subject is scoped to its department. We still de-duplicate by studentId
      // so the count is always unique.
      const cohort: Assignment = subject
        ? {
            ...a,
            course: subject.course,
            semester: subject.semester,
            division: subject.division,
            academicYear: subject.academicYear,
            departmentId: subject.departmentId,
            departmentName: subject.departmentName,
          }
        : a
      const seenStudentIds = new Set<string>()
      const uniqueStudents = studentsForAssignment(students, cohort).filter((student) => {
        if (seenStudentIds.has(student.studentId)) return false
        seenStudentIds.add(student.studentId)
        return true
      })
      const roster = uniqueStudents.map((student) => {
        const mark = marks.find(
          (m) => m.subjectId === a.subjectId && m.studentId === student.studentId && (!m.componentId || m.componentId === "total"),
        )
        return {
          student,
          mark: mark
            ? {
                markId: mark.markId,
                marks: mark.marks,
                status: mark.status,
                lastUpdated: mark.lastUpdated,
                components: marks.filter((m) => m.subjectId === a.subjectId && m.studentId === student.studentId && m.componentId && m.componentId !== "total").map((m) => ({ componentId: m.componentId, marks: m.marks })),
              }
            : null,
        }
      })
      return { assignment: { ...a, semester: subject?.semester || a.semester }, maximumMarks, passingMarks, assessments, roster }
    })

    return ok({ assignments: data })
  })
}
