import type { MessageKey } from '@1vest/i18n'
import type { Subscription, TimelineLine } from './core'
import { ruleOf } from './dealing'
import type { Texts } from './text'

/**
 * The steps of a retail subscription as its client reads them (D1 `Suivi`, `SuiviReglement`,
 * `Accueil`): an advised order starts with the adviser's attestation, a direct one with the
 * client's file. Each done step says who did it and when, from the order's timeline.
 */
export type Step = {
  key: StepKey
  state: 'done' | 'current' | 'todo' | 'refused'
  label: string
  meta?: string
  /** The client acts now (the owner badge « À vous d'agir »), else who does. */
  owner?: 'me' | 'adviser' | 'onevest'
  /** The current step cannot go on: « Bloqué : » (D1 suite v18 `DossierRefuseAppels`, #981). */
  blocked?: boolean
}

type StepKey =
  | 'attested'
  | 'completed'
  | 'signed'
  | 'checked'
  | 'approved'
  | 'funded'
  | 'issued'
  /** INV-52 « Demander une modification »: the client's message, then the adviser's change. */
  | 'asked'
  | 'changing'
  /** The order ended without units, cancelled (D1 v174 `SuiviAnnulee`). */
  | 'cancelled'
  /** An advised order the adviser checks once the client completed it (D1 v178 `SuiviConseiller`). */
  | 'checking'
  /** A direct order the client started (D1 v178 `SuiviDirect`). */
  | 'started'

/** The status at which each step is reached (done once the status is past it). */
const AT: Record<
  Exclude<StepKey, 'asked' | 'changing' | 'cancelled' | 'checking' | 'started'>,
  number
> = {
  attested: 3,
  completed: 2,
  signed: 4,
  checked: 6,
  approved: 7,
  funded: 8,
  issued: 9,
}

/** The statuses in which the client goes through the journey (`order.ts`). */
const IN_JOURNEY = ['awaiting_investor', 'awaiting_signature']

/** A direct order not finished: her draft too, which only she reads (`order.ts`). */
const TO_RESUME = ['draft', ...IN_JOURNEY]

const RANK: Record<string, number> = {
  draft: 0,
  awaiting_investor: 1,
  awaiting_adviser: 2,
  awaiting_signature: 3,
  under_review: 4,
  info_requested: 4,
  approved: 6,
  funded: 7,
  units_issued: 9,
}

/** The last line of the timeline that reached one of these statuses or took this action. */
function lineOf(timeline: TimelineLine[], test: (line: TimelineLine) => boolean) {
  return [...timeline].reverse().find(test)
}
const reached = (status: string) => (l: TimelineLine) =>
  (l.after as { status?: string } | null)?.status === status &&
  (l.before as { status?: string } | null)?.status !== status

export function stepsOf(
  sub: Subscription,
  timeline: TimelineLine[],
  x: Texts,
  /** The signed-in user: a cancellation they made reads « Par vous » (D1 v174 `SuiviAnnulee`). */
  me?: string | null,
  /**
   * The tracking's own steps for an order to sign or changing (D1 v171, v176); off, the general
   * path of every order, whose dots the home page draws (`Accueil`: seven for Camille's order).
   */
  { tracking = true }: { tracking?: boolean } = {},
): Step[] {
  const advised = sub.channel === 'advised'
  // The adviser attests once the client has completed the order (`awaiting_adviser`), before
  // the signature.
  const keys: Exclude<StepKey, 'asked' | 'changing' | 'cancelled' | 'checking' | 'started'>[] = [
    'completed',
    ...(advised ? (['attested'] as const) : []),
    'signed',
    'checked',
    'approved',
    'funded',
    'issued',
  ]
  const rank = RANK[sub.status] ?? -1
  const at = (line?: TimelineLine) =>
    line ? { date: x.day(line.occurredAt), time: x.hour(line.occurredAt) } : null
  const created = lineOf(timeline, (l) => l.action === 'subscription.created')
  // Prepared by the order's adviser: an advised order the client started has no such step.
  const prepared =
    advised && created?.actorUserId && created.actorUserId === sub.adviserUserId
      ? created
      : undefined
  const preparedStep = (): Step | null =>
    prepared
      ? {
          key: 'completed',
          state: 'done',
          label: x.say('inv.step.prepared.done'),
          meta: prepared.actorName
            ? x.say('inv.step.prepared.by.name', {
                name: prepared.actorName,
                date: x.day(prepared.occurredAt),
              })
            : x.say('inv.step.prepared.by', { date: x.day(prepared.occurredAt) }),
        }
      : null
  const completion = lineOf(
    timeline,
    (l) =>
      l.action === 'subscription.complete' || l.action === 'subscription.declarations_accepted',
  )

  const label = (key: StepKey, state: Step['state']): string => {
    if (state === 'current') {
      if (key === 'checked') return x.say(`status.investor.${sub.status}` as MessageKey)
      if (key === 'attested') return x.say('status.investor.awaiting_adviser')
    }
    if (state === 'done') return x.say(`inv.step.${key}.done` as MessageKey)
    return x.say(`inv.step.${key}` as MessageKey)
  }

  const current: StepKey | null = (() => {
    switch (sub.status) {
      case 'draft':
      case 'awaiting_investor':
        return 'completed'
      case 'awaiting_adviser':
        return advised ? 'attested' : 'completed'
      case 'awaiting_signature':
        return 'signed'
      case 'under_review':
      case 'info_requested':
        return 'checked'
      case 'approved':
        return 'approved'
      case 'funded':
        return 'funded'
      default:
        return null
    }
  })()

  // The client asked a change (D1 v171 `SuiviModification`): the order is the adviser's again,
  // with the message; it comes back to be signed once changed.
  const asked = tracking ? changeAskedOf(sub, timeline) : null
  if (asked) {
    const when = at(asked)
    return [
      {
        key: 'attested',
        state: 'done',
        label: label('attested', 'done'),
        meta: doneMeta('attested'),
      },
      {
        key: 'completed',
        state: 'done',
        label: label('completed', 'done'),
        meta: doneMeta('completed'),
      },
      {
        key: 'asked',
        state: 'done',
        label: x.say('inv.step.asked.change.done'),
        meta: when ? x.say('inv.step.asked.change.by', when) : undefined,
      },
      {
        key: 'changing',
        state: 'current',
        label: x.say('inv.step.changing'),
        meta: when ? x.say('inv.step.since.at', when) : undefined,
        owner: 'adviser',
      },
      {
        key: 'signed',
        state: 'todo',
        label: x.say('inv.step.changing.sign'),
        meta: x.say('inv.step.changing.sign.meta'),
      },
      { key: 'checked', state: 'todo', label: x.say('inv.step.changing.check') },
      { key: 'approved', state: 'todo', label: label('approved', 'todo') },
      { key: 'issued', state: 'todo', label: label('issued', 'todo') },
    ]
  }

  // An advised order for the client to read and sign, `awaiting_investor` or
  // `awaiting_signature` (D1 v176 `SuiviASigner`, one screen in v178): the attestation once made,
  // the preparation (or the client's confirmation once they went through the journey), then
  // « À relire et à signer », the client's turn.
  if (tracking && advised && IN_JOURNEY.includes(sub.status)) {
    const confirmed = doneMeta('completed')
    const attested = lineOf(timeline, (l) => l.action === 'subscription.attest')
    const before: Step[] = [
      ...(attested
        ? [
            {
              key: 'attested',
              state: 'done',
              label: label('attested', 'done'),
              meta: doneMeta('attested'),
            } as const,
          ]
        : []),
      ...(confirmed
        ? [
            {
              key: 'completed',
              state: 'done',
              label: label('completed', 'done'),
              meta: confirmed,
            } as const,
          ]
        : prepared
          ? [
              {
                key: 'completed',
                state: 'done',
                label: x.say('inv.step.prepared.done'),
                meta: x.say('inv.step.prepared.by', { date: x.day(prepared.occurredAt) }),
              } as const,
            ]
          : []),
    ]
    return [
      ...before,
      {
        key: 'signed',
        state: 'current',
        label: x.say('inv.step.tosign'),
        meta: x.say('inv.step.tosign.meta'),
        owner: 'me',
      },
      { key: 'checked', state: 'todo', label: x.say('inv.step.changing.check') },
      { key: 'approved', state: 'todo', label: label('approved', 'todo') },
      { key: 'issued', state: 'todo', label: label('issued', 'todo') },
    ]
  }

  // An advised order the adviser checks once the client completed it, no change asked (D1 v178
  // `SuiviConseiller`): its preparation, the client's confirmation, then the adviser's turn.
  if (tracking && advised && sub.status === 'awaiting_adviser') {
    const since = at(lineOf(timeline, reached('awaiting_adviser')))
    const first = preparedStep()
    return [
      ...(first ? [first] : []),
      ...(completion
        ? [
            {
              key: 'completed',
              state: 'done',
              label: label('completed', 'done'),
              meta: x.say('inv.step.completed.confirmed', at(completion) ?? {}),
            } as const,
          ]
        : []),
      {
        key: 'checking',
        state: 'current',
        label: x.say('status.investor.awaiting_adviser'),
        meta: since ? x.say('inv.step.since.at', since) : undefined,
        owner: 'adviser',
      },
      {
        key: 'signed',
        state: 'todo',
        label: x.say('inv.step.changing.sign'),
        meta: x.say('inv.step.checking.sign.meta'),
      },
      { key: 'checked', state: 'todo', label: x.say('inv.step.changing.check') },
      { key: 'approved', state: 'todo', label: label('approved', 'todo') },
      { key: 'issued', state: 'todo', label: label('issued', 'todo') },
    ]
  }

  // A direct order not finished yet (D1 v178 `SuiviDirect`): started by the client, then what is
  // left for them, to complete and to sign. Her own draft of an advised order the same way, the
  // adviser fixing the fee and validating before she signs (v236 `SuiviBrouillon`).
  const draft = sub.status === 'draft'
  if (tracking && ((sub.channel === 'direct' && TO_RESUME.includes(sub.status)) || draft)) {
    const started = at(created) ?? { date: x.day(sub.createdAt), time: x.hour(sub.createdAt) }
    const debit = sub.paymentMethod.method === 'direct_debit'
    return [
      {
        key: 'started',
        state: 'done',
        label: x.say('inv.step.started.done'),
        meta: x.say('inv.step.completed.by', started),
      },
      {
        key: 'completed',
        state: 'current',
        label: x.say('inv.step.tocomplete'),
        meta: x.say(advised ? 'inv.step.tocomplete.meta.advised' : 'inv.step.tocomplete.meta'),
        owner: 'me',
      },
      { key: 'checked', state: 'todo', label: x.say('inv.step.changing.check') },
      {
        key: 'approved',
        state: 'todo',
        label: x.say(debit ? 'inv.step.approved.debited' : 'inv.step.approved'),
      },
      { key: 'issued', state: 'todo', label: label('issued', 'todo') },
    ]
  }

  // A cancelled order (D1 v174 `SuiviAnnulee`): what it went through, in the order it happened,
  // then its cancellation, by the client or by someone else.
  if (sub.status === 'cancelled') {
    const lived: { step: Step; on: string }[] = []
    // Prepared by the adviser and cancelled before the client completed it (D1 v178
    // `SuiviAnnuleeConseiller`); once completed, the completion says it was prepared.
    const first = !completion && preparedStep()
    if (first && prepared) lived.push({ step: first, on: prepared.occurredAt })
    const push = (key: StepKey, line: TimelineLine | undefined, step: Partial<Step> = {}) => {
      if (line)
        lived.push({
          step: { key, state: 'done', label: label(key, 'done'), meta: doneMeta(key), ...step },
          on: line.occurredAt,
        })
    }
    push(
      'completed',
      lineOf(
        timeline,
        (l) =>
          l.action === 'subscription.complete' || l.action === 'subscription.declarations_accepted',
      ),
    )
    if (advised)
      push(
        'attested',
        lineOf(timeline, (l) => l.action === 'subscription.attest'),
      )
    const change = lineOf(timeline, (l) => l.action === 'subscription.ask_change')
    const when = at(change)
    push('asked', change, {
      label: x.say('inv.step.asked.change.done'),
      meta: when ? x.say('inv.step.asked.change.at', when) : undefined,
    })
    push(
      'signed',
      lineOf(timeline, (l) => l.action === 'subscription.signed'),
    )
    push('checked', lineOf(timeline, reached('approved')))
    const end = lineOf(timeline, reached('cancelled'))
    const ended = at(end)
    const steps = lived.sort((a, b) => a.on.localeCompare(b.on)).map((l) => l.step)
    return [
      ...steps,
      {
        key: 'cancelled',
        state: 'done',
        label: x.say('inv.step.cancelled.done'),
        meta: ended ? cancelledMeta(end, ended) : undefined,
      },
    ]
  }

  return keys.map((key): Step => {
    const done = sub.status === 'units_issued' || (key !== current && rank >= AT[key])
    if (key === current) {
      const since = at(lineOf(timeline, reached(sub.status)))
      // A debit under a mandate in force asks nothing of the client (D1 `SuiviReglement`).
      const debited = sub.status === 'approved' && sub.paymentMethod.method === 'direct_debit'
      const owner: Step['owner'] =
        sub.status === 'awaiting_adviser'
          ? 'adviser'
          : sub.status === 'under_review' || sub.status === 'funded' || debited
            ? 'onevest'
            : 'me'
      const meta =
        sub.status === 'info_requested' && since
          ? x.say('inv.step.asked.by', { date: since.date })
          : since && key !== 'signed'
            ? x.say('inv.step.since', since)
            : undefined
      return { key, state: 'current', label: label(key, 'current'), meta, owner }
    }
    if (!done) return { key, state: 'todo', label: label(key, 'todo'), meta: todoMeta(key) }
    return { key, state: 'done', label: label(key, 'done'), meta: doneMeta(key) }
  })

  /** Who cancelled, before the signature: the client, their adviser, or our team (D1 v178). */
  function cancelledMeta(end: TimelineLine | undefined, when: { date: string; time: string }) {
    const who = cancellerOf(end, sub, me)
    if (who === 'you') return x.say('inv.step.cancelled.you', when)
    if (sub.signedAt || who === null) return x.say('inv.step.cancelled.at', when)
    if (who === 'adviser') {
      const name = end?.actorName ?? sub.adviser?.name
      if (name) return x.say('inv.step.cancelled.adviser', { ...when, name })
      return x.say('inv.step.cancelled.at', when)
    }
    return x.say('inv.step.cancelled.onevest', when)
  }

  /** What a step to come says (D1 `Suivi`): the debit's date to come, the dealing rule. */
  function todoMeta(key: StepKey): string | undefined {
    if (key === 'approved' && sub.paymentMethod.method === 'direct_debit')
      return x.say('inv.step.approved.debit')
    if (key === 'funded') return ruleOf(sub.dealing, x)
    return undefined
  }

  function doneMeta(key: StepKey): string | undefined {
    switch (key) {
      case 'attested': {
        const line = lineOf(timeline, (l) => l.action === 'subscription.attest')
        const when = at(line)
        return when
          ? x.say('inv.step.attested.by', { name: line?.actorName ?? '', date: when.date })
          : undefined
      }
      case 'completed': {
        const line = lineOf(
          timeline,
          (l) =>
            l.action === 'subscription.complete' ||
            l.action === 'subscription.declarations_accepted',
        )
        const when = at(line)
        if (!when) return undefined
        return x.say(advised ? 'inv.step.completed.advised' : 'inv.step.completed.by', when)
      }
      case 'signed': {
        const when = at(lineOf(timeline, (l) => l.action === 'subscription.signed'))
        return when ? x.say('inv.step.signed.by', when) : undefined
      }
      case 'checked': {
        const when = at(lineOf(timeline, reached('approved')))
        return when ? x.say('inv.step.checked.by', when) : undefined
      }
      case 'approved': {
        const when = at(lineOf(timeline, reached('funded')))
        return when ? x.say('inv.step.approved.by', when) : undefined
      }
      case 'funded': {
        const when = at(lineOf(timeline, reached('units_issued')))
        return when ? x.say('inv.step.funded.by', when) : undefined
      }
      default:
        return undefined
    }
  }
}

/**
 * The client's message when the order went back to the adviser at their request (`ask_change`,
 * INV-52) and has not come back yet: the order waits on the adviser, and no attestation followed
 * the request. Null otherwise, a send back or the first preparation included.
 */
export function changeAskedOf(
  sub: Pick<Subscription, 'status'>,
  timeline: TimelineLine[],
): TimelineLine | null {
  if (sub.status !== 'awaiting_adviser') return null
  const last = lineOf(
    timeline,
    // An attestation leaves `awaiting_adviser`: the order back there came by a later line, a
    // change asked or the client's completion after the adviser sent it back.
    (l) => l.action === 'subscription.ask_change' || reached('awaiting_adviser')(l),
  )
  return last?.action === 'subscription.ask_change' ? last : null
}

/** A line written by the signed-in client, for themselves (not on their behalf). */
export const byClient = (line: TimelineLine | undefined, me: string | null | undefined) =>
  Boolean(line && me && line.actorUserId === me && !line.onBehalfOfHolderId)

/**
 * Who cancelled an order before its signature (D1 v174, v178): the client; the order's own
 * adviser; our team, anyone else, once the client is known (`core` says no more of a line's
 * author than their user); null when the client is not known, where nothing is said of who.
 */
export function cancellerOf(
  line: TimelineLine | undefined,
  sub: Pick<Subscription, 'adviserUserId'>,
  me: string | null | undefined,
): 'you' | 'adviser' | 'onevest' | null {
  if (!line) return null
  if (byClient(line, me)) return 'you'
  if (line.actorUserId && line.actorUserId === sub.adviserUserId) return 'adviser'
  return me ? 'onevest' : null
}

/** The dots of the home's status line: how many steps, and the index of the current one. */
export function dotsOf(steps: Step[]) {
  const i = steps.findIndex((s) => s.state === 'current')
  return { steps: steps.length, current: i < 0 ? steps.length : i }
}
