import crypto from "crypto"
import { handle, ok } from "@/lib/api"
import { hashPassword } from "@/lib/auth"
import { readTable, appendRow, staffTable, passwordResetTokensTable } from "@/lib/file-storage"
import type { Staff } from "@/lib/types"

const genericMessage = "If an account exists for that email, a reset link has been created."

export async function POST(req: Request) {
  return handle(async () => {
    const body = await req.json().catch(() => ({}))
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : ""
    if (!email || !email.includes("@")) return ok({ message: genericMessage })
    const staff = (await readTable<Staff>(staffTable)).find((item) => item.email.toLowerCase() === email)
    if (!staff) return ok({ message: genericMessage })
    const rawToken = crypto.randomBytes(32).toString("base64url")
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex")
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString()
    await appendRow(passwordResetTokensTable, { tokenId: crypto.randomUUID(), staffId: staff.staffId, tokenHash, expiresAt, usedAt: "", createdAt: new Date().toISOString() })
    return ok({ message: genericMessage, resetUrl: `/reset-password?token=${encodeURIComponent(rawToken)}` })
  })
}
