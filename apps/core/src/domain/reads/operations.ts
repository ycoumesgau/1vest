import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { and, eq, inArray, isNotNull, isNull, notInArray, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { renderPdf } from '../documents/pdf'
import { parisDay } from '../documents/received'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { type Cell, workbook, XLSX_TYPE } from '../register/xlsx'
import { TERMINAL } from '../subscriptions/machine'
import { operationsDocument, operationsFileName, statementOfOperations } from './operations-pdf'
import { listPositions } from './positions'

/**
 * INV-23 « Opérations » (D1 `Operations`, `MOperations`, `OperationsInstit`): one list of what
 * happened on a holder's units, most recent first: the ledger's operations as the positions read
 * them (a firm's view included, #253), and her orders still open, units not yet issued. For an LP
 * team, the holders of its client group it reads, each named as its entity, and the group's
 * orders not yet on an entity. Filters: fund, type, year, entity; the values offered are those
 * the list holds. `format=xlsx`, `csv` (an LP team's) or `pdf` (a person's, D1 `DocOperations`)
 * answers the file.
 */

export const OPERATION_TYPES = [
  'subscription',
  'distribution',
  'redemption',
  'capital_call',
  'transfer',
] as const
export type OperationType = (typeof OPERATION_TYPES)[number]

export type OperationItem = {
  id: string
  /** The value date of an operation, the day an open order was made (Paris). */
  date: string
  type: OperationType
  fund: { id: string; name: string }
  positionId: string | null
  /** For an LP team: the entity the operation is on; null for a person or an order of the group. */
  entity: { id: string; name: string } | null
  subscriptionId: string | null
  /** A redemption request still open (`redemption_request`), with « Demande reçue ». */
  requestId: string | null
  /**
   * The order's status while it is open; a redemption request's, `redemption_requested` or
   * `redemption_centralised` (`status.investor.*`); null for an operation done.
   */
  status: string | null
  unitsScaled: number | null
  unitDecimals: number
  /** Euros per unit, as the ledger keeps it (a decimal string). */
  navValue: string | null
  /** Minor units: a subscription with its entry fee; an open order, its amount. */
  amount: number | null
  currency: string
  /** A distribution: the units held on its date, which its amount is paid on; null otherwise. */
  heldScaled: number | null
  /** A distribution as the reports give it: the total to their date, and per unit (euros). */
  cumulative: { asOf: string; perUnit: string | null } | null
  /**
   * A distribution a fund event paid (BO-82): a payment of its own day, not the reports'
   * cumulated total. False otherwise.
   */
  dated: boolean
  /**
   * A row the seed laid (its id a version 5 UUID, `seed/ids.ts`): its date is an example on a
   * published fund (« Exemple de démonstration », D1 `Operations`). A row made in the demo is false.
   */
  example: boolean
  /** What `navValue` is: the class's published nominal, or a NAV of the day; null without one. */
  navKind: 'nav' | 'nominal' | null
}

export type OperationsQuery = {
  fund?: string | null
  type?: string | null
  year?: string | null
  entity?: string | null
  cursor?: string | null
  limit?: number | null
}

/** A page, as the domain API's lists: 100 at most. */
const LIMIT = { default: 50, max: 100 }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The entry fee of an order: its amount × its rate, as the positions count it (4.4). */
const feeOf = (sub: { amount: number | null; entryFeeBp: number | null } | undefined) =>
  sub?.amount && sub.entryFeeBp ? Math.round((sub.amount * sub.entryFeeBp) / 10_000) : 0

/** The seed's ids are version 5 UUIDs; a row the app makes has a random (version 4) one. */
const seeded = (id: string) => id.charAt(14) === '5'

/** A unit value equal to the class's nominal (minor units) is the nominal; another, a NAV. */
const navKindOf = (navValue: string | null, nominal: number | null | undefined) =>
  navValue === null
    ? null
    : nominal != null && Math.round(Number(navValue) * 100) === nominal
      ? ('nominal' as const)
      : ('nav' as const)

const newestFirst = (a: OperationItem, b: OperationItem) =>
  a.date === b.date ? (a.id < b.id ? 1 : -1) : a.date < b.date ? 1 : -1

/** Every item the session reads on the holder (and its group), unfiltered. */
async function allItems(
  db: Database,
  rights: Rights,
  holderId: string,
): Promise<Outcome<{ items: OperationItem[]; group: boolean }>> {
  const [holder] = await db
    .select({ id: t.holder.id, clientGroupId: t.holder.clientGroupId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!holder) return notFound()
  const first = await listPositions(db, rights, holderId)
  if (!first.ok) return first
  // An LP team reads its group's entities as one list (D1 `OperationsInstit`).
  const group = holder.clientGroupId !== null && rights.audience === 'investor'
  const holders = group
    ? await db
        .select({ id: t.holder.id, name: t.organisation.legalName })
        .from(t.holder)
        .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
        .where(eq(t.holder.clientGroupId, holder.clientGroupId as string))
    : [{ id: holderId, name: null }]
  const items: OperationItem[] = []
  const read: string[] = []
  const nominals = new Map<string, number | null>()
  const nominalOf = async (classId: string) => {
    if (!nominals.has(classId)) {
      const [c] = await db
        .select({ nominal: t.shareClass.nominal })
        .from(t.shareClass)
        .where(eq(t.shareClass.id, classId))
      nominals.set(classId, c?.nominal ?? null)
    }
    return nominals.get(classId)
  }
  for (const h of holders) {
    const positions = h.id === holderId ? first : await listPositions(db, rights, h.id)
    if (!positions.ok) continue
    read.push(h.id)
    const entity = group ? { id: h.id, name: h.name ?? '' } : null
    const subIds = positions.value.positions.flatMap((p) =>
      p.operations.flatMap((o) => (o.subscriptionId ? [o.subscriptionId] : [])),
    )
    const subs = new Map(
      (subIds.length === 0
        ? []
        : await db
            .select({
              id: t.subscription.id,
              amount: t.subscription.amount,
              entryFeeBp: t.subscription.entryFeeBp,
            })
            .from(t.subscription)
            .where(inArray(t.subscription.id, subIds))
      ).map((s) => [s.id, s]),
    )
    const distributionIds = positions.value.positions.flatMap((p) =>
      p.operations.flatMap((o) => (o.type === 'distribution' ? [o.id] : [])),
    )
    const paidByEvent = new Set(
      (distributionIds.length === 0
        ? []
        : await db
            .select({ id: t.eventEntitlement.operationId })
            .from(t.eventEntitlement)
            .where(inArray(t.eventEntitlement.operationId, distributionIds))
      ).flatMap((r) => (r.id ? [r.id] : [])),
    )
    for (const p of positions.value.positions) {
      const nominal = await nominalOf(p.shareClass.id)
      // The units held as each distribution is dated, for its amount per unit.
      let held = 0
      for (const o of p.operations) {
        // A paid call issues units as a subscription does (#596, #636).
        if (o.type === 'subscription' || o.type === 'capital_call' || o.type === 'transfer') {
          held += o.unitsScaled
        }
        if (o.type === 'redemption') held -= o.unitsScaled
        const units = held / 10 ** p.shareClass.unitDecimals
        const distribution = o.type === 'distribution'
        items.push({
          id: o.id,
          date: o.valueDate,
          type: o.type,
          fund: { id: p.fund.id, name: p.fund.name },
          positionId: p.id,
          entity,
          subscriptionId: o.subscriptionId,
          requestId: null,
          status: null,
          unitsScaled: distribution ? null : o.unitsScaled,
          unitDecimals: p.shareClass.unitDecimals,
          navValue: distribution ? null : o.navValue,
          amount:
            o.type === 'subscription'
              ? o.amount + feeOf(o.subscriptionId ? subs.get(o.subscriptionId) : undefined)
              : o.amount,
          currency: o.currency,
          heldScaled: distribution ? held : null,
          cumulative: distribution
            ? {
                asOf: o.valueDate,
                perUnit: units > 0 ? (o.amount / 100 / units).toFixed(6) : null,
              }
            : null,
          dated: distribution && paidByEvent.has(o.id),
          example: o.example,
          navKind: distribution ? null : navKindOf(o.navValue, nominal),
        })
      }
    }
  }
  // Her orders still open: sent and not ended, units not yet issued (« À signer », …).
  const scope = [inArray(t.subscription.holderId, read)]
  if (group) {
    scope.push(
      and(
        isNull(t.subscription.holderId),
        eq(t.subscription.clientGroupId, holder.clientGroupId as string),
      ) as (typeof scope)[number],
    )
  }
  const open = await db
    .select({ sub: t.subscription, fund: { id: t.fund.id, name: t.fund.name } })
    .from(t.subscription)
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .where(
      and(
        or(...scope),
        // Sent to her: not a draft, nor sales' institutional order before its invitation.
        notInArray(t.subscription.status, ['draft', 'initiated', ...TERMINAL]),
        // An order with units issued is on the ledger already.
        sql`NOT EXISTS (SELECT 1 FROM app.operation o WHERE o.subscription_id = ${t.subscription.id})`,
      ),
    )
  const names = new Map(items.flatMap((i) => (i.entity ? [[i.entity.id, i.entity]] : [])))
  const classIds = open.flatMap((o) => (o.sub.shareClassId ? [o.sub.shareClassId] : []))
  const classes = new Map(
    (classIds.length === 0
      ? []
      : await db
          .select({ id: t.shareClass.id, unitDecimals: t.shareClass.unitDecimals })
          .from(t.shareClass)
          .where(inArray(t.shareClass.id, classIds))
    ).map((c) => [c.id, c.unitDecimals]),
  )
  for (const { sub, fund } of open) {
    // The order as the session reads it (a firm, a direct order only while she shows it).
    const reads = await authorize(db, rights, 'subscription.read', {
      kind: 'subscription',
      id: sub.id,
    })
    if (!reads.allowed) continue
    items.push({
      id: sub.id,
      date: parisDay(sub.createdAt),
      type: 'subscription',
      fund,
      positionId: null,
      entity: group && sub.holderId ? (names.get(sub.holderId) ?? null) : null,
      subscriptionId: sub.id,
      requestId: null,
      status: sub.status,
      unitsScaled: null,
      unitDecimals: (sub.shareClassId ? classes.get(sub.shareClassId) : undefined) ?? 0,
      navValue: null,
      amount: sub.amount === null ? null : sub.amount + feeOf(sub),
      currency: 'EUR',
      heldScaled: null,
      cumulative: null,
      dated: false,
      example: seeded(sub.id),
      navKind: null,
    })
  }
  // Her redemption requests not yet executed (INV-23, D1 v220 `DocOperations`: « Demande
  // reçue »): received, or centralised and awaiting their NAV. A firm reads none (the
  // redemption-request ADR); one still to confirm is not received yet.
  if (rights.audience !== 'partner' && read.length > 0) {
    const asked = await db
      .select({
        request: t.redemptionRequest,
        fund: { id: t.fund.id, name: t.fund.name },
        unitDecimals: t.shareClass.unitDecimals,
      })
      .from(t.redemptionRequest)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
      .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
      .where(
        and(
          inArray(t.redemptionRequest.holderId, read),
          inArray(t.redemptionRequest.status, ['requested', 'centralised']),
        ),
      )
    for (const { request, fund, unitDecimals } of asked) {
      items.push({
        id: request.id,
        // Received when she confirmed it (D1 `DocOperations`, 27/11), not when her adviser
        // prepared it (#562).
        date: parisDay(request.confirmedAt ?? request.requestedAt),
        type: 'redemption',
        fund,
        positionId: null,
        entity: group ? (names.get(request.holderId) ?? null) : null,
        subscriptionId: null,
        requestId: request.id,
        status: `redemption_${request.status}`,
        // Asked in units, or by amount with the units an estimate.
        unitsScaled: request.kind === 'units' ? request.unitsScaled : null,
        unitDecimals,
        navValue: null,
        // No amount before its execution (« Montant à confirmer »), even one asked by amount.
        amount: null,
        currency: request.currency,
        heldScaled: null,
        cumulative: null,
        dated: false,
        example: seeded(request.id),
        navKind: null,
      })
    }
  }
  return ok({ items: items.sort(newestFirst), group })
}

const encode = (item: OperationItem) => Buffer.from(`${item.date}|${item.id}`).toString('base64url')
const decode = (cursor: string) => {
  const [date, id] = Buffer.from(cursor, 'base64url').toString().split('|')
  return date && id ? { date, id } : null
}

/** The query checked: a filter's value must be one the list could hold. */
function filtersOf(query: OperationsQuery) {
  const fields: Record<string, string> = {}
  if (query.fund && !UUID.test(query.fund)) fields.fund = 'invalid'
  if (query.entity && !UUID.test(query.entity)) fields.entity = 'invalid'
  if (query.type && !(OPERATION_TYPES as readonly string[]).includes(query.type)) {
    fields.type = 'invalid'
  }
  if (query.year && !/^\d{4}$/.test(query.year)) fields.year = 'invalid'
  const cursor = query.cursor ? decode(query.cursor) : null
  if (query.cursor && !cursor) fields.cursor = 'invalid'
  const limit = query.limit ?? LIMIT.default
  if (!Number.isInteger(limit) || limit < 1 || limit > LIMIT.max) fields.limit = 'invalid'
  return { fields, cursor, limit }
}

const matches = (query: OperationsQuery) => (i: OperationItem) =>
  (!query.fund || i.fund.id === query.fund) &&
  (!query.type || i.type === query.type) &&
  (!query.year || i.date.startsWith(query.year)) &&
  (!query.entity || i.entity?.id === query.entity)

/** `GET holders/{id}/operations`: a page of the list, and the filters' values. */
export async function listOperations(
  db: Database,
  rights: Rights,
  holderId: string,
  query: OperationsQuery = {},
) {
  const checked = filtersOf(query)
  if (Object.keys(checked.fields).length > 0) return invalid(checked.fields)
  const all = await allItems(db, rights, holderId)
  if (!all.ok) return all
  const { items, group } = all.value
  const kept = items.filter(matches(query))
  const after = checked.cursor
  const from = after
    ? kept.findIndex((i) => newestFirst(i, { ...i, date: after.date, id: after.id }) > 0)
    : 0
  const page = from < 0 ? [] : kept.slice(from, from + checked.limit)
  const last = page.at(-1)
  const funds = new Map(items.map((i) => [i.fund.id, i.fund]))
  const entities = new Map(items.flatMap((i) => (i.entity ? [[i.entity.id, i.entity]] : [])))
  return ok({
    items: page,
    filters: {
      funds: [...funds.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr')),
      types: OPERATION_TYPES.filter((type) => items.some((i) => i.type === type)),
      years: [...new Set(items.map((i) => i.date.slice(0, 4)))].sort().reverse(),
      entities: group
        ? [...entities.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
        : [],
    },
    next: last && from >= 0 && kept.length > from + checked.limit ? encode(last) : null,
  })
}

const label = (key: string, locale: Locale) => text(key as MessageKey, locale)

/** The state of a line as the frames write it: an open order's status, or the operation's. */
const stateOf = (i: OperationItem, locale: Locale) =>
  i.status
    ? label(`status.investor.${i.status}`, locale)
    : label(`operations.done.${i.type}`, locale)

/**
 * The list as a file: the filters applied, every line (no page), the columns of the frame.
 * A spreadsheet for everyone; a CSV for an LP team (D1 `OperationsInstit`); the PDF statement
 * for a person (D1 `DocOperations`).
 */
export async function exportOperations(
  db: Database,
  rights: Rights,
  holderId: string,
  query: OperationsQuery,
  format: 'xlsx' | 'csv' | 'pdf',
  locale: Locale,
  at: Date = new Date(),
): Promise<Outcome<{ bytes: Buffer; type: string; filename: string }>> {
  const checked = filtersOf({ ...query, cursor: null, limit: null })
  if (Object.keys(checked.fields).length > 0) return invalid(checked.fields)
  const all = await allItems(db, rights, holderId)
  if (!all.ok) return all
  const { items, group } = all.value
  if (format === 'csv' && !group) return invalid({ format: 'not_for_this_holder' })
  // The statement is addressed to her: the investor's own export, never a firm's or staff's.
  if (format === 'pdf' && (group || rights.audience !== 'investor')) {
    return invalid({ format: 'not_for_this_holder' })
  }
  const kept = items.filter(matches(query))
  if (format === 'pdf') {
    const facts = await statementOfOperations(db, holderId, query, kept, items, locale, at)
    const { bytes } = await renderPdf(operationsDocument(facts))
    return ok({
      bytes: Buffer.from(bytes),
      type: 'application/pdf',
      filename: operationsFileName(locale, at),
    })
  }
  const units = (i: OperationItem) =>
    i.unitsScaled === null ? null : i.unitsScaled / 10 ** i.unitDecimals
  const euros = (minor: number | null) => (minor === null ? null : minor / 100)
  const header = [
    label('operations.column.date', locale),
    ...(group ? [label('operations.column.entity', locale)] : []),
    label('operations.column.fund', locale),
    label('operations.column.operation', locale),
    label('operations.column.state', locale),
    ...(group
      ? []
      : [label('operations.column.units', locale), label('operations.column.nav', locale)]),
    label('operations.column.amount', locale),
  ]
  const rows: Cell[][] = kept.map((i) => [
    i.date,
    ...(group ? [i.entity?.name ?? ''] : []),
    i.fund.name,
    label(`operations.type.${i.type}`, locale),
    stateOf(i, locale),
    ...(group ? [] : [units(i), i.navValue === null ? null : Number(i.navValue)]),
    euros(i.amount),
  ])
  const day = parisDay(at)
  const name = `${label('operations.file', locale)}-${day}`
  if (format === 'xlsx') {
    return ok({
      bytes: workbook([{ name: label('operations.sheet', locale), rows: [header, ...rows] }]),
      type: XLSX_TYPE,
      filename: `${name}.xlsx`,
    })
  }
  const field = (c: Cell) => {
    // A text that a spreadsheet would read as a formula is written as text (a leading quote).
    const s =
      c === null ? '' : typeof c === 'string' && /^[=+\-@\t\r]/.test(c) ? `'${c}` : String(c)
    return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
  }
  // Semicolons, the separator a French spreadsheet opens; a BOM so that it reads UTF-8.
  const csv = `﻿${[header, ...rows].map((r) => r.map(field).join(';')).join('\r\n')}\r\n`
  return ok({
    bytes: Buffer.from(csv, 'utf8'),
    type: 'text/csv; charset=utf-8',
    filename: `${name}.csv`,
  })
}
