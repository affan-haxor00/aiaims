"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { toast } from "sonner"
import { BarChart3, BookOpen, ClipboardList, FileSpreadsheet, GraduationCap, ScrollText, Settings2, Users, PencilRuler } from "lucide-react"

const sections = [
  ["/admin/dashboard", "Dashboard", BarChart3], ["/admin/staff", "Staff", Users], ["/admin/students", "All Students", GraduationCap],
  ["/admin/subjects", "Subjects", BookOpen], ["/admin/assignments", "Assignments", ClipboardList], ["/admin/marks", "Marks", PencilRuler],
  ["/admin/data", "Import / Export", FileSpreadsheet], ["/admin/audit", "Audit Log", ScrollText], ["/admin/settings", "ERP Configuration", Settings2],
] as const

type Mark = { markId: string; studentName: string; subjectName: string; marks: string; maximumMarks: string; status: string; staffName: string; submittedDate: string }

type Overview = {
  counts: { students: number; staff: number; subjects: number; assignments: number; marks: number; audit: number }
  frozenMarks: number
  pendingStaff: number
}

const stats: Array<{ key: keyof Overview["counts"]; label: string; icon: typeof Users }> = [
  { key: "students", label: "Students", icon: GraduationCap },
  { key: "staff", label: "Staff", icon: Users },
  { key: "subjects", label: "Subjects", icon: BookOpen },
  { key: "assignments", label: "Assignments", icon: ClipboardList },
  { key: "marks", label: "Marks", icon: PencilRuler },
  { key: "audit", label: "Audit Logs", icon: ScrollText },
]

export default function SecretAdminPanel({ adminName }: { adminName: string }) {
  const [marks, setMarks] = useState<Mark[]>([])
  const [overview, setOverview] = useState<Overview | null>(null)
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  async function load() {
    const [marksResponse, overviewResponse] = await Promise.all([
      fetch("/api/secrethaxor/marks", { cache: "no-store" }),
      fetch("/api/secrethaxor/overview", { cache: "no-store" }),
    ])
    if (!marksResponse.ok) return toast.error("Unable to load marks.")
    const marksData = await marksResponse.json()
    setMarks((marksData.data?.marks ?? marksData.marks) ?? [])
    if (overviewResponse.ok) {
      const overviewData = await overviewResponse.json()
      setOverview(overviewData.data ?? overviewData)
    }
  }

  useEffect(() => { void load() }, [])

  async function save(mark: Mark) {
    setBusy(mark.markId)
    const response = await fetch("/api/marks", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ markId: mark.markId, marks: mark.marks }) })
    setBusy(null)
    if (!response.ok) return toast.error((await response.json()).error ?? "Unable to update marks.")
    toast.success("Marks updated and override recorded.")
    await load()
  }

  const filtered = marks.filter((mark) => [mark.studentName, mark.subjectName, mark.staffName, mark.markId].some((value) => value.toLowerCase().includes(query.toLowerCase())))

  return <main className="min-h-screen bg-background p-6 text-foreground md:p-10"><div className="mx-auto max-w-7xl space-y-6"><div><p className="text-sm font-medium text-primary">Secret admin workspace</p><h1 className="text-3xl font-bold tracking-tight">All ERP controls</h1><p className="mt-2 text-muted-foreground">Signed in as {adminName}. You have full access to every ERP section.</p></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{stats.map(({ key, label, icon: Icon }) => <div key={key} className="rounded-xl border bg-card p-4"><div className="flex items-center gap-2 text-muted-foreground"><Icon className="size-4 text-primary" /><span className="text-xs font-medium">{label}</span></div><p className="mt-2 text-2xl font-bold tabular-nums">{overview ? overview.counts[key] : "—"}</p></div>)}</div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{sections.map(([href, label, Icon]) => <a key={href} href={href} className="flex items-center gap-3 rounded-xl border bg-card p-4 transition-colors hover:bg-muted"><Icon className="size-5 text-primary" /><span className="font-medium">{label}</span><span className="ml-auto text-muted-foreground">Open</span></a>)}</div><Card><CardHeader className="flex flex-row items-center justify-between gap-4"><CardTitle>All marks</CardTitle><Input className="max-w-sm" placeholder="Search student, subject, staff…" value={query} onChange={(event) => setQuery(event.target.value)} /></CardHeader><CardContent><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-muted-foreground"><th className="pb-3 pr-4">Student</th><th className="pb-3 pr-4">Subject</th><th className="pb-3 pr-4">Staff</th><th className="pb-3 pr-4">Marks</th><th className="pb-3 pr-4">Status</th><th className="pb-3">Action</th></tr></thead><tbody>{filtered.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">{marks.length === 0 ? "No marks recorded yet." : "No results match your search."}</td></tr>}{filtered.map((mark) => <tr key={mark.markId} className="border-b last:border-0"><td className="py-3 pr-4">{mark.studentName}</td><td className="py-3 pr-4">{mark.subjectName}</td><td className="py-3 pr-4">{mark.staffName}</td><td className="py-3 pr-4"><Input className="w-28" value={mark.marks} onChange={(event) => setMarks((current) => current.map((item) => item.markId === mark.markId ? { ...item, marks: event.target.value } : item))} /></td><td className="py-3 pr-4"><Badge variant={mark.status === "Frozen" ? "default" : "outline"}>{mark.status}</Badge></td><td className="py-3"><Button size="sm" disabled={busy === mark.markId} onClick={() => save(mark)}>{busy === mark.markId ? "Saving…" : "Override"}</Button></td></tr>)}</tbody></table></div>{filtered.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No marks found.</p>}</CardContent></Card></div></main>
}
