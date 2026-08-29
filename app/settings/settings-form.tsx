"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, KeyRound, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { apiFetch } from "@/lib/client"
import type { SessionUser } from "@/lib/types"
import { toast } from "sonner"

export function SettingsForm({ user }: { user: SessionUser }) {
  const router = useRouter()
  const [fullName, setFullName] = useState(user.fullName)
  const [email, setEmail] = useState(user.email)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [saving, setSaving] = useState(false)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (newPassword && newPassword !== confirmPassword) {
      toast.error("New password and confirm password do not match")
      return
    }
    setSaving(true)
    const result = await apiFetch<{ user: SessionUser }>("/api/auth/profile", { method: "PATCH", body: JSON.stringify({ fullName, email, currentPassword, newPassword, confirmPassword }) })
    setSaving(false)
    if (!result.ok) return toast.error(result.error || "Unable to update settings")
    setCurrentPassword(""); setNewPassword(""); setConfirmPassword("")
    toast.success("Settings updated")
    router.refresh()
  }

  return <main className="min-h-screen bg-muted/30 px-4 py-10"><div className="mx-auto max-w-2xl space-y-6"><Button variant="ghost" onClick={() => router.back()}><ArrowLeft className="mr-2 size-4" />Back</Button><div><p className="text-sm font-medium text-primary">Account</p><h1 className="text-3xl font-bold tracking-tight">User settings</h1><p className="mt-2 text-muted-foreground">Update your profile details and password securely.</p></div><form onSubmit={save} className="space-y-6"><Card><CardHeader><CardTitle className="flex items-center gap-2"><UserRound className="size-5" />Profile details</CardTitle></CardHeader><CardContent className="grid gap-4"><div className="grid gap-2"><Label htmlFor="fullName">Full name</Label><Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} required /></div><div className="grid gap-2"><Label htmlFor="email">Email</Label><Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div></CardContent></Card><Card><CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="size-5" />Change password</CardTitle></CardHeader><CardContent className="grid gap-4"><div className="grid gap-2"><Label htmlFor="currentPassword">Current password</Label><Input id="currentPassword" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Required only when changing password" /></div><div className="grid gap-2"><Label htmlFor="newPassword">New password</Label><Input id="newPassword" type="password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Leave blank to keep current password" /></div><div className="grid gap-2"><Label htmlFor="confirmPassword">Confirm new password</Label><Input id="confirmPassword" type="password" minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Re-enter your new password" /></div></CardContent></Card><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button></form></div></main>
}
