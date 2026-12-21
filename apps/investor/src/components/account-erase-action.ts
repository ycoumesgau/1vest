/**
 * « Supprimer définitivement » (#1105): the portal's route asks `core` to erase the account and,
 * once it has, forgets it on this browser; it answers where the page goes next.
 */
export async function eraseAccount(): Promise<{ ok: true; next: string } | { ok: false }> {
  const response = await fetch('/auth/suppression', { method: 'POST' })
  if (!response.ok) return { ok: false }
  const body = (await response.json().catch(() => ({}))) as { ok?: boolean; next?: string }
  return body.ok && typeof body.next === 'string' ? { ok: true, next: body.next } : { ok: false }
}
