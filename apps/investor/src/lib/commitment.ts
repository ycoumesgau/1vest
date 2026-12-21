import type { Subscription, TimelineLine } from './core'

/**
 * INV-67 « Engagement » (investor PRD 10.1, D1 v248 `Engagement`): what the page reads of the
 * order and its history, pure, so that each rule is tested apart from the screen.
 */

/** The six groups of declarations, in the frame's order (`core`'s INV-67 groups). */
export const COMMITMENT_GROUPS = [
  'risks',
  'documents',
  'capital_calls',
  'tax',
  'source_of_funds',
  'investor_category',
] as const
export type CommitmentGroup = (typeof COMMITMENT_GROUPS)[number]

/** The version of the texts an acceptance counts at (`core`'s `INSTITUTIONAL_DECLARATIONS_VERSION`). */
export const COMMITMENT_VERSION = '2026-12'

/** The fund's documents phase 3 asks to open: the rules, and the KID unless it is not asked. */
export const COMMITMENT_DOCUMENTS = ['regulation', 'kid'] as const
export type CommitmentDocument = (typeof COMMITMENT_DOCUMENTS)[number]

/** The statuses phase 3 is open in (`core`'s `COMMITMENT_OPEN`). */
export const COMMITMENT_OPEN = ['vehicle_selected', 'kyb_in_progress', 'compliance_approved']

export type Opening = { version: string; at: string; userId: string }

/** The fund's documents opened for the order (`answers.fundDocumentsOpened`), each well formed. */
export function openingsOf(
  sub: Pick<Subscription, 'answers'>,
): Partial<Record<CommitmentDocument, Opening>> {
  const raw = sub.answers?.fundDocumentsOpened
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Partial<Record<CommitmentDocument, Opening>> = {}
  for (const doc of COMMITMENT_DOCUMENTS) {
    const o = (raw as Record<string, Partial<Opening> | undefined>)[doc]
    if (o && typeof o.version === 'string' && typeof o.at === 'string')
      out[doc] = { version: o.version, at: o.at, userId: String(o.userId ?? '') }
  }
  return out
}

/**
 * Whether the KID is asked of this order: `core` lists it among what is missing while it is to
 * open, and it was opened once asked. An entity treated as professional is asked the rules alone.
 */
export const kidAsked = (missing: readonly string[], opened: Partial<Record<string, Opening>>) =>
  missing.includes('opened:kid') || Boolean(opened.kid)

type Acceptance = { key: string; acceptedAt: string; version?: string; userId?: string }

/**
 * Who accepted a group, and when, at the current version of its texts: the first acceptance, its
 * author named by the history's line of that acceptance (`subscription.declarations_accepted`).
 * Null while the group is not accepted; the name is null when the history does not give it.
 */
export function acceptanceOf(
  sub: Pick<Subscription, 'declarationsAccepted'>,
  lines: readonly TimelineLine[],
  group: string,
): { at: string; name: string | null } | null {
  const all = ((sub.declarationsAccepted ?? []) as Acceptance[])
    .filter((d) => d.key === group && d.version === COMMITMENT_VERSION)
    .sort((a, b) => a.acceptedAt.localeCompare(b.acceptedAt))
  const first = all[0]
  if (!first) return null
  const line = lines.find((l) => {
    const groups = l.after?.groups
    return (
      l.action === 'subscription.declarations_accepted' &&
      (first.userId === undefined || l.actorUserId === first.userId) &&
      Array.isArray(groups) &&
      groups.includes(group) &&
      Date.parse(l.occurredAt) === Date.parse(first.acceptedAt)
    )
  })
  return { at: first.acceptedAt, name: line?.actorName ?? null }
}

/**
 * « Indiqué par 1vest » under the amount (D1 v248): an amount set by 1vest, with the order
 * (Salesforce, BO-23) or changed by its staff since, and not by the LP team after. None while
 * there is no amount: the field is empty, to fill.
 */
export function amountByOnevest(
  sub: Pick<Subscription, 'amount'>,
  lines: readonly TimelineLine[],
): boolean {
  if (!sub.amount) return false
  const last = lines.filter((l) => l.action === 'subscription.amount_set').at(-1)
  return !last || last.actorSide === 'staff'
}

/** The lines on the commitment's amount (`core`'s `AMOUNT_ACTIONS`, #721 point 26). */
const AMOUNT_LINES = [
  'subscription.amount_set',
  'subscription.amount_confirmed',
  'subscription.amount_unconfirmed',
]

/**
 * The LP team's confirmation of an amount 1vest pre-filled (`subscription.amount_confirmed`,
 * #721 points 25.6 and 26): the last amount line, when it is a confirmation. Null otherwise: a
 * later change, or the box unticked, is no longer 1vest's amount confirmed.
 */
export function amountConfirmation(
  lines: readonly TimelineLine[],
): { name: string | null; at: string } | null {
  const last = lines.filter((l) => AMOUNT_LINES.includes(l.action)).at(-1)
  return last?.action === 'subscription.amount_confirmed'
    ? { name: last.actorName ?? null, at: last.occurredAt }
    : null
}

/**
 * Where the amount stands against the one 1vest gave (D1 (suite) v11 `EngagementMontant`, #721
 * point 26), `core`'s `amountByOnevest` in cents:
 * - `none`: no amount, or one 1vest never gave (an order the team started);
 * - `to_confirm`: 1vest's amount, not confirmed (none yet, unticked, or entered again);
 * - `confirmed`: 1vest's amount, confirmed by the last amount line;
 * - `changed`: the team's own amount, who changed it last, and 1vest's in its place.
 */
export type AmountView =
  | { kind: 'none' }
  | { kind: 'to_confirm' }
  | { kind: 'confirmed'; name: string | null; at: string }
  | { kind: 'changed'; name: string | null; at: string | null; instead: number }

export function amountViewOf(
  amount: number | null,
  byOnevest: number | null | undefined,
  lines: readonly TimelineLine[],
): AmountView {
  if (amount == null || byOnevest == null) return { kind: 'none' }
  if (amount !== byOnevest) {
    const last = lines.filter((l) => l.action === 'subscription.amount_set').at(-1)
    return {
      kind: 'changed',
      name: last?.actorName ?? null,
      at: last?.occurredAt ?? null,
      instead: byOnevest,
    }
  }
  const confirmed = amountConfirmation(lines)
  return confirmed ? { kind: 'confirmed', ...confirmed } : { kind: 'to_confirm' }
}

/**
 * Whether 1vest started the order, so set its fund and class (« Indiqué par 1vest »): its
 * creation line is the staff's. An order the LP started from the catalogue is the LP's choice.
 */
export function startedByOnevest(lines: readonly TimelineLine[]): boolean {
  return lines.find((l) => l.action === 'subscription.created')?.actorSide === 'staff'
}

/** What phase 3 still asks, counted as the foot says it, with the first one's anchor. */
export function leftOf(missing: readonly string[]): {
  /** No class yet: the amount cannot be checked, so it waits (`core` refuses it as `wrong_status`). */
  shareClass: boolean
  amount: boolean
  /** 1vest's amount to confirm (#721 point 26), counted first (« 1 montant à confirmer »). */
  confirm: boolean
  docs: number
  groups: number
  first: string | null
} {
  const amount = missing.includes('amount')
  const shareClass = missing.includes('share_class')
  const confirm = missing.includes('amount_confirmation')
  const docs = missing.filter((m) => m.startsWith('opened:')).length
  const groups = missing.filter((m) => m.startsWith('declaration:'))
  // The amount waits for the class: the first point to go to is the next one open.
  const first =
    (amount || confirm) && !shareClass
      ? 'inv-commitment-amount'
      : docs > 0
        ? 'h-fdocs'
        : groups[0]
          ? `decl-${groups[0].slice('declaration:'.length)}`
          : null
  return { shareClass, amount, confirm, docs, groups: groups.length, first }
}

/** The codes of an entity's origins of funds (`core`'s `ENTITY_FUND_ORIGINS`, #721 point 25.1). */
export const ENTITY_FUND_ORIGINS = [
  'operating_cash',
  'asset_sale',
  'shareholder_contribution',
  'subsidiary_dividends',
  'borrowing',
  'other',
] as const
export type EntityFundOrigin = (typeof ENTITY_FUND_ORIGINS)[number]

/** The origins `core` declares, its known codes only (an unknown one has no label to say). */
export function originsOf(
  funds: { origins: string[]; enteredBy: { name: string; at: string } | null } | undefined,
): { origins: EntityFundOrigin[]; enteredBy: { name: string; at: string } | null } | null {
  if (!funds) return null
  const origins = funds.origins.filter((o): o is EntityFundOrigin =>
    (ENTITY_FUND_ORIGINS as readonly string[]).includes(o),
  )
  return { origins, enteredBy: funds.enteredBy }
}
