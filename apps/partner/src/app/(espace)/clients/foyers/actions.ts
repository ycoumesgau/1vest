'use server'

import { revalidatePath } from 'next/cache'
import { partner, type ReviewChannel, type ReviewOutcome } from '../../../../lib/core'
import type { Uploaded } from '../../../../lib/upload'

/**
 * « Enregistrer une revue annuelle » from a client's or a household's file (D2 v148
 * `PAR-62-etats` state 3, v150 `PAR-21-foyer-etats` state 2): one call of `core` with the
 * session, which checks that the caller advises in the household's firm.
 */

const ID = /^[0-9a-f-]{36}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/
const OUTCOMES: readonly ReviewOutcome[] = ['done', 'offered_declined', 'offered_no_answer']
const CHANNELS: readonly ReviewChannel[] = ['meeting', 'video', 'phone', 'mail']

/** A review's report dropped under the firm's key, from the household's file. */
export async function prepareReviewDocument(
  householdId: string | null,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  if (typeof householdId !== 'string' || !ID.test(householdId)) return { error: 'unavailable' }
  const upload = await partner.householdUpload(householdId, file)
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) return { error: 'content' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

export type HouseholdReviewAnswer =
  | { ok: true; recorded: number }
  | { ok: false; error: 'date' | 'clients' | 'file' | 'failed' }

export async function recordHouseholdReview(input: {
  householdId: string
  personIds: string[]
  reviewedOn: string
  outcome: ReviewOutcome
  channel: ReviewChannel
  report?: Uploaded | null
  /** The « Point annuel » it is recorded from (PAR-71 rule 6), whose date it then follows. */
  meetingPackId?: string
  /** The pages to read again. */
  paths: string[]
}): Promise<HouseholdReviewAnswer> {
  if (!input || typeof input.householdId !== 'string' || !ID.test(input.householdId)) {
    return { ok: false, error: 'failed' }
  }
  if (!Array.isArray(input.personIds) || !Array.isArray(input.paths)) {
    return { ok: false, error: 'failed' }
  }
  if (typeof input.reviewedOn !== 'string') return { ok: false, error: 'date' }
  if (!DAY.test(input.reviewedOn)) return { ok: false, error: 'date' }
  if (!OUTCOMES.includes(input.outcome) || !CHANNELS.includes(input.channel)) {
    return { ok: false, error: 'failed' }
  }
  if (
    input.personIds.length === 0 ||
    input.personIds.some((p) => typeof p !== 'string' || !ID.test(p))
  ) {
    return { ok: false, error: 'clients' }
  }
  const { status, body } = await partner.householdReviews(input.householdId, {
    personIds: input.personIds,
    reviewedOn: input.reviewedOn,
    outcome: input.outcome,
    channel: input.channel,
    ...(input.report ? { report: input.report } : {}),
    ...(typeof input.meetingPackId === 'string' && ID.test(input.meetingPackId)
      ? { meetingPackId: input.meetingPackId }
      : {}),
  })
  if (status === 200) {
    for (const path of input.paths) {
      if (typeof path === 'string' && path.startsWith('/clients/')) revalidatePath(path)
    }
    revalidatePath('/attestation', 'layout')
    return { ok: true, recorded: body.recorded ?? 0 }
  }
  const fields = body.fields ?? {}
  if (status === 400 && (fields.reviewedOn || fields.year)) return { ok: false, error: 'date' }
  if (status === 400 && fields.personIds) return { ok: false, error: 'clients' }
  if (status === 400 && (fields.file || fields.key || fields.report)) {
    return { ok: false, error: 'file' }
  }
  return { ok: false, error: 'failed' }
}

/**
 * « Relancer Olivier Santerre » (D2 v148 PAR-21-foyer), or « Renvoyer l'invitation à … » for a
 * client invited who never signed in: `core` reminds the signatory of a subscriber whose file's
 * review is due, or sends the open invitation again, at most once in 48 hours per person; the
 * page it was asked from is read again.
 */
export async function remindFile(input: {
  holderId: string
  /** The household's page it was asked from; else the client's own (PAR-21). */
  householdId?: string
  /** The client's page it was asked from, when it is not the holder's (a company she signs for). */
  clientId?: string
}): Promise<{ ok: boolean; later?: true }> {
  if (
    !input ||
    typeof input.holderId !== 'string' ||
    !ID.test(input.holderId) ||
    (input.householdId !== undefined &&
      (typeof input.householdId !== 'string' || !ID.test(input.householdId))) ||
    (input.clientId !== undefined &&
      (typeof input.clientId !== 'string' || !ID.test(input.clientId)))
  ) {
    return { ok: false }
  }
  const answer = await partner.remindFile(input.holderId)
  if (answer.status !== 200) return { ok: false }
  revalidatePath(
    input.householdId
      ? `/clients/foyers/${input.householdId}`
      : `/clients/${input.clientId ?? input.holderId}`,
    'layout',
  )
  // Reminded within 48 hours by someone else meanwhile: nothing went, the line is held.
  return answer.body.sent === true ? { ok: true } : { ok: false, later: true }
}

/** « Nommer contact principal » (D2 v150 state 7). */
export async function nameMainContact(input: {
  householdId: string
  personId: string
}): Promise<{ ok: boolean }> {
  if (!input || !ID.test(String(input.householdId)) || !ID.test(String(input.personId))) {
    return { ok: false }
  }
  const answer = await partner.setMainContact(input.householdId, input.personId)
  if (answer.status !== 200) return { ok: false }
  revalidatePath(`/clients/foyers/${input.householdId}`, 'layout')
  return { ok: true }
}

/** « Sortir du foyer » (D2 v150 states 8 and 9). */
export async function leaveHousehold(input: {
  householdId: string
  personId: string
  mainContactPersonId?: string
}): Promise<{ ok: boolean }> {
  if (
    !input ||
    !ID.test(String(input.householdId)) ||
    !ID.test(String(input.personId)) ||
    (input.mainContactPersonId !== undefined && !ID.test(String(input.mainContactPersonId)))
  ) {
    return { ok: false }
  }
  const answer = await partner.leaveHousehold(input.householdId, {
    personId: input.personId,
    ...(input.mainContactPersonId ? { mainContactPersonId: input.mainContactPersonId } : {}),
  })
  if (answer.status !== 200) return { ok: false }
  revalidatePath('/clients', 'layout')
  return { ok: true }
}

/** « Rattacher à un foyer » (D2 v150 states 3 to 6), from a client's file. */
export async function attachToHousehold(input: {
  householdId: string
  personId: string
  name?: string
  mainContactPersonId?: string
}): Promise<{ ok: boolean }> {
  if (
    !input ||
    !ID.test(String(input.householdId)) ||
    !ID.test(String(input.personId)) ||
    (input.mainContactPersonId !== undefined && !ID.test(String(input.mainContactPersonId))) ||
    (input.name !== undefined && (typeof input.name !== 'string' || input.name.length > 120))
  ) {
    return { ok: false }
  }
  const answer = await partner.attachToHousehold(input.householdId, {
    personId: input.personId,
    ...(input.name ? { name: input.name } : {}),
    ...(input.mainContactPersonId ? { mainContactPersonId: input.mainContactPersonId } : {}),
  })
  if (answer.status !== 200) return { ok: false }
  revalidatePath('/clients', 'layout')
  return { ok: true }
}
