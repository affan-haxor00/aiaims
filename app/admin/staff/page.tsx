"use client"

import { useMemo, useState } from "react"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import { StaffStatusBadge } from "@/components/status-badge"
import { EmptyState } from "@/components/empty-state"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useApi } from "@/lib/use-api"
import { apiFetch } from "@/lib/client"
import type { Staff, Subject } from "@/lib/types"
import type { ErpConfig } from "@/lib/erp-config"
import { Users, Search, Check, X, Loader2 } from "lucide-react"

export default function AdminStaffPage() {
  const { data, loading, reload } = useApi<{ staff: Staff[] }>("/api/staff")
  const subjectsApi = useApi<{ subjects: Subject[] }>("/api/subjects")
  const { data: configData } = useApi<ErpConfig>("/api/config")
  const [query, setQuery] = useState("")

  const [approveTarget, setApproveTarget] = useState<Staff | null>(null)
  const [rejectTarget, setRejectTarget] = useState<Staff | null>(null)
  const [approvalSpecializationIds, setApprovalSpecializationIds] = useState<string[]>([])
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const staff = (data?.staff ?? []).filter((s) => s.role === "Staff")
  const subjects = subjectsApi.data?.subjects ?? []
  const approvalSubjects = subjects.filter((s) => approvalSpecializationIds.includes(s.departmentId))

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return staff
    return staff.filter((s) =>
      [s.fullName, s.email, s.employeeId, s.specialization].some((v) => String(v ?? "").toLowerCase().includes(q)),
    )
  }, [staff, query])

  const pending = filtered.filter((s) => s.status === "Pending")

  async function approve() {
    if (!approveTarget) return
    if (approvalSpecializationIds.length === 0) {
      toast.error("Select at least one specialization to allot.")
      return
    }
    if (selectedSubjectIds.length === 0) {
      toast.error("Select at least one subject to assign.")
      return
    }
    setBusy(true)
    const res = await apiFetch("/api/staff/approve", {
      method: "POST",
      body: JSON.stringify({ staffId: approveTarget.staffId, specializationIds: approvalSpecializationIds, subjectIds: selectedSubjectIds }),
    })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.error || "Failed to approve")
      return
    }
    toast.success("Staff approved and subjects assigned.")
    setApproveTarget(null)
    setApprovalSpecializationIds([])
    setSelectedSubjectIds([])
    reload()
  }

  async function reject() {
    if (!rejectTarget) return
    setBusy(true)
    const res = await apiFetch("/api/staff/reject", {
      method: "POST",
      body: JSON.stringify({ staffId: rejectTarget.staffId }),
    })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.error || "Failed to reject")
      return
    }
    toast.success("Staff registration rejected.")
    setRejectTarget(null)
    reload()
  }

  function StaffTable({ rows, showActions }: { rows: Staff[]; showActions?: boolean }) {
    if (loading) {
      return <p className="py-10 text-center text-sm text-muted-foreground">Loading staff…</p>
    }
    if (rows.length === 0) {
      return (
        <EmptyState
          icon={Users}
          title={showActions ? "No pending requests" : "No staff found"}
          description={
            showActions
              ? "New staff registrations will appear here for approval."
              : "Registered staff members will be listed here."
          }
        />
      )
    }
    return (
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Employee ID</TableHead>
              <TableHead className="hidden md:table-cell">Specialization</TableHead>
              <TableHead className="hidden lg:table-cell">Registered</TableHead>
              <TableHead>Status</TableHead>
              {showActions && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((s) => (
              <TableRow key={s.staffId}>
                <TableCell>
                  <div className="font-medium">{s.fullName}</div>
                  <div className="text-xs text-muted-foreground">{s.email}</div>
                </TableCell>
                <TableCell className="text-sm">{s.employeeId}</TableCell>
                <TableCell className="hidden text-sm md:table-cell">
                  <div>{s.specialization}</div>
                  <div className="text-xs text-muted-foreground">{s.qualification}</div>
                </TableCell>
                <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                  {s.registrationDate?.slice(0, 10)}
                </TableCell>
                <TableCell>
                  <StaffStatusBadge status={s.status} />
                </TableCell>
                {showActions && (
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" onClick={() => setApproveTarget(s)}>
                        <Check aria-hidden="true" />
                        Approve
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => setRejectTarget(s)}>
                        <X aria-hidden="true" />
                        Reject
                      </Button>
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    )
  }

  return (
    <div>
      <PageHeader title="Staff" description="Approve registrations, assign subjects, and manage teaching staff." />

      <div className="mb-4 relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Search staff…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <Tabs defaultValue="pending">
        <TabsList>
          <TabsTrigger value="pending">Pending ({pending.length})</TabsTrigger>
          <TabsTrigger value="all">All staff ({filtered.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="pending" className="mt-4">
          <Card>
            <CardContent className="p-0 sm:p-0">
              <div className="p-4">
                <StaffTable rows={pending} showActions />
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="all" className="mt-4">
          <Card>
            <CardContent>
              <div className="py-1">
                <StaffTable rows={filtered} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Approve + assign subject */}
      <Dialog open={!!approveTarget} onOpenChange={(o) => !o && setApproveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve staff & assign subject</DialogTitle>
            <DialogDescription>
              Approving {approveTarget?.fullName} requires assigning an initial subject.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Specializations allotment (select multiple)</Label>
              <div className="max-h-40 overflow-y-auto rounded-md border border-border p-2">
                {(configData?.departments ?? []).filter((d: { active: string }) => d.active !== "false").map((d: { listId: string; name: string }) => (
                  <label key={d.listId} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
                    <input type="checkbox" checked={approvalSpecializationIds.includes(d.listId)} onChange={(e) => {
                      const next = e.target.checked ? [...approvalSpecializationIds, d.listId] : approvalSpecializationIds.filter((id) => id !== d.listId)
                      setApprovalSpecializationIds(next)
                      setSelectedSubjectIds((ids) => ids.filter((id) => subjects.some((s) => s.subjectId === id && next.includes(s.departmentId))))
                    }} />
                    <span>{d.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Subjects (select multiple)</Label>
              <div className="max-h-48 overflow-y-auto rounded-md border border-border p-2">
                {approvalSubjects.length === 0 ? <p className="text-sm text-muted-foreground">Select one or more specializations (including Common) to see their subjects.</p> : approvalSubjects.map((s) => (
                  <label key={s.subjectId} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
                    <input type="checkbox" checked={selectedSubjectIds.includes(s.subjectId)} onChange={(e) => setSelectedSubjectIds((ids) => e.target.checked ? [...ids, s.subjectId] : ids.filter((id) => id !== s.subjectId))} />
                    <span>{s.subjectName} ({s.subjectCode}) · Sem {s.semester} · {s.specializationName}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={approve} disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              Approve & assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject */}
      <Dialog open={!!rejectTarget} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject registration</DialogTitle>
            <DialogDescription>
              {rejectTarget?.fullName} will be marked as rejected and cannot sign in.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={reject} disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
