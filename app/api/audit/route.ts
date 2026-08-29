import { handle, ok } from "@/lib/api"
import { readTable, auditTable } from "@/lib/file-storage"
import { requireRole } from "@/lib/auth"

export async function GET() {
  return handle(async () => {
    await requireRole("Admin")
    const logs = await readTable(auditTable)
    // Newest first.
    logs.reverse()
    return ok({ logs })
  })
}
