import { handle, ok, fail } from "@/lib/api"
import { readTable, mutateTable, appendRow, subjectsTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { makeId } from "@/lib/ids"
import { nonEmpty, normalize } from "@/lib/validation"
import { getErpConfig } from "@/lib/erp-config"
import type { Subject } from "@/lib/types"
import { normalizeSemester } from "@/lib/semesters"

export async function GET() {
  return handle(async () => {
    await requireRole("Admin")
    const subjects = await readTable(subjectsTable)
    return ok({ subjects })
  })
}

function parseSubject(body: Record<string, unknown>): { subject: Omit<Subject, "subjectId">; error?: string } {
  const subject = {
    subjectName: normalize(body.subjectName),
    subjectCode: normalize(body.subjectCode),
    course: normalize(body.course),
    semester: normalizeSemester(body.semester),
    division: normalize(body.division),
    academicYear: normalize(body.academicYear),
    departmentId: normalize(body.departmentId),
    departmentName: normalize(body.departmentName),
    maximumMarks: normalize(body.maximumMarks),
    passingMarks: normalize(body.passingMarks),
    internalAssessmentMaximum: normalize(body.internalAssessmentMaximum) || "20",
    endSemesterMaximum: normalize(body.endSemesterMaximum) || "30",
  }
  if (!nonEmpty(subject.subjectName)) return { subject, error: "Subject name is required." }
  if (!nonEmpty(subject.subjectCode)) return { subject, error: "Subject code is required." }
  if (!nonEmpty(subject.course)) return { subject, error: "Course is required." }
  if (!nonEmpty(subject.semester)) return { subject, error: "Semester is required." }
  if (!nonEmpty(subject.division)) return { subject, error: "Division is required." }
  if (!nonEmpty(subject.academicYear)) return { subject, error: "Academic year is required." }
  if (!["2026-27", "2028-29", "2029-30"].includes(subject.academicYear)) return { subject, error: "Select a valid academic year." }
  if (!nonEmpty(subject.departmentId)) return { subject, error: "Specialization is required." }
  if (!["20", "40"].includes(subject.internalAssessmentMaximum)) return { subject, error: "Select 20 or 40 marks for Internal Assessment." }
  if (!["30", "60"].includes(subject.endSemesterMaximum)) return { subject, error: "Select 30 or 60 marks for End Semester Examination." }
  subject.maximumMarks = String(Number(subject.internalAssessmentMaximum) + Number(subject.endSemesterMaximum))
  return { subject }
}

export async function POST(req: Request) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const body = await req.json().catch(() => ({}))
    const { subject, error } = parseSubject(body)
    if (error) return fail(error)
    const config = await getErpConfig()
    const department = config.departments.find((d: { listId: string; name: string; active: string }) => d.listId === subject.departmentId && d.active !== "false")
    if (!department) return fail("Select a valid active department.")
    subject.departmentName = department.name

    const created: Subject = { subjectId: makeId("SUB"), ...subject }
    const res = await mutateTable(subjectsTable, (rows) => {
      if (rows.some((s) => s.subjectCode.toLowerCase() === subject.subjectCode.toLowerCase())) {
        return { rows, result: { error: "A subject with this code already exists." } }
      }
      return { rows: [...rows, created], result: { error: null as string | null } }
    })
    if (res.error) return fail(res.error, 409)

    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Subject Update",
      description: `Created subject ${created.subjectName} (${created.subjectCode})`,
      subjectId: created.subjectId,
      ipAddress: clientIp(req),
    })
    return ok({ subject: created })
  })
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const body = await req.json().catch(() => ({}))
    const subjectId = normalize(body.subjectId)
    if (!subjectId) return fail("Subject id is required.")
    const { subject, error } = parseSubject(body)
    if (error) return fail(error)
    const config = await getErpConfig()
    const department = config.departments.find((d: { listId: string; name: string; active: string }) => d.listId === subject.departmentId && d.active !== "false")
    if (!department) return fail("Select a valid active department.")
    subject.departmentName = department.name

    const res = await mutateTable(subjectsTable, (rows) => {
      const idx = rows.findIndex((s) => s.subjectId === subjectId)
      if (idx === -1) return { rows, result: { error: "Subject not found" } }
      if (
        rows.some(
          (s, i) => i !== idx && s.subjectCode.toLowerCase() === subject.subjectCode.toLowerCase(),
        )
      ) {
        return { rows, result: { error: "Another subject already uses this code." } }
      }
      const next = [...rows]
      next[idx] = { subjectId, ...subject }
      return { rows: next, result: { error: null as string | null } }
    })
    if (res.error) return fail(res.error, res.error === "Subject not found" ? 404 : 409)

    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Subject Update",
      description: `Updated subject ${subject.subjectName} (${subject.subjectCode})`,
      subjectId,
      ipAddress: clientIp(req),
    })
    return ok({ message: "Subject updated." })
  })
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const { searchParams } = new URL(req.url)
    const subjectId = normalize(searchParams.get("subjectId"))
    if (!subjectId) return fail("Subject id is required.")

    const res = await mutateTable(subjectsTable, (rows) => {
      const target = rows.find((s) => s.subjectId === subjectId)
      if (!target) return { rows, result: { error: "Subject not found", target: null } }
      return {
        rows: rows.filter((s) => s.subjectId !== subjectId),
        result: { error: null as string | null, target },
      }
    })
    if (res.error || !res.target) return fail(res.error || "Subject not found", 404)

    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Subject Update",
      description: `Deleted subject ${res.target.subjectName} (${res.target.subjectCode})`,
      subjectId,
      ipAddress: clientIp(req),
    })
    return ok({ message: "Subject deleted." })
  })
}
