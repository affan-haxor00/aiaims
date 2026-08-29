"use client"

import { useCallback, useEffect, useState } from "react"
import { apiFetch } from "@/lib/client"

/**
 * Small data-loading hook used across the admin/staff dashboards. Loads once on
 * mount and exposes a `reload` callback to refetch after mutations.
 */
export function useApi<T>(url: string) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await apiFetch<T>(url)
    if (!res.ok) {
      setError(res.error || "Failed to load")
      setData(null)
    } else {
      setError(null)
      setData(res.data ?? null)
    }
    setLoading(false)
  }, [url])

  useEffect(() => {
    let active = true
    apiFetch<T>(url).then((res) => {
      if (!active) return
      if (!res.ok) {
        setError(res.error || "Failed to load")
        setData(null)
      } else {
        setError(null)
        setData(res.data ?? null)
      }
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [url])

  return { data, loading, error, reload: load }
}
