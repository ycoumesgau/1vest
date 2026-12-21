'use server'

import { CHOICES, type Choice } from './assemblies'
import { api, ID, write } from './core'

/**
 * INV-28's calls to `core` (D1 v269 `Consultation`), as server actions: the code that confirms an
 * entity's vote, sealed for its choices, then the vote with it. Their arguments come from the
 * browser: they are checked here for their shape, and `core` decides.
 */

export type VoteRefusal = {
  ok: false
  status: number
  /** 400: which field `core` refused (`code`: `invalid`, `attempts`, `expired`). */
  fields?: Record<string, string>
  /** 409: the consultation's state or `voted`, when another signatory voted meanwhile. */
  current?: string
}

type Choices = Record<string, Choice>

const MAX_RESOLUTIONS = 50

/** The choices as the screen sends them: one known choice per resolution id, nothing else. */
function choicesOf(choices: unknown): Choices | null {
  if (typeof choices !== 'object' || choices === null || Array.isArray(choices)) return null
  const entries = Object.entries(choices)
  if (entries.length === 0 || entries.length > MAX_RESOLUTIONS) return null
  for (const [id, choice] of entries)
    if (!ID.test(id) || !(CHOICES as readonly unknown[]).includes(choice)) return null
  return choices as Choices
}

const refusal = (
  status: number,
  body: { fields?: Record<string, string>; status?: string },
): VoteRefusal => ({
  ok: false,
  status,
  ...(body.fields ? { fields: body.fields } : {}),
  ...(status === 409 && typeof body.status === 'string' ? { current: body.status } : {}),
})

/** « Confirmer le vote », first: the code to the session's address, masked by `core`. */
export async function askVoteCode(
  consultationId: string,
  holderId: string,
  choices: unknown,
): Promise<{ ok: true; to: string } | VoteRefusal> {
  const given = choicesOf(choices)
  if (!ID.test(consultationId) || !ID.test(holderId) || !given) return { ok: false, status: 400 }
  const answer = await write<{
    to?: string
    fields?: Record<string, string>
    status?: string
  }>(`consultations/${consultationId}/vote-code`, { holderId, choices: given })
  return answer.status === 201
    ? { ok: true, to: answer.body.to ?? '' }
    : refusal(answer.status, answer.body)
}

/** « Confirmer le vote », then: the entity's vote on every resolution, with its code. */
export async function castVote(
  consultationId: string,
  holderId: string,
  choices: unknown,
  code: string,
): Promise<{ ok: true } | VoteRefusal> {
  const given = choicesOf(choices)
  if (!ID.test(consultationId) || !ID.test(holderId) || !given) return { ok: false, status: 400 }
  if (typeof code !== 'string' || !/^\d{6}$/.test(code))
    return { ok: false, status: 400, fields: { code: 'invalid' } }
  const answer = await write<{ fields?: Record<string, string>; status?: string }>(
    `consultations/${consultationId}/votes`,
    { holderId, choices: given, code },
  )
  return answer.status === 201 ? { ok: true } : refusal(answer.status, answer.body)
}

/**
 * After a refusal because the entity voted meanwhile (D1 (suite) v57 10 b): who confirmed its vote
 * and when, as `core` reads it now; null when it cannot say.
 */
export async function recordedVote(
  consultationId: string,
  holderId: string,
): Promise<{ by: string; at: string } | null> {
  if (!ID.test(consultationId) || !ID.test(holderId)) return null
  const c = await api.consultation(consultationId)
  const vote = c?.voters.find((v) => v.holderId === holderId)?.vote
  return vote ? { by: vote.by.name, at: vote.at } : null
}
