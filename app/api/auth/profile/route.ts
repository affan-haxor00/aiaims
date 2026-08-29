import { handle, ok, fail } from "@/lib/api"
import { getSession, hashPassword, requireUser, setSessionCookie, verifyPassword } from "@/lib/auth"
import { mutateTable, staffTable } from "@/lib/file-storage"
import { clientIp, logAudit } from "@/lib/audit"
import { isEmail, normalize } from "@/lib/validation"

export async function PATCH(req: Request) {
  return handle(async () => {
    const session = await requireUser()
    const body = await req.json().catch(() => ({}))
    const fullName = normalize(body.fullName)
    const email = normalize(body.email).toLowerCase()
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : ""
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : ""
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : ""
    if (fullName.length < 2) return fail("Enter a valid name.")
    if (!isEmail(email)) return fail("Enter a valid email.")
    if (newPassword && newPassword.length < 8) return fail("New password must be at least 8 characters.")
    if (newPassword && newPassword !== confirmPassword) return fail("New password and confirm password do not match.")

    const result = await mutateTable(staffTable, (rows) => {
      const index = rows.findIndex((staff) => staff.staffId === session.staffId)
      if (index < 0) return { rows, result: { error: "Account not found", staff: null } }
      const current = rows[index]
      if (newPassword && !verifyPassword(currentPassword, current.passwordHash)) {
        return { rows, result: { error: "Current password is incorrect", staff: null } }
      }
      if (rows.some((staff, rowIndex) => rowIndex !== index && staff.email.toLowerCase() === email)) {
        return { rows, result: { error: "That email is already in use", staff: null } }
      }
      const updated = { ...current, fullName, email, ...(newPassword ? { passwordHash: hashPassword(newPassword) } : {}) }
      const next = [...rows]; next[index] = updated
      return { rows: next, result: { error: null, staff: updated } }
    })
    if (result.error || !result.staff) return fail(result.error || "Unable to update profile")
    const updatedSession = { staffId: result.staff.staffId, fullName: result.staff.fullName, email: result.staff.email, role: result.staff.role }
    await setSessionCookie(updatedSession)
    await logAudit({ userId: session.staffId, userName: result.staff.fullName, role: result.staff.role, action: "Profile Update", description: "User updated profile settings", ipAddress: clientIp(req) })
    return ok({ user: updatedSession })
  })
}

export async function GET() {
  return handle(async () => ok({ user: await getSession() }))
}
