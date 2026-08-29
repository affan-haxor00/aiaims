"use client"

import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"
import { AuthShell } from "@/components/auth-shell"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { apiFetch } from "@/lib/client"

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("")
  const [resetUrl, setResetUrl] = useState("")
  const [loading, setLoading] = useState(false)
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setLoading(true)
    const result = await apiFetch<{ message: string; resetUrl?: string }>("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) })
    setLoading(false)
    if (!result.ok) return toast.error(result.error || "Unable to create reset link")
    setResetUrl(result.data?.resetUrl || "")
    toast.success(result.data?.message || "Check your email")
  }
  return <AuthShell><Card><CardHeader><CardTitle>Forgot password?</CardTitle><CardDescription>Enter your staff email to create a secure reset link.</CardDescription></CardHeader><CardContent><form onSubmit={submit} className="grid gap-4"><div className="grid gap-2"><Label htmlFor="email">Email</Label><Input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></div><Button disabled={loading}>{loading ? "Creating link…" : "Create reset link"}</Button></form>{resetUrl && <div className="mt-5 rounded-md border bg-muted p-3 text-sm"><p className="font-medium">Prototype reset link</p><Link className="mt-1 block break-all text-primary underline" href={resetUrl}>{resetUrl}</Link></div>}<p className="mt-5 text-center text-sm text-muted-foreground"><Link href="/login" className="text-primary underline">Back to login</Link></p></CardContent></Card></AuthShell>
}
