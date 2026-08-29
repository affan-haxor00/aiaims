export const SEMESTERS = ["Semester 1", "Semester 2", "Semester 3", "Semester 4"] as const
export type Semester = "Semester 1" | "Semester 2" | "Semester 3" | "Semester 4"

/** Store every semester as the same display-safe canonical value. */
export function normalizeSemester(value: unknown): Semester | "" {
  const match = String(value ?? "").trim().match(/(?:semester|sem)?\s*([1-4])\b/i)
  return match ? (`Semester ${match[1]}` as Semester) : ""
}

/** Store academic sessions as YYYY-YY, for example 2025-26. */
export function normalizeAcademicYear(value: unknown): string {
  const raw = String(value ?? "").trim().replace(/[–—]/g, "-").replace(/\s+/g, "")
  const match = raw.match(/^(\d{2,4})[-/]?(\d{2,4})$/)
  if (!match) return ""
  const start = match[1].length === 2 ? 2000 + Number(match[1]) : Number(match[1])
  const end = match[2].length === 4 ? Number(match[2]) % 100 : Number(match[2])
  if (start < 2000 || end !== (start + 1) % 100) return ""
  return `${start}-${String(end).padStart(2, "0")}`
}

/** Normalize department values without allowing duplicate whitespace variants. */
export function normalizeDepartment(value: unknown): string {
  return String(value ?? "").trim().replace(/\s+/g, " ")
}

export function semesterNumber(value: unknown): string {
  const normalized = normalizeSemester(value)
  return normalized ? normalized.replace("Semester ", "") : ""
}
