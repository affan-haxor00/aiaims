"use client"

import Link from "next/link"
import { useApi } from "@/lib/use-api"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { ClipboardList, PencilRuler, Users } from "lucide-react"

type RosterItem = { student: { studentName: string }; mark: { status: string } | null }
type Assignment = { assignment: { subjectName: string; subjectCode: string }; roster: RosterItem[] }
type Response = { assignments: Assignment[] }

export default function StaffDashboard() {
  const { data, loading, error } = useApi<Response>("/api/staff/assignments")
  const assignments = data?.assignments ?? []
  const students = assignments.reduce((total, item) => total + item.roster.length, 0)
  const frozen = assignments.reduce((total, item) => total + item.roster.filter((row) => row.mark?.status === "Frozen").length, 0)

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-sm font-medium text-primary">Teaching workspace</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Staff Dashboard</h1><p className="mt-2 text-muted-foreground">Review your assigned subjects and complete marks submission.</p></div>
        <Link href="/staff/marks" className={cn(buttonVariants(), "gap-2")}><PencilRuler className="size-4" />Enter marks</Link>
      </div>
      {error && <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="text-sm font-medium">Assigned subjects</CardTitle><ClipboardList className="size-4 text-muted-foreground" /></CardHeader><CardContent><p className="text-3xl font-bold">{loading ? "—" : assignments.length}</p></CardContent></Card>
        <Card><CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="text-sm font-medium">Students in roster</CardTitle><Users className="size-4 text-muted-foreground" /></CardHeader><CardContent><p className="text-3xl font-bold">{loading ? "—" : students}</p></CardContent></Card>
        <Card><CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="text-sm font-medium">Marks frozen</CardTitle><PencilRuler className="size-4 text-muted-foreground" /></CardHeader><CardContent><p className="text-3xl font-bold">{loading ? "—" : frozen}<span className="ml-2 text-sm font-normal text-muted-foreground">/ {students}</span></p></CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Assigned subjects</CardTitle></CardHeader><CardContent>{assignments.length === 0 ? <p className="text-sm text-muted-foreground">No subjects have been assigned to you yet.</p> : <div className="divide-y">{assignments.map((item) => <div key={item.assignment.subjectCode} className="flex items-center justify-between gap-4 py-4"><div><p className="font-semibold">{item.assignment.subjectName}</p><p className="text-sm text-muted-foreground">{item.assignment.subjectCode} · {item.roster.length} students</p></div><Link href="/staff/marks" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>Open roster</Link></div>)}</div>}</CardContent></Card>
    </div>
  )
}
