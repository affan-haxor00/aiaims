import { handle, ok, fail } from "@/lib/api"
import { requireRole } from "@/lib/auth"
import { getErpConfig, updateErpConfig } from "@/lib/erp-config"
import { normalize } from "@/lib/validation"

export async function GET() {
  return handle(async () => { await requireRole("Admin"); return ok(await getErpConfig()) })
}

export async function PATCH(req: Request) {
  return handle(async () => {
    await requireRole("Admin")
    const body = await req.json().catch(() => ({}))
    const key = normalize(body.key)
    if (key !== "departments" && key !== "assessments") return fail("Only departments or assessments can be updated.")
    if (!Array.isArray(body.value)) return fail("Configuration value must be an array.")
    const value = body.value.map((item: Record<string, unknown>) => Object.fromEntries(Object.entries(item).map(([k, v]) => [k, normalize(v)])))
    return ok(await updateErpConfig(key, value as never))
  })
}
