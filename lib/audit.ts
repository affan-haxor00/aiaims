import { appendRow, auditTable } from "./file-storage"
import { makeId, nowParts } from "./ids"
import type { AuditLog } from "./types"

export type AuditAction =
  | "Login"
  | "Logout"
  | "Staff Registration"
  | "Staff Approval"
  | "Staff Rejection"
  | "Subject Assignment"
  | "Student Import"
  | "Marks Entry"
  | "Marks Confirmation"
  | "Marks Frozen"
  | "Marks Unfrozen"
  | "Excel Export"
  | "Student Update"
  | "Subject Update"
  | "Profile Update"
  | "Marks Admin Override"
  | "Subject Components"
  | "Supplementary Entry"
  | "Supplementary Confirmation"

export interface AuditInput {
  userId: string
  userName: string
  role: string
  action: AuditAction
  description: string
  studentId?: string
  subjectId?: string
  ipAddress?: string
}

export async function logAudit(input: AuditInput): Promise<void> {
  const { date, time } = nowParts()
  const entry: AuditLog = {
    logId: makeId("LOG"),
    userId: input.userId,
    userName: input.userName,
    role: input.role,
    action: input.action,
    description: input.description,
    studentId: input.studentId ?? "",
    subjectId: input.subjectId ?? "",
    date,
    time,
    ipAddress: input.ipAddress ?? "",
  }
  await appendRow(auditTable, entry)
}

/** Extract a best-effort client IP from request headers. */
export function clientIp(req: Request): string {
  const h = req.headers
  return (
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    "unknown"
  )
}
