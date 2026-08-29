"use client"

import Link from "next/link"
import type React from "react"
import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { MarkStatusBadge } from "@/components/status-badge"
import { useApi } from "@/lib/use-api"
import type { Staff, Student, Subject, Assignment, Mark, AuditLog } from "@/lib/types"
import {
  GraduationCap,
  Users,
  BookOpen,
  ClipboardList,
  Lock,
  UserCog,
  ArrowRight,
  ScrollText,
} from "lucide-react"

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string
  value: number | string
  hint?: string
  icon: React.ElementType
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 py-5">
        <div className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-semibold leading-none">{value}</p>
          <p className="mt-1 truncate text-sm text-muted-foreground">{label}</p>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  )
}

export default function AdminDashboardPage() {
  const staff = useApi<{ staff: Staff[] }>("/api/staff")
  const students = useApi<{ students: Student[] }>("/api/students")
  const subjects = useApi<{ subjects: Subject[] }>("/api/subjects")
  const assignments = useApi<{ assignments: Assignment[] }>("/api/assignments")
  const marks = useApi<{ marks: Mark[] }>("/api/marks")
  const audit = useApi<{ logs: AuditLog[] }>("/api/audit")

  const staffRows = staff.data?.staff ?? []
  const pendingStaff = staffRows.filter((s) => s.status === "Pending" && s.role === "Staff")
  const teaching = staffRows.filter((s) => s.role === "Staff")
  const markRows = marks.data?.marks ?? []
  const frozen = markRows.filter((m) => m.status === "Frozen").length
  const logs = (audit.data?.logs ?? []).slice(0, 7)

  return (
    <div>
      <PageHeader title="Dashboard" description="Overview of academic records across AIAIMS ERP." />

      {pendingStaff.length > 0 && (
        <Card className="mb-6 border-primary/30 bg-primary/5">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <UserCog className="size-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-medium">
                  {pendingStaff.length} staff {pendingStaff.length === 1 ? "request" : "requests"} awaiting approval
                </p>
                <p className="text-sm text-muted-foreground">Review and assign subjects to new staff members.</p>
              </div>
            </div>
            <Link href="/admin/staff" className={cn(buttonVariants(), "gap-2")}>
              Review requests
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Students" value={students.data?.students.length ?? 0} icon={GraduationCap} />
        <StatCard
          label="Teaching staff"
          value={teaching.length}
          hint={`${pendingStaff.length} pending`}
          icon={Users}
        />
        <StatCard label="Subjects" value={subjects.data?.subjects.length ?? 0} icon={BookOpen} />
        <StatCard label="Assignments" value={assignments.data?.assignments.length ?? 0} icon={ClipboardList} />
        <StatCard label="Marks recorded" value={markRows.length} icon={ScrollText} />
        <StatCard label="Frozen marks" value={frozen} hint={`${markRows.length - frozen} editable`} icon={Lock} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Recent activity</CardTitle>
              <Link href="/admin/audit" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
                View all
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {logs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No activity recorded yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {logs.map((log) => (
                  <li key={log.logId} className="flex items-start justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{log.action}</p>
                      <p className="truncate text-sm text-muted-foreground">{log.description}</p>
                    </div>
                    <div className="shrink-0 text-right text-xs text-muted-foreground">
                      <p>{log.date}</p>
                      <p>{log.time}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Latest marks</CardTitle>
          </CardHeader>
          <CardContent>
            {markRows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No marks submitted yet.</p>
            ) : (
              <ul className="space-y-3">
                {markRows.slice(0, 6).map((m) => (
                  <li key={m.markId} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{m.studentName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {m.subjectCode} · {m.marks}/{m.maximumMarks}
                      </p>
                    </div>
                    <MarkStatusBadge status={m.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
