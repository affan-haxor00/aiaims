import crypto from "crypto"

/** Short, sortable-ish unique id with a prefix, e.g. STU-lq2k3-8f1a. */
export function makeId(prefix: string): string {
  const time = Date.now().toString(36)
  const rand = crypto.randomBytes(3).toString("hex")
  return `${prefix}-${time}-${rand}`
}

export function nowParts(): { date: string; time: string; iso: string } {
  const d = new Date()
  return {
    date: d.toISOString().slice(0, 10),
    time: d.toTimeString().slice(0, 8),
    iso: d.toISOString(),
  }
}
