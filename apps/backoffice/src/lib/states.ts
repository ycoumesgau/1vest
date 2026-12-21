import type { BadgeTone, GateState } from '@1vest/ui'
import type { InvestorFile, Subscription } from './core'
import type { Words } from './say'

/**
 * The states a back-office line shows (D3 v92, `BO-20-liste`, `BO-21-controle`): the status's
 * badge, who is expected to act, and the two gates, « Dossier » and « Souscription ».
 */
const tones: Record<string, BadgeTone> = {
  under_review: 'info',
  signed: 'info',
  info_requested: 'warning',
  rejected: 'error',
  units_issued: 'success',
  commitment_confirmed: 'success',
}
export const statusTone = (status: string): BadgeTone => tones[status] ?? 'neutral'

/**
 * The word of an order's status (D3 v208 `BO-20-lancee-client-etats`, #910): an institutional
 * order a member of the client's team started is « Lancée par le client » until its entity is
 * chosen, not « Invitation envoyée », since no invitation was sent. The filter has it as a value
 * of its own, `lp_started`.
 */
export const statusOf = (s: Pick<Subscription, 'status' | 'startedBy'>): string =>
  s.status === 'invited' && s.startedBy?.by === 'client' ? 'lp_started' : s.status

/**
 * Whether a line passes the « Statut » filter of the list: « En cours » keeps what is not ended,
 * « Tous » keeps all, a status keeps the lines whose word is that one (so `invited` and
 * `lp_started` split the institutional orders awaiting their entity).
 */
export function matchesStatus(s: Pick<Subscription, 'status' | 'startedBy'>, statut: string) {
  if (statut === 'tous') return true
  if (statut === 'cours') return !ENDED.includes(s.status)
  // BO-12 « Refusée ou annulée »: a list of statuses, from its link alone.
  if (statut.includes(',')) return statut.split(',').includes(statusOf(s))
  return statusOf(s) === statut
}

/** BO-20's `action`: one role, or BO-12's list of the roles a row groups. */
export const actsAs = (ownerRole: string, action: string) =>
  !action || action.split(',').includes(ownerRole)

/** BO-20's `du` and `au`: the Paris day its status changed, both days included. */
export const changedWithin = (day: string, du: string, au: string) =>
  (!du || day >= du) && (!au || day <= au)

/** « Grégoire Aubry » becomes « Grégoire A. » (D3 v208, the caption under the status). */
export const shortName = (name: string) => {
  const [first, ...rest] = name.trim().split(/\s+/)
  const last = rest.at(-1)
  return last ? `${first} ${last[0]}.` : (first ?? '')
}

/**
 * The caption under an institutional order's status (D3 v208 `BO-20-lancee-client-etats`): who
 * started it from the client's space, or who sent the invitation, and on which day.
 */
export function startCaption(s: Pick<Subscription, 'status' | 'startedBy' | 'invitedBy'>) {
  if (s.status !== 'invited') return null
  if (s.startedBy?.by === 'client') return { name: s.startedBy.name, at: s.startedBy.at }
  if (s.invitedBy) return { name: shortName(s.invitedBy.name), at: s.invitedBy.at }
  return null
}

/** The statuses of an order still in progress; the others are ended (BO-20's default filter). */
export const ENDED = ['units_issued', 'rejected', 'cancelled', 'commitment_confirmed']

/** The retail board's columns (D3 `BO-20-tableau`), in the order of the journey. */
export const BOARD = [
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
]

/** The statuses of the « Statut » filter, as the canvas lists them. */
export const STATUSES = [
  'draft',
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
  'units_issued',
  // An institutional order before its entity is chosen (D3 v208 `BO-20-lancee-client-etats`):
  // « Invitation envoyée » and « Lancée par le client » are two values, then the next steps.
  'initiated',
  'invited',
  'lp_started',
  'vehicle_selected',
  'kyb_in_progress',
  'signed',
  'commitment_confirmed',
  'rejected',
  'cancelled',
]

/** Who is expected to act, as the filter names them. */
export const OWNERS = ['investor', 'adviser', 'sales', 'middle_office', 'compliance'] as const

const staffRoles = ['sales', 'middle_office', 'compliance']

/** « À vous d'agir », or the role expected, with its icon (a person, or a team of 1vest). */
export function ownerOf(s: Subscription, w: Words) {
  const role = s.ownerRole
  if (role === 'none') return { owner: 'none' as const, label: '', icon: 'person' as const }
  const mine =
    (s.ownerUserId && s.ownerUserId === w.me?.user.id) ||
    (!s.ownerUserId && (w.me?.staffRoles as string[] | undefined)?.includes(role))
  if (mine) return { owner: 'me' as const, label: '', icon: 'person' as const }
  return {
    owner: 'other' as const,
    label: w.say(`bo.owner.${role}`) || w.say('bo.owner.other'),
    icon: staffRoles.includes(role) ? ('entity' as const) : ('person' as const),
  }
}

/** Whether 1vest is expected to act (the filter « Attend une action de 1vest »). */
export const awaitsOnevest = (s: Subscription) => staffRoles.includes(s.ownerRole)

/** `core`'s file gate (`fileGate` on a subscription) as the gate boxes of BO-21 draw it. */
const GATE_OF = {
  to_do: 'todo',
  in_progress: 'progress',
  passed: 'ok',
  refused: 'refused',
} as const satisfies Record<NonNullable<Subscription['fileGate']>, GateState>

/**
 * The file's gate. `core`'s reading, when the page has it, wins. Otherwise: validated once the
 * file is approved with no match left to decide; under way while compliance reviews it or a
 * match waits; to do before.
 */
export function fileGate(
  file: InvestorFile | null,
  status?: string | null,
  given?: Subscription['fileGate'],
): GateState {
  // `core`'s own reading of the file's gate wins: it holds what the portal may not read.
  if (given) return GATE_OF[given]
  const state = file?.status ?? status
  if (state === 'rejected') return 'refused'
  const pending = (file?.screening ?? []).some((h) => h.decision === 'pending')
  if (state === 'approved') return pending ? 'progress' : 'ok'
  if (state === 'in_review' || state === 'submitted' || state === 'info_requested' || pending)
    return 'progress'
  return 'todo'
}

/** The subscription's gate: the middle office's check, once given. */
export function subscriptionGate(s: Subscription): GateState {
  if (s.status === 'rejected') return 'refused'
  if (s.middleOfficeCheckedAt) return 'ok'
  if (['approved', 'funded', 'units_issued', 'signed', 'commitment_confirmed'].includes(s.status))
    return 'ok'
  if (s.status === 'info_requested') return 'progress'
  return 'todo'
}
