import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { and, asc, eq, lte, ne } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { holderName, type NoticeFacts } from '../redemptions/notice'
import { intlLocale, isoDay, unbroken } from '../suitability/statement'
import { type Block, type PageDocument, renderPdf, type TableCell } from './pdf'

/**
 * The documents of the simulated institutional funds (the owner, 14 December 2026: « il vaut
 * mieux créer des documents »): each LP's notice of a call or a distribution it is entitled to,
 * and each fund's quarterly report. The seed files a row for each (`seed/simulated-documents.ts`)
 * and the store renders it at its first read (`seed-documents.ts`), from what the database holds
 * then: the fund, its events, the entitlement and its payment. Every page says the fund is
 * simulated and is issued by the fictitious registrar, as the portfolio statement is. A fund that
 * is not simulated gets neither: its documents are the ones it publishes.
 */
export const CALL_NOTICE_CATEGORY = 'capital_call_notice'
export const DISTRIBUTION_NOTICE_CATEGORY = 'distribution_notice'
export const FUND_REPORT_CATEGORY = 'periodic_report'

/**
 * Whether a fund gets these documents: a simulated institutional fund, which no class opens to a
 * natural person. VYC and VYO are `simulated` too (partly: their prices are published), but they
 * are retail funds, and nothing is invented on them (`docs/adr/2026-12-02-institutional-seed.md`).
 */
export const isSimulatedInstitutional = (
  fund: { simulated: boolean },
  classes: { subscriberKinds?: readonly string[] | null }[],
) =>
  fund.simulated &&
  classes.length > 0 &&
  classes.every((c) => !(c.subscriberKinds ?? []).includes('natural_person'))

async function simulatedInstitutional(db: Database, fund: { id: string; simulated: boolean }) {
  if (!fund.simulated) return false
  const classes = await db
    .select({ subscriberKinds: t.shareClass.subscriberKinds })
    .from(t.shareClass)
    .where(eq(t.shareClass.fundId, fund.id))
  return isSimulatedInstitutional(fund, classes)
}

/** The fictitious registrar's slate, as the portfolio statement's. */
const BANK_COLOR = '#45494f'

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))
const say = (l: Locale, key: string, values: Record<string, string | number> = {}) =>
  fill(text(key as MessageKey, l), values)
const money = (minor: number, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100)
/** « 2,026912 € »: an amount per unit, as many decimals as it holds (at least two). */
const perUnitMoney = (value: string, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(Number(value))
const percent = (bp: number, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), { style: 'percent', maximumFractionDigits: 2 }).format(
    bp / 10_000,
  )
const units = (scaled: number, decimals: number, l: Locale) =>
  (scaled / 10 ** decimals).toLocaleString(intlLocale(l), { maximumFractionDigits: decimals })
const dayOf = (at: Date) => at.toISOString().slice(0, 10)

/** A row's title in « Mes documents »: « Avis d'appel de fonds du 25/11/2026 ». */
export const eventNoticeTitle = (kind: 'capital_call' | 'distribution', on: string, l: Locale) =>
  say(l, kind === 'capital_call' ? 'simdoc.call.row' : 'simdoc.distribution.row', {
    date: isoDay(on),
  })

/** A report's title in « Mes documents »: « Rapport trimestriel au 30/09/2026 ». */
export const fundReportTitle = (asOf: string, l: Locale) =>
  say(l, 'simdoc.report.row', { date: isoDay(asOf) })

type Fund = typeof t.fund.$inferSelect

async function managersOf(db: Database, fundId: string) {
  const rows = await db
    .selectDistinct({ name: t.organisation.legalName })
    .from(t.relationship)
    .innerJoin(t.organisation, eq(t.organisation.id, t.relationship.fromOrganisationId))
    .where(and(eq(t.relationship.toFundId, fundId), eq(t.relationship.type, 'manages')))
    .orderBy(asc(t.organisation.legalName))
  return rows.map((r) => r.name)
}

/** Its calls not cancelled, ranked by due date as the calendar ranks them (« tranche 4 »). */
async function tranchesOf(db: Database, fundId: string) {
  const calls = await db
    .select({ id: t.fundEvent.id })
    .from(t.fundEvent)
    .where(
      and(
        eq(t.fundEvent.fundId, fundId),
        eq(t.fundEvent.kind, 'capital_call'),
        ne(t.fundEvent.status, 'cancelled'),
      ),
    )
    .orderBy(asc(t.fundEvent.dueDate), asc(t.fundEvent.createdAt), asc(t.fundEvent.id))
  return new Map(calls.map((c, i) => [c.id, i + 1]))
}

function fundPairs(fund: Fund, managers: string[], l: Locale) {
  return [
    { label: say(l, 'simdoc.fund'), value: [{ text: unbroken(fund.name) }] },
    { label: say(l, 'simdoc.legal_form'), value: [{ text: fund.legalForm }] },
    {
      label: say(l, 'simdoc.domicile'),
      value: [
        {
          text:
            new Intl.DisplayNames([intlLocale(l)], { type: 'region' }).of(fund.domicile) ??
            fund.domicile,
        },
      ],
    },
    ...(managers.length > 0
      ? [{ label: say(l, 'simdoc.manager'), value: [{ text: managers.map(unbroken).join(', ') }] }]
      : []),
  ]
}

function page(input: {
  l: Locale
  title: string
  fileTitle: string
  fund: Fund
  at: Date
  blocks: Block[]
}): PageDocument {
  const { l } = input
  const example = say(l, 'operations.pdf.example')
  return {
    title: input.fileTitle,
    language: l,
    at: input.at,
    issuer: {
      mark: say(l, 'notice.rach.bank.mark'),
      name: say(l, 'notice.rach.bank.name'),
      line: say(l, 'notice.rach.bank.line'),
      on: say(l, 'pfst.bank.on'),
      color: BANK_COLOR,
      tag: example,
    },
    header: {
      first: say(l, 'simdoc.edited', { date: isoDay(dayOf(input.at)) }),
      next: say(l, 'simdoc.running', { title: input.title, fund: input.fund.name }),
    },
    footer: [say(l, 'simdoc.fictitious')],
    pageLabel: (n, total) => say(l, 'simdoc.page', { n, total }),
    watermark: say(l, 'demo_kid.watermark'),
    blocks: input.blocks,
  }
}

export type EventNoticeFacts = {
  locale: Locale
  fund: Fund
  managers: string[]
  holder: NoticeFacts['holder']
  event: typeof t.fundEvent.$inferSelect
  /** The call's rank among the fund's calls (« tranche 4 »); null for a distribution. */
  tranche: number | null
  entitlement: typeof t.eventEntitlement.$inferSelect
  unitDecimals: number
  payment: { reference: string | null; dedicatedIban: string | null } | null
}

/** The notice, for one LP: what it is called for or what it receives, and how. */
export function eventNoticeDocument(f: EventNoticeFacts): PageDocument {
  const l = f.locale
  const call = f.event.kind === 'capital_call'
  const issued = f.event.confirmedAt ?? new Date(`${f.event.announcedOn}T08:00:00Z`)
  const title = say(l, call ? 'simdoc.call.title' : 'simdoc.distribution.title')
  const example = say(l, 'operations.pdf.example')
  const name = holderName(f.holder, l)
  const reference = f.payment?.reference ?? ''
  const detail: Block[] = call
    ? [
        { kind: 'heading', text: say(l, 'simdoc.call.heading') },
        {
          kind: 'pairs',
          labelWidth: 190,
          rows: [
            ...(f.tranche
              ? [
                  {
                    label: say(l, 'simdoc.call.tranche'),
                    value: [{ text: say(l, 'simdoc.call.tranche.value', { n: f.tranche }) }],
                  },
                ]
              : []),
            ...(f.event.commitmentShareBp
              ? [
                  {
                    label: say(l, 'simdoc.call.share'),
                    value: [{ text: percent(f.event.commitmentShareBp, l) }],
                  },
                ]
              : []),
            ...(f.entitlement.commitmentAmount
              ? [
                  {
                    label: say(l, 'simdoc.call.commitment'),
                    value: [{ text: money(f.entitlement.commitmentAmount, l) }],
                  },
                ]
              : []),
            {
              label: say(l, 'simdoc.call.amount'),
              value: [{ text: money(f.entitlement.amount, l), bold: true }],
              tag: example,
            },
            { label: say(l, 'simdoc.call.due'), value: [{ text: isoDay(f.event.dueDate) }] },
          ],
        },
        { kind: 'heading', text: say(l, 'simdoc.call.pay.heading') },
        {
          kind: 'pairs',
          labelWidth: 190,
          rows: [
            ...(f.payment?.dedicatedIban
              ? [{ label: say(l, 'simdoc.call.iban'), value: [{ text: f.payment.dedicatedIban }] }]
              : []),
            ...(reference
              ? [{ label: say(l, 'simdoc.call.reference'), value: [{ text: reference }] }]
              : []),
          ],
        },
        { kind: 'text', runs: [{ text: say(l, 'simdoc.call.pay.text') }] },
      ]
    : [
        { kind: 'heading', text: say(l, 'simdoc.distribution.heading') },
        {
          kind: 'pairs',
          labelWidth: 190,
          rows: [
            ...(f.event.perUnit
              ? [
                  {
                    label: say(l, 'simdoc.distribution.per_unit'),
                    value: [{ text: perUnitMoney(f.event.perUnit, l) }],
                  },
                ]
              : []),
            ...(f.entitlement.unitsScaled
              ? [
                  {
                    label: say(l, 'simdoc.distribution.units'),
                    value: [{ text: units(f.entitlement.unitsScaled, f.unitDecimals, l) }],
                  },
                ]
              : []),
            {
              label: say(l, 'simdoc.distribution.amount'),
              value: [{ text: money(f.entitlement.amount, l), bold: true }],
              tag: example,
            },
            { label: say(l, 'simdoc.distribution.on'), value: [{ text: isoDay(f.event.dueDate) }] },
            ...(reference
              ? [{ label: say(l, 'simdoc.distribution.reference'), value: [{ text: reference }] }]
              : []),
          ],
        },
        { kind: 'text', runs: [{ text: say(l, 'simdoc.distribution.text') }] },
      ]
  return page({
    l,
    title,
    fileTitle: say(l, call ? 'simdoc.call.file' : 'simdoc.distribution.file', {
      reference: reference || f.entitlement.id.slice(0, 8).toUpperCase(),
    }),
    fund: f.fund,
    at: issued,
    blocks: [
      { kind: 'title', text: title },
      {
        kind: 'note',
        text: eventNoticeTitle(call ? 'capital_call' : 'distribution', dayOf(issued), l),
      },
      {
        kind: 'banner',
        tone: 'warning',
        title: say(l, 'simdoc.banner.title'),
        text: say(l, 'simdoc.banner.notice'),
      },
      { kind: 'heading', text: say(l, 'simdoc.addressee') },
      { kind: 'aside', width: 280, lines: [[{ text: name, bold: true }]] },
      {
        kind: 'pairs',
        labelWidth: 190,
        rows: [
          { label: say(l, 'simdoc.holder'), value: [{ text: name }] },
          ...fundPairs(f.fund, f.managers, l),
        ],
      },
      ...detail,
      { kind: 'text', runs: [{ text: say(l, 'simdoc.past') }] },
    ],
  })
}

/**
 * The facts of an LP's notice: the entitlement, of this holder, of a call or a distribution
 * confirmed on a simulated fund. Null for anything else, which the store then leaves unwritten.
 */
export async function eventNoticeFacts(
  db: Database,
  holderId: string,
  entitlementId: string,
): Promise<EventNoticeFacts | null> {
  const [row] = await db
    .select({ entitlement: t.eventEntitlement, event: t.fundEvent, fund: t.fund })
    .from(t.eventEntitlement)
    .innerJoin(t.fundEvent, eq(t.fundEvent.id, t.eventEntitlement.fundEventId))
    .innerJoin(t.fund, eq(t.fund.id, t.fundEvent.fundId))
    .where(and(eq(t.eventEntitlement.id, entitlementId), eq(t.eventEntitlement.holderId, holderId)))
  if (!row || !(await simulatedInstitutional(db, row.fund))) return null
  if (row.event.kind !== 'capital_call' && row.event.kind !== 'distribution') return null
  // A notice is issued when its event is confirmed: none before. A call cancelled afterwards keeps
  // the notice its LPs were sent, so that the row filed then still opens.
  if (row.event.status === 'announced') return null
  const [who] = await db
    .select({
      civility: t.person.civility,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      company: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  if (!who) return null
  const holder: NoticeFacts['holder'] = who.company
    ? { company: who.company }
    : {
        civility: who.civility ?? null,
        firstNames: who.firstNames ?? '',
        lastName: who.lastName ?? '',
      }
  const [payment] = await db
    .select({ reference: t.payment.reference, dedicatedIban: t.payment.dedicatedIban })
    .from(t.payment)
    .where(eq(t.payment.entitlementId, entitlementId))
    .orderBy(asc(t.payment.createdAt))
    .limit(1)
  const [cls] = row.entitlement.shareClassId
    ? await db
        .select({ unitDecimals: t.shareClass.unitDecimals })
        .from(t.shareClass)
        .where(eq(t.shareClass.id, row.entitlement.shareClassId))
    : []
  const tranches = row.event.kind === 'capital_call' ? await tranchesOf(db, row.fund.id) : null
  return {
    locale: 'fr',
    fund: row.fund,
    managers: await managersOf(db, row.fund.id),
    holder,
    event: row.event,
    tranche: tranches?.get(row.event.id) ?? null,
    entitlement: row.entitlement,
    unitDecimals: cls?.unitDecimals ?? 3,
    payment: payment ?? null,
  }
}

export async function renderEventNotice(
  db: Database,
  holderId: string,
  entitlementId: string,
): Promise<Uint8Array | null> {
  const facts = await eventNoticeFacts(db, holderId, entitlementId)
  return facts ? (await renderPdf(eventNoticeDocument(facts))).bytes : null
}

export type FundReportFacts = {
  locale: Locale
  asOf: string
  /** The day the report is issued: 45 days after its quarter's end. */
  issuedOn: string
  fund: Fund
  managers: string[]
  /** The last NAV of each class by the quarter's end; none for a class with no NAV yet. */
  navs: { classCode: string; date: string; value: string }[]
  /** The fund's calls and distributions confirmed or paid by the quarter's end. */
  events: {
    kind: 'capital_call' | 'distribution'
    dueDate: string
    status: string
    tranche: number | null
    commitmentShareBp: number | null
    perUnit: string | null
  }[]
}

/** The day a quarter's report is issued (`FundReportFacts.issuedOn`). */
export const reportIssuedOn = (asOf: string) =>
  new Date(Date.parse(`${asOf}T00:00:00Z`) + 45 * 86_400_000).toISOString().slice(0, 10)

/** The report: the fund, its unit value at the quarter's end, its calls and distributions. */
export function fundReportDocument(f: FundReportFacts): PageDocument {
  const l = f.locale
  const title = say(l, 'simdoc.report.title')
  const example = say(l, 'operations.pdf.example')
  const rows: TableCell[][] = f.events.map((e) => [
    { text: isoDay(e.dueDate) },
    {
      text:
        e.kind === 'capital_call'
          ? say(l, 'simdoc.report.call', { n: e.tranche ?? '' })
          : say(l, 'simdoc.report.distribution'),
    },
    {
      text:
        e.kind === 'capital_call'
          ? e.commitmentShareBp
            ? say(l, 'simdoc.report.call.share', { share: percent(e.commitmentShareBp, l) })
            : ''
          : e.perUnit
            ? say(l, 'simdoc.report.distribution.per_unit', { amount: perUnitMoney(e.perUnit, l) })
            : '',
      tag: example,
    },
    {
      text: say(
        l,
        `simdoc.report.status.${e.status === 'paid' ? 'paid' : e.status === 'confirmed' ? 'confirmed' : 'announced'}`,
      ),
    },
  ])
  return page({
    l,
    title,
    fileTitle: say(l, 'simdoc.report.file', { fund: f.fund.shortName, date: f.asOf }),
    fund: f.fund,
    at: new Date(`${f.issuedOn}T08:00:00Z`),
    blocks: [
      { kind: 'title', text: title },
      { kind: 'note', text: say(l, 'simdoc.report.at', { date: isoDay(f.asOf) }) },
      {
        kind: 'banner',
        tone: 'warning',
        title: say(l, 'simdoc.banner.title'),
        text: say(l, 'simdoc.banner.report'),
      },
      { kind: 'heading', text: say(l, 'simdoc.report.fund.heading') },
      {
        kind: 'pairs',
        labelWidth: 190,
        rows: [
          ...fundPairs(f.fund, f.managers, l),
          {
            label: say(l, 'simdoc.report.valuation'),
            value: [{ text: say(l, 'simdoc.report.valuation.value') }],
          },
        ],
      },
      { kind: 'heading', text: say(l, 'simdoc.report.nav.heading') },
      f.navs.length > 0
        ? {
            kind: 'pairs',
            labelWidth: 190,
            rows: f.navs.map((n) => ({
              label: `${say(l, 'simdoc.class')} ${n.classCode}`,
              value: [
                {
                  text: say(l, 'simdoc.report.nav.value', {
                    value: perUnitMoney(n.value, l),
                    date: isoDay(n.date),
                  }),
                },
              ],
              tag: example,
            })),
          }
        : { kind: 'text', runs: [{ text: say(l, 'simdoc.report.nav.none') }] },
      { kind: 'heading', text: say(l, 'simdoc.report.events.heading') },
      rows.length > 0
        ? {
            kind: 'table',
            columns: [
              { label: say(l, 'simdoc.report.col.date'), width: 110 },
              { label: say(l, 'simdoc.report.col.event'), width: 220 },
              { label: say(l, 'simdoc.report.col.detail'), width: 216 },
              { label: say(l, 'simdoc.report.col.status'), width: 120 },
            ],
            rows,
          }
        : { kind: 'text', runs: [{ text: say(l, 'simdoc.report.events.none') }] },
      { kind: 'text', runs: [{ text: say(l, 'simdoc.past') }] },
    ],
  })
}

/** The facts of a simulated fund's report at a quarter's end; null for a fund not simulated. */
export async function fundReportFacts(
  db: Database,
  fundId: string,
  asOf: string,
): Promise<FundReportFacts | null> {
  const [fund] = await db.select().from(t.fund).where(eq(t.fund.id, fundId))
  if (!fund || !(await simulatedInstitutional(db, fund))) return null
  const classes = await db
    .select({ id: t.shareClass.id, code: t.shareClass.code })
    .from(t.shareClass)
    .where(eq(t.shareClass.fundId, fundId))
    .orderBy(asc(t.shareClass.code))
  const navs: FundReportFacts['navs'] = []
  for (const c of classes) {
    const [last] = await db
      .select({ date: t.nav.date, value: t.nav.value })
      .from(t.nav)
      .where(and(eq(t.nav.shareClassId, c.id), lte(t.nav.date, asOf)))
      .orderBy(asc(t.nav.date))
      .then((rows) => rows.slice(-1))
    if (last) navs.push({ classCode: c.code, date: last.date, value: String(last.value) })
  }
  const events = await db
    .select()
    .from(t.fundEvent)
    .where(and(eq(t.fundEvent.fundId, fundId), lte(t.fundEvent.dueDate, asOf)))
    .orderBy(asc(t.fundEvent.dueDate), asc(t.fundEvent.createdAt), asc(t.fundEvent.id))
  const tranches = await tranchesOf(db, fundId)
  return {
    locale: 'fr',
    asOf,
    issuedOn: reportIssuedOn(asOf),
    fund,
    managers: await managersOf(db, fundId),
    navs,
    events: events.flatMap((e) =>
      (e.kind === 'capital_call' || e.kind === 'distribution') &&
      (e.status === 'confirmed' || e.status === 'paid')
        ? [
            {
              kind: e.kind,
              dueDate: e.dueDate,
              status: e.status,
              tranche: e.kind === 'capital_call' ? (tranches.get(e.id) ?? null) : null,
              commitmentShareBp: e.commitmentShareBp,
              perUnit: e.perUnit === null ? null : String(e.perUnit),
            },
          ]
        : [],
    ),
  }
}

export async function renderFundReport(
  db: Database,
  fundId: string,
  asOf: string,
): Promise<Uint8Array | null> {
  const facts = await fundReportFacts(db, fundId, asOf)
  return facts ? (await renderPdf(fundReportDocument(facts))).bytes : null
}
