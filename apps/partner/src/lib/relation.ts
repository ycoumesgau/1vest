import { type Locale, type MessageKey, t } from '@1vest/i18n'
import type { TimelineStep } from '@1vest/ui'
import type { AdviserRequest } from './core'
import { clock, day, say } from './format'

/** What PAR-20-relation shows (D2 v123): the form, or one of its four states after it. */
export type RelationState = 'to_invite' | 'invited' | 'accepted' | 'declined' | 'expired'

/**
 * The state of a request on the firm's side. A revoked invitation gives the form back; the
 * invitation's expiry is `core`'s (its duration, as in D1), never computed here.
 */
export function relationState(request: AdviserRequest): RelationState {
  const invitation = request.invitation
  if (request.status === 'accepted' || invitation?.status === 'accepted') return 'accepted'
  if (request.status === 'declined' || invitation?.status === 'declined') return 'declined'
  if (invitation?.status === 'expired') return 'expired'
  if (invitation?.status === 'pending') return 'invited'
  return 'to_invite'
}

/**
 * How the adviser's proposed message greets her: « Madame » or « Monsieur » once her civility is
 * known (her file checked); before, her first names (« Bonjour Lise Marvand »), never
 * « Monsieur » by default.
 */
export function salutationOf(person: NonNullable<AdviserRequest['person']>, locale: Locale) {
  if (person.civility === 'Mme') return t('partner.new.civility.mrs', locale)
  if (person.civility === 'M.') return t('partner.new.civility.mr', locale)
  return person.firstNames
}

/** The adviser's proposed message to her (D2 v123), greeting her as `salutationOf` says. */
export const proposedMessage = (
  person: NonNullable<AdviserRequest['person']>,
  adviser: string,
  firm: string,
  locale: Locale,
) =>
  say('partner.relation.message.default', locale, {
    civility: salutationOf(person, locale),
    lastName: person.lastName,
    adviser,
    firm,
  })

/** « 12/11/2026, 08:52 ». */
const stamp = (iso: string, locale: Locale) => `${day(iso, locale)}, ${clock(iso, locale)}`

/**
 * « La demande » (D2 v123): asked, proposed, then the invitation to send, or sent and awaiting
 * her answer. Gendered after her civility (« Demandée par la cliente »).
 */
export function relationSteps(
  request: AdviserRequest,
  state: RelationState,
  locale: Locale,
): TimelineStep[] {
  const f = request.person?.civility === 'Mme'
  const g = (key: string) => (f ? key : `${key}.m`) as MessageKey
  const steps: TimelineStep[] = [
    {
      label: t(g('partner.relation.tl.asked'), locale),
      meta: say('partner.relation.tl.asked.meta', locale, {
        when: stamp(request.requestedAt, locale),
      }),
      state: 'done',
    },
    {
      label: t('partner.relation.tl.proposed', locale),
      meta: request.proposedAt
        ? say('partner.relation.tl.proposed.meta', locale, {
            when: stamp(request.proposedAt, locale),
          })
        : undefined,
      state: 'done',
    },
  ]
  const invitation = request.invitation
  if (state !== 'to_invite' && invitation) {
    steps.push({
      label: t('partner.relation.tl.invited', locale),
      meta: invitation.sentBy
        ? say('partner.relation.tl.invited.meta', locale, {
            adviser: invitation.sentBy,
            when: stamp(invitation.sentAt, locale),
          })
        : stamp(invitation.sentAt, locale),
      state: 'done',
    })
    // Her answer, as the state says it: awaited, accepted, declined, or the link expired.
    const answered = invitation.answeredAt ? stamp(invitation.answeredAt, locale) : undefined
    if (state === 'invited') {
      steps.push({
        label: t(g('partner.relation.tl.answer'), locale),
        meta: t('partner.relation.tl.answer.meta', locale),
        state: 'current',
      })
    } else if (state === 'accepted') {
      steps.push({
        label: t(g('partner.relation.tl.accepted'), locale),
        meta: answered,
        state: 'done',
      })
    } else {
      steps.push({
        label: t(`partner.relation.status.${state}` as MessageKey, locale),
        meta: answered,
        state: 'done',
      })
    }
    return steps
  }
  steps.push(
    {
      label: t('partner.relation.tl.invite', locale),
      meta: t('partner.relation.tl.invite.meta', locale),
      state: 'current',
    },
    {
      label: t(g('partner.relation.tl.accepted'), locale),
      meta: t(g('partner.relation.tl.accepted.meta'), locale),
      state: 'todo',
    },
  )
  return steps
}
