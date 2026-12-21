'use server'

import { revalidatePath } from 'next/cache'
import { COMMITMENT_DOCUMENTS, COMMITMENT_GROUPS } from '@/lib/commitment'
import { at, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'

export type { Done }

/**
 * INV-67's writes, each one call of `core` with the session, which decides whether the reader
 * may: `core`'s answer comes back as it is, and the step says a refusal where it happened. Only
 * the values the phase knows leave the portal.
 */

const refused = { ok: false, status: 400 } as const

/** « Ouvrir », « Relire »: one of the fund's documents opened, in its version (`core` stamps the time). */
export async function openDocument(id: string, category: string, version: string): Promise<Done> {
  if (typeof category !== 'string' || typeof version !== 'string') return refused
  if (!(COMMITMENT_DOCUMENTS as readonly string[]).includes(category)) return refused
  if (version.trim().length === 0 || version.length > 100) return refused
  const answer = await write(at`subscriptions/${id}/fund-documents`, { category, version })
  revalidatePath(`/engagement/${id}`, 'layout')
  return done(answer)
}

/** A group of declarations accepted on behalf of the entity, by the reader. */
export async function acceptGroup(id: string, group: string): Promise<Done> {
  if (!(COMMITMENT_GROUPS as readonly string[]).includes(group)) return refused
  const answer = await write(at`subscriptions/${id}/declarations`, { groups: [group] })
  revalidatePath(`/engagement/${id}`, 'layout')
  return done(answer)
}

/** « Montant de l'engagement », in cents: a whole positive number only; `core` checks the class. */
export async function saveAmount(id: string, amount: number): Promise<Done> {
  if (!Number.isSafeInteger(amount) || amount <= 0)
    return { ok: false, status: 400, fields: { amount: 'invalid' } }
  const answer = await write(at`subscriptions/${id}/commitment-amount`, { amount }, 'PUT')
  revalidatePath(`/engagement/${id}`, 'layout')
  return done(answer)
}

/**
 * « Je confirme ce montant au nom de l'entité. » ticked (D1 (suite) v11 `EngagementMontant`):
 * 1vest's amount sent as it stands, which `core` records as the team's confirmation.
 */
export async function confirmAmount(id: string, amount: number): Promise<Done> {
  return saveAmount(id, amount)
}

/** The box unticked: the team's confirmation withdrawn, until the first signature. */
export async function unconfirmAmount(id: string): Promise<Done> {
  const answer = await write(
    at`subscriptions/${id}/commitment-amount/confirmation`,
    undefined,
    'DELETE',
  )
  revalidatePath(`/engagement/${id}`, 'layout')
  return done(answer)
}
