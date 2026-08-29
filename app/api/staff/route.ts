import { handle, ok } from "@/lib/api"
import { readTable, staffTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"

// List all staff (Admin only). Password hashes are stripped from the response.
export async function GET() {
  return handle(async () => {
    await requireRole("Admin")
    const staff = await readTable(staffTable)
    const safe = staff.map(({ passwordHash, ...rest }) => rest)
    return ok({ staff: safe })
  })
}
