import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { and, asc, eq, inArray, lte } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Address } from '../db/schema/parties'
import { valueAt } from '../reads/returns'
import { holderName, type NoticeFacts } from '../redemptions/notice'
import { SIMULATED_NAV_SOURCE } from '../seed/institutional'
import {
  addressOf,
  declaredBlock,
  intlLocale,
  isoDay,
  region,
  unbroken,
} from '../suitability/statement'
import { type Block, type PageDocument, type Run, renderPdf, type TableCell } from './pdf'

/**
 * The portfolio statement (« Relevé de portefeuille », D1 suite v11 `DocReleve`, `DocReleveEN`):
 * a PDF of « Mes documents » the fictitious registrar issues for the management company, at the
 * end of a quarter. Each line is a class held at that date, at the last unit value published by
 * then, with what was paid in (entry fees included) and the distributions received since.
 */
export const PORTFOLIO_STATEMENT_CATEGORY = 'statement'

/** The quarters the demonstration holds a statement for, each with the day it was issued. */
export const STATEMENT_DATES: readonly { asOf: string; issuedOn: string }[] = [
  { asOf: '2026-06-30', issuedOn: '2026-07-03' },
  { asOf: '2026-09-30', issuedOn: '2026-10-02' },
]

export type StatementLine = {
  fund: string
  /** Null for a fund with one class: its line names none (D1 `Portefeuille`). */
  classCode: string | null
  isin: string | null
  unitsScaled: number
  unitDecimals: number
  /** The last unit value published by the statement's date; none, the line is not valued. */
  nav: { date: string; value: string; example: boolean } | null
  value: number | null
  /** Paid in, entry fees included (foundations 4.4). */
  paid: number
  distributed: number
}

export type PortfolioStatementFacts = {
  locale: Locale
  asOf: string
  issuedOn: string
  holder: NoticeFacts['holder']
  address: Address | null
  managers: string[]
  adviser: { firm: string; name: string | null } | null
  lines: StatementLine[]
  /** The date of the latest distribution counted (« selon les rapports du … »). */
  reportsOn: string | null
}

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))
const money = (minor: number, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100)
/** « 331 », or « 50,47 » for a class whose units carry decimals. */
const units = (scaled: number, decimals: number, l: Locale) =>
  (scaled / 10 ** decimals).toLocaleString(intlLocale(l), { maximumFractionDigits: decimals })
/** « 158,51 € »: a unit value with its cents, from its decimal string. */
const navMoney = (value: string, l: Locale) => money(Math.round(Number(value) * 100), l)

/** The fictitious registrar's slate, as the redemption notice's (D1 suite v5). */
const BANK_COLOR = '#45494f'

/** The statement's title in « Mes documents »: « Relevé de portefeuille au 30/06/2026 ». */
export const statementTitle = (asOf: string, l: Locale) =>
  fill(text('inv.doc.at', l), { name: text('pfst.title', l), date: isoDay(asOf) })

/** The page, as D1 suite v11 `DocReleve` draws it. */
export function portfolioStatementDocument(f: PortfolioStatementFacts): PageDocument {
  const l = f.locale
  const tr = (key: string, values: Record<string, string | number> = {}) =>
    fill(text(key as MessageKey, l), values)
  const example = text('operations.pdf.example', l)
  const name = holderName(f.holder, l)
  const at = isoDay(f.asOf)
  const issued = isoDay(f.issuedOn)

  const addressee: Run[][] = [[{ text: name, bold: true }]]
  if (f.address) {
    for (const line of [
      f.address.line1,
      f.address.line2,
      `${f.address.postalCode} ${f.address.city}`,
      region(f.address.country, l),
    ]) {
      if (line) addressee.push([{ text: line }])
    }
  }

  const none = tr('pfst.none')
  const rows: TableCell[][] = f.lines.map((line) => [
    {
      text: line.classCode
        ? tr('pfst.fund.class', { fund: unbroken(line.fund), code: unbroken(line.classCode) })
        : unbroken(line.fund),
      ...(line.isin ? { note: line.isin } : {}),
    },
    { text: units(line.unitsScaled, line.unitDecimals, l) },
    line.nav
      ? {
          text: navMoney(line.nav.value, l),
          note: tr('pfst.nav.at', { date: isoDay(line.nav.date) }),
          ...(line.nav.example ? { tag: example } : {}),
        }
      : { text: '' },
    { text: line.value === null ? '' : money(line.value, l) },
    { text: money(line.paid, l) },
    { text: line.distributed > 0 ? money(line.distributed, l) : none },
  ])
  // The total counts the valued lines: a fund with no published value is left out, and says so.
  const valued = f.lines.filter((line) => line.value !== null)
  const sum = (pick: (line: StatementLine) => number) => valued.reduce((n, x) => n + pick(x), 0)
  const distributed = sum((x) => x.distributed)
  if (f.lines.length > 0) {
    rows.push([
      {
        text: tr(valued.length < f.lines.length ? 'pfst.total.unvalued' : 'pfst.total'),
        bold: true,
      },
      { text: '' },
      { text: '' },
      {
        text: money(
          sum((x) => x.value ?? 0),
          l,
        ),
        bold: true,
      },
      {
        text: money(
          sum((x) => x.paid),
          l,
        ),
        bold: true,
      },
      { text: distributed > 0 ? money(distributed, l) : none, bold: true },
    ])
  }

  const blocks: Block[] = [
    { kind: 'title', text: tr('pfst.title') },
    { kind: 'note', text: tr('pfst.at', { date: at }) },
    { kind: 'heading', text: tr('pfst.addressee') },
    { kind: 'aside', width: 280, lines: addressee },
    { kind: 'heading', text: tr('pfst.account') },
    {
      kind: 'pairs',
      labelWidth: 190,
      rows: [
        { label: tr('pfst.holder'), value: [{ text: name }] },
        { label: tr('pfst.holding'), value: [{ text: tr('pfst.holding.value') }] },
        ...(f.managers.length > 0
          ? [
              {
                label: tr('pfst.manager'),
                value: [{ text: f.managers.map(unbroken).join(', ') }],
              },
            ]
          : []),
        ...(f.adviser
          ? [
              {
                label: tr('pfst.adviser'),
                value: [
                  {
                    text: f.adviser.name
                      ? tr('pfst.adviser.value', {
                          firm: unbroken(f.adviser.firm),
                          name: unbroken(f.adviser.name),
                        })
                      : unbroken(f.adviser.firm),
                  },
                ],
              },
            ]
          : []),
      ],
    },
    { kind: 'heading', text: tr('pfst.positions') },
    {
      kind: 'table',
      columns: [
        { label: tr('pfst.col.fund'), width: 196 },
        { label: tr('pfst.col.units'), width: 56, align: 'right' },
        { label: tr('pfst.col.nav'), width: 104, align: 'right' },
        { label: tr('pfst.col.value'), width: 104, align: 'right' },
        { label: tr('pfst.col.paid'), width: 104, align: 'right' },
        { label: tr('pfst.col.distributed'), width: 102, align: 'right' },
      ],
      rows,
    },
    {
      kind: 'text',
      runs: [
        {
          text: [
            tr('pfst.notes'),
            ...(f.reportsOn ? [tr('pfst.notes.distributions', { date: isoDay(f.reportsOn) })] : []),
          ].join(' '),
        },
      ],
    },
    { kind: 'text', runs: [{ text: tr('pfst.past') }] },
  ]

  return {
    title: tr('pfst.file', { date: f.asOf }),
    language: l,
    at: new Date(`${f.issuedOn}T08:00:00Z`),
    issuer: {
      mark: tr('notice.rach.bank.mark'),
      name: tr('notice.rach.bank.name'),
      line: tr('notice.rach.bank.line'),
      on: tr('pfst.bank.on'),
      color: BANK_COLOR,
      tag: example,
    },
    header: {
      first: tr('pfst.edited', { date: issued }),
      next: tr('pfst.running', { date: at, holder: name }),
    },
    footer: [
      [
        tr('pfst.fictitious'),
        tr(
          f.lines.some((line) => line.nav?.example)
            ? 'pfst.fictitious.example'
            : 'pfst.fictitious.published',
        ),
      ].join(' '),
    ],
    pageLabel: (n, total) => tr('notice.rach.page', { n, total }),
    blocks,
  }
}

/** The fee of an order: its amount × its rate, as the positions count it (foundations 4.4). */
const feeOf = (sub: { amount: number | null; entryFeeBp: number | null } | undefined) =>
  sub?.amount && sub.entryFeeBp ? Math.round((sub.amount * sub.entryFeeBp) / 10_000) : 0

/**
 * The facts of a person holder's statement at a date: the ledger up to that date, each class at
 * its last unit value published by then. Null for a holder who is no person.
 */
export async function portfolioStatementFacts(
  db: Database,
  holderId: string,
  asOf: string,
  issuedOn: string,
): Promise<PortfolioStatementFacts | null> {
  const [who] = await db
    .select({
      civility: t.person.civility,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      address: t.person.address,
      personId: t.person.id,
      firmId: t.holder.adviserFirmId,
      referentId: t.holder.referentAdviserId,
    })
    .from(t.holder)
    .innerJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(eq(t.holder.id, holderId))
  if (!who) return null
  const ops = await db
    .select()
    .from(t.operation)
    .where(and(eq(t.operation.holderId, holderId), lte(t.operation.valueDate, asOf)))
    .orderBy(asc(t.operation.valueDate), asc(t.operation.createdAt), asc(t.operation.id))
  const classIds = [...new Set(ops.map((o) => o.shareClassId))]
  const classes =
    classIds.length === 0
      ? []
      : await db
          .select({ shareClass: t.shareClass, fund: t.fund })
          .from(t.shareClass)
          .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
          .where(inArray(t.shareClass.id, classIds))
  const fundIds = [...new Set(classes.map((c) => c.fund.id))]
  const siblings =
    fundIds.length === 0
      ? []
      : await db
          .select({ fundId: t.shareClass.fundId })
          .from(t.shareClass)
          .where(inArray(t.shareClass.fundId, fundIds))
  const navs =
    classIds.length === 0
      ? []
      : await db
          .select({
            shareClassId: t.nav.shareClassId,
            date: t.nav.date,
            value: t.nav.value,
            enteredBy: t.nav.enteredBy,
            source: t.nav.source,
          })
          .from(t.nav)
          .where(and(inArray(t.nav.shareClassId, classIds), lte(t.nav.date, asOf)))
          .orderBy(asc(t.nav.date))
  const subIds = [...new Set(ops.flatMap((o) => (o.subscriptionId ? [o.subscriptionId] : [])))]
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

  const lines: StatementLine[] = []
  const listed = new Set<string>()
  for (const { shareClass, fund } of classes) {
    const own = ops.filter((o) => o.shareClassId === shareClass.id)
    const held = own.reduce(
      (n, o) =>
        n +
        (o.type === 'subscription' || o.type === 'capital_call' || o.type === 'transfer'
          ? o.unitsScaled
          : o.type === 'redemption'
            ? -o.unitsScaled
            : 0),
      0,
    )
    // A class no longer held at the date is not a position of the statement.
    if (held <= 0) continue
    listed.add(shareClass.id)
    const last = navs.filter((n) => n.shareClassId === shareClass.id).at(-1)
    const nav = last
      ? {
          date: last.date,
          value: last.value,
          example: last.enteredBy !== null || last.source === SIMULATED_NAV_SOURCE,
        }
      : null
    lines.push({
      fund: fund.name,
      classCode: siblings.filter((s) => s.fundId === fund.id).length > 1 ? shareClass.code : null,
      isin: shareClass.isin,
      unitsScaled: held,
      unitDecimals: shareClass.unitDecimals,
      nav,
      value: nav ? valueAt(held, shareClass.unitDecimals, nav.value) : null,
      paid: own.reduce(
        (n, o) =>
          n +
          (o.type === 'subscription'
            ? o.amount + feeOf(o.subscriptionId ? subs.get(o.subscriptionId) : undefined)
            : o.type === 'capital_call'
              ? o.amount
              : 0),
        0,
      ),
      distributed: own.filter((o) => o.type === 'distribution').reduce((n, o) => n + o.amount, 0),
    })
  }
  lines.sort(
    (a, b) =>
      a.fund.localeCompare(b.fund, 'fr') || (a.classCode ?? '').localeCompare(b.classCode ?? ''),
  )

  const managers =
    fundIds.length === 0
      ? []
      : await db
          .selectDistinct({ name: t.organisation.legalName })
          .from(t.relationship)
          .innerJoin(t.organisation, eq(t.organisation.id, t.relationship.fromOrganisationId))
          .where(and(inArray(t.relationship.toFundId, fundIds), eq(t.relationship.type, 'manages')))
          .orderBy(asc(t.organisation.legalName))
  const [firm] = who.firmId
    ? await db
        .select({ name: t.organisation.legalName })
        .from(t.organisation)
        .where(eq(t.organisation.id, who.firmId))
    : []
  const [referent] = who.referentId
    ? await db
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, who.referentId))
    : []
  const contact = await declaredBlock(db, holderId, 'contact')
  // The latest distribution of a class the table lists: one of a class gone by the date is not.
  const reportsOn =
    ops.filter((o) => o.type === 'distribution' && listed.has(o.shareClassId)).at(-1)?.valueDate ??
    null

  return {
    // In French, as its row in « Mes documents » says: one rendering is kept for every reader.
    locale: 'fr',
    asOf,
    issuedOn,
    holder: {
      civility: who.civility,
      firstNames: who.firstNames ?? '',
      lastName: who.lastName ?? '',
    },
    address: addressOf(contact.address) ?? addressOf(who.address),
    managers: managers.map((m) => m.name),
    adviser: firm ? { firm: firm.name, name: referent?.name ?? null } : null,
    lines,
    reportsOn,
  }
}

/**
 * Renders the statement of a person holder at one of the demonstration's quarter ends; null for
 * another date or a holder who is no person.
 */
export async function renderPortfolioStatement(
  db: Database,
  holderId: string,
  asOf: string,
): Promise<Uint8Array | null> {
  const date = STATEMENT_DATES.find((d) => d.asOf === asOf)
  if (!date) return null
  const facts = await portfolioStatementFacts(db, holderId, asOf, date.issuedOn)
  if (!facts) return null
  return (await renderPdf(portfolioStatementDocument(facts))).bytes
}
