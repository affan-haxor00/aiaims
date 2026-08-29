import { handle, ok, fail } from "@/lib/api"
import { readTable, mutateTable, studentsTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { makeId } from "@/lib/ids"
import { nonEmpty, isEmail, normalize } from "@/lib/validation"
import type { Student } from "@/lib/types"
import { getErpConfig } from "@/lib/erp-config"
import { normalizeSemester } from "@/lib/semesters"

export async function GET() {
  return handle(async () => {
    await requireRole("Admin")
    const students = await readTable(studentsTable)
    return ok({ students })
  })
}

async function parseStudent(body: Record<string, unknown>): Promise<{ student: Omit<Student, "studentId">; error?: string }> {
  const student = {
    rollNumber: normalize(body.rollNumber),
    enrollmentNumber: normalize(body.enrollmentNumber),
    studentName: normalize(body.studentName),
    email: normalize(body.email),
    course: normalize(body.course),
    semester: normalizeSemester(body.semester),
    division: normalize(body.division),
    academicYear: normalize(body.academicYear),
    departmentId: normalize(body.departmentId),
    departmentName: normalize(body.departmentName),
  }
  const config = await getErpConfig()
  const department = config.departments.find((item: { listId: string }) => item.listId === student.departmentId) ||
    config.departments.find((item: { name: string }) => item.name.toLowerCase() === student.departmentName.toLowerCase())
  const fallback = config.departments[0]
  if (!department && !fallback) return { student, error: "A valid specialization list is required." }
  const selectedDepartment = department || fallback
  student.departmentId = selectedDepartment.listId
  student.departmentName = selectedDepartment.name
  if (!["2026-27", "2028-29", "2029-30"].includes(student.academicYear)) return { student, error: "A valid academic year is required." }
  if (!nonEmpty(student.rollNumber)) return { student, error: "Roll number is required." }
  if (!nonEmpty(student.enrollmentNumber)) return { student, error: "Enrollment number is required." }
  if (!nonEmpty(student.studentName)) return { student, error: "Student name is required." }
  if (student.email && !isEmail(student.email)) return { student, error: "Email is invalid." }
  if (!nonEmpty(student.course)) return { student, error: "Course is required." }
  if (!nonEmpty(student.semester)) return { student, error: "Semester is required." }
  if (!student.semester) return { student, error: "Semester must be Semester 1, Semester 2, Semester 3, or Semester 4." }
  if (!nonEmpty(student.division)) return { student, error: "Division is required." }
  if (!nonEmpty(student.academicYear)) return { student, error: "Academic year is required." }
  return { student }
}

export async function POST(req: Request) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const body = await req.json().catch(() => ({}))
    const { student, error } = await parseStudent(body)
    if (error) return fail(error)

    const created: Student = { studentId: makeId("STU"), ...student }
    const res = await mutateTable(studentsTable, (rows) => {
      if (rows.some((s) => s.enrollmentNumber.toLowerCase() === student.enrollmentNumber.toLowerCase())) {
        return { rows, result: { error: "A student with this enrollment number already exists." } }
      }
      return { rows: [...rows, created], result: { error: null as string | null } }
    })
    if (res.error) return fail(res.error, 409)

    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Student Update",
      description: `Added student ${created.studentName} (${created.enrollmentNumber})`,
      studentId: created.studentId,
      ipAddress: clientIp(req),
    })
    return ok({ student: created })
  })
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const body = await req.json().catch(() => ({}))
    const studentId = normalize(body.studentId)
    if (!studentId) return fail("Student id is required.")
    const { student, error } = await parseStudent(body)
    if (error) return fail(error)

    const res = await mutateTable(studentsTable, (rows) => {
      const idx = rows.findIndex((s) => s.studentId === studentId)
      if (idx === -1) return { rows, result: { error: "Student not found" } }
      if (
        rows.some(
          (s, i) => i !== idx && s.enrollmentNumber.toLowerCase() === student.enrollmentNumber.toLowerCase(),
        )
      ) {
        return { rows, result: { error: "Another student already uses this enrollment number." } }
      }
      const next = [...rows]
      next[idx] = { studentId, ...student }
      return { rows: next, result: { error: null as string | null } }
    })
    if (res.error) return fail(res.error, res.error === "Student not found" ? 404 : 409)

    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Student Update",
      description: `Updated student ${student.studentName} (${student.enrollmentNumber})`,
      studentId,
      ipAddress: clientIp(req),
    })
    return ok({ message: "Student updated." })
  })
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const { searchParams } = new URL(req.url)
    const studentId = normalize(searchParams.get("studentId"))
    if (!studentId) return fail("Student id is required.")

    const res = await mutateTable(studentsTable, (rows) => {
      const target = rows.find((s) => s.studentId === studentId)
      if (!target) return { rows, result: { error: "Student not found", target: null } }
      return {
        rows: rows.filter((s) => s.studentId !== studentId),
        result: { error: null as string | null, target },
      }
    })
    if (res.error || !res.target) return fail(res.error || "Student not found", 404)

    await logAudit({
      userId: admin.staffId,
      userName: admin.fullName,
      role: "Admin",
      action: "Student Update",
      description: `Deleted student ${res.target.studentName} (${res.target.enrollmentNumber})`,
      studentId,
      ipAddress: clientIp(req),
    })
    return ok({ message: "Student deleted." })
  })
}
