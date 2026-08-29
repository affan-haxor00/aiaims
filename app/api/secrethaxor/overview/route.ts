import { handle, ok } from "@/lib/api"
import { requireSecretAdmin } from "@/lib/auth"
import {
  studentsTable,
  staffTable,
  subjectsTable,
  assignmentsTable,
  marksTable,
  auditTable,
  readTable,
} from "@/lib/file-storage"

export async function GET() {
  return handle(async () => {
    await requireSecretAdmin()
    const [students, staff, subjects, assignments, marks, audit] = await Promise.all([
      readTable(studentsTable),
      readTable(staffTable),
      readTable(subjectsTable),
      readTable(assignmentsTable),
      readTable(marksTable),
      readTable(auditTable),
    ])
    return ok({
      counts: {
        students: students.length,
        staff: staff.length,
        subjects: subjects.length,
        assignments: assignments.length,
        marks: marks.length,
        audit: audit.length,
      },
      frozenMarks: marks.filter((mark) => mark.status === "Frozen").length,
      pendingStaff: staff.filter((member) => member.status === "Pending").length,
    })
  })
}
