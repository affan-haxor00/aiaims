"use client"

import { useMemo, useState } from "react"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/empty-state"
import { MarkStatusBadge } from "@/components/status-badge"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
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
import { useApi } from "@/lib/use-api"
import { apiFetch } from "@/lib/client"
import type { Mark } from "@/lib/types"
import { normalizeSemester, SEMESTERS } from "@/lib/semesters"
import { PencilRuler, Search, LockOpen, Loader2, Download, Eye } from "lucide-react"

type ReviewComponent = { componentId: string; componentName: string; maximumMarks: string; marks: string; co?: string; subcomponents?: ReviewComponent[] }
type ReviewRecord = Mark & {
  assessmentBreakdown: { assessmentId: string; assessmentName: string; maximumMarks: string; marks: string; components: ReviewComponent[] }[]
  internalTotal: number
  internalMaximum: number
  endBaseTotal: number
  effectiveEnd: number
  endMaximum: number
  isSupplementary: boolean
  supplementary: { attempt: number; marks: string }[]
}

// Passing threshold is 50% of the maximum. Anything below fails (red).
const isFail = (marks: number, maximum: number) => maximum > 0 && marks < 0.5 * maximum

const REASONS = ["Data Entry Error", "Correction", "Re-evaluation", "Administrative Correction", "Other"]
const ALL = "__all__"

function uniq(values: string[]) {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: Array<string | { value: string; label: string }>
}) {
  const items = [{ value: ALL, label: `All ${label}` }, ...options.map((option) => typeof option === "string" ? { value: option, label: option } : option)]
  return (
    <div className="grid gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select items={items} value={value} onValueChange={(v) => onChange(String(v ?? ALL))}>
        <SelectTrigger size="sm" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((it) => (
            <SelectItem key={it.value} value={it.value}>
              {it.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export default function AdminMarksPage() {
  const { data, loading, reload } = useApi<{ marks: Mark[]; students: Array<{ studentId: string; departmentId?: string; departmentName?: string; semester: string; course: string }>; subjects: Array<{ subjectId: string; subjectName: string; departmentId?: string; semester: string; maximumMarks?: string; internalAssessmentMaximum?: string; endSemesterMaximum?: string }> }>("/api/marks")
  const marks = data?.marks ?? []
  const students = data?.students ?? []
  const subjects = data?.subjects ?? []

  const reviewRecords = useMemo<ReviewRecord[]>(() => {
    const groups = new Map<string, Mark[]>()
    marks.forEach((mark) => {
      const groupKey = `${mark.studentId}:${mark.subjectId}`
      groups.set(groupKey, [...(groups.get(groupKey) ?? []), mark])
    })
    return Array.from(groups.values()).map((rows) => {
      const parent = rows.find((row) => row.componentId === "total") ?? rows[0]
      const componentRows = rows.filter((row) => row.componentId && row.componentId !== "total")
      const staffRow = componentRows.find((row) => row.staffName && !["system", "System"].includes(row.staffName))
      const reviewParent = { ...parent, staffName: staffRow?.staffName || parent.staffName }
      const internalRows = componentRows.filter((row) => row.componentId?.startsWith("internal"))
      const endRows = componentRows.filter((row) => row.componentId?.startsWith("end"))
      const supplementaryRows = componentRows
        .filter((row) => row.componentId && /^supplementary-\d+$/.test(row.componentId))
        .sort((a, b) => Number(a.componentId!.split("-")[1]) - Number(b.componentId!.split("-")[1]))
      const latestSupplementary = supplementaryRows[supplementaryRows.length - 1]
      const subjectRecord = subjects.find((subject) => subject.subjectId === parent.subjectId)
      const internalMaximum = Number(subjectRecord?.internalAssessmentMaximum || 20)
      const endMaximum = Number(subjectRecord?.endSemesterMaximum || Math.max(Number(subjectRecord?.maximumMarks || 100) - internalMaximum, 0))
      const internalTotal = internalRows.reduce((sum, row) => sum + Number(row.marks || 0), 0)
      const endBaseTotal = endRows.reduce((sum, row) => sum + Number(row.marks || 0), 0)
      // A supplementary re-exam score replaces the End Semester score in the final list.
      const effectiveEnd = latestSupplementary ? Number(latestSupplementary.marks || 0) : endBaseTotal
      const makeAssessment = (id: string, name: string, source: Mark[], configuredMaximum: number) => ({ assessmentId: id, assessmentName: name, maximumMarks: String(configuredMaximum), marks: String(source.reduce((sum, row) => sum + Number(row.marks || 0), 0)), components: source.map((row) => ({ componentId: row.componentId || row.markId, componentName: row.componentName || name, maximumMarks: row.componentMaximumMarks || row.maximumMarks, marks: row.marks })) })
      return {
        ...reviewParent,
        maximumMarks: String(internalMaximum + endMaximum),
        assessmentBreakdown: [makeAssessment("internal-assessment", "Internal Assessment", internalRows, internalMaximum), makeAssessment("end-semester-examination", "End Semester Examination", endRows, endMaximum)],
        internalTotal,
        internalMaximum,
        endBaseTotal,
        effectiveEnd,
        endMaximum,
        isSupplementary: !!latestSupplementary,
        supplementary: supplementaryRows.map((row) => ({ attempt: Number(row.componentId!.split("-")[1]), marks: row.marks })),
      }
    })
  }, [marks])

  const [query, setQuery] = useState("")
  const [specialization, setSpecialization] = useState(ALL)
  const [semester, setSemester] = useState(ALL)
  const [subject, setSubject] = useState(ALL)
  const [status, setStatus] = useState(ALL)

  const [unfreezeTarget, setUnfreezeTarget] = useState<Mark | null>(null)
  const [reviewTarget, setReviewTarget] = useState<ReviewRecord | null>(null)
  const [reason, setReason] = useState(REASONS[0])
  const [otherReason, setOtherReason] = useState("")
  const [busy, setBusy] = useState(false)

  const recordContext = useMemo(() => new Map(reviewRecords.map((mark) => {
    const student = students.find((item) => item.studentId === mark.studentId)
    const subjectRecord = subjects.find((item) => item.subjectId === mark.subjectId)
    return [mark.markId, {
      specialization: student?.departmentName ?? student?.departmentId ?? subjectRecord?.departmentId ?? "",
      semester: normalizeSemester(student?.semester || subjectRecord?.semester),
      subjectId: mark.subjectId,
      subjectName: mark.subjectName,
    }]
  })), [reviewRecords, students, subjects])
  const contextValues = Array.from(recordContext.values())
  const departmentOptions = uniq(contextValues.map((context) => context.specialization))
  const semesterOptions = [...SEMESTERS]
  const subjectOptions = Array.from(new Map(contextValues.filter((context) => (specialization === ALL || context.specialization === specialization) && (semester === ALL || context.semester === semester)).map((context) => [context.subjectId, context.subjectName])).entries()).map(([value, label]) => ({ value, label }))
  const filtered = useMemo<ReviewRecord[]>(() => {
    const q = query.trim().toLowerCase()
    const recency = (m: Mark) => Date.parse(m.lastUpdated || m.submittedDate || "") || 0
    return reviewRecords
      .filter((m) => {
        const context = recordContext.get(m.markId)
        if (specialization !== ALL && context?.specialization !== specialization) return false
        if (semester !== ALL && context?.semester !== semester) return false
        if (subject !== ALL && context?.subjectId !== subject) return false
        if (status !== ALL && m.status !== status) return false
        if (!q) return true
        return [m.studentName, m.rollNumber, m.enrollmentNumber, m.subjectCode, m.subjectName].some((v) =>
          String(v ?? "").toLowerCase().includes(q),
        )
      })
      // "New" (Pending) records surface most-recently entered first.
      .sort((a, b) => recency(b) - recency(a))
  }, [reviewRecords, recordContext, query, specialization, semester, subject, status])

  const assessmentFor = (record: ReviewRecord, assessmentId: string) => record.assessmentBreakdown.find((assessment) => assessment.assessmentId === assessmentId)

  function openUnfreeze(m: Mark) {
    setUnfreezeTarget(m)
    setReason(REASONS[0])
    setOtherReason("")
  }

  async function unfreeze() {
    if (!unfreezeTarget) return
    const finalReason = reason === "Other" ? otherReason.trim() : reason
    if (!finalReason) {
      toast.error("Please provide a reason.")
      return
    }
    setBusy(true)
    const res = await apiFetch("/api/marks/unfreeze", {
      method: "POST",
      body: JSON.stringify({ markId: unfreezeTarget.markId, reason: finalReason }),
    })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.error || "Failed to unfreeze")
      return
    }
    toast.success("Marks unfrozen. Staff can now edit them.")
    setUnfreezeTarget(null)
    reload()
  }

  function exportUrl() {
    const params = new URLSearchParams()
    params.set("scope", "subject")
    if (subject !== ALL) params.set("subjectId", subject)
    return `/api/exports/marks?${params.toString()}`
  }

  return (
    <div>
      <PageHeader title="Marks Management" description="View every marks record, filter across cohorts, and unfreeze for correction.">
        <Button variant="outline" render={<a href={exportUrl()} />}>
          <Download aria-hidden="true" />
          Export
        </Button>
      </PageHeader>

      <Card className="mb-4">
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="grid gap-1.5 sm:col-span-2 lg:col-span-1">
            <Label className="text-xs text-muted-foreground">Search</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Student, roll, code…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
          <FilterSelect label="Specialization" value={specialization} onChange={(value) => { setSpecialization(value); setSemester(ALL); setSubject(ALL) }} options={departmentOptions} />
          <FilterSelect label="Semester" value={semester} onChange={(value) => { setSemester(value); setSubject(ALL) }} options={semesterOptions} />
          <FilterSelect label="Subject" value={subject} onChange={setSubject} options={subjectOptions} />
          <FilterSelect label="Status" value={status} onChange={setStatus} options={[{ value: "Pending", label: "New" }, { value: "Frozen", label: "Frozen" }, { value: "Unfrozen", label: "Unfrozen" }]} />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading marks…</p>
          ) : filtered.length === 0 ? (
            <EmptyState icon={PencilRuler} title="No marks found" description="Select department, semester and subject to view student marks." />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Roll</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead className="hidden md:table-cell">Subject</TableHead>
                    <TableHead className="hidden lg:table-cell">Cohort</TableHead>
                    <TableHead className="hidden xl:table-cell">Staff</TableHead>
                    <TableHead>Internal Assessment</TableHead>
                    <TableHead>End Semester</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Breakdown</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((m) => (
                    <TableRow key={m.markId}>
                      <TableCell className="font-medium">{m.rollNumber}</TableCell>
                      <TableCell>
                        <div className="font-medium">{m.studentName}</div>
                        <div className="text-xs text-muted-foreground">{m.enrollmentNumber}</div>
                      </TableCell>
                      <TableCell className="hidden text-sm md:table-cell">
                        <div>{m.subjectName}</div>
                        <div className="text-xs text-muted-foreground">{m.subjectCode}</div>
                      </TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">
                        <div>{recordContext.get(m.markId)?.specialization || "—"}</div>
                        <div className="text-xs text-muted-foreground">{recordContext.get(m.markId)?.semester || "—"}</div>
                      </TableCell>
                      <TableCell className="hidden text-sm xl:table-cell">{m.staffName}</TableCell>
                      <TableCell>
                        {assessmentFor(m, "internal-assessment") ? <Button size="sm" variant="outline" className={`tabular-nums ${isFail(m.internalTotal, m.internalMaximum) ? "border-destructive text-destructive hover:text-destructive" : ""}`} onClick={() => setReviewTarget(m)}>{m.internalTotal}/{m.internalMaximum}</Button> : <span className="text-sm text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell>
                        {assessmentFor(m, "end-semester-examination") ? <div className="flex flex-col items-start gap-0.5"><Button size="sm" variant="outline" className={`tabular-nums ${isFail(m.effectiveEnd, m.endMaximum) ? "border-destructive text-destructive hover:text-destructive" : m.isSupplementary ? "border-warning text-warning-foreground hover:text-warning-foreground" : ""}`} onClick={() => setReviewTarget(m)}>{m.effectiveEnd}/{m.endMaximum}</Button>{m.isSupplementary && <span className="text-[10px] font-medium uppercase tracking-wide text-warning-foreground">Supp {m.supplementary[m.supplementary.length - 1]?.attempt} · was {m.endBaseTotal}</span>}</div> : <span className="text-sm text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className={`text-sm font-medium tabular-nums ${isFail(m.internalTotal, m.internalMaximum) || isFail(m.effectiveEnd, m.endMaximum) ? "text-destructive" : ""}`}>{m.internalTotal + m.effectiveEnd}/{m.internalMaximum + m.endMaximum}</TableCell>
                      <TableCell>
                        <Button size="sm" variant="outline" onClick={() => setReviewTarget(m)}><Eye aria-hidden="true" />View details</Button>
                      </TableCell>
                      <TableCell>
                        <MarkStatusBadge status={m.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        {m.status === "Frozen" ? (
                          <Button size="sm" variant="outline" onClick={() => openUnfreeze(m)}>
                            <LockOpen aria-hidden="true" />
                            Unfreeze
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!reviewTarget} onOpenChange={(o) => !o && setReviewTarget(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Frozen Marks Review</DialogTitle>
            <DialogDescription>{reviewTarget?.studentName} · {reviewTarget?.subjectName} · Submitted by {reviewTarget?.staffName}</DialogDescription>
          </DialogHeader>
          {reviewTarget && <div className="space-y-4">
            {reviewTarget.assessmentBreakdown.map((assessment) => <div key={assessment.assessmentId} className="rounded-lg border p-4">
              <div className="mb-3 flex items-center justify-between gap-3"><div><h3 className="font-semibold">{assessment.assessmentName}</h3><p className="text-xs text-muted-foreground">{assessment.marks}/{assessment.maximumMarks} marks</p></div><MarkStatusBadge status="Frozen" /></div>
              {assessment.components.length ? <div className="space-y-2">{assessment.components.map((component) => <div key={component.componentId} className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2 text-sm"><span>{component.componentName}</span><span className="font-medium tabular-nums">{component.marks}/{component.maximumMarks}</span></div>)}</div> : <p className="text-sm text-muted-foreground">No component-level marks were submitted.</p>}
            </div>)}
            {reviewTarget.supplementary.length > 0 && <div className="rounded-lg border border-warning/50 bg-warning/10 p-4"><div className="mb-3 flex items-center justify-between gap-3"><div><h3 className="font-semibold text-warning-foreground">Supplementary (Re-exam)</h3><p className="text-xs text-warning-foreground/80">Latest attempt replaces the End Semester score in the final list.</p></div></div><div className="space-y-2">{reviewTarget.supplementary.map((s) => <div key={s.attempt} className="flex items-center justify-between rounded-md bg-background/60 px-3 py-2 text-sm"><span>Supplementary {s.attempt}</span><span className={`font-medium tabular-nums ${isFail(Number(s.marks || 0), reviewTarget.endMaximum) ? "text-destructive" : "text-warning-foreground"}`}>{s.marks}/{reviewTarget.endMaximum}</span></div>)}</div></div>}
            <div className="rounded-lg bg-muted/40 p-3 text-sm"><div className="flex justify-between"><span>Frozen on</span><span>{reviewTarget.frozenDate || "—"}</span></div>{reviewTarget.isSupplementary && <div className="mt-1 flex justify-between text-warning-foreground"><span>Original End Semester</span><span className="tabular-nums">{reviewTarget.endBaseTotal}/{reviewTarget.endMaximum}</span></div>}<div className="mt-1 flex justify-between font-semibold"><span>Total {reviewTarget.isSupplementary ? "(with supplementary)" : ""}</span><span className={`tabular-nums ${isFail(reviewTarget.internalTotal, reviewTarget.internalMaximum) || isFail(reviewTarget.effectiveEnd, reviewTarget.endMaximum) ? "text-destructive" : ""}`}>{reviewTarget.internalTotal + reviewTarget.effectiveEnd}/{reviewTarget.internalMaximum + reviewTarget.endMaximum}</span></div></div>
          </div>}
        </DialogContent>
      </Dialog>

      <Dialog open={!!unfreezeTarget} onOpenChange={(o) => !o && setUnfreezeTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unfreeze marks</DialogTitle>
            <DialogDescription>
              Unfreezing lets the assigned staff edit and re-submit these marks. A reason is required and recorded in the
              audit log.
            </DialogDescription>
          </DialogHeader>
          {unfreezeTarget && (
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
              <p className="font-medium">{unfreezeTarget.studentName}</p>
              <p className="text-muted-foreground">
                {unfreezeTarget.subjectName} · {unfreezeTarget.marks}/{unfreezeTarget.maximumMarks}
              </p>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label>Reason</Label>
            <Select
              items={REASONS.map((r) => ({ value: r, label: r }))}
              value={reason}
              onValueChange={(v) => setReason(String(v ?? REASONS[0]))}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {reason === "Other" && (
            <div className="grid gap-1.5">
              <Label htmlFor="otherReason">Describe the reason</Label>
              <Textarea
                id="otherReason"
                value={otherReason}
                onChange={(e) => setOtherReason(e.target.value)}
                placeholder="Explain why these marks are being unfrozen…"
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setUnfreezeTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={unfreeze} disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              Unfreeze
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
