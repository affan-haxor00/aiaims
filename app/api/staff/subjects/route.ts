import { handle, ok, fail } from "@/lib/api"
import { readTable, mutateTable, assignmentsTable, subjectsTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"
import { logAudit, clientIp } from "@/lib/audit"
import { normalize } from "@/lib/validation"
import type { Subject } from "@/lib/types"

type InternalSubcomponent = { subcomponentId: string; subcomponentName: string; maximumMarks: string; co: string }
type InternalComponent = { componentId: string; componentName: string; maximumMarks: string; subcomponents?: InternalSubcomponent[] }
function parseInternalComponents(value: unknown): InternalComponent[] {
  if (Array.isArray(value)) return value as InternalComponent[]
  if (typeof value !== "string" || !value.trim()) return []
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : [] } catch { return [] }
}

export async function GET() {
  return handle(async () => {
    const staff = await requireRole("Staff")
    const [assignments, subjects] = await Promise.all([readTable(assignmentsTable), readTable(subjectsTable)])
    const assignedIds = new Set(assignments.filter((a) => a.staffId === staff.staffId).map((a) => a.subjectId))
    const assignedSubjects = subjects.filter((subject) => assignedIds.has(subject.subjectId)).map((subject) => ({
      ...subject,
      internalComponents: parseInternalComponents(subject.internalComponents),
      endSemesterComponents: parseInternalComponents(subject.endSemesterComponents),
    }))
    return ok({ subjects: assignedSubjects })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const staff = await requireRole("Staff")
    const body = await req.json().catch(() => ({}))
    const subjectId = normalize(body.subjectId)
    const assessmentType = body.assessmentType === "endSemester" ? "endSemester" : "internal"
    const rawComponents: unknown[] = Array.isArray(body.components) ? body.components : Array.isArray(body.internalComponents) ? body.internalComponents : []
    if (!subjectId) return fail("Subject is required.")
    if (rawComponents.length > 6) return fail("You can configure up to six components.")
    const internalComponents = rawComponents.map((rawComponent, index) => {
      const component = (rawComponent && typeof rawComponent === "object" ? rawComponent : {}) as { componentName?: unknown; maximumMarks?: unknown; subcomponents?: unknown[] }
      return {
        componentId: `${assessmentType === "endSemester" ? "end-semester" : "internal"}-component-${index + 1}`,
        componentName: normalize(component.componentName),
        maximumMarks: normalize(component.maximumMarks),
        subcomponents: Array.isArray(component.subcomponents) ? component.subcomponents.slice(0, 6).map((rawSub, subIndex) => {
          const sub = (rawSub && typeof rawSub === "object" ? rawSub : {}) as { subcomponentName?: unknown; maximumMarks?: unknown; co?: unknown }
          return { subcomponentId: `${assessmentType === "endSemester" ? "end-semester" : "internal"}-component-${index + 1}-sub-${subIndex + 1}`, subcomponentName: normalize(sub.subcomponentName), maximumMarks: normalize(sub.maximumMarks), co: normalize(sub.co) }
        }) : [],
      }
    }).filter((component) => component.componentName || component.maximumMarks)
    if (internalComponents.some((component: InternalComponent) => !component.componentName || !/^(?:[1-9]|[1-9][0-9])$/.test(component.maximumMarks))) return fail("Every Internal Assessment component needs a name and positive maximum marks.")
    for (const component of internalComponents) {
      const subs = component.subcomponents ?? []
      if (subs.some((sub) => !sub.subcomponentName || !/^(?:[1-9]|[1-9][0-9])$/.test(sub.maximumMarks) || !["CO1", "CO2", "CO3", "CO4", "CO5", "CO6"].includes(sub.co))) return fail("Every subcomponent needs a name, valid marks, and a CO mapping.")
      if (subs.reduce((sum, sub) => sum + Number(sub.maximumMarks), 0) > Number(component.maximumMarks)) return fail(`Subcomponent maximums cannot exceed ${component.maximumMarks} marks for ${component.componentName}.`)
    }
    const subjectRows = await readTable(subjectsTable)
    const subjectRecord = subjectRows.find((subject) => subject.subjectId === subjectId)
    if (!subjectRecord) return fail("Subject not found.", 404)
    const internalMaximum = assessmentType === "endSemester" ? Number(subjectRecord.endSemesterMaximum || Math.max(Number(subjectRecord.maximumMarks || "100") - 20, 0)) : Number(subjectRecord.internalAssessmentMaximum || "20")
    const componentTotal = internalComponents.reduce((sum, component) => sum + Number(component.maximumMarks), 0)
    if (componentTotal > internalMaximum) return fail(`Component maximums cannot exceed the ${internalMaximum}-mark ${assessmentType === "endSemester" ? "End Semester Examination" : "Internal Assessment"}.`)
    const assignments = await readTable(assignmentsTable)
    if (!assignments.some((assignment) => assignment.staffId === staff.staffId && assignment.subjectId === subjectId)) return fail("You are not assigned to this subject.", 403)
    const result = await mutateTable<Subject, { subject?: Subject }>(subjectsTable, (rows) => {
      const index = rows.findIndex((subject) => subject.subjectId === subjectId)
      if (index === -1) return { rows, result: {} }
      const subject = { ...rows[index], [assessmentType === "endSemester" ? "endSemesterComponents" : "internalComponents"]: JSON.stringify(internalComponents) }
      const next = [...rows]
      next[index] = subject
      return { rows: next, result: { subject } }
    })
    if (!result.subject) return fail("Subject not found.", 404)
    await logAudit({ userId: staff.staffId, userName: staff.fullName, role: "Staff", action: "Subject Components", description: `Updated Internal Assessment components for ${result.subject.subjectName}`, studentId: "", subjectId, ipAddress: clientIp(req) })
    return ok({ subject: result.subject })
  })
}
