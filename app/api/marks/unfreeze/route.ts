import { handle, ok, fail } from "@/lib/api"
import { mutateTable, marksTable } from "@/lib/file-storage"
import { getSecretAdminSession, requireRole } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { nowParts } from "@/lib/ids"
import { normalize } from "@/lib/validation"

// Only an Admin can move a Frozen record to Unfrozen. A reason is mandatory
// and is recorded in the audit log.
export async function POST(req: Request) {
  return handle(async () => {
    const admin = (await getSecretAdminSession()) ?? (await requireRole("Admin"))
    const body = await req.json().catch(() => ({}))
    const markId = normalize(body.markId)
    const reason = normalize(body.reason)
    if (!markId) return fail("Mark id is required.")
    if (!reason) return fail("A reason is required to unfreeze marks.")

    const { iso } = nowParts()
    const res = await mutateTable(marksTable, (rows): { rows: typeof rows; result: { error: string | null; mark: (typeof rows)[number] | null } } => {
      const idx = rows.findIndex((m) => m.markId === markId)
      if (idx === -1) return { rows, result: { error: "Mark not found", mark: null } }
      if (rows[idx].status !== "Frozen") {
        return { rows, result: { error: "Only frozen marks can be unfrozen.", mark: null } }
      }
      const next = [...rows]
      next[idx] = { ...next[idx], status: "Unfrozen", lastUpdated: iso }
      return { rows: next, result: { error: null as string | null, mark: next[idx] } } as { rows: typeof rows; result: { error: string | null; mark: typeof next[number] } }
    })
    if (res.error || !res.mark) return fail(res.error || "Mark not found", res.error === "Mark not found" ? 404 : 409)

    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Marks Unfrozen",
      description: `Unfroze marks for ${res.mark.studentName} in ${res.mark.subjectName}. Reason: ${reason}`,
      studentId: res.mark.studentId,
      subjectId: res.mark.subjectId,
      ipAddress: clientIp(req),
    })
    return ok({ message: "Marks unfrozen. Staff can now edit them." })
  })
}
