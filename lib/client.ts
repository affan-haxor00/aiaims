export interface ApiResult<T> {
  ok: boolean
  data?: T
  error?: string
  [key: string]: unknown
}

export async function apiFetch<T = unknown>(
  url: string,
  options?: RequestInit,
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options?.headers || {}),
      },
    })
    const json = (await res.json().catch(() => ({}))) as ApiResult<T>
    if (!res.ok) {
      return { ...json, ok: false, error: json.error || `Request failed (${res.status})` }
    }
    return json
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" }
  }
}
