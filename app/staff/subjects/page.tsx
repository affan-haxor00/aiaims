"use client"

import { useState } from "react"
import { useApi } from "@/lib/use-api"
import { apiFetch } from "@/lib/client"
import { toast } from "sonner"
import { Plus, Pencil, Trash2, ChevronDown, ChevronRight } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

type Subcomponent = { subcomponentId: string; subcomponentName: string; maximumMarks: string; co: string }
type Component = { componentId: string; componentName: string; maximumMarks: string; subcomponents?: Subcomponent[] }
type AssessmentType = "internal" | "endSemester"
type Subject = { subjectId: string; subjectName: string; subjectCode: string; internalAssessmentMaximum?: string; endSemesterMaximum?: string; internalComponents?: Component[]; endSemesterComponents?: Component[] }
type Response = { subjects: Subject[] }
type Draft = { componentName: string; maximumMarks: string }
type SubDraft = { subcomponentName: string; maximumMarks: string; co: string }

export default function StaffSubjectsPage() {
  const { data, loading, error, reload } = useApi<Response>("/api/staff/subjects")
  const [drafts, setDrafts] = useState<Record<string, Component[]>>({})
  const [assessmentType, setAssessmentType] = useState<AssessmentType>("internal")
  const [activeSubject, setActiveSubject] = useState<Subject | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>({ componentName: "", maximumMarks: "" })
  const [subModal, setSubModal] = useState<{ subject: Subject; component: Component } | null>(null)
  const [subEditingId, setSubEditingId] = useState<string | null>(null)
  const [subDraft, setSubDraft] = useState<SubDraft>({ subcomponentName: "", maximumMarks: "", co: "CO1" })
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState<string | null>(null)

  const componentsFor = (subject: Subject) => drafts[`${subject.subjectId}:${assessmentType}`] ?? (assessmentType === "endSemester" ? subject.endSemesterComponents : subject.internalComponents) ?? []
  const updateComponents = (subject: Subject, next: Component[]) => setDrafts((items) => ({ ...items, [`${subject.subjectId}:${assessmentType}`]: next }))
  const assessmentLabel = assessmentType === "endSemester" ? "End Semester Examination" : "Internal Assessment"
  const assessmentMaximum = (subject: Subject) => Number(assessmentType === "endSemester" ? subject.endSemesterMaximum || 0 : subject.internalAssessmentMaximum || 20)

  function openAdd(subject: Subject) { setActiveSubject(subject); setEditingId(null); setDraft({ componentName: "", maximumMarks: "" }) }
  function openEdit(subject: Subject, component: Component) { setActiveSubject(subject); setEditingId(component.componentId); setDraft({ componentName: component.componentName, maximumMarks: component.maximumMarks }) }
  function upsertComponent() {
    if (!activeSubject) return
    const name = draft.componentName.trim(), maximumMarks = draft.maximumMarks.trim()
    if (!name || !/^[1-9][0-9]?$/.test(maximumMarks)) return toast.error("Enter a component name and valid maximum marks.")
    const current = componentsFor(activeSubject), limit = assessmentMaximum(activeSubject)
    const currentTotal = current.reduce((sum, item) => sum + (item.componentId === editingId ? 0 : Number(item.maximumMarks)), 0)
    if (currentTotal + Number(maximumMarks) > limit) return toast.error(`Component maximums cannot exceed the ${limit}-mark Internal Assessment.`)
    const next = editingId ? current.map((item) => item.componentId === editingId ? { ...item, componentName: name, maximumMarks } : item) : [...current, { componentId: `internal-${Date.now()}`, componentName: name, maximumMarks, subcomponents: [] }]
    updateComponents(activeSubject, next); setActiveSubject(null)
  }
  function openAddSub(subject: Subject, component: Component) { setSubModal({ subject, component }); setSubEditingId(null); setSubDraft({ subcomponentName: "", maximumMarks: "", co: "CO1" }) }
  function openEditSub(subject: Subject, component: Component, sub: Subcomponent) { setSubModal({ subject, component }); setSubEditingId(sub.subcomponentId); setSubDraft({ subcomponentName: sub.subcomponentName, maximumMarks: sub.maximumMarks, co: sub.co }) }
  function upsertSubcomponent() {
    if (!subModal) return
    const name = subDraft.subcomponentName.trim(), marks = subDraft.maximumMarks.trim(), component = subModal.component
    if (!name || !/^[1-9][0-9]?$/.test(marks)) return toast.error("Enter a subcomponent name and valid maximum marks.")
    const subs = component.subcomponents ?? [], total = subs.reduce((sum, item) => sum + (item.subcomponentId === subEditingId ? 0 : Number(item.maximumMarks)), 0)
    if (total + Number(marks) > Number(component.maximumMarks)) return toast.error(`Subcomponent maximums cannot exceed ${component.maximumMarks} marks.`)
    const nextSubs = subEditingId ? subs.map((item) => item.subcomponentId === subEditingId ? { ...item, subcomponentName: name, maximumMarks: marks, co: subDraft.co } : item) : [...subs, { subcomponentId: `sub-${Date.now()}`, subcomponentName: name, maximumMarks: marks, co: subDraft.co }]
    updateComponents(subModal.subject, componentsFor(subModal.subject).map((item) => item.componentId === component.componentId ? { ...item, subcomponents: nextSubs } : item)); setSubModal(null)
  }
  function removeSub(subject: Subject, component: Component, id: string) { updateComponents(subject, componentsFor(subject).map((item) => item.componentId === component.componentId ? { ...item, subcomponents: (item.subcomponents ?? []).filter((sub) => sub.subcomponentId !== id) } : item)) }
  async function save(subject: Subject) { setSaving(subject.subjectId); const result = await apiFetch("/api/staff/subjects", { method: "POST", body: JSON.stringify({ subjectId: subject.subjectId, assessmentType, components: componentsFor(subject) }) }); setSaving(null); if (!result.ok) return toast.error(result.error || "Could not save components"); toast.success("Assessment structure saved"); reload() }

  return <div className="space-y-8">
    <div><p className="text-sm font-medium text-primary">Staff workspace</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Subject</h1><p className="mt-2 text-muted-foreground">Configure assessment components and optional CO-mapped subcomponents.</p></div>
    <div className="flex flex-wrap gap-2 rounded-lg border bg-card p-2">
      {(["internal", "endSemester"] as AssessmentType[]).map((type) => <Button key={type} variant={assessmentType === type ? "default" : "ghost"} onClick={() => { setAssessmentType(type); setActiveSubject(null) }}>{type === "internal" ? "Internal Assessment" : "End Semester Examination"}</Button>)}
    </div>
    {error && <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {loading ? <p className="text-sm text-muted-foreground">Loading assigned subjects…</p> : <div className="grid gap-6">{data?.subjects.map((subject) => { const components = componentsFor(subject); return <Card key={subject.subjectId}><CardHeader className="flex flex-row items-start justify-between gap-4"><div><CardTitle>{subject.subjectName}</CardTitle><p className="mt-1 text-sm text-muted-foreground">{subject.subjectCode} · {assessmentLabel} ({assessmentMaximum(subject) || "Not configured"} marks)</p></div><span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{components.reduce((sum, item) => sum + Number(item.maximumMarks), 0)}/{assessmentMaximum(subject) || "—"} marks</span></CardHeader><CardContent className="space-y-4">{components.length ? <div className="grid gap-3">{components.map((component, index) => { const subs = component.subcomponents ?? []; const isExpanded = expanded[component.componentId]; return <div key={component.componentId} className="rounded-lg border bg-muted/10"><div className="flex items-center justify-between gap-3 px-4 py-3"><button className="flex min-w-0 items-center gap-3 text-left" onClick={() => setExpanded((items) => ({ ...items, [component.componentId]: !isExpanded }))}>{isExpanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-xs font-semibold text-primary">{index + 1}</span><span className="truncate font-medium">{component.componentName}</span></button><div className="flex items-center gap-2"><span className="text-sm text-muted-foreground">{component.maximumMarks} marks</span><Button variant="ghost" size="icon-sm" aria-label={`Edit ${component.componentName}`} onClick={() => openEdit(subject, component)}><Pencil /></Button><Button variant="ghost" size="icon-sm" aria-label={`Remove ${component.componentName}`} onClick={() => updateComponents(subject, components.filter((item) => item.componentId !== component.componentId))}><Trash2 /></Button></div></div>{isExpanded && <div className="border-t px-4 py-3"><div className="mb-3 flex items-center justify-between"><div><p className="text-sm font-medium">Subcomponents</p><p className="text-xs text-muted-foreground">Optional · up to 6 · total cannot exceed {component.maximumMarks} marks</p></div><Button size="sm" variant="outline" disabled={subs.length >= 6} onClick={() => openAddSub(subject, component)}><Plus /> Add subcomponent</Button></div>{subs.length ? <div className="grid gap-2">{subs.map((sub) => <div key={sub.subcomponentId} className="flex items-center justify-between rounded-md border bg-background px-3 py-2"><div><p className="text-sm font-medium">{sub.subcomponentName}</p><p className="text-xs text-muted-foreground">{sub.maximumMarks} marks · {sub.co}</p></div><div className="flex gap-1"><Button variant="ghost" size="icon-sm" aria-label={`Edit ${sub.subcomponentName}`} onClick={() => openEditSub(subject, component, sub)}><Pencil /></Button><Button variant="ghost" size="icon-sm" aria-label={`Remove ${sub.subcomponentName}`} onClick={() => removeSub(subject, component, sub.subcomponentId)}><Trash2 /></Button></div></div>)}</div> : <p className="rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">No subcomponents configured. Add them only when needed.</p>}</div>}</div> })}</div> : <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No Internal Assessment components configured yet.</div>}<div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><Button variant="outline" onClick={() => openAdd(subject)} disabled={components.length >= 6}><Plus /> Add component</Button><Button onClick={() => save(subject)} disabled={saving === subject.subjectId}>{saving === subject.subjectId ? "Saving…" : "Save structure"}</Button></div></CardContent></Card> })}</div>}
    <Dialog open={Boolean(activeSubject)} onOpenChange={(open) => !open && setActiveSubject(null)}><DialogContent><DialogHeader><DialogTitle>{editingId ? "Edit component" : "Add component"}</DialogTitle><DialogDescription>Define the component name and maximum marks.</DialogDescription></DialogHeader><div className="grid gap-4 py-2"><div className="grid gap-2"><Label htmlFor="component-name">Component name</Label><Input id="component-name" placeholder="e.g. Quiz" value={draft.componentName} onChange={(event) => setDraft((value) => ({ ...value, componentName: event.target.value }))} /></div><div className="grid gap-2"><Label htmlFor="component-marks">Maximum marks</Label><Input id="component-marks" type="number" min="1" value={draft.maximumMarks} onChange={(event) => setDraft((value) => ({ ...value, maximumMarks: event.target.value }))} /></div></div><DialogFooter><Button variant="outline" onClick={() => setActiveSubject(null)}>Cancel</Button><Button onClick={upsertComponent}>{editingId ? "Update component" : "Add component"}</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={Boolean(subModal)} onOpenChange={(open) => !open && setSubModal(null)}><DialogContent><DialogHeader><DialogTitle>{subEditingId ? "Edit subcomponent" : "Add subcomponent"}</DialogTitle><DialogDescription>Map this subcomponent to a course outcome and define its maximum marks.</DialogDescription></DialogHeader><div className="grid gap-4 py-2"><div className="grid gap-2"><Label htmlFor="subcomponent-name">Subcomponent name</Label><Input id="subcomponent-name" placeholder="e.g. Question 1" value={subDraft.subcomponentName} onChange={(event) => setSubDraft((value) => ({ ...value, subcomponentName: event.target.value }))} /></div><div className="grid gap-2"><Label htmlFor="subcomponent-marks">Maximum marks</Label><Input id="subcomponent-marks" type="number" min="1" value={subDraft.maximumMarks} onChange={(event) => setSubDraft((value) => ({ ...value, maximumMarks: event.target.value }))} /></div><div className="grid gap-2"><Label htmlFor="subcomponent-co">Course Outcome</Label><select id="subcomponent-co" className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={subDraft.co} onChange={(event) => setSubDraft((value) => ({ ...value, co: event.target.value }))}>{["CO1", "CO2", "CO3", "CO4", "CO5", "CO6"].map((co) => <option key={co}>{co}</option>)}</select></div></div><DialogFooter><Button variant="outline" onClick={() => setSubModal(null)}>Cancel</Button><Button onClick={upsertSubcomponent}>{subEditingId ? "Update subcomponent" : "Add subcomponent"}</Button></DialogFooter></DialogContent></Dialog>
  </div>
}
