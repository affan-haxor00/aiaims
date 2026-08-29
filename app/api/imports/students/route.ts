import { handle, ok, fail } from "@/lib/api"
import { mutateTable, studentsTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { makeId } from "@/lib/ids"
import { getErpConfig } from "@/lib/erp-config"
import { parseWorkbookBuffer } from "@/lib/excel"
import { isEmail, nonEmpty, normalize } from "@/lib/validation"
import { normalizeAcademicYear, normalizeDepartment, normalizeSemester } from "@/lib/semesters"
import type { Student } from "@/lib/types"

type Draft = Omit<Student, "studentId">

const HEADER_ALIASES: Record<string, string[]> = {
  rollNumber: ["roll number", "roll no", "roll no.", "roll", "rollnumber", "registration no", "registration number", "registration"],
  enrollmentNumber: ["enrollment number", "enrollment no", "enrollment no.", "enrollment", "enrollmentnumber", "enrolment number", "enrolment no", "mu number", "mu no", "mu no."],
  studentName: ["student name", "name", "student", "studentname"],
  email: ["email", "email id", "email address", "mail"],
  course: ["course", "course name", "program", "programme", "specialization", "specialisation"],
  semester: ["semester", "sem", "sem no", "semester no"],
  division: ["division", "div", "section"],
  academicYear: ["academic year", "academic session", "session", "year"],
}

const REQUIRED_FIELDS = ["rollNumber", "enrollmentNumber", "studentName", "course"]
const IMPORT_DEFAULTS = { semester: "1", division: "A", academicYear: "2025-26" }

function cleanHeader(value: string) {
  return value.trim().toLowerCase().replace(/[._-]+/g, " ").replace(/\s+/g, " ")
}

function canonicalHeaders(headers: string[]) {
  return headers.map((header) => {
    const cleaned = cleanHeader(String(header ?? ""))
    const compact = cleaned.replace(/[^a-z0-9]/g, "")
    const match = Object.entries(HEADER_ALIASES).find(([, aliases]) =>
      aliases.some((alias) => {
        const aliasCleaned = cleanHeader(alias)
        const aliasCompact = aliasCleaned.replace(/[^a-z0-9]/g, "")
        return aliasCleaned === cleaned || aliasCompact === compact
      }),
    )
    return match?.[0] || cleaned
  })
}

interface RowError {
  row: number
  message: string
}

function validateDraft(d: Draft): string | null {
  if (!nonEmpty(d.rollNumber)) return "Roll number is required"
  if (!nonEmpty(d.enrollmentNumber)) return "Enrollment number is required"
  if (!nonEmpty(d.studentName)) return "Student name is required"
  if (d.email && !isEmail(d.email)) return "Email is invalid"
  if (!nonEmpty(d.course)) return "Course is required"
  if (!nonEmpty(d.semester)) return "Semester is required"
  if (!nonEmpty(d.division)) return "Division is required"
  if (!nonEmpty(d.academicYear)) return "Academic year is required"
  return null
}

function draftFromRow(headers: string[], row: string[]): Draft {
  const get = (field: string) => {
    const i = headers.indexOf(field)
    return i >= 0 && row[i] !== undefined ? normalize(row[i]) : ""
  }
  return {
    rollNumber: get("rollNumber"),
    enrollmentNumber: get("enrollmentNumber"),
    studentName: get("studentName"),
    email: get("email"),
    course: get("course"),
    semester: normalizeSemester(get("semester") || IMPORT_DEFAULTS.semester),
    division: get("division") || IMPORT_DEFAULTS.division,
    academicYear: normalizeAcademicYear(get("academicYear") || IMPORT_DEFAULTS.academicYear),
    departmentId: "",
    departmentName: normalizeDepartment(""),
  }
}

// Multipart file upload -> validate & preview (no write).
async function preview(req: Request) {
  const form = await req.formData()
  const file = form.get("file")
  if (!(file instanceof File)) return fail("No file uploaded.")
  const buf = Buffer.from(await file.arrayBuffer())

  let aoa: string[][]
  try {
    aoa = parseWorkbookBuffer(buf)
  } catch {
    return fail("Could not read the file. Please upload a valid .xlsx file.")
  }
  if (aoa.length === 0) return fail("The file is empty.")

  const headerIndex = aoa.slice(0, 5).findIndex((row) => {
    const detected = canonicalHeaders(row.map((h) => h.trim()))
    return REQUIRED_FIELDS.filter((field) => detected.includes(field)).length >= 3
  })
  const actualHeaderIndex = headerIndex >= 0 ? headerIndex : 0
  const originalHeaders = aoa[actualHeaderIndex].map((h) => h.trim())
  const headers = canonicalHeaders(originalHeaders)
  const missingHeaders = REQUIRED_FIELDS.filter((field) => !headers.includes(field))
  if (missingHeaders.length > 0) {
    const labels = missingHeaders.map((field) => HEADER_ALIASES[field][0])
    return ok({
      headersOk: false,
      missingHeaders: labels,
      valid: [],
      errors: [{ row: actualHeaderIndex + 1, message: `Required columns not found. Detected: ${originalHeaders.join(", ") || "none"}` }],
      duplicateCount: 0,
      totalRows: 0,
    })
  }

  const valid: Draft[] = []
  const errors: RowError[] = []
  const seen = new Set<string>()

  // Dedup against existing students is scoped to the chosen department at commit time,
  // so the same student can belong to both their own department list and the Common list.
  // Here we only reject validation failures and duplicate rows within the same file.
  const dataRows = aoa.slice(actualHeaderIndex + 1).filter((r) => r.some((c) => normalize(c) !== ""))
  dataRows.forEach((row, i) => {
    const rowNum = i + actualHeaderIndex + 2 // account for header row + 1-based
    const draft = draftFromRow(headers, row)
    const err = validateDraft(draft)
    if (err) {
      errors.push({ row: rowNum, message: err })
      return
    }
    const key = draft.enrollmentNumber.toLowerCase()
    if (seen.has(key)) {
      errors.push({ row: rowNum, message: `Duplicate enrollment number in file: ${draft.enrollmentNumber}` })
      return
    }
    seen.add(key)
    valid.push(draft)
  })

  return ok({
    headersOk: true,
    missingHeaders: [],
    valid,
    errors,
    duplicateCount: 0,
    totalRows: dataRows.length,
  })
}

// JSON commit -> re-validate and write.
async function commit(req: Request, admin: { staffId: string; fullName: string }) {
  const body = await req.json().catch(() => ({}))
  const rows: Draft[] = Array.isArray(body.rows) ? body.rows : []
  if (rows.length === 0) return fail("No rows to import.")

  const departmentId = normalize(body.departmentId)
  const departmentName = normalizeDepartment(body.departmentName)
  const academicYear = normalizeAcademicYear(body.academicYear)
  if (!academicYear) return fail("Select a valid academic year before importing.")
  // The admin picks one semester in the import dialog; it overrides every row.
  const semester = normalizeSemester(body.semester)
  if (!semester) return fail("Select a valid semester before importing.")
  const config = await getErpConfig()
  const department = config.departments.find((item: { listId: string; active: string; name: string }) => item.listId === departmentId && item.active !== "false")
  if (!department) return fail("Select a valid active department before importing.")
  if (departmentName && departmentName !== department.name) return fail("The selected department is invalid.")

  const drafts: Draft[] = rows.map((r) => ({
    rollNumber: normalize(r.rollNumber),
    enrollmentNumber: normalize(r.enrollmentNumber),
    studentName: normalize(r.studentName),
    email: normalize(r.email),
    course: normalize(r.course),
    semester,
    division: normalize(r.division),
    academicYear,
    departmentId,
    departmentName: normalizeDepartment(department.name),
  }))

  const res = await mutateTable(studentsTable, (current) => {
    // Dedup is scoped to the chosen department, so a student can be added to the Common
    // list even if they already exist in their own department list.
    const existingInDept = new Set(
      current
        .filter((s) => normalize(s.departmentId).toLowerCase() === departmentId.toLowerCase())
        .map((s) => s.enrollmentNumber.toLowerCase()),
    )
    const seen = new Set<string>()
    const toAdd: Student[] = []
    let skipped = 0
    for (const d of drafts) {
      if (validateDraft(d)) {
        skipped++
        continue
      }
      const key = d.enrollmentNumber.toLowerCase()
      if (seen.has(key) || existingInDept.has(key)) {
        skipped++
        continue
      }
      seen.add(key)
      toAdd.push({ studentId: makeId("STU"), ...d })
    }
    return { rows: [...current, ...toAdd], result: { imported: toAdd.length, skipped } }
  })

  await logAudit({
    userId: admin.staffId,
    userName: admin.fullName,
    role: "Admin",
    action: "Student Import",
    description: `Imported ${res.imported} student(s) from Excel (${res.skipped} skipped)`,
    ipAddress: clientIp(req),
  })

  return ok({ imported: res.imported, skipped: res.skipped })
}

export async function POST(req: Request) {
  return handle(async () => {
    const admin = await requireRole("Admin")
    const contentType = req.headers.get("content-type") || ""
    if (contentType.includes("application/json")) {
      return commit(req, admin)
    }
    return preview(req)
  })
}
