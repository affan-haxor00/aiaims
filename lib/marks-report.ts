import type { Mark, Student, Subject } from "./types"
import { normalizeSemester } from "./semesters"

/**
 * Marks report builder.
 *
 * Reconstructs the full academic picture for a subject (or a whole cohort)
 * straight from the stored marks rows and the subject component configuration,
 * so the export can render Internal Assessment, its component/CO breakdown, the
 * End Semester Examination, its breakdown, every supplementary attempt, and the
 * final marks — exactly as the app itself computes them.
 *
 * Passing threshold matches the rest of the app: 50% of an assessment maximum.
 */

export type ResultCategory = "pass" | "supp1" | "supp2" | "supp3" | "fail" | "none"

export interface SubComponentConfig {
  subcomponentId: string
  subcomponentName: string
  maximumMarks: string
  co: string
}
export interface ComponentConfig {
  componentId: string
  componentName: string
  maximumMarks: string
  subcomponents?: SubComponentConfig[]
}

/** A leaf marks column: either a standalone component or a CO subcomponent. */
export interface LeafColumn {
  id: string
  /** Short label for the column header. */
  label: string
  /** CO tag, e.g. "CO1" (empty when the leaf is not CO-mapped). */
  co: string
  max: number
}

export interface StudentReport {
  serial: number
  studentId: string
  rollNumber: string
  enrollmentNumber: string
  studentName: string
  semester: string
  specialization: string
  course: string
  academicYear: string

  internalMax: number
  internalTotal: number | null
  internalLeaves: Array<{ id: string; marks: number | null }>

  endMax: number
  endBaseTotal: number | null
  endLeaves: Array<{ id: string; marks: number | null }>

  supplementary: Array<{ attempt: number; marks: number; max: number; passed: boolean }>
  effectiveEnd: number | null

  finalMax: number
  finalMarks: number | null
  passingMarks: number

  hasMarks: boolean
  result: ResultCategory
  resultLabel: string
}

export interface SubjectReport {
  subject: Subject
  internalColumns: LeafColumn[]
  endColumns: LeafColumn[]
  maxSupplementary: number
  internalMax: number
  endMax: number
  finalMax: number
  passingMarks: number
  students: StudentReport[]
}

export function parseComponents(value: unknown): ComponentConfig[] {
  if (Array.isArray(value)) return value as ComponentConfig[]
  if (typeof value !== "string" || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? (parsed as ComponentConfig[]) : []
  } catch {
    return []
  }
}

/** Build the ordered leaf columns for one assessment from its configuration. */
function leafColumns(
  components: ComponentConfig[],
  fallbackId: string,
  fallbackName: string,
  fallbackMax: number,
): LeafColumn[] {
  if (!components.length) {
    return [{ id: fallbackId, label: fallbackName, co: "", max: fallbackMax }]
  }
  const leaves: LeafColumn[] = []
  for (const component of components) {
    const subs = component.subcomponents ?? []
    if (subs.length) {
      for (const sub of subs) {
        leaves.push({
          id: sub.subcomponentId,
          label: `${component.componentName} · ${sub.subcomponentName}`,
          co: sub.co || "",
          max: Number(sub.maximumMarks || 0),
        })
      }
    } else {
      leaves.push({
        id: component.componentId,
        label: component.componentName,
        co: "",
        max: Number(component.maximumMarks || 0),
      })
    }
  }
  return leaves
}

export function internalMaxOf(subject: Subject, internalColumns: LeafColumn[]): number {
  const configured = Number(subject.internalAssessmentMaximum || 0)
  if (configured > 0) return configured
  const fromColumns = internalColumns.reduce((sum, column) => sum + column.max, 0)
  return fromColumns > 0 ? fromColumns : 20
}

export function endMaxOf(subject: Subject, internalMax: number, endColumns: LeafColumn[]): number {
  const configured = Number(subject.endSemesterMaximum || 0)
  if (configured > 0) return configured
  const fromColumns = endColumns.reduce((sum, column) => sum + column.max, 0)
  if (fromColumns > 0) return fromColumns
  return Math.max(Number(subject.maximumMarks || 100) - internalMax, 0)
}

function classifyResult(
  hasMarks: boolean,
  endBaseTotal: number | null,
  endMax: number,
  supplementary: StudentReport["supplementary"],
): { category: ResultCategory; label: string } {
  if (!hasMarks || endBaseTotal === null) return { category: "none", label: "—" }
  const passMark = 0.5 * endMax
  if (endBaseTotal >= passMark) return { category: "pass", label: "Pass" }
  const cleared = supplementary.find((s) => s.passed)
  if (cleared) {
    if (cleared.attempt === 1) return { category: "supp1", label: "Pass (Supplementary 1)" }
    if (cleared.attempt === 2) return { category: "supp2", label: "Pass (Supplementary 2)" }
    return { category: "supp3", label: `Pass (Supplementary ${cleared.attempt})` }
  }
  return { category: "fail", label: "Fail" }
}

/**
 * Build a full subject report: the leaf column layout plus one computed row per
 * student in the subject's cohort (students without marks are included with
 * blank values so the export is a complete class list).
 */
export function buildSubjectReport(subject: Subject, cohortStudents: Student[], marks: Mark[]): SubjectReport {
  const internalConfig = parseComponents(subject.internalComponents)
  const endConfig = parseComponents(subject.endSemesterComponents)
  const internalColumns = leafColumns(internalConfig, "internal-assessment", "Internal Assessment", Number(subject.internalAssessmentMaximum || 20))
  const internalMax = internalMaxOf(subject, internalColumns)
  const endColumns = leafColumns(endConfig, "end-semester-examination", "End Semester Examination", 0)
  const endMax = endMaxOf(subject, internalMax, endColumns)
  // When the end-semester assessment has no configured breakdown, the single
  // fallback leaf should carry the real end-semester maximum (not 0).
  if (!endConfig.length && endColumns.length === 1) endColumns[0].max = endMax
  if (!internalConfig.length && internalColumns.length === 1) internalColumns[0].max = internalMax
  const finalMax = internalMax + endMax
  const passingMarks = Number(subject.passingMarks || 0) || Math.ceil(0.4 * finalMax)

  // Index this subject's marks by student.
  const subjectMarks = marks.filter((m) => m.subjectId === subject.subjectId)
  const byStudent = new Map<string, Mark[]>()
  for (const mark of subjectMarks) {
    byStudent.set(mark.studentId, [...(byStudent.get(mark.studentId) ?? []), mark])
  }

  const sortedStudents = [...cohortStudents].sort((a, b) =>
    (a.rollNumber || "").localeCompare(b.rollNumber || "", undefined, { numeric: true }) ||
    a.studentName.localeCompare(b.studentName),
  )

  let maxSupplementary = 0
  const students: StudentReport[] = sortedStudents.map((student, index) => {
    const rows = byStudent.get(student.studentId) ?? []
    const componentRows = rows.filter((row) => row.componentId && row.componentId !== "total")
    const markFor = (id: string): number | null => {
      const row = componentRows.find((r) => r.componentId === id)
      if (!row || row.marks === "" || row.marks === undefined || row.marks === null) return null
      const value = Number(row.marks)
      return Number.isFinite(value) ? value : null
    }

    const internalLeaves = internalColumns.map((column) => ({ id: column.id, marks: markFor(column.id) }))
    const endLeaves = endColumns.map((column) => ({ id: column.id, marks: markFor(column.id) }))

    const hasInternal = internalLeaves.some((leaf) => leaf.marks !== null)
    const hasEnd = endLeaves.some((leaf) => leaf.marks !== null)
    const hasMarks = hasInternal || hasEnd

    const internalTotal = hasInternal ? internalLeaves.reduce((sum, leaf) => sum + (leaf.marks ?? 0), 0) : null
    const endBaseTotal = hasEnd ? endLeaves.reduce((sum, leaf) => sum + (leaf.marks ?? 0), 0) : null

    const supplementary = componentRows
      .filter((row) => row.componentId && /^supplementary-\d+$/.test(row.componentId))
      .map((row) => {
        const attempt = Number(row.componentId!.split("-")[1])
        const value = Number(row.marks || 0)
        return { attempt, marks: value, max: endMax, passed: endMax > 0 && value >= 0.5 * endMax }
      })
      .sort((a, b) => a.attempt - b.attempt)
    if (supplementary.length) maxSupplementary = Math.max(maxSupplementary, supplementary[supplementary.length - 1].attempt)

    const latestSupp = supplementary[supplementary.length - 1]
    const effectiveEnd = endBaseTotal === null ? null : latestSupp ? latestSupp.marks : endBaseTotal
    const finalMarks = !hasMarks ? null : (internalTotal ?? 0) + (effectiveEnd ?? 0)

    const { category, label } = classifyResult(hasMarks, endBaseTotal, endMax, supplementary)

    return {
      serial: index + 1,
      studentId: student.studentId,
      rollNumber: student.rollNumber,
      enrollmentNumber: student.enrollmentNumber,
      studentName: student.studentName,
      semester: normalizeSemester(student.semester),
      specialization: student.departmentName || student.departmentId || subject.departmentName || "",
      course: student.course,
      academicYear: student.academicYear,
      internalMax,
      internalTotal,
      internalLeaves,
      endMax,
      endBaseTotal,
      endLeaves,
      supplementary,
      effectiveEnd,
      finalMax,
      finalMarks,
      passingMarks,
      hasMarks,
      result: category,
      resultLabel: label,
    }
  })

  return { subject, internalColumns, endColumns, maxSupplementary, internalMax, endMax, finalMax, passingMarks, students }
}
