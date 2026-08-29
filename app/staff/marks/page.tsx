"use client"

import { useState } from "react"
import { useApi } from "@/lib/use-api"
import { apiFetch } from "@/lib/client"
import { toast } from "sonner"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SEMESTERS, normalizeSemester } from "@/lib/semesters"

type Component = { componentId: string; componentName: string; maximumMarks: string; subcomponents?: { componentId: string; componentName: string; maximumMarks: string }[] }
type Assessment = { componentId: string; componentName: string; maximumMarks: string; components?: Component[] }
type SavedComponent = { componentId?: string; marks: string }
type Row = { student: { studentId: string; studentName: string; rollNumber: string; enrollmentNumber: string }; mark: { marks: string; status: string; components?: SavedComponent[] } | null }
type Item = { assignment: { subjectId: string; subjectName: string; subjectCode: string; semester?: string }; assessments: Assessment[]; roster: Row[] }
type Response = { assignments: Item[] }

export default function StaffMarksPage() {
  const { data, loading, error, reload } = useApi<Response>("/api/staff/assignments")
  const [values, setValues] = useState<Record<string, string>>({})
  const [modal, setModal] = useState<{ item: Item; row: Row; assessment: Assessment } | null>(null)
  const [suppModal, setSuppModal] = useState<{ item: Item; row: Row; attempt: number } | null>(null)
  const [suppValue, setSuppValue] = useState("")
  const [nestedComponent, setNestedComponent] = useState<Component | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [selectedSubjectId, setSelectedSubjectId] = useState("")
  const [selectedSemester, setSelectedSemester] = useState("all")
  const [studentSearch, setStudentSearch] = useState("")
  const key = (item: Item, row: Row, id: string) => `${item.assignment.subjectId}:${row.student.studentId}:${id}`
  const componentsFor = (assessment: Assessment) => assessment.components?.length ? assessment.components : [{ componentId: assessment.componentId, componentName: assessment.componentName, maximumMarks: assessment.maximumMarks }]
  const entryComponents = (assessment: Assessment) => componentsFor(assessment).flatMap((component) => component.subcomponents?.length ? component.subcomponents : [component])
  const valueFor = (item: Item, row: Row, component: { componentId: string; componentName: string; maximumMarks: string }) => values[key(item, row, component.componentId)] ?? row.mark?.components?.find((saved) => saved.componentId === component.componentId)?.marks ?? ""
  const total = (item: Item, row: Row, assessment: Assessment) => entryComponents(assessment).reduce((sum, component) => sum + Number(valueFor(item, row, component) || 0), 0)

  // A value fails when it is below 50% of its own maximum. Passing % is 50%.
  const isFail = (marks: number, maximum: number) => maximum > 0 && marks < 0.5 * maximum
  const endAssessmentOf = (item: Item) => item.assessments.find((assessment) => assessment.componentId === "end-semester-examination")
  const endMaxOf = (item: Item) => Number(endAssessmentOf(item)?.maximumMarks || 0)
  const endEntryIds = (item: Item) => { const end = endAssessmentOf(item); return new Set(end ? entryComponents(end).map((component) => component.componentId) : []) }
  const savedEndTotal = (item: Item, row: Row) => { const ids = endEntryIds(item); return (row.mark?.components ?? []).filter((component) => component.componentId && ids.has(component.componentId)).reduce((sum, component) => sum + Number(component.marks || 0), 0) }
  const hasEndMarks = (item: Item, row: Row) => { const ids = endEntryIds(item); return (row.mark?.components ?? []).some((component) => component.componentId && ids.has(component.componentId)) }
  const suppAttempts = (row: Row) => (row.mark?.components ?? []).filter((component) => component.componentId && /^supplementary-\d+$/.test(component.componentId)).map((component) => ({ attempt: Number(component.componentId!.split("-")[1]), marks: component.marks })).sort((a, b) => a.attempt - b.attempt)
  const latestSupp = (row: Row) => { const list = suppAttempts(row); return list[list.length - 1] }
  const effectiveEnd = (item: Item, row: Row) => { const latest = latestSupp(row); return latest ? Number(latest.marks || 0) : savedEndTotal(item, row) }
  const endFailed = (item: Item, row: Row) => hasEndMarks(item, row) && isFail(savedEndTotal(item, row), endMaxOf(item))
  const canAddSupp = (item: Item, row: Row) => { if (!endFailed(item, row)) return false; const latest = latestSupp(row); return !latest || isFail(Number(latest.marks || 0), endMaxOf(item)) }
  const nextAttempt = (row: Row) => { const latest = latestSupp(row); return latest ? latest.attempt + 1 : 1 }

  function openSupp(item: Item, row: Row) {
    setSuppValue("")
    setSuppModal({ item, row, attempt: nextAttempt(row) })
  }

  async function submitSupp(action: "save" | "freeze") {
    if (!suppModal) return
    const { item, row, attempt } = suppModal
    if (suppValue === "") return toast.error("Enter the supplementary marks first.")
    setSaving(`supp-${action}`)
    const result = await apiFetch("/api/staff/marks/supplementary", { method: "POST", body: JSON.stringify({ action, subjectId: item.assignment.subjectId, studentId: row.student.studentId, attempt, marks: suppValue }) })
    setSaving(null)
    if (!result.ok) return toast.error(result.error || "Could not save supplementary marks")
    toast.success(action === "freeze" ? "Supplementary marks frozen" : "Supplementary marks saved")
    setSuppModal(null); setSuppValue(""); reload()
  }

  function openNestedComponent(component: Component) {
    setNestedComponent(component)
  }

  async function submit(item: Item, row: Row, action: "save" | "freeze", refreshAfter = true) {
    const componentValues = item.assessments.flatMap((assessment) => entryComponents(assessment).map((component) => ({ ...component, marks: valueFor(item, row, component) || "0" })))
    const marks = item.assessments.map((assessment) => String(total(item, row, assessment)))
    if (componentValues.some((component) => component.marks === "")) return toast.error("Complete all assessment components first.")
    const saveKey = key(item, row, action); setSaving(saveKey)
    const result = await apiFetch("/api/staff/marks", { method: "POST", body: JSON.stringify({ action, subjectId: item.assignment.subjectId, studentId: row.student.studentId, marks, totalMarks: String(marks.reduce((sum, mark) => sum + Number(mark), 0)), componentValues, assessments: item.assessments.map(({ components, ...assessment }) => assessment) }) })
    if (refreshAfter) setSaving(null)
    if (!result.ok) return toast.error(result.error || "Could not save marks")
    if (refreshAfter) {
      toast.success(action === "freeze" ? "Marks frozen" : "Marks saved")
      reload()
    }
  }

  async function submitAll(action: "save" | "freeze") {
    const items = visibleItems.flatMap((item) => item.roster.filter((row) => row.mark?.status !== "Frozen").map((row) => ({ item, row })))
    if (!items.length) return toast.info("There are no editable marks to update.")
    setSaving(`all-${action}`)
    await Promise.all(items.map(({ item, row }) => submit(item, row, action, false)))
    setSaving(null)
    toast.success(action === "freeze" ? "All marks frozen" : "All marks saved")
    reload()
  }

  // Only the subjects for the chosen semester are selectable, and exactly one
  // subject's table is shown at a time. If the current selection is not part of
  // the filtered list (e.g. after a semester change) we fall back to the first
  // available subject so a single table is always rendered.
  const semesterItems = (data?.assignments ?? [])
    .filter((item) => selectedSemester === "all" || normalizeSemester(item.assignment.semester) === selectedSemester)
    .slice()
    .sort((a, b) => {
      const semA = normalizeSemester(a.assignment.semester)
      const semB = normalizeSemester(b.assignment.semester)
      if (semA !== semB) return semA.localeCompare(semB, undefined, { numeric: true })
      return a.assignment.subjectName.localeCompare(b.assignment.subjectName)
    })
  const activeSubjectId = semesterItems.some((item) => item.assignment.subjectId === selectedSubjectId) ? selectedSubjectId : (semesterItems[0]?.assignment.subjectId ?? "")
  const activeItem = semesterItems.find((item) => item.assignment.subjectId === activeSubjectId) ?? null
  const visibleItems = activeItem ? [activeItem] : []

  return <div className="space-y-8">
    <div><p className="text-sm font-medium text-primary">Assessment entry</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Enter Marks</h1><p className="mt-2 text-muted-foreground">Select an assessment component to enter marks.</p></div>
    {error && <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {!loading && data?.assignments?.length ? <>
      <div className="grid gap-4 rounded-lg border bg-card p-4 md:grid-cols-2">
        <div>
          <label htmlFor="marks-semester" className="mb-2 block text-sm font-medium">Semester</label>
          <select id="marks-semester" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={selectedSemester} onChange={(event) => { setSelectedSemester(event.target.value); setSelectedSubjectId("") }}>
            <option value="all">All semesters</option>
            {SEMESTERS.map((semester) => <option key={semester} value={semester}>{semester}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="marks-subject" className="mb-2 block text-sm font-medium">Subject</label>
          <select id="marks-subject" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={activeSubjectId} onChange={(event) => setSelectedSubjectId(event.target.value)}>
            {semesterItems.length === 0 ? <option value="">No subjects</option> : semesterItems.map((item) => <option key={item.assignment.subjectId} value={item.assignment.subjectId}>{item.assignment.subjectName} ({item.assignment.subjectCode}){item.assignment.semester ? ` · ${normalizeSemester(item.assignment.semester)}` : ""}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="marks-student-search" className="mb-2 block text-sm font-medium">Search student</label>
          <Input id="marks-student-search" placeholder="Search by name or roll number" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 rounded-lg border bg-card p-4">
      <p className="mr-auto text-sm text-muted-foreground">Update all editable student records at once.</p>
      <Button variant="outline" disabled={saving !== null} onClick={() => submitAll("save")}>{saving === "all-save" ? "Saving…" : "Save All"}</Button>
      <Button disabled={saving !== null} onClick={() => submitAll("freeze")}>{saving === "all-freeze" ? "Freezing…" : "Freeze All"}</Button>
      </div>
    </> : null}
    {loading ? <p className="text-sm text-muted-foreground">Loading assigned subjects and students…</p> : <div className="space-y-6">{visibleItems.map((item) => <Card key={item.assignment.subjectId}><CardHeader><CardTitle>{item.assignment.subjectName}</CardTitle><p className="text-sm text-muted-foreground">{item.assignment.subjectCode}{item.assignment.semester ? ` · ${normalizeSemester(item.assignment.semester)}` : ""} · Assigned students</p></CardHeader><CardContent><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-muted-foreground"><th className="pb-3 pr-4">Roll No.</th><th className="pb-3 pr-4">Student</th><th className="pb-3 pr-4">Semester</th>{item.assessments.map((assessment) => <th key={assessment.componentId} className="pb-3 pr-4">{assessment.componentName}<span className="block text-xs">/{assessment.maximumMarks}</span></th>)}<th className="pb-3">Actions</th></tr></thead><tbody>{item.roster.filter((row) => { const query = studentSearch.trim().toLowerCase(); return !query || row.student.studentName.toLowerCase().includes(query) || row.student.rollNumber.toLowerCase().includes(query) }).map((row) => { const frozen = row.mark?.status === "Frozen"; return <tr key={row.student.studentId} className="border-b last:border-0"><td className="py-3 pr-4 font-medium tabular-nums">{row.student.rollNumber || "—"}</td><td className="py-3 pr-4 font-medium">{row.student.studentName}<span className="block text-xs font-normal text-muted-foreground">{row.student.enrollmentNumber}</span></td><td className="py-3 pr-4 text-muted-foreground">{item.assignment.semester ? normalizeSemester(item.assignment.semester) : "—"}</td>{item.assessments.map((assessment) => { const isEnd = assessment.componentId === "end-semester-examination"; const currentTotal = total(item, row, assessment); const showFail = !!row.mark && isFail(currentTotal, Number(assessment.maximumMarks)); return <td className="py-3 pr-4 align-top" key={assessment.componentId}><Button variant="outline" disabled={frozen} className={showFail ? "border-destructive text-destructive hover:text-destructive" : ""} onClick={() => setModal({ item, row, assessment })}>{currentTotal} / {assessment.maximumMarks}</Button>{isEnd && (suppAttempts(row).length > 0 || canAddSupp(item, row)) && <div className="mt-2 space-y-1">{suppAttempts(row).map((s) => <div key={s.attempt} className={`text-xs ${isFail(Number(s.marks || 0), endMaxOf(item)) ? "text-destructive" : "text-warning-foreground"}`}>Supp {s.attempt}: {s.marks}/{endMaxOf(item)}</div>)}{suppAttempts(row).length > 0 && <div className={`text-xs font-semibold ${isFail(effectiveEnd(item, row), endMaxOf(item)) ? "text-destructive" : "text-warning-foreground"}`}>Effective: {effectiveEnd(item, row)}/{endMaxOf(item)}</div>}{canAddSupp(item, row) && <Button size="sm" variant="outline" className="mt-1 h-7 border-warning text-warning-foreground hover:text-warning-foreground" onClick={() => openSupp(item, row)}>Add Supplementary {nextAttempt(row)}</Button>}</div>}</td> })}<td className="py-3"><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={frozen || saving === key(item, row, "save")} onClick={() => submit(item, row, "save")}>Save</Button><Button size="sm" disabled={frozen || saving === key(item, row, "freeze")} onClick={() => submit(item, row, "freeze")}>Freeze</Button></div></td></tr> })}</tbody></table></div></CardContent></Card>)}</div>}
    {suppModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"><div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl"><div className="flex items-start justify-between gap-4"><div><h2 className="text-lg font-semibold">Supplementary {suppModal.attempt}</h2><p className="text-sm text-muted-foreground">{suppModal.row.student.studentName} · End Semester re-exam · Max {endMaxOf(suppModal.item)} marks</p></div><Button variant="ghost" onClick={() => { setSuppModal(null); setSuppValue("") }}>Close</Button></div><div className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">Failed End Semester: {savedEndTotal(suppModal.item, suppModal.row)}/{endMaxOf(suppModal.item)} (below 50% pass mark). Enter the re-exam marks below.</div><div className="mt-4 grid gap-1.5"><label htmlFor="supp-mark" className="text-sm font-medium">Supplementary marks <span className="text-muted-foreground">({endMaxOf(suppModal.item)} max)</span></label><Input id="supp-mark" type="number" min="0" max={endMaxOf(suppModal.item)} value={suppValue} onChange={(event) => setSuppValue(event.target.value)} /></div><div className="mt-6 flex justify-end gap-2"><Button variant="outline" disabled={saving !== null} onClick={() => submitSupp("save")}>{saving === "supp-save" ? "Saving…" : "Save"}</Button><Button disabled={saving !== null} onClick={() => submitSupp("freeze")}>{saving === "supp-freeze" ? "Freezing…" : "Save & Freeze"}</Button></div></div></div>}
    {modal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"><div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-xl"><div className="flex items-start justify-between gap-4"><div><h2 className="text-lg font-semibold">{modal.assessment.componentName}</h2><p className="text-sm text-muted-foreground">{modal.row.student.studentName} · Maximum {modal.assessment.maximumMarks} marks</p></div><Button variant="ghost" onClick={() => setModal(null)}>Close</Button></div><div className="mt-5 space-y-3">{componentsFor(modal.assessment).map((component, index) => component.subcomponents?.length ? <div key={component.componentId} className="rounded-lg border bg-muted/30 p-3"><div className="flex items-center justify-between"><div><p className="font-medium">{index + 1}. {component.componentName}</p><p className="text-xs text-muted-foreground">{component.subcomponents.length} subcomponents · {component.maximumMarks} marks</p></div><Button size="sm" variant="outline" onClick={() => setNestedComponent(component)}>Open subcomponents</Button></div></div> : <div key={component.componentId} className="grid gap-1.5"><label htmlFor={`mark-${component.componentId}`} className="text-sm font-medium">{index + 1}. {component.componentName} <span className="text-muted-foreground">({component.maximumMarks} marks)</span></label><Input id={`mark-${component.componentId}`} type="number" min="0" max={component.maximumMarks} value={valueFor(modal.item, modal.row, component)} onChange={(event) => setValues((current) => ({ ...current, [key(modal.item!, modal.row!, component.componentId)]: event.target.value }))} /></div>)}</div><div className="mt-6 flex justify-end gap-2"><Button variant="outline" onClick={() => setModal(null)}>Cancel</Button><Button onClick={() => setModal(null)}>Submit</Button></div></div></div>}
    {nestedComponent && modal && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm"><div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl"><div className="flex items-start justify-between"><div><h2 className="text-lg font-semibold">{nestedComponent.componentName}</h2><p className="text-sm text-muted-foreground">Enter subcomponent marks</p></div><Button variant="ghost" onClick={() => setNestedComponent(null)}>Close</Button></div><div className="mt-5 space-y-4">{nestedComponent.subcomponents?.map((sub, index) => <div key={sub.componentId} className="grid gap-1.5"><label htmlFor={`mark-${sub.componentId}`} className="text-sm font-medium">{index + 1}. {sub.componentName} <span className="text-muted-foreground">({sub.maximumMarks} marks)</span></label><Input id={`mark-${sub.componentId}`} type="number" min="0" max={sub.maximumMarks} value={valueFor(modal.item, modal.row, sub)} onChange={(event) => setValues((current) => ({ ...current, [key(modal.item!, modal.row!, sub.componentId)]: event.target.value }))} /></div>)}</div><div className="mt-6 flex justify-end"><Button onClick={() => setNestedComponent(null)}>Done</Button></div></div></div>}
  </div>
}
