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
import { useApi } from "@/lib/use-api"
import { apiFetch } from "@/lib/client"
import type { Subject } from "@/lib/types"
import type { ErpConfig } from "@/lib/erp-config"
import { BookOpen, Search, Plus, Pencil, Trash2, Loader2 } from "lucide-react"
import { SEMESTERS, normalizeSemester } from "@/lib/semesters"

type Draft = Omit<Subject, "subjectId">

const empty: Draft = {
  subjectName: "",
  subjectCode: "",
  course: "MMS",
  semester: "1",
  division: "Both",
  academicYear: "",
  departmentId: "",
  departmentName: "",
  maximumMarks: "100",
  passingMarks: "35",
  internalAssessmentMaximum: "20",
  endSemesterMaximum: "30",
}

const academicYears = ["2026-27", "2028-29", "2029-30"]

const fields: { key: keyof Draft; label: string; type?: string }[] = [
  { key: "subjectName", label: "Subject Name" },
  { key: "subjectCode", label: "Subject Code" },
]

export default function AdminSubjectsPage() {
  const { data, loading, reload } = useApi<{ subjects: Subject[] }>("/api/subjects")
  const { data: configData } = useApi<ErpConfig>("/api/config")
  const [query, setQuery] = useState("")
  const [departmentFilter, setSpecializationFilter] = useState("")
  const [semesterFilter, setSemesterFilter] = useState("")
  const [yearFilter, setYearFilter] = useState("")
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Subject | null>(null)
  const [draft, setDraft] = useState<Draft>(empty)
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null)
  const [busy, setBusy] = useState(false)

  const subjects = data?.subjects ?? []
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return subjects.filter((s) =>
      (!departmentFilter || s.departmentId === departmentFilter) &&
      (!semesterFilter || normalizeSemester(s.semester) === semesterFilter) &&
      (!yearFilter || s.academicYear === yearFilter) &&
      [s.subjectName, s.subjectCode, s.course, s.division, s.departmentName].some((v) => v.toLowerCase().includes(q)),
    )
  }, [subjects, query, departmentFilter, semesterFilter, yearFilter])

  function openAdd() {
    setEditing(null)
    setDraft(empty)
    setFormOpen(true)
  }

  function openEdit(s: Subject) {
    setEditing(s)
    const { subjectId, ...rest } = s
    setDraft(rest)
    setFormOpen(true)
  }

  async function save() {
    setBusy(true)
    const res = editing
      ? await apiFetch("/api/subjects", {
          method: "PATCH",
          body: JSON.stringify({ subjectId: editing.subjectId, ...draft }),
        })
      : await apiFetch("/api/subjects", { method: "POST", body: JSON.stringify(draft) })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.error || "Failed to save subject")
      return
    }
    toast.success(editing ? "Subject updated." : "Subject created.")
    setFormOpen(false)
    reload()
  }

  async function remove() {
    if (!deleteTarget) return
    setBusy(true)
    const res = await apiFetch(`/api/subjects?subjectId=${encodeURIComponent(deleteTarget.subjectId)}`, {
      method: "DELETE",
    })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.error || "Failed to delete subject")
      return
    }
    toast.success("Subject deleted.")
    setDeleteTarget(null)
    reload()
  }

  return (
    <div>
      <PageHeader title="Subjects" description="Define subjects and their marking scheme per course, semester and division.">
        <Button onClick={openAdd}>
          <Plus aria-hidden="true" />
          Add subject
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search subjects…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={departmentFilter} onChange={(e) => setSpecializationFilter(e.target.value)}>
          <option value="">All specializations</option>
          {(configData?.departments ?? []).filter((d: { active: string }) => d.active !== "false").map((d: { listId: string; name: string }) => <option key={d.listId} value={d.listId}>{d.name}</option>)}
        </select>
        <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={semesterFilter} onChange={(e) => setSemesterFilter(e.target.value)}>
          <option value="">All semesters</option>
                {SEMESTERS.map((semester) => <option key={semester} value={semester}>{semester}</option>)}
        </select>
        <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>
          <option value="">All academic years</option>
          {academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
        </select>
      </div>

      <Card>
        <CardContent>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading subjects…</p>
          ) : filtered.length === 0 ? (
            <EmptyState icon={BookOpen} title="No subjects yet" description="Create a subject to start assigning it to staff.">
              <Button variant="outline" onClick={openAdd}>
                <Plus aria-hidden="true" />
                Add subject
              </Button>
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>Specialization</TableHead>
                    <TableHead className="hidden md:table-cell">Course</TableHead>
                    <TableHead className="hidden sm:table-cell">Semester</TableHead>
                    <TableHead className="hidden lg:table-cell">Assessment Scheme</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((s) => (
                    <TableRow key={s.subjectId}>
                      <TableCell className="font-medium">{s.subjectCode}</TableCell>
                      <TableCell>{s.subjectName}</TableCell>
                      <TableCell className="text-sm">{s.departmentName || "Common"}</TableCell>
                      <TableCell className="hidden text-sm md:table-cell">
                        <div>{s.course}</div>
                        <div className="text-xs text-muted-foreground">{s.academicYear}</div>
                      </TableCell>
                      <TableCell className="hidden text-sm sm:table-cell">
                        {s.semester} · {s.division}
                      </TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">
                        <div>Internal: {s.internalAssessmentMaximum || "20"}</div>
                        <div className="text-xs text-muted-foreground">End Semester: {s.endSemesterMaximum || "30"}</div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button size="icon-sm" variant="ghost" onClick={() => openEdit(s)} aria-label="Edit">
                            <Pencil aria-hidden="true" />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => setDeleteTarget(s)}
                            aria-label="Delete"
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
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit subject" : "Add subject"}</DialogTitle>
            <DialogDescription>
              {editing ? "Update this subject." : "Create a new subject."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="departmentId">Specialization</Label>
              <select id="departmentId" className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={draft.departmentId} onChange={(e) => { const d = (configData?.departments ?? []).find((item: { listId: string; name: string }) => item.listId === e.target.value); setDraft((v) => ({ ...v, departmentId: e.target.value, departmentName: d?.name ?? "" })) }}>
                <option value="">Select specialization</option>
                {(configData?.departments ?? []).filter((d: { active: string }) => d.active !== "false").map((d: { listId: string; name: string }) => <option key={d.listId} value={d.listId}>{d.name}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="semester">Semester</Label>
              <select id="semester" className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={draft.semester} onChange={(e) => setDraft((v) => ({ ...v, semester: e.target.value }))}>
          {SEMESTERS.map((semester) => <option key={semester} value={semester}>{semester}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="division">Division</Label>
              <select id="division" className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={draft.division} onChange={(e) => setDraft((d) => ({ ...d, division: e.target.value }))}>
                {["Both", "A", "B"].map((division) => <option key={division} value={division}>{division}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="course">Course</Label>
              <select id="course" className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={draft.course} onChange={(e) => setDraft((d) => ({ ...d, course: e.target.value }))}>
                <option value="" disabled>Select course</option>
                <option value="MMS">MMS</option>
              </select>
            </div>
            {fields.map((f) => (
              <div key={f.key} className="grid gap-1.5">
                <Label htmlFor={f.key}>{f.label}</Label>
                <Input
                  id={f.key}
                  type={f.type || "text"}
                  value={typeof draft[f.key] === "string" ? (draft[f.key] as string) : ""}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                />
              </div>
            ))}
            <div className="grid gap-1.5">
              <Label htmlFor="academicYear">Academic Year</Label>
              <select id="academicYear" className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={draft.academicYear} onChange={(e) => setDraft((d) => ({ ...d, academicYear: e.target.value }))}>
                <option value="">Select academic year</option>
                {academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="internalAssessmentMaximum">Internal Assessment</Label>
              <select id="internalAssessmentMaximum" className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={draft.internalAssessmentMaximum} onChange={(e) => setDraft((d) => ({ ...d, internalAssessmentMaximum: e.target.value }))}>
                {["20", "40"].map((marks) => <option key={marks} value={marks}>{marks} Marks</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="endSemesterMaximum">End Semester Examination</Label>
              <select id="endSemesterMaximum" className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={draft.endSemesterMaximum} onChange={(e) => setDraft((d) => ({ ...d, endSemesterMaximum: e.target.value }))}>
                {["30", "60"].map((marks) => <option key={marks} value={marks}>{marks} Marks</option>)}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              {editing ? "Save changes" : "Add subject"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete subject</DialogTitle>
            <DialogDescription>
              Delete {deleteTarget?.subjectName} ({deleteTarget?.subjectCode})? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={remove} disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
