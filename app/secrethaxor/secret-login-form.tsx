"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "sonner"

export default function SecretLoginForm() {
  const router = useRouter()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    const response = await fetch("/api/secrethaxor/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    })
    setBusy(false)
    if (!response.ok) {
      toast.error("Invalid credentials.")
      return
    }
    router.refresh()
  }

  return <main className="flex min-h-screen items-center justify-center bg-background p-6"><Card className="w-full max-w-md"><CardHeader><p className="text-sm font-medium text-primary">Restricted access</p><CardTitle>Admin control center</CardTitle></CardHeader><CardContent><form className="grid gap-4" onSubmit={submit}><div className="grid gap-2"><label htmlFor="secret-username">Username</label><Input id="secret-username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required /></div><div className="grid gap-2"><label htmlFor="secret-password">Password</label><Input id="secret-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></div><Button type="submit" disabled={busy}>{busy ? "Checking…" : "Open admin controls"}</Button></form></CardContent></Card></main>
}
