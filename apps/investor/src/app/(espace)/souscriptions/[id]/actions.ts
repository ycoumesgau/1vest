'use server'

import { revalidatePath } from 'next/cache'
import { markIssued, wasIssued } from '@/lib/code-issued'
import { at, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'
import { REASON_MOST } from '@/lib/orders'

/**
 * The writes of an order after its signature (INV-56, INV-57), each one call of `core` with the
 * session: `core` decides whether the client may, and a refusal is shown on the screen.
 */

const fresh = (id: string) => {
  revalidatePath(`/souscriptions/${id}`, 'layout')
  revalidatePath('/')
}

/**
 * INV-34 « Annuler ma souscription » before the signature (D1 v174 `SuiviAnnuler`): the order is
 * cancelled with the client's reason, which the adviser and our team read; `core` decides whether
 * the client may (until the signature). An empty or too long reason never leaves the portal.
 */
export async function cancelOrder(id: string, reason: unknown): Promise<Done> {
  const text = typeof reason === 'string' ? reason.trim() : ''
  if (!text) return { ok: false, status: 400, fields: { reason: 'required' } }
  if (text.length > REASON_MOST) return { ok: false, status: 400, fields: { reason: 'too_long' } }
  const answer = await write(at`subscriptions/${id}/actions/cancel`, { reason: text })
  fresh(id)
  revalidatePath('/souscriptions')
  return done(answer)
}

/**
 * INV-34 « Supprimer ce brouillon » (D1 v236 `SuiviBrouillonSupprimer`): her own draft, sent to no
 * one, is deleted; `core` decides whether she may (the draft's initiator, while it is a draft).
 */
export async function deleteDraft(id: string): Promise<Done> {
  const answer = await write(at`subscriptions/${id}`, undefined, 'DELETE')
  revalidatePath('/souscriptions')
  revalidatePath('/')
  return done(answer)
}

/** « Régler par virement » (D1 `ReglementChoixVirement`): nothing to sign. */
export async function payByTransfer(id: string): Promise<Done> {
  const answer = await write(at`subscriptions/${id}/payment-method`, { method: 'transfer' })
  fresh(id)
  return done(answer)
}

/** « Recevoir le code par e-mail » for a mandate (D1 `ReglementChoixPrelevement`). */
export async function requestMandateCode(id: string): Promise<Done & { to?: string }> {
  const answer = await write<{ to?: string }>(at`subscriptions/${id}/signature-code`, {
    purpose: 'mandate',
  })
  if (answer.status >= 200 && answer.status < 300) await markIssued(id, 'mandate')
  return { ...done(answer), to: answer.body?.to }
}

/** « Signer le mandat » (D1 `ReglementMandatCode`): the mandate only, never the form. */
export async function payByDebit(id: string, code: string): Promise<Done> {
  // `core` checks the code; a code of the wrong form, or one `core` never said it sent (no
  // `signature-code` before #68), never leaves the portal.
  if (!/^\d{6}$/.test(code)) return { ok: false, status: 400 }
  // No code said sent (or its mark expired): asked again, never « the order changed » (#897 E).
  if (!(await wasIssued(id, 'mandate')))
    return { ok: false, status: 400, fields: { code: 'expired' } }
  const answer = await write(at`subscriptions/${id}/payment-method`, {
    method: 'direct_debit',
    signedWith: 'email_code',
    code,
  })
  fresh(id)
  return done(answer)
}

/** Where a piece answers: the holder, the order or the file, and the requirement it fills. */
export type Place = {
  holderId: string
  subscriptionId: string | null
  investorFileId: string | null
  requirementId: string | null
  requestId: string
  /** « Justificatif de domicile de moins de trois mois »: the document's title, never a file name. */
  title: string
}

/** Step 1 of a piece (INV-56): `core` gives an address of the bucket for this holder. */
export async function prepareUpload(
  place: Place,
  file: { mimeType: string; sizeBytes: number },
): Promise<Done & { key?: string; url?: string }> {
  const answer = await write<{ key?: string; url?: string }>('documents/uploads', {
    holderId: place.holderId,
    subscriptionId: place.subscriptionId,
    investorFileId: place.investorFileId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  return { ...done(answer), key: answer.body?.key, url: answer.body?.url }
}

/** Step 2: the bytes are in the bucket; `core` checks them and files them on the requirement. */
export async function registerUpload(place: Place, key: string, mimeType: string): Promise<Done> {
  const answer = await write('documents', {
    holderId: place.holderId,
    subscriptionId: place.subscriptionId,
    investorFileId: place.investorFileId,
    requirementId: place.requirementId,
    key,
    category: 'proof',
    title: place.title,
    mimeType,
  })
  revalidatePath(`/souscriptions`, 'layout')
  return done(answer)
}

/** A message on the request's thread (D1 `Demande`), with the pieces it brings. */
export async function answerRequest(requestId: string, body: string): Promise<Done> {
  const answer = await write(at`requests/${requestId}/answer`, { body })
  revalidatePath(`/souscriptions`, 'layout')
  return done(answer)
}
