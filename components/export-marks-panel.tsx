"use client"

import { useMemo, useState } from "react"
import { useApi } from "@/lib/use-api"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import { Download, FileSpreadsheet, ListChecks, Loader2, Target } from "lucide-react"

type Scope = "subject" | "consolidated" | "co"

type OptionItem = {
  subjectId: string
  subjectName: string
  subjectCode: string
  academicYear: string
  semester: string
  specialization: string
  course: string
}
type OptionsResponse = { role: "Admin" | "Staff"; subjects: OptionItem[] }

const ANY = ""

function uniqueSorted(values: string[]) {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

function Field({
  id,
  label,
  value,
  onChange,
  options,
  anyLabel,
  disabled,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  options: Array<{ value: string; label: string }>
  anyLabel: string
  disabled?: boolean
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        disabled={disabled}
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value={ANY}>{anyLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function ExportMarksPanel() {
  const { data, loading } = useApi<OptionsResponse>("/api/exports/options")
  const items = useMemo(() => data?.subjects ?? [], [data])

  const [year, setYear] = useState(ANY)
  const [semester, setSemester] = useState(ANY)
  const [specialization, setSpecialization] = useState(ANY)
  const [subjectId, setSubjectId] = useState(ANY)
  const [busy, setBusy] = useState<string | null>(null)

  // Cascading option lists.
  const years = useMemo(() => uniqueSorted(items.map((i) => i.academicYear)), [items])
  const semesters = useMemo(
    () => uniqueSorted(items.filter((i) => !year || i.academicYear === year).map((i) => i.semester)),
    [items, year],
  )
  const specializations = useMemo(
    () =>
      uniqueSorted(
        items
          .filter((i) => (!year || i.academicYear === year) && (!semester || i.semester === semester))
          .map((i) => i.specialization),
      ),
    [items, year, semester],
  )
  const subjectOptions = useMemo(
    () =>
      items
        .filter(
          (i) =>
            (!year || i.academicYear === year) &&
            (!semester || i.semester === semester) &&
            (!specialization || i.specialization === specialization),
        )
        .sort((a, b) => a.subjectName.localeCompare(b.subjectName))
        .map((i) => ({ value: i.subjectId, label: `${i.subjectName} (${i.subjectCode})` })),
    [items, year, semester, specialization],
  )

  function buildParams(scope: Scope) {
    const params = new URLSearchParams()
    params.set("scope", scope)
    if ((scope === "subject" || scope === "co") && subjectId) {
      params.set("subjectId", subjectId)
      return params
    }
    if (year) params.set("academicYear", year)
    if (semester) params.set("semester", semester)
    if (specialization) params.set("specialization", specialization)
    return params
  }

  async function download(scope: Scope) {
    setBusy(scope)
    try {
      const res = await fetch(`/api/exports/marks?${buildParams(scope).toString()}`)
      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        toast.error((json as { error?: string }).error || "Export failed.")
        return
      }
      const blob = await res.blob()
      const disposition = res.headers.get("Content-Disposition") || ""
      const name = disposition.match(/filename="(.+?)"/)?.[1] || "marks-export.xlsx"
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success("Export downloaded.")
    } catch {
      toast.error("Export failed.")
    } finally {
      setBusy(null)
    }
  }

  const subjectSelected = Boolean(subjectId)
  const scopeSummary = subjectSelected
    ? "the selected subject"
    : [specialization, semester, year].filter(Boolean).join(" · ") || "all accessible subjects"

  if (loading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading export options…
      </p>
    )
  }

  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No subjects are available to export yet.</p>
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field
          id="exp-year"
          label="Academic Year"
          value={year}
          anyLabel="All years"
          options={years.map((y) => ({ value: y, label: y }))}
          onChange={(v) => {
            setYear(v)
            setSemester(ANY)
            setSpecialization(ANY)
            setSubjectId(ANY)
          }}
        />
        <Field
          id="exp-sem"
          label="Semester"
          value={semester}
          anyLabel="All semesters"
          options={semesters.map((s) => ({ value: s, label: s }))}
          onChange={(v) => {
            setSemester(v)
            setSpecialization(ANY)
            setSubjectId(ANY)
          }}
        />
        <Field
          id="exp-spec"
          label="Specialization"
          value={specialization}
          anyLabel="All specializations"
          options={specializations.map((s) => ({ value: s, label: s }))}
          onChange={(v) => {
            setSpecialization(v)
            setSubjectId(ANY)
          }}
        />
        <Field
          id="exp-subject"
          label="Subject"
          value={subjectId}
          anyLabel="All matching subjects"
          options={subjectOptions}
          onChange={setSubjectId}
        />
      </div>

      <div className="rounded-lg border border-border bg-muted/30 p-4">
        <p className="text-sm text-muted-foreground">
          Exporting <span className="font-medium text-foreground">{scopeSummary}</span>. The subject workbook includes
          student details, internal marks with component breakdown, end-semester marks with breakdown, supplementary
          attempts, and final marks. The <span className="font-medium text-foreground">marks with CO&apos;s</span> workbook
          totals each student&apos;s marks per Course Outcome (CO1, CO2, CO3…). All sheets are colour-coded (red = fail,
          yellow = cleared in 1st supplementary, blue = 2nd).
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button disabled={busy !== null} onClick={() => download("subject")}>
            {busy === "subject" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileSpreadsheet className="size-4" aria-hidden="true" />}
            {subjectSelected ? "Download subject workbook" : "Download subject workbook(s)"}
          </Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => download("co")}>
            {busy === "co" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Target className="size-4" aria-hidden="true" />}
            {subjectSelected ? "Download marks with CO's" : "Download marks with CO's (per subject)"}
          </Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => download("consolidated")}>
            {busy === "consolidated" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ListChecks className="size-4" aria-hidden="true" />}
            Download consolidated final list
          </Button>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Download className="size-3.5" aria-hidden="true" />
          The consolidated list uses the year / semester / specialization filters (subject selection is ignored) and
          totals every subject&apos;s final marks per student.
        </p>
      </div>
    </div>
  )
}
