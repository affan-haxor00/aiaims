import { getSecretAdminSession } from "@/lib/auth"
import SecretAdminPanel from "./secret-admin-panel"
import SecretLoginForm from "./secret-login-form"

export default async function SecretHaxorPage() {
  const session = await getSecretAdminSession()
  if (!session) return <SecretLoginForm />
  return <SecretAdminPanel adminName={session.fullName} />
}
