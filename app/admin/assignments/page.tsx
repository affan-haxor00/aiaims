"use client"

import { useMemo, useState } from "react"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/empty-state"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu"
import { useApi } from "@/lib/use-api"
import { apiFetch } from "@/lib/client"
import { cn } from "@/lib/utils"
import type { Assignment, Staff, Subject } from "@/lib/types"
import { ClipboardList, Search, Plus, Pencil, Trash2, Loader2, ChevronsUpDown } from "lucide-react"

/** Compact multi-select rendered as a dropdown of checkbox items. */
function MultiSelectDropdown({
  placeholder,
  emptyText,
  options,
  selected,
  onToggle,
  disabled,
}: {
  placeholder: string
  emptyText: string
  options: { value: string; label: string }[]
  selected: string[]
  onToggle: (value: string, checked: boolean) => void
  disabled?: boolean
}) {
  const selectedLabels = options.filter((o) => selected.includes(o.value)).map((o) => o.label)
  const summary =
    selectedLabels.length === 0
      ? placeholder
      : selectedLabels.length === 1
        ? selectedLabels[0]
        : `${selectedLabels.length} selected`
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className={cn("min-w-0 flex-1 truncate text-left", selectedLabels.length === 0 && "text-muted-foreground")}>
          {summary}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-64 w-(--anchor-width) overflow-y-auto">
        {options.length === 0 ? (
          <div className="px-2 py-1.5 text-sm text-muted-foreground">{emptyText}</div>
        ) : (
          options.map((o) => (
            <DropdownMenuCheckboxItem
              key={o.value}
              checked={selected.includes(o.value)}
              onCheckedChange={(checked) => onToggle(o.value, checked)}
              closeOnClick={false}
            >
              {o.label}
            </DropdownMenuCheckboxItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** One grouped entry per staff member, aggregating all of their subject assignments. */
interface StaffAssignmentGroup {
  staffId: string
  staffName: string
  items: Assignment[]
  departmentId: string
  assignedDate?: string
  assignedBy?: string
}

export default function AdminAssignmentsPage() {
  const { data, loading, reload } = useApi<{ assignments: Assignment[] }>("/api/assignments")
  const staffApi = useApi<{ staff: Staff[] }>("/api/staff")
  const subjectsApi = useApi<{ subjects: Subject[] }>("/api/subjects")
  const configApi = useApi<{ departments: { listId: string; name: string; active?: string }[] }>("/api/config")

  const [query, setQuery] = useState("")
  const [formOpen, setFormOpen] = useState(false)
  const [isEdit, setIsEdit] = useState(false)
  const [staffId, setStaffId] = useState("")
  const [specFilterIds, setSpecFilterIds] = useState<string[]>([])
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([])
  const [deleteTarget, setDeleteTarget] = useState<StaffAssignmentGroup | null>(null)
  const [busy, setBusy] = useState(false)

  const allSubjects = subjectsApi.data?.subjects ?? []
  const assignments = data?.assignments ?? []
  const approvedStaff = (staffApi.data?.staff ?? []).filter((s) => s.role === "Staff" && s.status === "Approved")
  const dialogSubjects = allSubjects.filter((subject) => specFilterIds.includes(subject.departmentId))

  // Group every assignment by staff so each staff member is a single entry, even
  // when they teach subjects across two or more specializations.
  const groups = useMemo<StaffAssignmentGroup[]>(() => {
    const map = new Map<string, StaffAssignmentGroup>()
    for (const a of assignments) {
      const existing = map.get(a.staffId)
      if (existing) {
        existing.items.push(a)
      } else {
        map.set(a.staffId, {
          staffId: a.staffId,
          staffName: a.staffName,
          items: [a],
          departmentId: a.departmentId || "DEPT-1",
          assignedDate: a.assignedDate,
          assignedBy: a.assignedBy,
        })
      }
    }
    return Array.from(map.values())
  }, [assignments])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return groups
    return groups.filter((g) =>
      [g.staffName, ...g.items.flatMap((i) => [i.subjectName, i.subjectCode, i.course])].some((v) =>
        String(v ?? "").toLowerCase().includes(q),
      ),
    )
  }, [groups, query])

  function openCreate() {
    setIsEdit(false)
    setStaffId("")
    setSpecFilterIds([])
    setSelectedSubjectIds([])
    setFormOpen(true)
  }

  // Prefill exactly like the staff-approval dialog: the specializations the staff
  // teaches (derived from their assigned subjects) and every assigned subject.
  function openEdit(group: StaffAssignmentGroup) {
    setIsEdit(true)
    setStaffId(group.staffId)
    const specIds = Array.from(
      new Set(
        group.items.map((i) => {
          const subject = allSubjects.find((s) => s.subjectId === i.subjectId)
          return subject?.departmentId || i.departmentId || ""
        }),
      ),
    ).filter(Boolean)
    setSpecFilterIds(specIds)
    setSelectedSubjectIds(Array.from(new Set(group.items.map((i) => i.subjectId))))
    setFormOpen(true)
  }

  async function save() {
    if (!staffId) {
      toast.error("Select a staff member.")
      return
    }
    if (selectedSubjectIds.length === 0) {
      toast.error("Select at least one subject.")
      return
    }
    setBusy(true)
    const res = await apiFetch("/api/assignments", {
      method: isEdit ? "PUT" : "POST",
      body: JSON.stringify({ staffId, subjectIds: selectedSubjectIds }),
    })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.error || (isEdit ? "Failed to update assignment" : "Failed to create assignment"))
      return
    }
    toast.success(isEdit ? "Assignment updated." : "Assignment created.")
    setFormOpen(false)
    setIsEdit(false)
    setStaffId("")
    setSpecFilterIds([])
    setSelectedSubjectIds([])
    reload()
  }

  async function remove() {
    if (!deleteTarget) return
    setBusy(true)
    const res = await apiFetch(`/api/assignments?staffId=${encodeURIComponent(deleteTarget.staffId)}`, {
      method: "DELETE",
    })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.error || "Failed to remove assignment")
      return
    }
    toast.success("Assignment removed.")
    setDeleteTarget(null)
    reload()
  }

  return (
    <div>
      <PageHeader title="Assignments" description="Assign subjects to approved staff. Staff only see students in the assigned cohort.">
        <Button onClick={openCreate}>
          <Plus aria-hidden="true" />
          New assignment
        </Button>
      </PageHeader>

      <div className="mb-4 relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Search assignments…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <Card>
        <CardContent>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading assignments…</p>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No assignments yet"
              description="Assign a subject to an approved staff member to get started."
            >
              <Button variant="outline" onClick={openCreate}>
                <Plus aria-hidden="true" />
                New assignment
              </Button>
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Staff</TableHead>
                    <TableHead>Subjects</TableHead>
                    <TableHead className="hidden md:table-cell">Cohort</TableHead>
                    <TableHead className="hidden lg:table-cell">Assigned</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((g) => (
                    <TableRow key={g.staffId}>
                      <TableCell className="font-medium align-top">{g.staffName}</TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-col gap-1.5">
                          {Array.from(new Map(g.items.map((a) => [a.subjectId, a])).values()).map((a) => (
                            <div key={a.subjectId}>
                              <div>{a.subjectName}</div>
                              <div className="text-xs text-muted-foreground">
                                {a.subjectCode} · Sem {a.semester}
                              </div>
                            </div>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-sm align-top md:table-cell">
                        {Array.from(new Set(g.items.map((i) => i.departmentName || i.course))).join(", ")}
                      </TableCell>
                      <TableCell className="hidden text-sm text-muted-foreground align-top lg:table-cell">
                        {g.assignedDate?.slice(0, 10)}
                        <div className="text-xs">by {g.assignedBy}</div>
                      </TableCell>
                      <TableCell className="text-right align-top">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => openEdit(g)}
                            aria-label="Edit assignment"
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => setDeleteTarget(g)}
                            aria-label="Remove assignment"
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit assignment" : "New assignment"}</DialogTitle>
            <DialogDescription>
              {isEdit
                ? "Update the specializations and subjects assigned to this staff member."
                : "Assign subjects to an approved staff member."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Staff</Label>
              <Select
                items={approvedStaff.map((s) => ({ value: s.staffId, label: `${s.fullName} (${s.employeeId})` }))}
                value={staffId}
                onValueChange={(v) => setStaffId(String(v ?? ""))}
                disabled={isEdit}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select staff" />
                </SelectTrigger>
                <SelectContent>
                  {approvedStaff.length === 0 ? (
                    <SelectItem value="" disabled>
                      No approved staff
                    </SelectItem>
                  ) : (
                    approvedStaff.map((s) => (
                      <SelectItem key={s.staffId} value={s.staffId}>
                        {s.fullName} ({s.employeeId}) · {s.department}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Specializations (select multiple)</Label>
              <MultiSelectDropdown
                placeholder="Select specializations"
                emptyText="No specializations available."
                options={(configApi.data?.departments ?? [])
                  .filter((d) => d.active !== "false")
                  .map((d) => ({ value: d.listId, label: d.name }))}
                selected={specFilterIds}
                onToggle={(value, checked) => {
                  const next = checked ? [...specFilterIds, value] : specFilterIds.filter((id) => id !== value)
                  setSpecFilterIds(next)
                  setSelectedSubjectIds((ids) =>
                    ids.filter((id) => allSubjects.some((s) => s.subjectId === id && next.includes(s.departmentId))),
                  )
                }}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Subjects (select multiple)</Label>
              <MultiSelectDropdown
                placeholder="Select subjects"
                emptyText="Select one or more specializations (including Common) to see their subjects."
                options={dialogSubjects.map((s) => ({
                  value: s.subjectId,
                  label: `${s.subjectName} (${s.subjectCode}) · Sem ${s.semester} · ${s.specializationName || s.departmentName}`,
                }))}
                selected={selectedSubjectIds}
                onToggle={(value, checked) =>
                  setSelectedSubjectIds((ids) =>
                    checked ? [...ids, value] : ids.filter((id) => id !== value),
                  )
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              {isEdit ? "Save changes" : "Create assignment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove assignment</DialogTitle>
            <DialogDescription>
              Remove all {deleteTarget?.items.length} subject assignment(s) from {deleteTarget?.staffName}?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={remove} disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
