import type { Action } from '../access/policy'
import type * as t from '../db/schema'

/**
 * The subscription's lifecycle as data: foundations 6.1 (retail) and 6.2 (institutional), the
 * owner of each status (7.1, 7.2), and the actions that move it, each with the right it needs
 * (`policy.ts`). The services apply a transition only as written here.
 */
export type Status = (typeof t.subscriptionStatus.enumValues)[number]
export type OwnerRole = (typeof t.ownerRole.enumValues)[number]
export type Channel = (typeof t.channel.enumValues)[number]

export const RETAIL_PATH: readonly Status[] = [
  'draft',
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
  'units_issued',
]
export const INSTITUTIONAL_PATH: readonly Status[] = [
  'initiated',
  'invited',
  'vehicle_selected',
  'kyb_in_progress',
  'compliance_approved',
  'signed',
  'commitment_confirmed',
]
export const TERMINAL: readonly Status[] = [
  'units_issued',
  'commitment_confirmed',
  'rejected',
  'cancelled',
]

/** The party the status waits on (7.1, 7.2). Where 7.1 names two, the first; a task reaches the second. */
export const OWNER: Record<Status, OwnerRole> = {
  draft: 'initiator',
  awaiting_investor: 'investor',
  awaiting_adviser: 'adviser',
  awaiting_signature: 'investor',
  under_review: 'middle_office',
  info_requested: 'request_addressee',
  approved: 'middle_office',
  funded: 'middle_office',
  units_issued: 'none',
  initiated: 'sales',
  invited: 'lp_contact',
  vehicle_selected: 'lp_preparer',
  kyb_in_progress: 'lp_preparer',
  compliance_approved: 'lp_signatory',
  signed: 'middle_office',
  commitment_confirmed: 'none',
  rejected: 'none',
  cancelled: 'none',
}

export const pathOf = (channel: Channel) =>
  channel === 'institutional' ? INSTITUTIONAL_PATH : RETAIL_PATH

/** A status's place on its path; terminal exits have none. */
export const rank = (channel: Channel, status: Status) => pathOf(channel).indexOf(status)

/**
 * The three hard gates nobody skips (7.4, rule 4): a status at or past `from` is reached only
 * with the gate passed. Retail and institutional share them; `signed` is the institutional
 * signature, `compliance_approved` its file approval.
 */
export type Gate = 'signature' | 'investor_file' | 'matched_funds'
export const GATES: { gate: Gate; retailFrom: Status; institutionalFrom: Status | null }[] = [
  { gate: 'signature', retailFrom: 'under_review', institutionalFrom: 'signed' },
  { gate: 'investor_file', retailFrom: 'approved', institutionalFrom: 'compliance_approved' },
  { gate: 'matched_funds', retailFrom: 'funded', institutionalFrom: null },
]

export const gatesFor = (channel: Channel, status: Status): Gate[] => {
  const at = rank(channel, status)
  if (at < 0) return []
  return GATES.filter((g) => {
    const from = channel === 'institutional' ? g.institutionalFrom : g.retailFrom
    return from !== null && rank(channel, from) <= at
  }).map((g) => g.gate)
}

export type SubscriptionAction =
  // retail, normal path
  | 'send_to_client'
  | 'complete'
  | 'attest'
  | 'send_back'
  | 'ask_change'
  | 'send_for_confirmation'
  | 'file_paper_form'
  | 'sign'
  | 'check'
  // institutional, normal path
  | 'invite'
  | 'select_vehicle'
  | 'start_kyb'
  | 'sign_institutional'
  | 'confirm_commitment'
  // both
  | 'request_info'
  | 'reject'
  | 'cancel'
  // outside the normal path, reason required (7.4)
  | 'record_offline_signature'
  | 'take_over'

export type Transition = {
  from: readonly Status[]
  /** The status after, when the action fixes it; the service computes the others. */
  to: Status | null
  channels: readonly Channel[]
  right: Action
  /** Audiences that may take it. Never-on-behalf actions name the investor only (7.4, rule 5). */
  audiences: readonly ('investor' | 'partner' | 'backoffice')[]
  reason: 'required' | 'optional' | 'none'
  /**
   * Audiences whose action is done for the holder, so the timeline writes it on behalf (7.4,
   * rule 6): the adviser or the middle office filling, completing or filing the signed form.
   * Their own decisions (attest, check, reject, take over) are not on behalf.
   */
  onBehalf?: readonly ('partner' | 'backoffice')[]
}

const RETAIL: readonly Channel[] = ['direct', 'advised']
const NOT_TERMINAL_RETAIL = RETAIL_PATH.filter((s) => !TERMINAL.includes(s))
const NOT_TERMINAL_INSTITUTIONAL = INSTITUTIONAL_PATH.filter((s) => !TERMINAL.includes(s))

export const TRANSITIONS: Record<SubscriptionAction, Transition> = {
  // The adviser prepared the order and hands it to the client (N1). The middle office does the
  // same with an order it opened, for a holder with no adviser too (7.4, rule 1; the owner,
  // #30): a direct order then follows its own path, the appropriateness test first. An investor
  // has nobody to hand a draft to: never theirs.
  send_to_client: {
    from: ['draft'],
    to: 'awaiting_investor',
    channels: RETAIL,
    right: 'subscription.fill',
    audiences: ['partner', 'backoffice'],
    reason: 'none',
  },
  // The investor (or someone on their behalf) completed the journey: to the adviser when advised,
  // to the signature when direct.
  complete: {
    from: ['draft', 'awaiting_investor'],
    to: null,
    channels: RETAIL,
    right: 'subscription.fill',
    audiences: ['investor', 'partner', 'backoffice'],
    reason: 'none',
    onBehalf: ['partner', 'backoffice'],
  },
  // The adviser attests suitability and files the report (8.3): to the signature. From the draft
  // too, when the adviser filled everything first (6.1).
  attest: {
    from: ['draft', 'awaiting_investor', 'awaiting_adviser'],
    to: 'awaiting_signature',
    channels: ['advised'],
    right: 'suitability.attest',
    audiences: ['partner'],
    reason: 'none',
  },
  send_back: {
    from: ['awaiting_adviser'],
    to: 'awaiting_investor',
    channels: ['advised'],
    right: 'suitability.attest',
    audiences: ['partner'],
    reason: 'required',
  },
  // INV-52 « Demander une modification »: the client, asked to sign an order the adviser
  // prepared, sends it back to the adviser with a message instead. The signatory only, never
  // on behalf; the adviser attests again before it comes back to the signature.
  ask_change: {
    from: ['awaiting_signature'],
    to: 'awaiting_adviser',
    channels: ['advised'],
    right: 'subscription.sign',
    audiences: ['investor'],
    reason: 'required',
  },
  // D2 PAR-33 states 9 and 10, D1 INV-53: the adviser filled answers of a group of declarations
  // for the client (the origin of the funds, the tax option, the solicitation), and sends them
  // to be confirmed. The status does not change; the client is told (N1).
  send_for_confirmation: {
    from: ['awaiting_investor'],
    to: null,
    channels: ['advised'],
    right: 'subscription.fill',
    audiences: ['partner'],
    reason: 'none',
  },
  // D2 PAR-33 « Déposer un bulletin signé sur papier » (#243): the adviser files the form the
  // client signed by hand, and the paper mandate or the move to the transfer; the status does
  // not change until the middle office records the signature (7.4, rule 3).
  file_paper_form: {
    from: ['awaiting_signature'],
    to: null,
    channels: ['advised'],
    right: 'subscription.fill',
    audiences: ['partner'],
    reason: 'none',
    onBehalf: ['partner'],
  },
  // The holder's signature, never on behalf: the first hard gate.
  sign: {
    from: ['awaiting_signature'],
    to: 'under_review',
    channels: RETAIL,
    right: 'subscription.sign',
    audiences: ['investor'],
    reason: 'none',
  },
  // The middle office's check of the order (8.1); approved when the file is approved too.
  check: {
    from: ['under_review'],
    to: null,
    channels: RETAIL,
    right: 'subscription.check',
    audiences: ['backoffice'],
    reason: 'none',
  },
  invite: {
    from: ['initiated'],
    to: 'invited',
    channels: ['institutional'],
    right: 'invitation.send',
    audiences: ['backoffice'],
    reason: 'none',
  },
  select_vehicle: {
    from: ['invited'],
    to: 'vehicle_selected',
    channels: ['institutional'],
    right: 'subscription.fill',
    audiences: ['investor'],
    reason: 'none',
  },
  start_kyb: {
    from: ['vehicle_selected'],
    to: 'kyb_in_progress',
    channels: ['institutional'],
    right: 'subscription.fill',
    audiences: ['investor', 'backoffice'],
    reason: 'none',
    onBehalf: ['backoffice'],
  },
  sign_institutional: {
    from: ['compliance_approved'],
    to: null,
    channels: ['institutional'],
    right: 'subscription.sign',
    audiences: ['investor'],
    reason: 'none',
  },
  confirm_commitment: {
    from: ['signed'],
    to: 'commitment_confirmed',
    channels: ['institutional'],
    right: 'subscription.check',
    audiences: ['backoffice'],
    reason: 'none',
  },
  request_info: {
    // `awaiting_signature` only while a paper form waits, to its adviser (#243, D3 BO-21-papier).
    from: ['under_review', 'info_requested', 'kyb_in_progress', 'awaiting_signature'],
    to: null,
    channels: ['direct', 'advised', 'institutional'],
    right: 'subscription.check',
    audiences: ['backoffice'],
    reason: 'none',
  },
  reject: {
    from: [
      'under_review',
      'info_requested',
      // `funded` only once the holder's file is refused: the service checks it (#153).
      'funded',
      // `awaiting_signature` only once the holder's file is refused, the order never to be signed
      // (D3 v211 `BO-21-papier-dossier-refuse`, #1009): the service checks it.
      'awaiting_signature',
      'kyb_in_progress',
      'compliance_approved',
      'signed',
    ],
    to: 'rejected',
    channels: ['direct', 'advised', 'institutional'],
    right: 'subscription.check',
    audiences: ['backoffice'],
    reason: 'required',
  },
  cancel: {
    from: [
      // `funded` only within an ELTIF's withdrawal period: the service checks the date (6.1).
      ...NOT_TERMINAL_RETAIL,
      ...NOT_TERMINAL_INSTITUTIONAL.filter((s) => s !== 'signed'),
    ],
    to: 'cancelled',
    channels: ['direct', 'advised', 'institutional'],
    right: 'subscription.cancel',
    audiences: ['investor', 'partner', 'backoffice'],
    reason: 'required',
    onBehalf: ['partner'],
  },
  record_offline_signature: {
    from: ['awaiting_signature', 'compliance_approved'],
    to: null,
    channels: ['direct', 'advised', 'institutional'],
    right: 'subscription.take_over',
    audiences: ['backoffice'],
    reason: 'required',
    onBehalf: ['backoffice'],
  },
  take_over: {
    from: [...NOT_TERMINAL_RETAIL, ...NOT_TERMINAL_INSTITUTIONAL],
    to: null,
    channels: ['direct', 'advised', 'institutional'],
    right: 'subscription.take_over',
    audiences: ['backoffice'],
    reason: 'required',
  },
}

/**
 * Before the signature, the investor and the adviser cancel; after it, cancellation goes through
 * the middle office (investor PRD 9.4), except an ELTIF's withdrawal period (6.1).
 */
export const CLIENT_CANCEL_UNTIL: Status = 'awaiting_signature'

/** The last status a client or an adviser cancels from, per path (#897). */
export const clientCancelUntil = (channel: Channel): Status =>
  channel === 'institutional' ? 'compliance_approved' : CLIENT_CANCEL_UNTIL

/**
 * Why `cancel` is refused now, or null when it is open: the one rule the service applies and
 * `availableActions` reads, so that no screen offers a cancellation the service then refuses
 * (#897). Once funded, only an ELTIF's withdrawal period opens it, for everyone (6.1); past the
 * signature, a client or an adviser cancels only within that period. On the institutional path,
 * only the LP team (the investor audience) cancels, up to its signature (the owner, 7 December
 * 2026, #897); nobody cancels a `signed` order (`TRANSITIONS.cancel`): 1vest refuses it or
 * takes it over instead.
 */
export function cancelRefusal(
  sub: { status: Status; channel: Channel; withdrawalEndsAt: Date | null },
  by: 'investor' | 'partner' | 'backoffice',
  now: Date,
): 'wrong_status' | 'forbidden' | null {
  const withdrawing = sub.withdrawalEndsAt !== null && sub.withdrawalEndsAt > now
  if (sub.status === 'funded' && !withdrawing) return 'wrong_status'
  if (by === 'backoffice') return null
  if (sub.channel === 'institutional' && by === 'partner') return 'forbidden'
  if (
    rank(sub.channel, sub.status) > rank(sub.channel, clientCancelUntil(sub.channel)) &&
    !withdrawing
  )
    return 'forbidden'
  return null
}
