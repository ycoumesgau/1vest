/**
 * A day typed as « 30/06/2026 » or given as « 2026-06-30 »; null otherwise. Apart from
 * `holdings.ts`, which calls `core` from the server, so that a client field can read it.
 */
export function isoDay(typed: string): string | null {
  const fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(typed.trim())
  const iso = fr ? `${fr[3]}-${fr[2]}-${fr[1]}` : typed.trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null
}
