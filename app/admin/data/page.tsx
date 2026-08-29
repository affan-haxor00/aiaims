"use client"

import { useMemo, useRef, useState } from "react"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { apiFetch } from "@/lib/client"
import { ExportMarksPanel } from "@/components/export-marks-panel"
import { Download, Upload, CheckCircle2, AlertTriangle } from "lucide-react"
import { toast } from "sonner"

type PreviewRow = {
  row: number
  data: Record<string, string>
  errors: string[]
  valid: boolean
}

type PreviewResponse = {
  columns: string[]
  rows: PreviewRow[]
  validCount: number
  errorCount: number
}

export default function AdminDataPage() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<PreviewResponse | null>(null)
  const [uploading, setUploading] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)

  const validRows = useMemo(
    () => (preview ? preview.rows.filter((r) => r.valid).map((r) => r.data) : []),
    [preview],
  )

  async function handleFile(file: File) {
    setUploading(true)
    setPreview(null)
    setFileName(file.name)
    try {
      // Multipart upload: use fetch directly so the browser sets the boundary.
      const body = new FormData()
      body.append("file", file)
      const raw = await fetch("/api/imports/students", { method: "POST", body })
      const json = (await raw.json().catch(() => ({}))) as {
        ok: boolean
        data?: PreviewResponse
        error?: string
      }
      if (!raw.ok || !json.ok || !json.data) {
        toast.error(json.error || "Could not read the file.")
        setFileName(null)
        return
      }
      const res = json.data
      setPreview(res)
      if (res.errorCount > 0) {
        toast.warning(`${res.errorCount} row(s) have validation errors and will be skipped.`)
      } else {
        toast.success(`${res.validCount} row(s) ready to import.`)
      }
    } catch {
      toast.error("Could not read the file.")
      setFileName(null)
    } finally {
      setUploading(false)
    }
  }

  async function commit() {
    if (validRows.length === 0) return
    setCommitting(true)
    const res = await apiFetch<{ inserted: number; skipped: number }>("/api/imports/students", {
      method: "PUT",
      body: JSON.stringify({ rows: validRows }),
    })
    setCommitting(false)
    if (!res.ok || !res.data) {
      toast.error(res.error || "Import failed.")
      return
    }
    const { inserted, skipped } = res.data
    toast.success(`Imported ${inserted} student(s).${skipped ? ` ${skipped} skipped.` : ""}`)
    setPreview(null)
    setFileName(null)
    if (fileRef.current) fileRef.current.value = ""
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Import & export"
        description="Bulk import student records from a spreadsheet, or export the consolidated marks sheet."
      />

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Download className="size-4 text-muted-foreground" aria-hidden="true" />
              Export marks
            </CardTitle>
            <CardDescription>
              Choose the academic year, semester, specialization and subject to download a professional, colour-coded
              Excel report — or the consolidated final-marks list for a whole cohort.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ExportMarksPanel />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Upload className="size-4 text-muted-foreground" aria-hidden="true" />
              Import students
            </CardTitle>
            <CardDescription>
              Upload a .xlsx or .csv file with columns: Roll No, Name, Course, Semester, Email.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handleFile(f)
              }}
            />
            <Button
              variant="outline"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              <Upload className="size-4" aria-hidden="true" />
              {uploading ? "Reading file..." : "Choose spreadsheet"}
            </Button>
            {fileName ? (
              <p className="text-sm text-muted-foreground">
                Selected: <span className="font-medium text-foreground">{fileName}</span>
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {preview ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Import preview</CardTitle>
                <CardDescription>Review before committing. Rows with errors are skipped.</CardDescription>
              </div>
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
                  {preview.validCount} valid
                </span>
                <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <AlertTriangle className="size-4 text-amber-600" aria-hidden="true" />
                  {preview.errorCount} with errors
                </span>
                <Button onClick={commit} disabled={committing || preview.validCount === 0}>
                  {committing ? "Importing..." : `Import ${preview.validCount} student(s)`}
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-left">
                    <th className="px-3 py-2 font-medium">Row</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    {preview.columns.map((c) => (
                      <th key={c} className="px-3 py-2 font-medium">
                        {c}
                      </th>
                    ))}
                    <th className="px-3 py-2 font-medium">Issues</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.row} className="border-b border-border last:border-0">
                      <td className="px-3 py-2 text-muted-foreground">{r.row}</td>
                      <td className="px-3 py-2">
                        {r.valid ? (
                          <Badge className="bg-emerald-500/12 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 aria-hidden="true" />
                            Valid
                          </Badge>
                        ) : (
                          <Badge variant="destructive">
                            <AlertTriangle aria-hidden="true" />
                            Error
                          </Badge>
                        )}
                      </td>
                      {preview.columns.map((c) => (
                        <td key={c} className="px-3 py-2">
                          {r.data[c] ?? ""}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-xs text-destructive">
                        {r.errors.join("; ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
