import { handle, ok, fail } from "@/lib/api"
import { readTable, mutateTable, staffTable } from "@/lib/file-storage"
import { verifyPassword, hashPassword, isLegacyPassword, setSessionCookie } from "@/lib/auth"
import { ensureSeed } from "@/lib/seed"
import { logAudit, clientIp } from "@/lib/audit"
import { rateLimit } from "@/lib/rate-limit"
import { isEmail, normalize } from "@/lib/validation"

export async function POST(req: Request) {
  return handle(async () => {
    await ensureSeed()
    const ip = clientIp(req)
    const limit = rateLimit(`login:${ip}`, 8, 60_000)
    if (!limit.allowed) return fail(`Too many attempts. Try again in ${limit.retryAfter}s.`, 429)

    const body = await req.json().catch(() => ({}))
    const email = normalize(body.email).toLowerCase()
    const password = typeof body.password === "string" ? body.password : ""
    if (!isEmail(email) || !password) return fail("Enter a valid email and password.", 400)

    const staff = await readTable(staffTable)
    const user = staff.find((s) => s.email.toLowerCase() === email)
    // Generic error to avoid leaking which accounts exist.
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return fail("Invalid email or password.", 401)
    }
    if (user.status !== "Approved") {
      if (user.status === "Pending") return fail("Your account is pending Admin approval.", 403)
      return fail("Your account has been rejected. Contact the administrator.", 403)
    }

    // Migrate legacy (e.g. scrypt) passwords to base64 now that we have the
    // plaintext. Over time every account converges on the base64 scheme.
    if (isLegacyPassword(user.passwordHash)) {
      const rehashed = hashPassword(password)
      await mutateTable(staffTable, (rows) => ({
        rows: rows.map((s) => (s.staffId === user.staffId ? { ...s, passwordHash: rehashed } : s)),
        result: undefined,
      }))
    }

    const session = {
      staffId: user.staffId,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
    }
    await setSessionCookie(session)
    await logAudit({
      userId: user.staffId,
      userName: user.fullName,
      role: user.role,
      action: "Login",
      description: `${user.role} logged in`,
      ipAddress: ip,
    })
    return ok({ user: session })
  })
}
