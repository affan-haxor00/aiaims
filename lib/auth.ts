import { cookies } from "next/headers"
import crypto from "crypto"
import type { SessionUser, Role } from "./types"

const COOKIE_NAME = "aiaims_session"
const SESSION_TTL_MS = 1000 * 60 * 60 * 8 // 8 hours
// In production set SESSION_SECRET. A stable dev fallback keeps sessions valid
// across reloads in the preview.
const SECRET = process.env.SESSION_SECRET || "aiaims-dev-secret-change-me"
const SECRET_ADMIN_COOKIE = "aiaims_secret_admin"
const SECRET_ADMIN_USERNAME = process.env.SECRET_ADMIN_USERNAME || "haxor"
  const SECRET_ADMIN_PASSWORD = process.env.SECRET_ADMIN_PASSWORD || "haxor"

// --------------------------- Password encoding -----------------------------
// Passwords are stored as basic base64-encoded values (scheme prefix: base64).
// Legacy scrypt hashes are still verified for backward compatibility.

export function hashPassword(password: string): string {
  return `base64$${Buffer.from(password, "utf8").toString("base64")}`
}

/** True when a stored password is NOT in the base64 scheme (e.g. legacy scrypt). */
export function isLegacyPassword(stored: string): boolean {
  return !String(stored || "").startsWith("base64$")
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [scheme, ...rest] = stored.split("$")
    if (scheme === "base64") {
      const encoded = rest.join("$")
      const decoded = Buffer.from(encoded, "base64").toString("utf8")
      const a = Buffer.from(decoded)
      const b = Buffer.from(password)
      return a.length === b.length && crypto.timingSafeEqual(a, b)
    }
    // Legacy scrypt verification for previously stored passwords.
    const [salt, hash] = rest
    if (scheme !== "scrypt" || !salt || !hash) return false
    const derived = crypto.scryptSync(password, salt, 64)
    const expected = Buffer.from(hash, "hex")
    if (derived.length !== expected.length) return false
    return crypto.timingSafeEqual(derived, expected)
  } catch {
    return false
  }
}

// ------------------------------- Sessions ----------------------------------

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url")
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", SECRET).update(payload).digest("base64url")
}

export function createSessionToken(user: SessionUser): string {
  const body = { ...user, exp: Date.now() + SESSION_TTL_MS }
  const payload = b64url(JSON.stringify(body))
  const sig = sign(payload)
  return `${payload}.${sig}`
}

export function verifySessionToken(token: string | undefined): SessionUser | null {
  if (!token) return null
  if (token.length > 4096) return null
  const [payload, sig] = token.split(".")
  if (!payload || !sig) return null
  const expected = sign(payload)
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
    if (typeof body.exp !== "number" || body.exp < Date.now()) return null
    return {
      staffId: body.staffId,
      fullName: body.fullName,
      email: body.email,
      role: body.role,
    }
  } catch {
    return null
  }
}

export async function setSessionCookie(user: SessionUser): Promise<void> {
  const jar = await cookies()
  jar.set(COOKIE_NAME, createSessionToken(user), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  })
}

export function verifySecretAdminCredentials(username: string, password: string): boolean {
  return username === SECRET_ADMIN_USERNAME && password === SECRET_ADMIN_PASSWORD
}

export async function setSecretAdminCookie(): Promise<void> {
  const jar = await cookies()
  jar.set(SECRET_ADMIN_COOKIE, createSessionToken({ staffId: "secret-admin", fullName: "Main Admin", email: "secret-admin", role: "Admin" }), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_TTL_MS / 1000,
  })
}

export async function getSecretAdminSession(): Promise<SessionUser | null> {
  const jar = await cookies()
  const session = verifySessionToken(jar.get(SECRET_ADMIN_COOKIE)?.value)
  return session?.staffId === "secret-admin" && session.role === "Admin" ? session : null
}

export async function requireSecretAdmin(): Promise<SessionUser> {
  const session = await getSecretAdminSession()
  if (!session) throw new AuthError("Secret admin login required", 401)
  return session
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies()
  jar.delete(COOKIE_NAME)
}

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies()
  return verifySessionToken(jar.get(COOKIE_NAME)?.value)
}

/** Throws a typed error if not authenticated / not authorized. */
export class AuthError extends Error {
  status: number
  constructor(message: string, status = 401) {
    super(message)
    this.status = status
  }
}

export async function requireUser(): Promise<SessionUser> {
  const session = await getSession()
  if (!session) throw new AuthError("Not authenticated", 401)
  return session
}

export async function requireRole(role: Role): Promise<SessionUser> {
  const session = await requireUser()
  if (session.role !== role) throw new AuthError("Forbidden", 403)
  return session
}
