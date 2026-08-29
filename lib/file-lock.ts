/**
 * A very small per-key async mutex. All reads/writes to a given Excel file are
 * funneled through this so two concurrent requests can never write the same
 * workbook at the same time and corrupt it.
 */
const chains = new Map<string, Promise<unknown>>()

export function withFileLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(key) ?? Promise.resolve()
  // Run fn only after the previous operation settles (success or failure).
  const run = prev.then(fn, fn) as Promise<T>
  // Store a swallowed version so a rejection doesn't break the chain.
  chains.set(
    key,
    run.then(
      () => undefined,
      () => undefined,
    ),
  )
  return run
}
