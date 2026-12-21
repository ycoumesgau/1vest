'use server'

import { ID, write } from '@/lib/core'
import type { UpdateCardKey } from '@/lib/entities'

/**
 * INV-71's writes (D1 v249 `EntitesMiseAJour`, D1 suite v52 `EntitesEtats` 12): open the update,
 * confirm a card, ask the code, send. `core` decides who may, keeps the cards' states, seals and
 * counts the codes; this side reads its answer.
 */

const CARDS: readonly string[] = ['identity', 'ownership', 'people', 'tax', 'funds_and_account']

type Body = { error?: string; current?: string; gate?: string; fields?: Record<string, string> }

/** Why `core` refused a code or a send: the code's states, the hour's cap, or a changed file. */
export type UpdateRefusal =
  | { kind: 'code'; reason: 'invalid' | 'attempts' | 'expired' }
  | { kind: 'too_many' }
  | { kind: 'changed' }
  | { kind: 'failed' }

function refusalOf(status: number, body: Body | undefined): UpdateRefusal {
  if (status === 429) return { kind: 'too_many' }
  const code = body?.fields?.code
  if (code === 'invalid' || code === 'attempts' || code === 'expired')
    return { kind: 'code', reason: code }
  // A card reopened, the file moved on, the right gone: the screen reads it again.
  if (status === 403 || status === 404 || status === 409) return { kind: 'changed' }
  return { kind: 'failed' }
}

/** « Mettre à jour » on an approved file: `core` opens its update (answered as it is if open). */
export async function openEntityUpdate(holderId: string): Promise<{ ok: boolean }> {
  if (typeof holderId !== 'string' || !ID.test(holderId)) return { ok: false }
  const answer = await write(`holders/${holderId}/entity-file/update`, {})
  return { ok: answer.status === 200 || answer.status === 201 }
}

/** « C'est toujours exact »: the card confirmed; a card that still owes a piece is refused. */
export async function confirmEntityCard(
  holderId: string,
  card: UpdateCardKey,
): Promise<{ ok: boolean }> {
  if (typeof holderId !== 'string' || !ID.test(holderId) || !CARDS.includes(card))
    return { ok: false }
  const answer = await write(`holders/${holderId}/entity-file/update/sections/${card}/confirm`, {})
  return { ok: answer.status === 200 || answer.status === 201 }
}

/** « Envoyer à 1vest »: the code that signs the sending, sent at the click. */
export async function askEntityUpdateCode(
  holderId: string,
): Promise<{ ok: true; to: string; at: string } | { ok: false; refusal: UpdateRefusal }> {
  if (typeof holderId !== 'string' || !ID.test(holderId))
    return { ok: false, refusal: { kind: 'failed' } }
  const answer = await write<Body & { to?: string }>(
    `holders/${holderId}/entity-file/update/code`,
    {},
  )
  if (answer.status === 201 && typeof answer.body?.to === 'string')
    return { ok: true, to: answer.body.to, at: new Date().toISOString() }
  return { ok: false, refusal: refusalOf(answer.status, answer.body) }
}

/** The update sent with its code: the file goes to 1vest's review. */
export async function sendEntityUpdate(
  holderId: string,
  code: string,
): Promise<{ ok: true; sentAt: string } | { ok: false; refusal: UpdateRefusal }> {
  if (typeof holderId !== 'string' || !ID.test(holderId))
    return { ok: false, refusal: { kind: 'failed' } }
  if (typeof code !== 'string' || !/^\d{6}$/.test(code))
    return { ok: false, refusal: { kind: 'code', reason: 'invalid' } }
  const answer = await write<Body & { sentAt?: string }>(
    `holders/${holderId}/entity-file/update/send`,
    { method: 'email_code', code },
  )
  if (answer.status === 200 || answer.status === 201)
    return {
      ok: true,
      sentAt:
        typeof answer.body?.sentAt === 'string' ? answer.body.sentAt : new Date().toISOString(),
    }
  return { ok: false, refusal: refusalOf(answer.status, answer.body) }
}

/**
 * « Modifier », « Fournir », « Reprendre », « Enregistrer », « Annuler la modification » (D1
 * (suite) v61 4): the change of a card opened, saved or cancelled. `core` keeps the section as the
 * change found it and refuses what cannot be done (`gate`), which the caller says.
 */
export async function editEntityCard(
  holderId: string,
  card: UpdateCardKey,
  step: 'start' | 'save' | 'cancel',
): Promise<{ ok: true } | { ok: false; gate: string | null }> {
  if (
    typeof holderId !== 'string' ||
    !ID.test(holderId) ||
    !CARDS.includes(card) ||
    !['start', 'save', 'cancel'].includes(step)
  )
    return { ok: false, gate: null }
  const answer = await write<Body>(
    `holders/${holderId}/entity-file/update/sections/${card}/${step}`,
    {},
  )
  if (answer.status === 200 || answer.status === 201) return { ok: true }
  return { ok: false, gate: typeof answer.body?.gate === 'string' ? answer.body.gate : null }
}
