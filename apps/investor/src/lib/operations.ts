import type { MessageKey } from '@1vest/i18n'
import type { OperationLine, OperationsQuery } from './core'
import { unitsText } from './positions'
import type { Texts } from './text'

/**
 * Where INV-23's exports are served from (`export/route.ts`). Here, not in the client module of
 * the table: a server page that imports a constant from a `'use client'` module gets a client
 * reference, and its links pointed to `function(){throw …}` (a 404).
 */
export const EXPORT_PATH = '/portefeuille/operations/export'

/**
 * INV-23 « Opérations » (D1 v218 `Operations`, `MOperations`): what a line
 * of `core` says on the screen. Every value is `core`'s; the page writes them.
 */

/** The filters in the page's address, in French as the menus are (`?fonds=…&type=…&annee=…`). */
export const FILTER_PARAMS = {
  fund: 'fonds',
  type: 'type',
  year: 'annee',
} as const

const TYPES = new Set<string>(['subscription', 'distribution', 'redemption'])
const ID = /^[A-Za-z0-9_-]{1,64}$/
const YEAR = /^\d{4}$/

/** The address's filters as `core` reads them: a value that is not one is dropped, not sent. */
export function queryOf(params: Record<string, string | string[] | undefined>): OperationsQuery {
  const one = (name: string) => {
    const v = params[name]
    return typeof v === 'string' ? v : undefined
  }
  const fund = one(FILTER_PARAMS.fund)
  const type = one(FILTER_PARAMS.type)
  const year = one(FILTER_PARAMS.year)
  return {
    ...(fund && ID.test(fund) ? { fund } : {}),
    ...(type && TYPES.has(type) ? { type } : {}),
    ...(year && YEAR.test(year) ? { year } : {}),
  }
}

/** The same filters back in the page's address (an export keeps them). */
export function paramsOf(q: OperationsQuery): string {
  const out = new URLSearchParams()
  if (q.fund) out.set(FILTER_PARAMS.fund, q.fund)
  if (q.type) out.set(FILTER_PARAMS.type, q.type)
  if (q.year) out.set(FILTER_PARAMS.year, q.year)
  return out.toString()
}

/** An order she has to sign: the count of the « Opérations » tab (D1 v218 `Operations`). */
export const TO_SIGN = 'awaiting_signature'

export type OperationRow = {
  id: string
  /** ISO day, for the phone's date and its year group. */
  at: string
  date: string
  fund: string
  /** Her position in the fund, when she holds one. */
  fundHref?: string
  entity?: string
  label: string
  /** « cumul au rapport, 150 € par part ». */
  sub?: string
  /** An order still open leads to its tracking. */
  href?: string
  badge: { label: string; tone?: 'success' | 'warning' }
  units: string
  nav: string
  amount: string
  /** A distribution, received: « +5 550,00 € ». */
  positive: boolean
  /** No amount yet: the text is muted. */
  amountLater: boolean
  /** The phone's line under the amount: « 331 parts à 151,12 € », « 37 parts ». */
  amountSub?: string
}

/** « 150 € », « 75,50 € »: a unit amount with its cents only when it has some. */
const perUnit = (cents: number, currency: string, x: Texts) =>
  cents % 100 === 0 ? x.euros(cents, currency) : x.money(cents, currency)

export function operationRow(o: OperationLine, x: Texts): OperationRow {
  const scaled = o.unitsScaled ?? o.heldScaled
  const units = scaled != null ? scaled / 10 ** o.unitDecimals : null
  const nav = o.navValue != null ? x.money(Math.round(Number(o.navValue) * 100), o.currency) : null
  const open = o.status != null
  const distribution = o.type === 'distribution'
  // The reports' cumulated distributions, one line; one a fund event paid is of its own day.
  const cumulated = distribution && o.cumulative !== null && !o.dated
  const label = cumulated ? x.say('inv.ops.distributions') : opLabel(o.type, x)
  const badge = open
    ? {
        label: x.say(`status.investor.${o.status}` as MessageKey),
        tone: 'warning' as const,
      }
    : {
        label: cumulated
          ? x.say('inv.ops.done.distribution.cumulative')
          : x.say(`inv.ops.done.${o.type}` as MessageKey),
        tone: 'success' as const,
      }
  const unitsShown = units != null ? unitsText(units, x) : ''
  return {
    id: o.id,
    at: o.date,
    date: x.day(o.date),
    fund: o.fund.name,
    fundHref: o.positionId ? `/portefeuille/${o.positionId}` : undefined,
    entity: o.entity?.name,
    label,
    // `core` says the cumul in euros per unit, a decimal string: « 75.000000 » is 75 € (#466).
    sub:
      o.cumulative?.perUnit != null
        ? x.say(cumulated ? 'inv.ops.cumulative' : 'inv.ops.perUnit', {
            amount: perUnit(Math.round(Number(o.cumulative.perUnit) * 100), o.currency, x),
          })
        : undefined,
    // An order on its way opens its follow-up; a redemption request, INV-26 (lot 7).
    href:
      open && o.subscriptionId
        ? `/souscriptions/${o.subscriptionId}`
        : open && o.requestId
          ? `/portefeuille/rachats/${o.requestId}`
          : undefined,
    badge,
    units: unitsShown || x.say('inv.ops.none'),
    nav: nav ?? x.say('inv.ops.none'),
    amount:
      o.amount == null
        ? x.say('inv.ops.amount.later')
        : distribution
          ? x.say('inv.ops.plus', { amount: x.money(o.amount, o.currency) })
          : x.money(o.amount, o.currency),
    positive: distribution && o.amount != null,
    amountLater: o.amount == null,
    amountSub:
      units == null
        ? undefined
        : nav
          ? x.say(units === 1 ? 'inv.ops.units.at.one' : 'inv.ops.units.at', {
              units: unitsShown,
              nav,
            })
          : x.say(units === 1 ? 'inv.ops.units.one' : 'inv.ops.units', { units: unitsShown }),
  }
}

const opLabel = (type: OperationLine['type'], x: Texts) => x.say(`inv.op.${type}` as MessageKey)

/** The phone's list (D1 `MOperations`): the rows in their order, a head at each new year. */
export function byYear(rows: OperationRow[]): { year: string; rows: OperationRow[] }[] {
  const groups: { year: string; rows: OperationRow[] }[] = []
  for (const row of rows) {
    const year = row.at.slice(0, 4)
    const last = groups.at(-1)
    if (last?.year === year) last.rows.push(row)
    else groups.push({ year, rows: [row] })
  }
  return groups
}

/**
 * The values each menu offers: `core`'s, plus the one chosen when none of her operations has it
 * (D1 v221 `OperationsAucune`: « Rachat » with no redemption), so that the menu and the sentence
 * of the empty result say the same filters. Years newest first.
 */
export function choicesOf(
  filters: { types: OperationLine['type'][]; years: number[] },
  query: OperationsQuery,
) {
  const type = TYPES.has(query.type ?? '') ? (query.type as OperationLine['type']) : null
  const year = query.year && YEAR.test(query.year) ? Number(query.year) : null
  return {
    types: type && !filters.types.includes(type) ? [...filters.types, type] : filters.types,
    years:
      year && !filters.years.includes(year)
        ? [...filters.years, year].sort((a, b) => b - a)
        : filters.years,
  }
}
