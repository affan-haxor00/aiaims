"use client"

import { useSearchParams, useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { AuthShell } from "@/components/auth-shell"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { apiFetch } from "@/lib/client"

export function ResetForm() {
  const params = useSearchParams(); const router = useRouter()
  const [password, setPassword] = useState(""); const [confirmPassword, setConfirmPassword] = useState(""); const [loading, setLoading] = useState(false)
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (password !== confirmPassword) return toast.error("Passwords do not match")
    setLoading(true); const result = await apiFetch("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ token: params.get("token"), password, confirmPassword }) }); setLoading(false)
    if (!result.ok) return toast.error(result.error || "Unable to reset password")
    toast.success("Password reset successfully"); router.push("/login")
  }
  return <AuthShell><Card><CardHeader><CardTitle>Set a new password</CardTitle><CardDescription>Use at least 8 characters and confirm it below.</CardDescription></CardHeader><CardContent><form onSubmit={submit} className="grid gap-4"><div className="grid gap-2"><Label htmlFor="password">New password</Label><Input id="password" type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /></div><div className="grid gap-2"><Label htmlFor="confirmPassword">Confirm password</Label><Input id="confirmPassword" type="password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required /></div><Button disabled={loading}>{loading ? "Saving…" : "Reset password"}</Button></form></CardContent></Card></AuthShell>
}
