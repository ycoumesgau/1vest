'use server'

import { type Refusal, refusedAs } from '@1vest/portal/refusal'
import { revalidatePath } from 'next/cache'
import {
  type AttestationServices,
  partner,
  type ReviewChannel,
  type ReviewOutcome,
} from '../../../lib/core'
import type { Uploaded } from '../../../lib/upload'

/**
 * PAR-62 « Attestation annuelle » (D2 v147): each act is one call of `core` with the session,
 * which checks that the caller heads the firm and computes the counts.
 */

const ID = /^(holder:)?[0-9a-f-]{36}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/
const OUTCOMES: readonly ReviewOutcome[] = ['done', 'offered_declined', 'offered_no_answer']
const CHANNELS: readonly ReviewChannel[] = ['meeting', 'video', 'phone', 'mail']

const refresh = (year: number) => {
  revalidatePath(`/attestation/${year}`)
  revalidatePath('/cabinet')
}

export type ReviewAnswer =
  | { ok: true; recorded: number }
  | { ok: false; error: Refusal | 'date' | 'clients' | 'file' | 'failed' }

/** « Enregistrer la revue », « Marquer comme … le … ». */
export async function recordReviews(input: {
  year: number
  households: { id: string; personIds?: string[] }[]
  reviewedOn: string
  outcome: ReviewOutcome
  channel: ReviewChannel
  report?: Uploaded | null
}): Promise<ReviewAnswer> {
  if (!DAY.test(input.reviewedOn)) return { ok: false, error: 'date' }
  if (!OUTCOMES.includes(input.outcome) || !CHANNELS.includes(input.channel)) {
    return { ok: false, error: 'failed' }
  }
  if (input.households.length === 0 || input.households.some((h) => !ID.test(h.id))) {
    return { ok: false, error: 'failed' }
  }
  const { status, body } = await partner.recordReviews({
    year: input.year,
    households: input.households,
    reviewedOn: input.reviewedOn,
    outcome: input.outcome,
    channel: input.channel,
    ...(input.report ? { report: input.report } : {}),
  })
  if (status === 200) {
    refresh(input.year)
    return { ok: true, recorded: body.recorded ?? 0 }
  }
  const fields = body.fields ?? {}
  if (status === 400 && fields.reviewedOn) return { ok: false, error: 'date' }
  if (status === 400 && fields.personIds) return { ok: false, error: 'clients' }
  if (status === 400 && (fields.file || fields.key || fields.report)) {
    return { ok: false, error: 'file' }
  }
  return { ok: false, error: refusedAs(status) }
}

export type SaveAnswer =
  | { ok: true; savedAt: string }
  | { ok: false; error: Refusal | 'reviews' | 'failed' }

/** « Continuer », « Retour », the services of step 2. */
export async function saveAttestation(
  year: number,
  input: { step?: number; services?: AttestationServices },
): Promise<SaveAnswer> {
  const { status, body } = await partner.saveAttestation(year, input)
  if (status === 200 && body.savedAt) {
    refresh(year)
    return { ok: true, savedAt: body.savedAt }
  }
  if (status === 400 && body.fields?.households) return { ok: false, error: 'reviews' }
  return { ok: false, error: refusedAs(status) }
}

export type CodeAnswer = { ok: true; to: string } | { ok: false; error: 'too_many' | 'failed' }

/** Step 3: the code by e-mail; « Renvoyer le code ». */
export async function sendAttestationCode(year: number): Promise<CodeAnswer> {
  const { status, body } = await partner.attestationCode(year)
  if (status === 201 && body.to) return { ok: true, to: body.to }
  return { ok: false, error: status === 429 ? 'too_many' : 'failed' }
}

export type SignAnswer =
  | { ok: true }
  | { ok: false; error: Refusal | 'code' | 'expired' | 'attempts' | 'reviews' | 'failed' }

/** « Signer et envoyer à 1vest ». */
export async function signAttestation(year: number, code: string): Promise<SignAnswer> {
  if (!/^\d{6}$/.test(code)) return { ok: false, error: 'code' }
  const { status, body } = await partner.signAttestation(year, code)
  if (status === 200) {
    refresh(year)
    revalidatePath('/cabinet/remuneration', 'layout')
    return { ok: true }
  }
  const fields = body.fields ?? {}
  if (status === 400 && fields.code === 'expired') return { ok: false, error: 'expired' }
  if (status === 400 && fields.code === 'attempts') return { ok: false, error: 'attempts' }
  if (status === 400 && fields.code) return { ok: false, error: 'code' }
  if (status === 400 && fields.households) return { ok: false, error: 'reviews' }
  return { ok: false, error: refusedAs(status) }
}

export type CorrectAnswer =
  | { ok: true; version: number }
  | { ok: false; error: Refusal | 'reason' | 'too_long' | 'failed' }

const reasonError = (fields: Record<string, string> | undefined) =>
  fields?.reason === 'too_long' ? 'too_long' : fields?.reason ? 'reason' : null

/** PAR-60 « Corriger », « Préparer la version 2 » (D2 v148 `PAR-62-suite`, states 4 and 5). */
export async function correctAttestation(year: number, reason: string): Promise<CorrectAnswer> {
  if (!reason.trim()) return { ok: false, error: 'reason' }
  const { status, body } = await partner.correctAttestation(year, reason)
  if (status === 200 && body.version) {
    refresh(year)
    return { ok: true, version: body.version }
  }
  return { ok: false, error: (status === 400 && reasonError(body.fields)) || refusedAs(status) }
}

/** PAR-60 « Abandonner » the version in preparation (state 6). */
export async function abandonCorrection(year: number): Promise<{ ok: boolean }> {
  const { status } = await partner.abandonCorrection(year)
  if (status === 200) refresh(year)
  return { ok: status === 200 }
}

/** PAR-62 « Modifier la raison » (state 7). */
export async function saveReason(year: number, reason: string): Promise<CorrectAnswer> {
  if (!reason.trim()) return { ok: false, error: 'reason' }
  const { status, body } = await partner.saveAttestation(year, { reason })
  if (status === 200) {
    refresh(year)
    return { ok: true, version: 0 }
  }
  return { ok: false, error: (status === 400 && reasonError(body.fields)) || refusedAs(status) }
}
