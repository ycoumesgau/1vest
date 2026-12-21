'use server'

import { redemptionCalls } from '@1vest/portal/redemptions/server'

/**
 * PAR-21 « Préparer un rachat » (lot 7, #439 step 2), as server actions: the firm's draft made at
 * the first answer, saved as the adviser types, then sent to the client. Their arguments come
 * from the browser; `redemptionCalls` checks them and `core` decides (the firm's units only).
 */
const calls = redemptionCalls('partner')

type Saved = { ok: true; id: string } | { ok: false; status: number; current?: string }

const savedOf = (done: Awaited<ReturnType<typeof calls.save>>): Saved =>
  done.ok
    ? { ok: true, id: done.value.id }
    : { ok: false, status: done.status, current: done.current }

/** The draft made (no id yet) or changed; its id either way. */
export async function saveRedemptionDraft(holderId: string, id: string | null, ask: unknown) {
  return savedOf(id ? await calls.save(id, ask) : await calls.prepare(holderId, ask))
}

/** « Envoyer à la cliente »: the draft saved as shown, then sent. */
export async function sendRedemptionDraft(holderId: string, id: string | null, ask: unknown) {
  const saved = await saveRedemptionDraft(holderId, id, ask)
  if (!saved.ok) return saved
  return savedOf(await calls.send(saved.id))
}

/**
 * « Retirer le brouillon » (D2 v166 `PAR-21-rachat-suite` 8): the firm's draft withdrawn from the
 * client's « Synthèse »; `core` refuses anything but the firm's own draft.
 */
export async function withdrawRedemptionDraft(
  id: string,
): Promise<{ ok: true } | { ok: false; status: number }> {
  const done = await calls.cancel(id)
  return done.ok ? { ok: true } : { ok: false, status: done.status }
}
