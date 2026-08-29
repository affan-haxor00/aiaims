import { ensureAllTables, mutateTable, staffTable } from "./file-storage"
import { hashPassword } from "./auth"
import { makeId, nowParts } from "./ids"
import type { Staff } from "./types"

export const DEFAULT_ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || "admin@aiaims.edu.in").toLowerCase()
const DEFAULT_ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || "AdMiNiStRaToR"

let seeded = false

/**
 * Idempotently create data files and a single bootstrap Admin account.
 * The admin password is only ever stored as a hash — never exposed to the client.
 */
export async function ensureSeed(): Promise<void> {
  if (seeded) return
  await ensureAllTables()
  await mutateTable(staffTable, (rows) => {
    const hasAdmin = rows.some((s) => s.role === "Admin")
    if (hasAdmin) return { rows, result: undefined }
    const { iso } = nowParts()
    const admin: Staff = {
      staffId: makeId("STF"),
      fullName: "ERP Administrator",
      email: DEFAULT_ADMIN_EMAIL,
      mobile: "",
      employeeId: "ADMIN-001",
      department: "Administration",
      qualification: "-",
      passwordHash: hashPassword(DEFAULT_ADMIN_PASSWORD),
      role: "Admin",
      status: "Approved",
      registrationDate: iso,
    }
    return { rows: [...rows, admin], result: undefined }
  })
  seeded = true
}
