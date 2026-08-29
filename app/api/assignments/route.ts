import { handle, ok, fail } from "@/lib/api"
import {
  readTable,
  mutateTable,
  assignmentsTable,
  subjectsTable,
  staffTable,
} from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { makeId, nowParts } from "@/lib/ids"
import { normalize } from "@/lib/validation"
import type { Assignment } from "@/lib/types"

export async function GET() {
  return handle(async () => {
    await requireRole("Admin")
    const assignments = await readTable(assignmentsTable)
    assignments.reverse()
    return ok({ assignments })
  })
}

async function syncAssignments(req: Request, isEdit: boolean) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const body = await req.json().catch(() => ({}))
    const staffId = normalize(body.staffId)
    const rawSubjectIds: unknown = body.subjectIds
    const subjectIds = Array.isArray(rawSubjectIds)
      ? Array.from(new Set(rawSubjectIds.map((id) => normalize(id)).filter(Boolean)))
      : []
    if (!staffId) return fail("Staff is required.")
    if (subjectIds.length === 0) return fail("Select at least one subject.")

    const [staffRows, subjects] = await Promise.all([readTable(staffTable), readTable(subjectsTable)])
    const staff = staffRows.find((s) => s.staffId === staffId)
    if (!staff) return fail("Staff not found.", 404)
    if (staff.role !== "Staff") return fail("Only teaching staff can be assigned subjects.")
    if (staff.status !== "Approved") return fail("Staff account must be approved first.")

    const chosenSubjects = subjectIds.map((id) => subjects.find((s) => s.subjectId === id)).filter(Boolean) as typeof subjects
    if (chosenSubjects.length !== subjectIds.length) return fail("One or more subjects were not found.", 404)

    const { iso } = nowParts()
    const res = await mutateTable(assignmentsTable, (rows): { rows: typeof rows; result: { added: number; removed: number } } => {
      const others = rows.filter((a) => a.staffId !== staffId)
      const existing = rows.filter((a) => a.staffId === staffId)
      const kept: Assignment[] = []
      let added = 0
      // One assignment row per subject. The subject itself decides which
      // students the staff member sees (its own specialization/department, or
      // every student in the cohort when the subject is "Common"). This mirrors
      // the staff-approval flow so both admin paths produce identical rows.
      for (const subject of chosenSubjects) {
        const prior = existing.find((a) => a.subjectId === subject.subjectId)
        if (!prior) added += 1
        kept.push({
          assignmentId: prior?.assignmentId ?? makeId("ASN"),
          staffId: staff.staffId,
          staffName: staff.fullName,
          subjectId: subject.subjectId,
          subjectName: subject.subjectName,
          subjectCode: subject.subjectCode,
          course: subject.course,
          semester: subject.semester,
          division: subject.division,
          academicYear: subject.academicYear,
          departmentId: subject.departmentId,
          departmentName: subject.departmentName,
          assignedDate: prior?.assignedDate ?? iso,
          assignedBy: prior?.assignedBy ?? admin.fullName,
        })
      }
      const keptSubjectIds = new Set(kept.map((a) => a.subjectId))
      const removedCount = existing.filter((e) => !keptSubjectIds.has(e.subjectId)).length
      return { rows: [...others, ...kept], result: { added, removed: removedCount } }
    })

    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Subject Assignment",
      description: `${isEdit ? "Updated" : "Assigned"} subjects for ${staff.fullName}: ${chosenSubjects.length} subject(s) (${res.added} added, ${res.removed} removed)`,
      ipAddress: clientIp(req),
    })
    return ok({ staffId, count: chosenSubjects.length, added: res.added, removed: res.removed })
  })
}

export async function POST(req: Request) {
  return syncAssignments(req, false)
}

export async function PUT(req: Request) {
  return syncAssignments(req, true)
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const { searchParams } = new URL(req.url)
    const assignmentId = normalize(searchParams.get("assignmentId"))
    const staffId = normalize(searchParams.get("staffId"))
    if (!assignmentId && !staffId) return fail("Assignment id or staff id is required.")

    const res = await mutateTable(assignmentsTable, (rows): { rows: typeof rows; result: { error: string | null; removed: (typeof rows) } } => {
      const removed = rows.filter((a) => (staffId ? a.staffId === staffId : a.assignmentId === assignmentId))
      if (removed.length === 0) return { rows, result: { error: "Assignment not found", removed: [] } }
      return {
        rows: rows.filter((a) => !removed.includes(a)),
        result: { error: null as string | null, removed },
      }
    })
    if (res.error || res.removed.length === 0) return fail(res.error || "Assignment not found", 404)

    const first = res.removed[0]
    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Subject Assignment",
      description: staffId
        ? `Removed all ${res.removed.length} assignment(s) from ${first.staffName}`
        : `Removed assignment of ${first.subjectName} from ${first.staffName}`,
      subjectId: staffId ? undefined : first.subjectId,
      ipAddress: clientIp(req),
    })
    return ok({ message: "Assignment removed." })
  })
}
