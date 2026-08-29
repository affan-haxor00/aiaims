import { promises as fs } from "fs"
import fsSync from "fs"
import path from "path"
import { put, get } from "@vercel/blob"
import {
  parseWorkbookBuffer,
  parseWorkbookAllSheets,
  buildWorkbookBuffer,
  buildMultiSheetWorkbookBuffer,
} from "./excel"
import { withFileLock } from "./file-lock"

/**
 * Storage layer backed entirely by Excel (`.xlsx`) workbooks.
 *
 * There is no database — each table is a single portable workbook. In
 * production the workbooks live in **Vercel Blob** (private storage), because
 * Vercel's serverless filesystem is read-only and cannot persist writes. In
 * local development (no BLOB_READ_WRITE_TOKEN) it transparently falls back to
 * reading/writing the `data/` folder on disk so the app still runs offline.
 *
 * The public API (`ensureTable`, `readTable`, `mutateTable`, `appendRow`,
 * `ensureAllTables`, and the table definitions) is unchanged and already
 * async, so the rest of the app does not need to know how storage works
 * underneath.
 */
export const DATA_DIR = process.env.AIAIMS_DATA_DIR || path.join(process.cwd(), "data")

/** Pathname prefix used for every workbook inside the Blob store. */
const BLOB_PREFIX = "data/"

/** Whether we can talk to Vercel Blob (token is injected by the integration). */
function blobEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN)
}

export type Column<T> = { key: keyof T & string; header: string }

export interface TableDef<T> {
  file: string
  columns: Column<T>[]
}

/** Logical table name from a file name, e.g. "students.xlsx" -> "students". */
function tableName<T>(table: TableDef<T>): string {
  return table.file.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_]/g, "_")
}

/** Blob pathname for a table, e.g. "data/students.xlsx". */
function blobPath<T>(table: TableDef<T>): string {
  return `${BLOB_PREFIX}${table.file}`
}

/** Local disk path (dev fallback + seed source). */
function localPath<T>(table: TableDef<T>): string {
  return path.join(DATA_DIR, table.file)
}

function ensureDataDir(): void {
  fsSync.mkdirSync(DATA_DIR, { recursive: true })
}

// ---------------------------------------------------------------------------
// Blob buffer I/O
//
// Blob is the source of truth in production. We keep a small per-instance
// cache of the workbook buffers so a warm function does not re-download on
// every read; the cache is invalidated whenever we write.
// ---------------------------------------------------------------------------

const bufferCache = new Map<string, Buffer>()

/** Consume a ReadableStream fully into a Buffer. */
async function streamToBuffer(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) chunks.push(value)
  }
  return Buffer.concat(chunks)
}

/**
 * Read a table workbook buffer from Blob (private) or null if it doesn't
 * exist. Workbooks hold password hashes and student PII, so they are stored
 * privately and read through `get()` — never via a public URL.
 */
async function readBlobBuffer<T>(table: TableDef<T>): Promise<Buffer | null> {
  const key = blobPath(table)
  if (bufferCache.has(key)) return bufferCache.get(key)!

  const result = await get(key, { access: "private", useCache: false })
  if (!result || result.statusCode !== 200 || !result.stream) return null

  const buf = await streamToBuffer(result.stream)
  bufferCache.set(key, buf)
  return buf
}

/** Write a table workbook buffer to Blob (private) and refresh the cache. */
async function writeBlobBuffer<T>(table: TableDef<T>, buf: Buffer): Promise<void> {
  const key = blobPath(table)
  await put(key, buf, {
    access: "private",
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 0,
  })
  bufferCache.set(key, buf)
}

// ---------------------------------------------------------------------------
// Unified buffer read/write (Blob in prod, disk in dev)
// ---------------------------------------------------------------------------

async function readBuffer<T>(table: TableDef<T>): Promise<Buffer | null> {
  if (blobEnabled()) return readBlobBuffer(table)

  const p = localPath(table)
  if (!fsSync.existsSync(p)) return null
  try {
    return await fs.readFile(p)
  } catch {
    return null
  }
}

async function writeBuffer<T>(table: TableDef<T>, buf: Buffer): Promise<void> {
  if (blobEnabled()) {
    await writeBlobBuffer(table, buf)
    return
  }
  ensureDataDir()
  await fs.writeFile(localPath(table), buf)
}

/** Read the bundled seed workbook (shipped in `data/`), if present. */
function readSeedBuffer<T>(table: TableDef<T>): Buffer | null {
  const p = localPath(table)
  if (!fsSync.existsSync(p)) return null
  try {
    return fsSync.readFileSync(p)
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Per-subject marks partitioning
//
// Marks are NOT stored as one flat sheet. The `marks.xlsx` workbook holds one
// worksheet per subject, so no two subjects' marks ever live together. On read
// we union every worksheet back into one logical list, so callers keep using
// `readTable(marksTable)` / `mutateTable(marksTable, ...)` exactly as before.
// ---------------------------------------------------------------------------

const MARKS_UNKNOWN_SUBJECT = "unassigned"

/** True for the marks table, which is stored partitioned by subject. */
function isMarksTable<T>(table: TableDef<T>): boolean {
  return tableName(table) === "marks"
}

/** The subject id a mark row belongs to (falls back to a shared "unassigned"). */
function markSubjectId<T>(row: T): string {
  const sid = String((row as Record<string, unknown>).subjectId ?? "").trim()
  return sid || MARKS_UNKNOWN_SUBJECT
}

/** Map an array-of-arrays sheet (headers + rows) into typed objects. */
function aoaToObjects<T>(table: TableDef<T>, aoa: string[][]): T[] {
  if (aoa.length < 2) return []
  const headers = aoa[0]
  return aoa.slice(1).map((row) => {
    const obj = {} as Record<string, string>
    for (const col of table.columns) {
      const idx = headers.indexOf(col.header)
      obj[col.key] = idx >= 0 && row[idx] !== undefined ? String(row[idx]) : ""
    }
    return normalizeRecord(obj as T)
  })
}

/** Convert a typed object into a row of cell strings in column order. */
function objectToRow<T>(table: TableDef<T>, row: T): string[] {
  return table.columns.map((c) => {
    const v = (row as Record<string, unknown>)[c.key]
    return v === undefined || v === null ? "" : String(v)
  })
}

/** Build the partitioned (one-worksheet-per-subject) marks workbook buffer. */
function buildMarksBuffer<T>(table: TableDef<T>, rows: T[]): Buffer {
  const header = table.columns.map((c) => c.header)

  // Group rows by their subject id, preserving first-seen order.
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const sid = markSubjectId(row)
    const group = groups.get(sid) ?? []
    group.push(row)
    groups.set(sid, group)
  }

  const sheets =
    groups.size === 0
      ? [{ name: "Sheet1", aoa: [header] }]
      : [...groups.entries()].map(([sid, groupRows]) => {
          const first = (groupRows[0] ?? {}) as Record<string, unknown>
          const label =
            String(first.subjectCode ?? "").trim() ||
            String(first.subjectName ?? "").trim() ||
            (sid === MARKS_UNKNOWN_SUBJECT ? "Unassigned" : sid)
          const body = groupRows.map((row) => objectToRow(table, row))
          return { name: label, aoa: [header, ...body] }
        })

  return buildMultiSheetWorkbookBuffer(sheets)
}

/** Read every worksheet of the marks workbook and union into one list. */
async function readMarks<T>(table: TableDef<T>): Promise<T[]> {
  const buf = await readBuffer(table)
  if (!buf) return []
  try {
    const aoa = parseWorkbookAllSheets(buf)
    return aoaToObjects(table, aoa)
  } catch {
    return []
  }
}

// ---------------------------------------------------------------------------
// Table creation
// ---------------------------------------------------------------------------

const readyTables = new Set<string>()

/**
 * Ensure the table workbook exists in storage. If it is missing we seed it
 * from the bundled `data/*.xlsx` file (so existing records survive the move to
 * Blob); otherwise we create an empty, headers-only workbook.
 */
export async function ensureTable<T>(table: TableDef<T>): Promise<void> {
  const name = tableName(table)
  if (readyTables.has(name)) return

  const existing = await readBuffer(table)
  if (!existing) {
    const seed = readSeedBuffer(table)
    if (seed) {
      await writeBuffer(table, seed)
    } else if (isMarksTable(table)) {
      await writeBuffer(table, buildMarksBuffer(table, []))
    } else {
      const header = table.columns.map((c) => c.header)
      await writeBuffer(table, buildWorkbookBuffer([header]))
    }
  }

  readyTables.add(name)
}

// ---------------------------------------------------------------------------
// Read / write
// ---------------------------------------------------------------------------

/** Read all rows of a table as typed objects. */
export async function readTable<T>(table: TableDef<T>): Promise<T[]> {
  await ensureTable(table)
  if (isMarksTable(table)) return readMarks(table)

  const buf = await readBuffer(table)
  if (!buf) return []
  try {
    const aoa = parseWorkbookBuffer(buf)
    return aoaToObjects(table, aoa)
  } catch {
    return []
  }
}

/** Build the workbook buffer for a flat (non-marks) table. */
function buildFlatBuffer<T>(table: TableDef<T>, rows: T[]): Buffer {
  const header = table.columns.map((c) => c.header)
  const body = rows.map((row) => objectToRow(table, row))
  return buildWorkbookBuffer([header, ...body])
}

/**
 * Safely mutate a table: read latest -> apply updater -> write, all inside a
 * per-file lock so concurrent writers can't corrupt the workbook or clobber
 * each other's changes.
 */
export async function mutateTable<T, R = any>(
  table: TableDef<T>,
  updater: (rows: T[]) => { rows: T[]; result: R | any },
): Promise<R> {
  await ensureTable(table)
  return withFileLock(table.file, async () => {
    if (isMarksTable(table)) {
      const current = await readMarks(table)
      const { rows, result } = updater(current)
      await writeBuffer(table, buildMarksBuffer(table, rows.map(normalizeRecord)))
      return result
    }

    const current = await readTable(table)
    const { rows, result } = updater(current)
    // Normalize legacy and newly-written academic dimensions at the boundary.
    await writeBuffer(table, buildFlatBuffer(table, rows.map(normalizeRecord)))
    return result
  })
}

/** Append a single row (convenience wrapper around mutateTable). */
export async function appendRow<T>(table: TableDef<T>, row: T): Promise<void> {
  await mutateTable(table, (rows) => ({ rows: [...rows, row], result: undefined }))
}

// ---------------------------------------------------------------------------
// Table definitions — headers still match the spec so exported files align.
// ---------------------------------------------------------------------------

import type { Student, Staff, Subject, Assignment, Mark, AuditLog, PasswordResetToken } from "./types"
import { normalizeAcademicYear, normalizeDepartment, normalizeSemester } from "./semesters"

function normalizeRecord<T>(row: T): T {
  const value = { ...(row as Record<string, unknown>) }
  if ("semester" in value) value.semester = normalizeSemester(value.semester)
  if ("academicYear" in value) value.academicYear = normalizeAcademicYear(value.academicYear)
  if ("department" in value) value.department = normalizeDepartment(value.department)
  if ("departmentName" in value) value.departmentName = normalizeDepartment(value.departmentName)
  return value as T
}

export const studentsTable: TableDef<Student> = {
  file: "students.xlsx",
  columns: [
    { key: "studentId", header: "Student ID" },
    { key: "rollNumber", header: "Roll Number" },
    { key: "enrollmentNumber", header: "Enrollment Number" },
    { key: "studentName", header: "Student Name" },
    { key: "email", header: "Email" },
    { key: "course", header: "Course" },
    { key: "semester", header: "Semester" },
    { key: "division", header: "Division" },
    { key: "academicYear", header: "Academic Year" },
    { key: "departmentId", header: "Specialization ID" },
    { key: "departmentName", header: "Specialization Name" },
  ],
}

export const passwordResetTokensTable: TableDef<PasswordResetToken> = {
  file: "password-reset-tokens.xlsx",
  columns: [
    { key: "tokenId", header: "Token ID" },
    { key: "staffId", header: "Staff ID" },
    { key: "tokenHash", header: "Token Hash" },
    { key: "expiresAt", header: "Expires At" },
    { key: "usedAt", header: "Used At" },
    { key: "createdAt", header: "Created At" },
  ],
}

export const staffTable: TableDef<Staff> = {
  file: "staff.xlsx",
  columns: [
    { key: "staffId", header: "Staff ID" },
    { key: "fullName", header: "Full Name" },
    { key: "email", header: "Email" },
    { key: "mobile", header: "Mobile" },
    { key: "employeeId", header: "Employee ID" },
    { key: "department", header: "Specialization" },
    { key: "qualification", header: "Qualification" },
    { key: "passwordHash", header: "Password Hash" },
    { key: "role", header: "Role" },
    { key: "status", header: "Status" },
    { key: "registrationDate", header: "Registration Date" },
  ],
}

export const subjectsTable: TableDef<Subject> = {
  file: "subjects.xlsx",
  columns: [
    { key: "subjectId", header: "Subject ID" },
    { key: "subjectName", header: "Subject Name" },
    { key: "subjectCode", header: "Subject Code" },
    { key: "course", header: "Course" },
    { key: "semester", header: "Semester" },
    { key: "division", header: "Division" },
    { key: "academicYear", header: "Academic Year" },
    { key: "departmentId", header: "Specialization ID" },
    { key: "departmentName", header: "Specialization Name" },
    { key: "maximumMarks", header: "Maximum Marks" },
    { key: "passingMarks", header: "Passing Marks" },
    { key: "internalComponents", header: "Internal Components" },
    { key: "endSemesterComponents", header: "End Semester Components" },
  ],
}

export const assignmentsTable: TableDef<Assignment> = {
  file: "assignments.xlsx",
  columns: [
    { key: "assignmentId", header: "Assignment ID" },
    { key: "staffId", header: "Staff ID" },
    { key: "staffName", header: "Staff Name" },
    { key: "subjectId", header: "Subject ID" },
    { key: "subjectName", header: "Subject Name" },
    { key: "subjectCode", header: "Subject Code" },
    { key: "course", header: "Course" },
    { key: "semester", header: "Semester" },
    { key: "division", header: "Division" },
    { key: "academicYear", header: "Academic Year" },
    { key: "departmentId", header: "Specialization ID" },
    { key: "departmentName", header: "Specialization Name" },
    { key: "assignedDate", header: "Assigned Date" },
    { key: "assignedBy", header: "Assigned By" },
  ],
}

export const marksTable: TableDef<Mark> = {
  file: "marks.xlsx",
  columns: [
    { key: "markId", header: "Mark ID" },
    { key: "studentId", header: "Student ID" },
    { key: "rollNumber", header: "Roll Number" },
    { key: "enrollmentNumber", header: "Enrollment Number" },
    { key: "studentName", header: "Student Name" },
    { key: "subjectId", header: "Subject ID" },
    { key: "subjectName", header: "Subject Name" },
    { key: "subjectCode", header: "Subject Code" },
    { key: "staffId", header: "Staff ID" },
    { key: "staffName", header: "Staff Name" },
    { key: "marks", header: "Marks" },
    { key: "assessmentData", header: "Assessment Data" },
    { key: "componentId", header: "Component ID" },
    { key: "componentName", header: "Component Name" },
    { key: "maximumMarks", header: "Maximum Marks" },
    { key: "status", header: "Status" },
    { key: "submittedDate", header: "Submitted Date" },
    { key: "frozenDate", header: "Frozen Date" },
    { key: "lastUpdated", header: "Last Updated" },
  ],
}

export const auditTable: TableDef<AuditLog> = {
  file: "audit_logs.xlsx",
  columns: [
    { key: "logId", header: "Log ID" },
    { key: "userId", header: "User ID" },
    { key: "userName", header: "User Name" },
    { key: "role", header: "Role" },
    { key: "action", header: "Action" },
    { key: "description", header: "Description" },
    { key: "studentId", header: "Student ID" },
    { key: "subjectId", header: "Subject ID" },
    { key: "date", header: "Date" },
    { key: "time", header: "Time" },
    { key: "ipAddress", header: "IP Address" },
  ],
}

/** Create all data workbooks up front (idempotent). */
export async function ensureAllTables(): Promise<void> {
  await ensureTable(studentsTable)
  await ensureTable(staffTable)
  await ensureTable(subjectsTable)
  await ensureTable(assignmentsTable)
  await ensureTable(marksTable)
  await ensureTable(auditTable)
  await ensureTable(passwordResetTokensTable)
}
