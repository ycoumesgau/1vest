'use server'

import { write } from '@/lib/core'
import {
  type Body,
  type CodeAnswer,
  cleanAct,
  type DoneAnswer,
  id,
  refusalOf,
  type TeamAct,
} from './team-act'

/**
 * INV-72's changes of the team (D1 suite v52 `EquipeActions`): the code asked at the click, then
 * the change confirmed with it. `core` checks the right, seals the code for that change, counts
 * the attempts and the codes of the hour; this side only reads its answer.
 */

export type {
  CodeAnswer,
  DoneAnswer,
  NewMember,
  RightTo,
  TeamAct,
  TeamRefusal,
} from './team-act'

/** « Continuer », « Retirer l'accès », « Envoyer l'invitation »: the code for that change. */
export async function askTeamCode(groupId: string, act: TeamAct): Promise<CodeAnswer> {
  const clean = cleanAct(act)
  if (!id(groupId) || !clean) return { ok: false, refusal: { kind: 'failed' } }
  const answer = await write<Body & { to?: string }>(`client-groups/${groupId}/team/code`, clean)
  if (answer.status === 201 && typeof answer.body.to === 'string')
    return { ok: true, to: answer.body.to, at: new Date().toISOString() }
  return { ok: false, refusal: refusalOf(answer.status, answer.body) }
}

/** The change confirmed with its code. */
export async function confirmTeamAct(given: TeamAct, code: string): Promise<DoneAnswer> {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code))
    return { ok: false, refusal: { kind: 'code', reason: 'invalid' } }
  const act = cleanAct(given)
  if (!act) return { ok: false, refusal: { kind: 'failed' } }
  const done = (answer: { status: number; body: Body }): DoneAnswer =>
    answer.status === 200 || answer.status === 201
      ? { ok: true }
      : { ok: false, refusal: refusalOf(answer.status, answer.body) }
  if (act.act === 'invite') return done(await write<Body>('invitations', { ...act.member, code }))
  if (act.act === 'cancel_invitation')
    return done(await write<Body>(`invitations/${act.invitationId}/actions/revoke`, { code }))
  if (act.act === 'end')
    return done(await write<Body>(`grants/${act.grantId}/actions/end`, { code }))
  return done(await write<Body>(`grants/${act.grantId}/actions/change`, { to: act.to, code }))
}

/** « Renvoyer l'invitation »: a new link, no code (nothing changes). */
export async function resendInvitation(invitationId: string): Promise<DoneAnswer> {
  if (!id(invitationId)) return { ok: false, refusal: { kind: 'failed' } }
  const answer = await write<Body>(`invitations/${invitationId}/actions/resend`, {})
  return answer.status === 200 || answer.status === 201
    ? { ok: true }
    : { ok: false, refusal: refusalOf(answer.status, answer.body) }
}

/** « Tout est exact »: the list confirmed (BO-34 rule 4), no code (nothing changes). */
export async function confirmReview(groupId: string): Promise<{ ok: boolean; at?: string }> {
  if (!id(groupId)) return { ok: false }
  const answer = await write<{ reviewedAt?: string }>(`client-groups/${groupId}/team/review`, {})
  return answer.status === 201 ? { ok: true, at: answer.body.reviewedAt } : { ok: false }
}
