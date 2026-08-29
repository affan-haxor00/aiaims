import { handle, ok, fail } from "@/lib/api"
import { mutateTable, staffTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { normalize } from "@/lib/validation"

export async function POST(req: Request) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const body = await req.json().catch(() => ({}))
    const staffId = normalize(body.staffId)
    if (!staffId) return fail("Staff is required.")

    const result = await mutateTable(staffTable, (rows) => {
      const idx = rows.findIndex((s) => s.staffId === staffId)
      if (idx === -1) return { rows, result: { error: "Staff not found", staff: null } }
      if (rows[idx].role === "Admin") return { rows, result: { error: "Cannot modify an admin account", staff: null } }
      const next = [...rows]
      next[idx] = { ...next[idx], status: "Rejected" }
      return { rows: next, result: { error: null as string | null, staff: next[idx] } }
    })
    if (result.error || !result.staff) return fail(result.error || "Staff not found", 404)

    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Staff Rejection",
      description: `Rejected staff ${result.staff.fullName} (${result.staff.employeeId})`,
      ipAddress: clientIp(req),
    })
    return ok({ message: "Staff registration rejected." })
  })
}
