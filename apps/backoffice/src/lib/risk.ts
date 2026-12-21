import { nationalityOf } from '@1vest/places'
import type { Words } from './say'
import { countryName } from './update-review'

/**
 * BO-41 « Risque » (back-office PRD, BO-41; D3 v150 `BO-41-decision`, v181
 * `BO-41-mise-a-jour-decision`, v185 `-escalade`): the grid `core` reads from the file, its
 * factors' origins in words, and the dates « Valider » would set by level.
 */
export type Vigilance = 'simplified' | 'standard' | 'enhanced'
export const LEVELS: readonly Vigilance[] = ['simplified', 'standard', 'enhanced']

export type RiskOrigin =
  | {
      kind: 'pep'
      declaredOn: string | null
      confirmedOn: string | null
      screenedOn: string | null
    }
  | {
      kind: 'screening'
      screenedOn: string | null
      possible: number
      pending: number
      cleared: number
      clearedOn: string | null
      confirmed: number
      confirmedOn: string | null
      confirmedBy?: string | null
    }
  | { kind: 'country'; residence: string | null; nationalities: string[] }
  | { kind: 'sector'; sector: string | null; declaredOn: string | null }
  | {
      kind: 'payer_amount'
      orders: number
      orderOn: string | null
      paid: boolean
      wealthDeclared: boolean
    }

export type RiskFactor = {
  code: string
  raised: boolean
  effect: string
  origin: RiskOrigin
  changed?: boolean
}
export type RiskColumn = { proposed: Vigilance; escalation: boolean; factors: RiskFactor[] }
export type Risk = RiskColumn & {
  before: (RiskColumn & { asOf: string }) | null
  nextReview: Record<Vigilance, string>
}

/** Who did it: « Isabelle K. (vous) », or the name as staff know it. */
export type Namer = (userId: string | null | undefined) => string | null

const nationalities = (codes: string[], w: Words) =>
  codes
    .map((c) => {
      const n = nationalityOf(c)
      return n ? (w.locale === 'en' ? n.en : n.fr.toLocaleLowerCase('fr')) : c
    })
    .join(', ')

/**
 * A factor's origin, as the table's « Origine » cell of a file's first review says it (D3 v150).
 */
export function originWords(origin: RiskOrigin, w: Words, name: Namer): string {
  const { say, date } = w
  switch (origin.kind) {
    case 'pep': {
      const parts = [
        origin.declaredOn && say('bo.grid.origin.declared', { date: date(origin.declaredOn) }),
        origin.screenedOn && say('bo.grid.origin.screened', { date: date(origin.screenedOn) }),
      ].filter(Boolean)
      return parts.length ? parts.join(', ') : say('bo.grid.origin.pep.none')
    }
    case 'screening':
      return screeningWords(origin, w, name, false)
    case 'country': {
      const parts = [
        origin.residence &&
          say('bo.grid.origin.residence', { country: countryName(origin.residence, w) }),
        origin.nationalities.length > 0 &&
          say(
            origin.nationalities.length === 1
              ? 'bo.grid.origin.nationality'
              : 'bo.grid.origin.nationalities',
            { list: nationalities(origin.nationalities, w) },
          ),
      ].filter(Boolean)
      return parts.length ? parts.join('. ') : say('bo.grid.origin.country.none')
    }
    case 'sector':
      return origin.declaredOn
        ? say('bo.grid.origin.situation', { date: date(origin.declaredOn) })
        : say('bo.grid.origin.situation.none')
    case 'payer_amount': {
      if (origin.orders === 0) return say('bo.grid.origin.orders.none')
      const order =
        origin.orders === 1
          ? say('bo.grid.origin.order', { date: date(origin.orderOn) })
          : say('bo.grid.origin.orders', { n: origin.orders, date: date(origin.orderOn) })
      return say('bo.grid.origin.order.line', {
        order,
        situation: say(
          origin.wealthDeclared ? 'bo.grid.origin.declared.yes' : 'bo.grid.origin.declared.no',
        ),
        paid: say(origin.paid ? 'bo.grid.origin.paid' : 'bo.grid.origin.unpaid'),
      })
    }
  }
}

/**
 * The screening's origin in two parts: what links to the match (BO-43), and who confirmed it
 * (D3 v185: « 1 correspondance possible, confirmée le 12/11/2026, par Isabelle K. »; on an
 * update, « Criblage du 11/11/2026, correspondance confirmée le 12/11/2026 par Isabelle K. »).
 */
export function screeningParts(
  o: Extract<RiskOrigin, { kind: 'screening' }>,
  w: Words,
  name: Namer,
  update: boolean,
): { main: string; by: string | null } {
  const { say, date } = w
  if (!o.screenedOn) return { main: say('bo.grid.origin.screening.none'), by: null }
  const who = o.confirmed > 0 ? name(o.confirmedBy) : null
  if (update) {
    const run = say('bo.grid.origin.run', { date: date(o.screenedOn) })
    if (o.confirmed === 0) return { main: run, by: null }
    const confirmed = say('bo.grid.origin.hit.confirmed', { date: date(o.confirmedOn) })
    return {
      main: `${run}, ${confirmed}`,
      by: who && ` ${say('bo.grid.origin.by', { name: who })}`,
    }
  }
  if (o.possible === 0) {
    return { main: say('bo.grid.origin.hits.none', { date: date(o.screenedOn) }), by: null }
  }
  const count = say(o.possible === 1 ? 'bo.grid.origin.hits.one' : 'bo.grid.origin.hits.many', {
    n: o.possible,
  })
  const state =
    o.confirmed > 0
      ? say(
          o.confirmed === 1
            ? 'bo.grid.origin.hit.confirmed.short'
            : 'bo.grid.origin.hits.confirmed',
          {
            date: date(o.confirmedOn),
          },
        )
      : o.pending > 0
        ? say('bo.grid.origin.hit.pending')
        : say(o.cleared === 1 ? 'bo.grid.origin.hit.cleared' : 'bo.grid.origin.hits.cleared', {
            date: date(o.clearedOn),
          })
  return {
    main: `${count}, ${state}`,
    by: who && `, ${say('bo.grid.origin.by', { name: who })}`,
  }
}

function screeningWords(
  o: Extract<RiskOrigin, { kind: 'screening' }>,
  w: Words,
  name: Namer,
  update: boolean,
) {
  const { main, by } = screeningParts(o, w, name, update)
  return `${main}${by ?? ''}`
}

/**
 * The « Avec la mise à jour » cell (D3 v181): what the update holds, « Changé » where it changed
 * what the factor reads, « inchangée » where it did not.
 */
export function updateOriginWords(
  factor: RiskFactor,
  before: RiskFactor | undefined,
  w: Words,
  name: Namer,
): string {
  const { say, date } = w
  const o = factor.origin
  const changed = factor.changed ? `. ${say('bo.grid.origin.changed')}` : ''
  switch (o.kind) {
    case 'pep':
      return o.confirmedOn
        ? say('bo.grid.origin.declared.confirmed', { date: date(o.confirmedOn) })
        : o.declaredOn
          ? say('bo.grid.origin.declared', { date: date(o.declaredOn) })
          : say('bo.grid.origin.pep.none')
    case 'screening':
      return screeningWords(o, w, name, true)
    case 'country': {
      const was = before?.origin.kind === 'country' ? before.origin : null
      const sameNationalities =
        was !== null && [...was.nationalities].sort().join() === [...o.nationalities].sort().join()
      const parts = [
        o.residence && say('bo.grid.origin.residence', { country: countryName(o.residence, w) }),
        !sameNationalities &&
          o.nationalities.length > 0 &&
          say(
            o.nationalities.length === 1
              ? 'bo.grid.origin.nationality'
              : 'bo.grid.origin.nationalities',
            { list: nationalities(o.nationalities, w) },
          ),
      ].filter(Boolean)
      return `${parts.join('. ')}${changed}`
    }
    case 'sector':
      return factor.changed
        ? `${originWords(o, w, name)}${changed}`
        : say('bo.grid.origin.situation.same')
    case 'payer_amount': {
      const was = before?.origin.kind === 'payer_amount' ? before.origin.orders : 0
      return o.orders > was ? originWords(o, w, name) : say('bo.grid.origin.orders.since')
    }
  }
}

/** The « Au … » cell of the approved file: the result, and its residence where it moved. */
export function beforeOriginWords(factor: RiskFactor, after: RiskFactor | undefined, w: Words) {
  const o = factor.origin
  if (o.kind !== 'country' || !after?.changed || !o.residence) return null
  return w.say('bo.grid.origin.residence', { country: countryName(o.residence, w) })
}

/** « un an », « trois ans »: the years between today and a review date. */
export function yearsBetween(next: string, today = new Date()) {
  return Number(next.slice(0, 4)) - today.getUTCFullYear()
}

/** What ends or begins a review, and the escalation within it (as `core` reads it). */
const REVIEW_MARKS = [
  'file.escalated',
  'file.review_started',
  'file.review_reopened',
  'file.approved',
  'file.rejected',
]

/** The escalation of the review in progress (D3 v185), from the file's history. */
export function escalationOf(
  lines:
    | readonly {
        action: string
        occurredAt: string
        actorUserId?: string | null
        actorName?: string | null
      }[]
    | null,
): { at: string; by: string | null; name: string | null } | null {
  const mark = [...(lines ?? [])]
    .filter((l) => REVIEW_MARKS.includes(l.action))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]
  return mark?.action === 'file.escalated'
    ? { at: mark.occurredAt, by: mark.actorUserId ?? null, name: mark.actorName ?? null }
    : null
}
