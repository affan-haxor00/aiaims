import { handle, ok } from "@/lib/api"
import { getSession, clearSessionCookie } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"

export async function POST(req: Request) {
  return handle(async () => {
    const session = await getSession()
    if (session) {
      await logAudit({
        userId: session.staffId,
        userName: session.fullName,
        role: session.role,
        action: "Logout",
        description: `${session.role} logged out`,
        ipAddress: clientIp(req),
      })
    }
    await clearSessionCookie()
    return ok({ success: true })
  })
}
