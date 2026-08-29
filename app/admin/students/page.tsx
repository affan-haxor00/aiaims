"use client"

import { useMemo, useRef, useState } from "react"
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
import type { Student } from "@/lib/types"
import { GraduationCap, Search, Plus, Pencil, Trash2, Loader2, FileSpreadsheet, Upload } from "lucide-react"
import { SEMESTERS, normalizeSemester } from "@/lib/semesters"

type Draft = Omit<Student, "studentId">

const ACADEMIC_YEARS = ["2026-27", "2028-29", "2029-30"]

const empty: Draft = {
  rollNumber: "",
  enrollmentNumber: "",
  studentName: "",
  email: "",
  course: "",
  semester: "",
  division: "",
  academicYear: "",
  departmentId: "DEPT-1",
  departmentName: "Finance",
}

const fields: { key: keyof Draft; label: string; required?: boolean; type?: string }[] = [
  { key: "studentName", label: "Student Name", required: true },
  { key: "rollNumber", label: "Roll Number", required: true },
  { key: "enrollmentNumber", label: "Enrollment Number", required: true },
  { key: "email", label: "Email", type: "email" },
  { key: "course", label: "Specialization", required: true },
  { key: "semester", label: "Semester", required: true },
  { key: "division", label: "Division", required: true },
  { key: "academicYear", label: "Academic Year", required: true },
]

export default function AdminStudentsPage() {
  const { data, loading, reload } = useApi<{ students: Student[] }>("/api/students")
  const { data: configData } = useApi<{ departments: { listId: string; name: string }[] }>("/api/config")
  const departments = configData?.departments ?? []
  const [query, setQuery] = useState("")
  const [departmentFilter, setDepartmentFilter] = useState("all")
  const [semesterFilter, setSemesterFilter] = useState("all")
  const [yearFilter, setYearFilter] = useState("all")
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Student | null>(null)
  const [draft, setDraft] = useState<Draft>(empty)
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null)
  const [busy, setBusy] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importRows, setImportRows] = useState<Draft[]>([])
  const [importErrors, setImportErrors] = useState<{ row: number; message: string }[]>([])
  const [importFile, setImportFile] = useState("")
  const [importDepartmentId, setImportDepartmentId] = useState("")
  const [importYear, setImportYear] = useState("")
  const [importSemester, setImportSemester] = useState("")
  const fileInputRef = useRef<HTMLInputElement>(null)

  const students = data?.students ?? []
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return students.filter((s) => {
      // "Common" spans every specialization, so it matches all students.
      const matchesDepartment =
        departmentFilter === "all" || departmentFilter === "COMMON" || s.departmentId === departmentFilter
      const matchesYear = yearFilter === "all" || s.academicYear === yearFilter
      const matchesSemester = semesterFilter === "all" || normalizeSemester(s.semester) === semesterFilter
      if (!q) return matchesDepartment && matchesYear && matchesSemester
      return matchesDepartment && matchesYear && matchesSemester && [s.studentName, s.rollNumber, s.enrollmentNumber, s.course, s.division, s.departmentName].some((v) =>
        String(v ?? "").toLowerCase().includes(q),
      )
    })
  }, [students, query, departmentFilter, semesterFilter, yearFilter])

  function openAdd() {
    setEditing(null)
    setDraft(empty)
    setFormOpen(true)
  }

  function openEdit(s: Student) {
    setEditing(s)
    const { studentId, ...rest } = s
    setDraft(rest)
    setFormOpen(true)
  }

  async function save() {
    setBusy(true)
    const res = editing
      ? await apiFetch("/api/students", {
          method: "PATCH",
          body: JSON.stringify({ studentId: editing.studentId, ...draft }),
        })
      : await apiFetch("/api/students", { method: "POST", body: JSON.stringify(draft) })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.error || "Failed to save student")
      return
    }
    toast.success(editing ? "Student updated." : "Student added.")
    setFormOpen(false)
    reload()
  }

  function resetImport() {
    setImportOpen(false)
    setImportRows([])
    setImportErrors([])
    setImportFile("")
    setImportDepartmentId("")
    setImportYear("")
    setImportSemester("")
  }

  async function previewImport(file: File) {
    setBusy(true)
    setImportFile(file.name)
    setImportDepartmentId("")
    const body = new FormData()
    body.append("file", file)
    const res = await fetch("/api/imports/students", { method: "POST", body })
    const json = await res.json()
    setBusy(false)
    if (!res.ok || !json.ok) {
      toast.error(json.error || "Could not read Excel file")
      return
    }
    const preview = json.data || json
    setImportRows(preview.valid || [])
    setImportErrors(preview.errors || [])
    setImportOpen(true)
  }

  async function commitImport() {
    const department = departments.find((item) => item.listId === importDepartmentId)
    if (!importYear) {
      toast.error("Select an academic year before importing.")
      return
    }
    if (!importSemester) {
      toast.error("Select a semester before importing.")
      return
    }
    if (!department) {
      toast.error("Select a specialization before importing.")
      return
    }
    if (importRows.length === 0) return
    setBusy(true)
    const rows = importRows.map((row) => ({
      ...row,
      departmentId: department.listId,
      departmentName: department.name,
      academicYear: importYear,
      semester: importSemester,
    }))
    const res = await apiFetch("/api/imports/students", {
      method: "POST",
      body: JSON.stringify({ rows, departmentId: department.listId, departmentName: department.name, academicYear: importYear, semester: importSemester }),
    })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.error || "Import failed")
      return
    }
    const result = (res.data || res) as { imported?: number }
    toast.success(`${result.imported || importRows.length} student(s) imported.`)
    resetImport()
    reload()
  }

  async function remove() {
    if (!deleteTarget) return
    setBusy(true)
    const res = await apiFetch(`/api/students?studentId=${encodeURIComponent(deleteTarget.studentId)}`, {
      method: "DELETE",
    })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.error || "Failed to delete student")
      return
    }
    toast.success("Student deleted.")
    setDeleteTarget(null)
    reload()
  }

  return (
    <div>
      <PageHeader title="Students" description="Manage the student roster — the source of truth for all cohorts.">
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void previewImport(file)
            e.currentTarget.value = ""
          }}
        />
        <Button variant="outline" onClick={() => fileInputRef.current?.click()} disabled={busy}>
          <FileSpreadsheet aria-hidden="true" />
          Import Excel
        </Button>
        <Button onClick={openAdd}>
          <Plus aria-hidden="true" />
          Add student
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-64 flex-1 max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Search students…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        </div>
        <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={semesterFilter} onChange={(e) => setSemesterFilter(e.target.value)}>
          <option value="all">All semesters</option>
          {SEMESTERS.map((semester) => <option key={semester} value={semester}>{semester}</option>)}
        </select>
        <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>
          <option value="all">All academic years</option>
          {ACADEMIC_YEARS.map((year) => <option key={year} value={year}>{year}</option>)}
        </select>
        <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)}>
          <option value="all">All specialization lists</option>
          {departments.map((department) => <option key={department.listId} value={department.listId}>{department.name}</option>)}
        </select>
      </div>

      <Card>
        <CardContent>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading students…</p>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={GraduationCap}
              title="No students yet"
              description="Add students manually or import them from an Excel file."
            >
              <Button variant="outline" onClick={openAdd}>
                <Plus aria-hidden="true" />
                Add student
              </Button>
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Roll</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead className="hidden md:table-cell">Enrollment</TableHead>
                    <TableHead className="hidden lg:table-cell">Specialization</TableHead>
                    <TableHead className="hidden sm:table-cell">Semester</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((s) => (
                    <TableRow key={s.studentId}>
                      <TableCell className="font-medium">{s.rollNumber}</TableCell>
                      <TableCell>
                        <div className="font-medium">{s.studentName}</div>
                        <div className="text-xs text-muted-foreground">{s.email || "—"}</div>
                      </TableCell>
                      <TableCell className="hidden text-sm md:table-cell">{s.enrollmentNumber}</TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">
                        <div>{s.course}</div>
                        <div className="text-xs text-muted-foreground">{s.academicYear}</div>
                      </TableCell>
                      <TableCell className="hidden text-sm sm:table-cell">
                        {s.semester}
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

      <Dialog open={importOpen} onOpenChange={(open) => { if (!open) resetImport() }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Import students from Excel</DialogTitle>
            <DialogDescription>
              {importFile} — {importRows.length} valid row(s) ready to import.
            </DialogDescription>
          </DialogHeader>
                      <div className="grid gap-1.5">
            <Label htmlFor="importYear">Academic Year <span className="text-destructive">*</span></Label>
            <select id="importYear" className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={importYear} onChange={(e) => setImportYear(e.target.value)} disabled={busy}>
              <option value="">Select year</option>{ACADEMIC_YEARS.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
            <Label htmlFor="importSemester">Semester <span className="text-destructive">*</span></Label>
            <select id="importSemester" className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={importSemester} onChange={(e) => setImportSemester(e.target.value)} disabled={busy}>
              <option value="">Select semester</option>{SEMESTERS.map((semester) => <option key={semester} value={semester}>{semester}</option>)}
            </select>
            <Label htmlFor="importDepartment">Department / Student List <span className="text-destructive">*</span></Label>
            <select
              id="importDepartment"
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              value={importDepartmentId}
              onChange={(e) => setImportDepartmentId(e.target.value)}
              disabled={busy}
            >
              <option value="">Select department</option>
              {departments.map((department) => (
                <option key={department.listId} value={department.listId}>{department.name}</option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">All valid rows from this file will be added to the selected department.</p>
          </div>
          {importErrors.length > 0 && (
            <div className="max-h-40 overflow-y-auto rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <p className="mb-2 font-medium text-destructive">{importErrors.length} row(s) skipped</p>
              {importErrors.map((error) => (
                <p key={`${error.row}-${error.message}`} className="text-muted-foreground">
                  Row {error.row}: {error.message}
                </p>
              ))}
            </div>
          )}
          {importRows.length === 0 && importErrors.length === 0 && (
            <p className="text-sm text-muted-foreground">No valid rows found.</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={resetImport} disabled={busy}>Cancel</Button>
            <Button onClick={commitImport} disabled={busy || importRows.length === 0 || !importDepartmentId || !importYear || !importSemester}>
              {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
              Import {importRows.length} student(s)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit student" : "Add student"}</DialogTitle>
            <DialogDescription>
              {editing ? "Update the student record." : "Create a new student record."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <div key={f.key} className="grid gap-1.5">
                <Label htmlFor={f.key}>
                  {f.label}
                  {f.required && <span className="text-destructive"> *</span>}
                </Label>
                {f.key === "semester" ? <select id={f.key} className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={normalizeSemester(draft[f.key])} onChange={(e) => setDraft((d) => ({ ...d, semester: e.target.value }))}>{SEMESTERS.map((semester) => <option key={semester} value={semester}>{semester}</option>)}</select> : <Input
                  id={f.key}
                  type={f.type || "text"}
                  value={draft[f.key]}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                />}
              </div>
            ))}
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="departmentId">Department / Student List</Label>
              <select
                id="departmentId"
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={draft.departmentId}
                onChange={(e) => {
                  const selected = departments.find((item) => item.listId === e.target.value)
                  setDraft((d) => ({ ...d, departmentId: e.target.value, departmentName: selected?.name || "" }))
                }}
              >
                {departments.map((department) => <option key={department.listId} value={department.listId}>{department.name}</option>)}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              {editing ? "Save changes" : "Add student"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete student</DialogTitle>
            <DialogDescription>
              Delete {deleteTarget?.studentName} ({deleteTarget?.enrollmentNumber})? This cannot be undone.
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
