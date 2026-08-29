"use client"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { apiFetch } from "@/lib/client"

export default function AdminSettingsPage() {
  const [departments, setDepartments] = useState<{ listId: string; name: string; description: string; active: string }[]>([])
  const [assessments, setAssessments] = useState<{ componentId: string; name: string; maximumMarks: string; active: string }[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => { fetch("/api/config").then((r) => r.json()).then((r) => { const d = r.data || r; setDepartments(d.departments || []); setAssessments(d.assessments || []) }) }, [])
  async function save() {
    setBusy(true)
    const [a, b] = await Promise.all([
      apiFetch("/api/config", { method: "PATCH", body: JSON.stringify({ key: "departments", value: departments }) }),
      apiFetch("/api/config", { method: "PATCH", body: JSON.stringify({ key: "assessments", value: assessments }) }),
    ])
    setBusy(false)
    if (!a.ok || !b.ok) return toast.error("Could not save settings")
    toast.success("ERP settings saved")
  }
  return <div><PageHeader title="ERP Configuration" description="Rename specialization student lists and assessment components for your MBA workflow."><Button onClick={save} disabled={busy}>Save settings</Button></PageHeader><div className="grid gap-6 lg:grid-cols-2"><Card><CardHeader><CardTitle>Specialization student lists</CardTitle></CardHeader><CardContent className="grid gap-4">{departments.map((d, i) => <div key={d.listId} className="grid gap-1.5"><Label htmlFor={d.listId}>List {i + 1}</Label><Input id={d.listId} value={d.name} onChange={(e) => setDepartments((rows) => rows.map((row, j) => j === i ? { ...row, name: e.target.value } : row))} /></div>)}</CardContent></Card><Card><CardHeader><CardTitle>Marks assessment rows</CardTitle></CardHeader><CardContent className="grid gap-4">{assessments.map((a, i) => <div key={a.componentId} className="grid gap-1.5"><Label htmlFor={a.componentId}>Component {i + 1}</Label><Input id={a.componentId} value={a.name} onChange={(e) => setAssessments((rows) => rows.map((row, j) => j === i ? { ...row, name: e.target.value } : row))} /></div>)}</CardContent></Card></div></div>
}
