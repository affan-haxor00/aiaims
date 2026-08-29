import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { ensureSeed } from "@/lib/seed"

export default async function Home() {
  await ensureSeed()
  const session = await getSession()
  if (!session) redirect("/login")
  redirect(session.role === "Admin" ? "/admin/dashboard" : "/staff/dashboard")
}
