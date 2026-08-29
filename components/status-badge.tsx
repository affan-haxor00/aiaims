import { Badge } from "@/components/ui/badge"
import { Lock, LockOpen, Clock, CheckCircle2, XCircle } from "lucide-react"
import type { MarkStatus, StaffStatus } from "@/lib/types"

export function MarkStatusBadge({ status }: { status: MarkStatus | string }) {
  if (status === "Frozen") {
    return (
      <Badge className="bg-primary/10 text-primary">
        <Lock aria-hidden="true" />
        Frozen
      </Badge>
    )
  }
  if (status === "Unfrozen") {
    return (
      <Badge variant="secondary">
        <LockOpen aria-hidden="true" />
        Unfrozen
      </Badge>
    )
  }
  return (
    <Badge variant="outline">
      <Clock aria-hidden="true" />
      Pending
    </Badge>
  )
}

export function StaffStatusBadge({ status }: { status: StaffStatus | string }) {
  if (status === "Approved") {
    return (
      <Badge className="bg-emerald-500/12 text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 aria-hidden="true" />
        Approved
      </Badge>
    )
  }
  if (status === "Rejected") {
    return (
      <Badge variant="destructive">
        <XCircle aria-hidden="true" />
        Rejected
      </Badge>
    )
  }
  return (
    <Badge variant="outline">
      <Clock aria-hidden="true" />
      Pending
    </Badge>
  )
}
