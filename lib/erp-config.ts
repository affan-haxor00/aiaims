import { promises as fs } from "fs"
import path from "path"
import { withFileLock } from "./file-lock"

export interface DepartmentList { listId: string; name: string; description: string; active: string }
export interface AssessmentComponent { componentId: string; name: string; maximumMarks: string; active: string }

const DATA_DIR = process.env.AIAIMS_DATA_DIR || path.join(process.cwd(), "data")
const CONFIG_FILE = path.join(DATA_DIR, "erp-config.json")

const defaultConfig = {
  departments: [
    { listId: "DEPT-1", name: "Finance", description: "", active: "true" },
    { listId: "DEPT-2", name: "Human Resource Management", description: "", active: "true" },
    { listId: "DEPT-3", name: "Marketing", description: "", active: "true" },
    { listId: "DEPT-4", name: "Operations & Supply Chain Management", description: "", active: "true" },
    { listId: "DEPT-5", name: "System & Digital Business", description: "", active: "true" },
  ],
  assessments: [
    { componentId: "COMP-1", name: "Internal Assessment 1", maximumMarks: "20", active: "true" },
    { componentId: "COMP-2", name: "Internal Assessment 2", maximumMarks: "20", active: "true" },
    { componentId: "COMP-3", name: "Assignment", maximumMarks: "20", active: "true" },
    { componentId: "COMP-4", name: "Viva", maximumMarks: "20", active: "true" },
    { componentId: "COMP-5", name: "End Semester", maximumMarks: "20", active: "true" },
  ],
}

async function readConfig() {
  await fs.mkdir(DATA_DIR, { recursive: true })
  try { return JSON.parse(await fs.readFile(CONFIG_FILE, "utf8")) } catch {
    await fs.writeFile(CONFIG_FILE, JSON.stringify(defaultConfig, null, 2))
    return defaultConfig
  }
}

export async function getErpConfig() { return readConfig() }
export async function updateErpConfig<T extends keyof typeof defaultConfig>(key: T, value: (typeof defaultConfig)[T]) {
  return withFileLock(CONFIG_FILE, async () => {
    const config = await readConfig()
    config[key] = value
    await fs.writeFile(CONFIG_FILE, JSON.stringify(config, null, 2))
    return config
  })
}

export type ErpConfig = Awaited<ReturnType<typeof getErpConfig>>
export { defaultConfig }
