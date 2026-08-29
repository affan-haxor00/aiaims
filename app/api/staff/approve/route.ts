import { handle, ok, fail } from "@/lib/api"
import { readTable, mutateTable, appendRow, staffTable, subjectsTable, assignmentsTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { makeId, nowParts } from "@/lib/ids"
import { normalize } from "@/lib/validation"
import { getErpConfig } from "@/lib/erp-config"
import type { Assignment, Subject } from "@/lib/types"

// Approve a pending staff member AND assign them a subject in one step.
export async function POST(req: Request) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const body = await req.json().catch(() => ({}))
    const staffId = normalize(body.staffId)
    const specializationIds = Array.isArray(body.specializationIds) ? body.specializationIds.map((id: unknown) => normalize(id)).filter(Boolean) : []
    const subjectIds = Array.isArray(body.subjectIds) ? body.subjectIds.map((id: unknown) => normalize(id)).filter(Boolean) : []
    if (!staffId || specializationIds.length === 0 || subjectIds.length === 0) return fail("Staff, specializations and subjects are required.")

    const config = await getErpConfig()
    const specializations = config.departments.filter((d: { listId: string; active: string; name: string }) => specializationIds.includes(d.listId) && d.active !== "false")
    if (specializations.length !== new Set(specializationIds).size) return fail("Select valid active specializations.")
    const subjects = await readTable(subjectsTable)
    const selectedSubjects = subjects.filter((s: Subject) => subjectIds.includes(s.subjectId) && (s.departmentId === "COMMON" || specializationIds.includes(s.departmentId)))
    if (selectedSubjects.length !== new Set(subjectIds).size) return fail("One or more selected subjects are invalid for the selected specializations.", 400)

    const updated = await mutateTable(staffTable, (rows): { rows: typeof rows; result: { error: string | null; staff: (typeof rows)[number] | null } } => {
      const idx = rows.findIndex((s) => s.staffId === staffId)
      if (idx === -1) return { rows, result: { error: "Staff not found", staff: null } }
      if (rows[idx].role === "Admin") return { rows, result: { error: "Cannot modify an admin account", staff: null } }
      const next = [...rows]
      next[idx] = { ...next[idx], status: "Approved", department: specializations.map((s: { name: string }) => s.name).join(", ") }
      return { rows: next, result: { error: null as string | null, staff: next[idx] } }
    })
    if (updated.error || !updated.staff) return fail(updated.error || "Staff not found", 404)

    const { iso } = nowParts()
    for (const subject of selectedSubjects) {
      const assignment: Assignment = {
        assignmentId: makeId("ASG"), staffId: updated.staff.staffId, staffName: updated.staff.fullName,
        subjectId: subject.subjectId, subjectName: subject.subjectName, subjectCode: subject.subjectCode,
        course: subject.course, semester: subject.semester, division: subject.division, academicYear: subject.academicYear,
        departmentId: subject.departmentId, departmentName: subject.departmentName, assignedDate: iso, assignedBy: admin.fullName,
      }
      await appendRow(assignmentsTable, assignment)
    }

    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Staff Approval",
      description: `Approved ${updated.staff.fullName}, allotted specializations ${specializationIds.join(", ")}, and assigned ${selectedSubjects.length} subject(s)`,
      subjectId: selectedSubjects[0]?.subjectId || "",
      ipAddress: clientIp(req),
    })
    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Subject Assignment",
      description: `Assigned ${selectedSubjects.map((s) => s.subjectName).join(", ")} to ${updated.staff.fullName}`,
      subjectId: selectedSubjects[0]?.subjectId || "",
      ipAddress: clientIp(req),
    })

    return ok({ message: "Staff approved and subject assigned." })
  })
}
