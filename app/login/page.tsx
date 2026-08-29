import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { ensureSeed } from "@/lib/seed"
import { AuthShell } from "@/components/auth-shell"
import { LoginForm } from "@/components/login-form"

export default async function LoginPage() {
  await ensureSeed()
  const session = await getSession()
  if (session) redirect(session.role === "Admin" ? "/admin/dashboard" : "/staff/dashboard")
  return (
    <AuthShell>
      <LoginForm />
    </AuthShell>
  )
}
