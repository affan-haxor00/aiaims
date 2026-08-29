"use client"

import { useMemo, useState } from "react"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/empty-state"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useApi } from "@/lib/use-api"
import type { AuditLog } from "@/lib/types"
import { ScrollText, Search } from "lucide-react"

const ALL = "__all__"

export default function AdminAuditPage() {
  const { data, loading } = useApi<{ logs: AuditLog[] }>("/api/audit")
  const logs = data?.logs ?? []
  const [query, setQuery] = useState("")
  const [action, setAction] = useState(ALL)

  const actions = useMemo(() => Array.from(new Set(logs.map((l) => l.action))).sort(), [logs])
  const actionItems = [{ value: ALL, label: "All actions" }, ...actions.map((a) => ({ value: a, label: a }))]

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return logs.filter((l) => {
      if (action !== ALL && l.action !== action) return false
      if (!q) return true
      return [l.userName, l.action, l.description, l.role].some((v) => v.toLowerCase().includes(q))
    })
  }, [logs, query, action])

  return (
    <div>
      <PageHeader title="Audit Log" description="A complete, append-only record of every important action in the system." />

      <Card className="mb-4">
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground">Search</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="User, action, description…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground">Action</Label>
            <Select items={actionItems} value={action} onValueChange={(v) => setAction(String(v ?? ALL))}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {actionItems.map((it) => (
                  <SelectItem key={it.value} value={it.value}>
                    {it.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading audit log…</p>
          ) : filtered.length === 0 ? (
            <EmptyState icon={ScrollText} title="No log entries" description="System activity will be recorded here." />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="hidden sm:table-cell">When</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="hidden md:table-cell">User</TableHead>
                    <TableHead className="hidden lg:table-cell">IP</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((l) => (
                    <TableRow key={l.logId}>
                      <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground sm:table-cell">
                        {l.date}
                        <div>{l.time}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{l.action}</Badge>
                      </TableCell>
                      <TableCell className="max-w-md text-sm text-pretty">{l.description}</TableCell>
                      <TableCell className="hidden text-sm md:table-cell">
                        <div className="font-medium">{l.userName}</div>
                        <div className="text-xs text-muted-foreground">{l.role}</div>
                      </TableCell>
                      <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">{l.ipAddress}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
