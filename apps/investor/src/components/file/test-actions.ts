'use server'

import { ID, write } from '@/lib/core'

/**
 * INV-46 « Voir le résultat »: the answers, as `core`'s codes, for the order's test. `core` takes
 * the answers kept from a valid test for the questions it did not ask, and answers the result.
 */
export async function takeTest(
  subscriptionId: string,
  answers: Record<string, string | string[]>,
): Promise<{ ok: boolean; fields?: Record<string, string>; closed?: boolean }> {
  if (!ID.test(subscriptionId)) return { ok: false }
  const answer = await write<{ fields?: Record<string, string> }>(
    `subscriptions/${subscriptionId}/appropriateness`,
    answers,
  )
  // 409: no attempt is open now (an ELTIF the house refused, `house_refusal`, or the attempts
  // spent): the step reads its state again and shows it.
  if (answer.status === 409) return { ok: false, closed: true }
  return answer.status === 201 ? { ok: true } : { ok: false, fields: answer.body?.fields }
}

/**
 * « Enregistré à » (D1 v203 `Test`, PRD 1.3): each answer kept by `core` as soon as it is chosen,
 * `null` dropping one, E1 as a list. `core`'s time comes back; any other answer (its route not
 * served yet, a closed order) leaves the time on screen as it was.
 */
export async function saveTestDraft(
  subscriptionId: string,
  answers: Record<string, string | string[] | null>,
): Promise<{ ok: boolean; savedAt?: string }> {
  if (!ID.test(subscriptionId)) return { ok: false }
  const given = Object.fromEntries(Object.entries(answers).filter(([code]) => CODE.test(code)))
  if (Object.keys(given).length === 0) return { ok: false }
  const answer = await write<{ savedAt?: string }>(
    `subscriptions/${subscriptionId}/appropriateness/draft`,
    { answers: given },
    'PUT',
  )
  const savedAt = answer.body?.savedAt
  return answer.status === 200 && typeof savedAt === 'string'
    ? { ok: true, savedAt }
    : { ok: false }
}

/** A question's code: K1 to K5, E1 to E4, O1 to O3; S1, S2 and S2's details (#35). */
const CODE = /^(K[1-5]|E[1-4]|O[1-3]|S1|S2|S2_(taxonomy|sfdr|pai))$/

/**
 * INV-47: the holder's statement under a warning, recorded with its date and time by `core`;
 * `sustainability`, she adapts her sustainability preferences for this order (#35).
 */
export async function acknowledgeTest(
  subscriptionId: string,
  sustainability = false,
): Promise<{ ok: boolean }> {
  if (!ID.test(subscriptionId)) return { ok: false }
  const answer = await write(
    `subscriptions/${subscriptionId}/appropriateness/acknowledge`,
    sustainability ? { sustainability: true } : {},
  )
  return { ok: answer.status === 200 }
}
