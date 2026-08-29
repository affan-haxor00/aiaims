import { handle, ok, fail } from "@/lib/api"
import { mutateTable, staffTable } from "@/lib/file-storage"
import { hashPassword } from "@/lib/auth"
import { ensureSeed } from "@/lib/seed"
import { logAudit, clientIp } from "@/lib/audit"
import { rateLimit } from "@/lib/rate-limit"
import { isEmail, nonEmpty, normalize } from "@/lib/validation"
import { makeId, nowParts } from "@/lib/ids"
import type { Staff } from "@/lib/types"

export async function POST(req: Request) {
  return handle(async () => {
    await ensureSeed()
    const ip = clientIp(req)
    const limit = rateLimit(`register:${ip}`, 6, 60_000)
    if (!limit.allowed) return fail(`Too many attempts. Try again in ${limit.retryAfter}s.`, 429)

    const body = await req.json().catch(() => ({}))
    const fullName = normalize(body.fullName)
    const email = normalize(body.email).toLowerCase()
    const mobile = normalize(body.mobile)
    const employeeId = normalize(body.employeeId)
    const department = normalize(body.department)
    const qualification = normalize(body.qualification)
    const password = typeof body.password === "string" ? body.password : ""
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : ""

    if (!nonEmpty(fullName)) return fail("Full name is required.")
    if (!isEmail(email)) return fail("A valid email is required.")
    if (!nonEmpty(mobile)) return fail("Mobile number is required.")
    if (!nonEmpty(employeeId)) return fail("Employee ID is required.")
    if (!nonEmpty(department)) return fail("Department is required.")
    if (!nonEmpty(qualification)) return fail("Qualification is required.")
    if (password.length < 6) return fail("Password must be at least 6 characters.")
    if (password !== confirmPassword) return fail("Passwords do not match.")

    const { iso } = nowParts()
    const newStaff: Staff = {
      staffId: makeId("STF"),
      fullName,
      email,
      mobile,
      employeeId,
      department,
      qualification,
      passwordHash: hashPassword(password),
      role: "Staff",
      status: "Pending",
      registrationDate: iso,
    }

    const result = await mutateTable(staffTable, (rows) => {
      if (rows.some((s) => s.email.toLowerCase() === email)) {
        return { rows, result: { error: "An account with this email already exists." } }
      }
      if (rows.some((s) => s.employeeId.toLowerCase() === employeeId.toLowerCase())) {
        return { rows, result: { error: "This Employee ID is already registered." } }
      }
      return { rows: [...rows, newStaff], result: { error: null as string | null } }
    })

    if (result.error) return fail(result.error, 409)

    await logAudit({
      userId: newStaff.staffId,
      userName: newStaff.fullName,
      role: "Staff",
      action: "Staff Registration",
      description: `New staff registration (${employeeId}) — pending approval`,
      ipAddress: ip,
    })

    return ok({ message: "Registration submitted successfully. Please wait for Admin approval." })
  })
}
