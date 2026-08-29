import { handle, ok } from "@/lib/api"
import { getSecretAdminSession, getSession } from "@/lib/auth"

export async function GET() {
  return handle(async () => {
    const session = (await getSession()) ?? (await getSecretAdminSession())
    return ok({ user: session })
  })
}
