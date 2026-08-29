import { NextResponse } from "next/server"
import { setSecretAdminCookie, verifySecretAdminCredentials } from "@/lib/auth"

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}))
  const username = typeof body.username === "string" ? body.username.trim() : ""
  const password = typeof body.password === "string" ? body.password : ""
  if (!verifySecretAdminCredentials(username, password)) return NextResponse.json({ error: "Invalid credentials." }, { status: 401 })
  await setSecretAdminCookie()
  return NextResponse.json({ ok: true })
}
