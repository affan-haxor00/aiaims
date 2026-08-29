import { handle, ok, fail } from "@/lib/api"
import { requireSecretAdmin } from "@/lib/auth"
import { marksTable, readTable, mutateTable } from "@/lib/file-storage"
import { logAudit, clientIp } from "@/lib/audit"
import { validateMarks, normalize } from "@/lib/validation"
import type { Mark } from "@/lib/types"

export async function GET() {
  return handle(async () => {
    await requireSecretAdmin()
    const marks = await readTable(marksTable)
    return ok({ marks: marks.reverse() })
  })
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const admin = await requireSecretAdmin()
    const body = await req.json().catch(() => ({}))
    const markId = normalize(body.markId)
    const marks = normalize(body.marks)
    if (!markId || !marks) return fail("Mark ID and marks are required.")
    const target = await readTable(marksTable).then((rows) => rows.find((mark) => mark.markId === markId))
    if (!target) return fail("Mark record not found.", 404)
    const error = validateMarks(marks, Number(target.maximumMarks))
    if (error) return fail(error)
    const updated = await mutateTable<Mark, { error: string | null; mark: Mark | null }>(marksTable, (rows) => {
      const index = rows.findIndex((row) => row.markId === markId)
      if (index < 0) return { rows, result: { error: "Mark record not found.", mark: null } }
      const next = [...rows]
      next[index] = { ...next[index], marks, status: "Frozen", lastUpdated: new Date().toISOString() }
      return { rows: next, result: { error: null, mark: next[index] } }
    })
    if (updated.error || !updated.mark) return fail(updated.error ?? "Unable to update marks.")
    await logAudit({ userId: admin.staffId, userName: admin.fullName, role: admin.role, action: "Marks Unfrozen", description: `Admin override updated marks for ${updated.mark.studentName} in ${updated.mark.subjectName}; frozen status was overridden.`, studentId: updated.mark.studentId, subjectId: updated.mark.subjectId, ipAddress: clientIp(req) })
    return ok({ mark: updated.mark })
  })
}
