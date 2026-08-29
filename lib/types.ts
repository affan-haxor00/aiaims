export type Role = "Admin" | "Staff"
export type StaffStatus = "Pending" | "Approved" | "Rejected"
export type MarkStatus = "Pending" | "Frozen" | "Unfrozen"

export type Semester = "Semester 1" | "Semester 2" | "Semester 3" | "Semester 4"

export interface Student {
  studentId: string
  rollNumber: string
  enrollmentNumber: string
  studentName: string
  email: string
  course: string
  semester: string
  division: string
  academicYear: string
  departmentId?: string
  departmentName?: string
}

export interface Staff {
  staffId: string
  fullName: string
  email: string
  mobile: string
  employeeId: string
  department: string
  specialization?: string
  qualification: string
  passwordHash: string
  role: Role
  status: StaffStatus
  registrationDate: string
}

export interface Subject {
  subjectId: string
  subjectName: string
  subjectCode: string
  course: string
  semester: string
  division: string
  academicYear: string
  departmentId: string
  departmentName: string
  specializationName?: string
  maximumMarks: string
  passingMarks: string
  internalAssessmentMaximum?: string
  endSemesterMaximum?: string
  internalComponents?: { componentId: string; componentName: string; maximumMarks: string; subcomponents?: { subcomponentId: string; subcomponentName: string; maximumMarks: string; co: string }[] }[] | string
  endSemesterComponents?: { componentId: string; componentName: string; maximumMarks: string; subcomponents?: { subcomponentId: string; subcomponentName: string; maximumMarks: string; co: string }[] }[] | string
}

export interface Assignment {
  assignmentId: string
  staffId: string
  staffName: string
  subjectId: string
  subjectName: string
  subjectCode: string
  course: string
  semester: string
  division: string
  academicYear: string
  departmentId?: string
  departmentName?: string
  assignedDate: string
  assignedBy: string
}

export interface Mark {
  markId: string
  studentId: string
  rollNumber: string
  enrollmentNumber: string
  studentName: string
  subjectId: string
  subjectName: string
  subjectCode: string
  staffId: string
  staffName: string
  /** Total marks for this student/subject submission. */
  marks: string
  /** JSON-encoded assessment breakdown; one row is stored per submission. */
  assessmentData?: string
  /** Legacy fields retained so existing rows remain readable. */
  componentId?: string
  componentName?: string
  componentMaximumMarks?: string
  totalMarks?: string
  maximumMarks: string
  status: MarkStatus
  submittedDate: string
  frozenDate: string
  lastUpdated: string
}

export interface PasswordResetToken {
  tokenId: string
  staffId: string
  tokenHash: string
  expiresAt: string
  usedAt: string
  createdAt: string
}

export interface AuditLog {
  logId: string
  userId: string
  userName: string
  role: string
  action: string
  description: string
  studentId: string
  subjectId: string
  date: string
  time: string
  ipAddress: string
}

/** Session payload stored in the signed cookie. */
export interface SessionUser {
  staffId: string
  fullName: string
  email: string
  role: Role
}
