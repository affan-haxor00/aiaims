import { NextResponse } from "next/server"
import { AuthError } from "./auth"

export function ok<T>(data: T, init?: number) {
  return NextResponse.json({ ok: true, data }, { status: init ?? 200 })
}

export function fail(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error: message, ...extra }, { status })
}

/** Wrap a route handler with unified error handling. */
export function handle(fn: () => Promise<Response>): Promise<Response> {
  return fn().catch((err: unknown) => {
    if (err instanceof AuthError) return fail(err.message, err.status)
    console.log("[v0] API error:", err instanceof Error ? err.message : String(err))
    return fail("Internal server error", 500)
  })
}
