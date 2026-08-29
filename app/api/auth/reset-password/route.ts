import crypto from "crypto"
import { handle, fail, ok } from "@/lib/api"
import { hashPassword } from "@/lib/auth"
import { mutateTable, readTable, staffTable, passwordResetTokensTable } from "@/lib/file-storage"
import type { PasswordResetToken, Staff } from "@/lib/types"

export async function POST(req: Request) {
  return handle(async () => {
    const body = await req.json().catch(() => ({}))
    const token = typeof body.token === "string" ? body.token : ""
    const password = typeof body.password === "string" ? body.password : ""
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : ""
    if (password.length < 8) return fail("Password must be at least 8 characters.")
    if (password !== confirmPassword) return fail("Passwords do not match.")
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex")
    const tokens = await readTable<PasswordResetToken>(passwordResetTokensTable)
    const reset = tokens.find((item) => item.tokenHash === tokenHash && !item.usedAt && new Date(item.expiresAt).getTime() > Date.now())
    if (!reset) return fail("This reset link is invalid or expired.", 400)
    await mutateTable<PasswordResetToken>(passwordResetTokensTable, (rows) => ({ rows: rows.map((item) => item.tokenId === reset.tokenId ? { ...item, usedAt: new Date().toISOString() } : item), result: undefined }))
    await mutateTable<Staff>(staffTable, (rows) => ({ rows: rows.map((staff) => staff.staffId === reset.staffId ? { ...staff, passwordHash: hashPassword(password) } : staff), result: undefined }))
    return ok({ message: "Password reset successfully. You can now log in." })
  })
}
