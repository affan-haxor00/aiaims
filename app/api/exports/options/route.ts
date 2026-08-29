import { handle, ok } from "@/lib/api"
import { readTable, subjectsTable, assignmentsTable } from "@/lib/file-storage"
import { requireUser } from "@/lib/auth"
import { normalizeSemester } from "@/lib/semesters"

/**
 * Filter options for the export dialog. Returns one entry per subject the
 * current user may export, each tagged with its academic year, semester,
 * specialization and course so the client can cascade the selectors
 * (year → semester → specialization → subject). Staff only see subjects
 * assigned to them; admins see every subject.
 */
export async function GET() {
  return handle(async () => {
    const user = await requireUser()
    const [subjects, assignments] = await Promise.all([readTable(subjectsTable), readTable(assignmentsTable)])

    let visible = subjects
    if (user.role === "Staff") {
      const assignedIds = new Set(assignments.filter((a) => a.staffId === user.staffId).map((a) => a.subjectId))
      visible = subjects.filter((s) => assignedIds.has(s.subjectId))
    }

    const items = visible.map((subject) => ({
      subjectId: subject.subjectId,
      subjectName: subject.subjectName,
      subjectCode: subject.subjectCode,
      academicYear: subject.academicYear || "",
      semester: normalizeSemester(subject.semester),
      specialization: subject.departmentName || subject.departmentId || "",
      course: subject.course || "",
    }))

    return ok({ role: user.role, subjects: items })
  })
}
