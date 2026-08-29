import { PageHeader } from "@/components/page-header"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ExportMarksPanel } from "@/components/export-marks-panel"
import { Download } from "lucide-react"

export default function StaffExportsPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Export marks"
        description="Download professional, colour-coded Excel reports for the subjects assigned to you."
      />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Download className="size-4 text-muted-foreground" aria-hidden="true" />
            Marks export
          </CardTitle>
          <CardDescription>
            Pick a subject to download its full report — student details, internal marks with CO breakdown,
            end-semester marks with breakdown, supplementary attempts, and final marks.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ExportMarksPanel />
        </CardContent>
      </Card>
    </div>
  )
}
