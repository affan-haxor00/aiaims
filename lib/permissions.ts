import type { Assignment, Student } from "./types"
import { normalizeSemester } from "./semesters"

/** Does a student belong to the cohort described by an assignment? */
export function studentMatchesAssignment(student: Student, a: Assignment): boolean {
  const normalizeValue = (value: string | undefined) => (value ?? "").trim().toLowerCase()

  // A subject/assignment division of "Both" (or empty) spans every division, so
  // it must match students in A and B alike. Otherwise the division must match
  // exactly. Students never carry the literal value "Both".
  const assignmentDivision = normalizeValue(a.division)
  const divisionMatches =
    assignmentDivision === "" ||
    assignmentDivision === "both" ||
    normalizeValue(student.division) === assignmentDivision

  const sameSemester = normalizeSemester(student.semester) === normalizeSemester(a.semester)
  const sameYear = !a.academicYear || student.academicYear === a.academicYear

  const sameCohort =
    student.course === a.course && sameSemester && divisionMatches && sameYear

  // Assignments are department-scoped, except "Common" which spans every
  // department — a Common subject is treated as belonging to ALL students in
  // the cohort regardless of their specialization/department.
  const isCommon =
    normalizeValue(a.departmentId) === "common" || normalizeValue(a.departmentName) === "common"
  const sameDepartment =
    !a.departmentId ||
    normalizeValue(student.departmentId) === normalizeValue(a.departmentId) ||
    normalizeValue(student.departmentName) === normalizeValue(a.departmentName)

  // Common → every student in the semester/division/year, ignoring BOTH course
  // and department. Common subjects store placeholder course ("MMS") and
  // department ("COMMON") values that no real student carries, so matching on
  // course/department would exclude everyone. Other department-based
  // assignments show that department's students. Legacy assignments without a
  // department retain the original cohort matching.
  if (isCommon) return sameSemester && divisionMatches && sameYear
  return a.departmentId ? sameDepartment : sameCohort
}

/** Filter the students a staff member is allowed to see for an assignment. */
export function studentsForAssignment(students: Student[], a: Assignment): Student[] {
  return students.filter((s) => studentMatchesAssignment(s, a))
}
