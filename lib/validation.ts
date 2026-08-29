export function isEmail(v: unknown): v is string {
  return typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())
}

export function nonEmpty(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0
}

export function normalize(v: unknown): string {
  return typeof v === "string" ? v.trim() : ""
}

/** Validate a marks value against a maximum. Returns an error string or null. */
export function validateMarks(marks: unknown, maximum: number): string | null {
  const n = Number(marks)
  if (marks === "" || marks === null || marks === undefined) return "Marks are required"
  if (!Number.isFinite(n)) return "Marks must be a number"
  if (n < 0) return "Marks cannot be negative"
  if (n > maximum) return `Marks cannot exceed maximum (${maximum})`
  return null
}

export const STUDENT_HEADERS = [
  "Student ID",
  "Roll Number",
  "Enrollment Number",
  "Student Name",
  "Email",
  "Course",
  "Semester",
  "Division",
  "Academic Year",
]
