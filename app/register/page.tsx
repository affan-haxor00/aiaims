import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { ensureSeed } from "@/lib/seed"
import { getErpConfig } from "@/lib/erp-config"
import { AuthShell } from "@/components/auth-shell"
import { RegisterForm } from "@/components/register-form"

export default async function RegisterPage() {
  await ensureSeed()
  const session = await getSession()
  if (session) redirect(session.role === "Admin" ? "/admin/dashboard" : "/staff/dashboard")
  const config = await getErpConfig()
  const specializations: string[] = (config.departments ?? [])
    .filter((d: { active: string }) => d.active === "true")
    .map((d: { name: string }) => d.name)
  return (
    <AuthShell>
      <RegisterForm specializations={specializations} />
    </AuthShell>
  )
}
