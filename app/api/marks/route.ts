import { handle, ok, fail } from "@/lib/api"
import { mutateTable } from "@/lib/file-storage"
import { normalize } from "@/lib/validation"
import { logAudit, clientIp } from "@/lib/audit"
import { nowParts } from "@/lib/ids"
import { readTable, marksTable, studentsTable, subjectsTable } from "@/lib/file-storage"
import type { Student, Subject } from "@/lib/types"
import { getSecretAdminSession, requireRole } from "@/lib/auth"

// Admin view of every marks record.
export async function PATCH(req: Request) {
  return handle(async () => {
    const admin = (await getSecretAdminSession()) ?? (await requireRole("Admin"))
    const body = await req.json().catch(() => ({}))
    const markId = normalize(body.markId)
    const marks = normalize(body.marks)
    if (!markId || marks === "") return fail("Mark and marks are required.")
    const { iso } = nowParts()
    const result = await mutateTable(marksTable, (rows) => {
      const index = rows.findIndex((mark) => mark.markId === markId)
      if (index < 0) return { rows, result: { error: "Mark not found", mark: null } }
      const target = rows[index]
      const mark = { ...target, marks, status: "Unfrozen" as const, lastUpdated: iso }
      // Unfreeze every row for this student+subject (canonical total row plus all
      // per-component rows) so staff are not blocked by a sibling row that is still Frozen.
      const next = rows.map((row) => {
        if (row.studentId !== target.studentId || row.subjectId !== target.subjectId) return row
        if (row.markId === markId) return mark
        return { ...row, status: "Unfrozen" as const, frozenDate: "", lastUpdated: iso }
      })
      return { rows: next, result: { error: null, mark } }
    })
    if (result.error || !result.mark) return fail(result.error || "Mark not found", 404)
    await logAudit({ userId: admin.staffId, userName: admin.fullName, role: "Admin", action: "Marks Admin Override", description: `Admin changed marks for ${result.mark.studentName} in ${result.mark.subjectName}`, studentId: result.mark.studentId, subjectId: result.mark.subjectId, ipAddress: clientIp(req) })
    return ok({ mark: result.mark })
  })
}

export async function GET() {
  return handle(async () => {
    if (!(await getSecretAdminSession())) await requireRole("Admin")
    const marks = (await readTable(marksTable)).filter((mark) => mark.status === "Frozen")
    const students = await readTable(studentsTable)
    const subjects = await readTable(subjectsTable)
    marks.reverse()
    return ok({ marks, students, subjects })
  })
}
