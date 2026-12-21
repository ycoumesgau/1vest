import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Address } from '../db/schema/parties'
import type { BadgeTone, Block, PageDocument, TableCell } from '../documents/pdf'
import { parisDay } from '../documents/received'
import {
  addressOf,
  day,
  declaredBlock,
  intlLocale,
  isoDay,
  region,
  time,
  unbroken,
} from '../suitability/statement'
import type { OperationItem, OperationsQuery } from './operations'

/**
 * INV-23's statement as a PDF (D1 v220 `DocOperations`, `DocOperationsEN`; frames.md 6.113):
 * the operations the filters keep, in the order of the screen, with the filters named, the
 * notes that apply, and the demonstration's mark on the seed's example rows. A person's: an LP
 * team's list exports as a spreadsheet or a CSV (`OperationsInstit`).
 */
export type StatementOfOperations = {
  locale: Locale
  at: Date
  investor: {
    civility: string | null
    firstNames: string
    lastName: string
    address: Address | null
  }
  /** « Votre conseiller »: the referent and the firm; null for a direct client. */
  adviser: { name: string | null; firm: string } | null
  /** The filters as chosen, named: a fund's name, a type, a year; null where none is. */
  filters: { fund: string | null; type: string | null; year: string | null }
  items: OperationItem[]
}

/** The widths of the frame, in px of the 666 px page (`DocOperations/spec.md`). */
const WIDTHS = { date: 72, fund: 186, operation: 188, units: 40, nav: 78, amount: 102 }
/** An open order waiting on the investor is « À signer »-like (warning); others are neutral. */
const HERS = ['awaiting_investor', 'awaiting_signature', 'info_requested']
const DASH = '—'

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))

export function operationsDocument(s: StatementOfOperations): PageDocument {
  const l = s.locale
  const tr = (key: string, values: Record<string, string | number> = {}) =>
    fill(text(key as MessageKey, l), values)
  const plural = (key: string, n: number, values: Record<string, string | number>) =>
    tr(
      `${key}.${new Intl.PluralRules(intlLocale(l)).select(n) === 'one' ? 'one' : 'other'}`,
      values,
    )
  const money = (minor: number, sign = false) =>
    new Intl.NumberFormat(intlLocale(l), {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      ...(sign ? { signDisplay: 'always' as const } : {}),
    }).format(minor / 100)
  const unitValue = (euros: string, fraction: number) =>
    new Intl.NumberFormat(intlLocale(l), {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: fraction,
      maximumFractionDigits: 6,
    }).format(Number(euros))
  const units = (scaled: number | null, decimals: number) =>
    scaled === null
      ? DASH
      : new Intl.NumberFormat(intlLocale(l), { maximumFractionDigits: decimals }).format(
          scaled / 10 ** decimals,
        )
  const list = (items: string[]) =>
    new Intl.ListFormat(intlLocale(l), { type: 'conjunction' }).format(items)

  const inv = s.investor
  const civilityKey = inv.civility ? `statement.civility.${inv.civility}` : null
  const civility =
    civilityKey && typeof text(civilityKey as MessageKey, l) === 'string' ? tr(civilityKey) : null
  const name = unbroken(
    [civility, `${inv.firstNames} ${inv.lastName.toLocaleUpperCase(intlLocale(l))}`]
      .filter(Boolean)
      .join(' '),
  )
  const address = inv.address
    ? [
        inv.address.line1,
        inv.address.line2,
        `${inv.address.postalCode} ${inv.address.city}`,
        region(inv.address.country, l),
      ]
        .filter(Boolean)
        .join(', ')
    : null

  // « Fonds : tous vos fonds. » or the one chosen, in bold.
  const filter = (key: string, chosen: string | null) => [
    { text: tr(`operations.pdf.filter.${key}`) },
    chosen ? { text: chosen, bold: true } : { text: tr(`operations.pdf.filter.${key}.all`) },
    { text: '. ' },
  ]
  const filters = [
    ...filter('fund', s.filters.fund),
    ...filter('type', s.filters.type),
    ...filter('year', s.filters.year),
  ]

  const operationCell = (i: OperationItem): TableCell => {
    const distribution = i.type === 'distribution'
    const tone: BadgeTone = i.status ? (HERS.includes(i.status) ? 'warning' : 'neutral') : 'success'
    // The reports' cumulated distributions are one line « Distributions reçues »; one a fund
    // event paid is a « Distribution » of its day, « Reçue ».
    const cumulated = distribution && !i.dated
    const badge = i.status
      ? tr(`status.investor.${i.status}`)
      : cumulated
        ? tr('operations.pdf.done.distribution')
        : distribution
          ? tr('operations.pdf.done.distribution.one')
          : tr(`operations.done.${i.type}`)
    return {
      text: cumulated ? tr('operations.pdf.type.distribution') : tr(`operations.type.${i.type}`),
      badge: { text: badge, tone },
      ...(distribution && i.cumulative?.perUnit
        ? {
            note: tr(cumulated ? 'operations.pdf.cumulative' : 'operations.pdf.perUnit', {
              perUnit: unitValue(i.cumulative.perUnit, 0),
            }),
          }
        : {}),
    }
  }
  const amountCell = (i: OperationItem): TableCell =>
    i.amount === null
      ? { text: tr('operations.pdf.amount.pending'), muted: true }
      : // Money she received is signed, as the screen shows it.
        { text: money(i.amount, i.type === 'distribution' || i.type === 'redemption') }
  const rows: TableCell[][] = s.items.map((i) => [
    { text: isoDay(i.date) },
    { text: i.fund.name },
    operationCell(i),
    { text: units(i.type === 'distribution' ? i.heldScaled : i.unitsScaled, i.unitDecimals) },
    { text: i.navValue === null ? DASH : unitValue(i.navValue, 2) },
    amountCell(i),
  ])

  const distributionDays = [
    ...new Set(s.items.filter((i) => i.type === 'distribution' && !i.dated).map((i) => i.date)),
  ].map(isoDay)
  const examples = s.items.filter((i) => i.example)
  const navDays = [...new Set(examples.filter((i) => i.navKind === 'nav').map((i) => i.date))].map(
    isoDay,
  )

  const blocks: Block[] = [
    { kind: 'title', text: tr('operations.pdf.title') },
    { kind: 'text', runs: [{ text: tr('operations.pdf.subtitle') }] },
    { kind: 'heading', text: tr('operations.pdf.parties') },
    {
      kind: 'pairs',
      rows: [
        {
          label: tr('operations.pdf.investor'),
          value: [{ text: name, bold: true }, { text: address ? `. ${address}.` : '.' }],
        },
        ...(s.adviser
          ? [
              {
                label: tr('operations.pdf.adviser'),
                value: [
                  {
                    text: `${[s.adviser.name ? unbroken(s.adviser.name) : null, s.adviser.firm]
                      .filter(Boolean)
                      .join(', ')}.`,
                  },
                ],
              },
            ]
          : []),
        { label: tr('operations.pdf.filters'), value: filters },
        {
          label: tr('operations.pdf.result'),
          value: [{ text: plural('operations.pdf.result', s.items.length, { n: s.items.length }) }],
        },
      ],
    },
    { kind: 'heading', text: tr('operations.pdf.heading') },
    {
      kind: 'table',
      columns: [
        { label: tr('operations.pdf.column.date'), width: WIDTHS.date },
        { label: tr('operations.pdf.column.fund'), width: WIDTHS.fund },
        { label: tr('operations.pdf.column.operation'), width: WIDTHS.operation },
        { label: tr('operations.pdf.column.units'), width: WIDTHS.units, align: 'right' },
        { label: tr('operations.pdf.column.nav'), width: WIDTHS.nav, align: 'right' },
        { label: tr('operations.pdf.column.amount'), width: WIDTHS.amount, align: 'right' },
      ],
      rows,
    },
    { kind: 'heading', text: tr('operations.pdf.notes') },
    {
      kind: 'bullets',
      items: [
        tr('operations.pdf.note.unknown'),
        tr('operations.pdf.note.fees'),
        // Only when a distribution is listed.
        ...(distributionDays.length
          ? [tr('operations.pdf.note.distributions', { dates: list(distributionDays) })]
          : []),
        tr('operations.pdf.note.open'),
      ],
    },
    // The seed's dates are examples on published funds; a NAV of the day is the published one.
    ...(examples.length
      ? ([
          { kind: 'tag', text: tr('operations.pdf.example'), keepWithNext: true },
          {
            kind: 'text',
            runs: [
              {
                text: [
                  tr('operations.pdf.example.dates'),
                  navDays.length
                    ? plural('operations.pdf.example.nav', navDays.length, {
                        dates: list(navDays),
                      })
                    : null,
                ]
                  .filter(Boolean)
                  .join(' '),
              },
            ],
          },
        ] satisfies Block[])
      : []),
    { kind: 'text', runs: [{ text: tr('operations.pdf.risk') }] },
  ]
  return {
    title: tr('operations.pdf.title'),
    language: l,
    at: s.at,
    header: {
      first: tr('operations.pdf.issued', { date: day(s.at, l), time: time(s.at, l) }),
      next: `${tr('operations.pdf.title')} · ${name} · ${day(s.at, l)}`,
    },
    footer: [text('ui.footer.legal', l), text('demo.banner', l)],
    pageLabel: (n, total) => tr('statement.page', { n, total }),
    blocks,
  }
}

/** `Releve-operations-2026-11-30.pdf`, `Transactions-statement-2026-11-30.pdf` (Paris day). */
export const operationsFileName = (l: Locale, at: Date) =>
  `${text('operations.pdf.file', l)}-${parisDay(at)}.pdf`

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)

/** The investor, their adviser, and the filters named, read for the statement. */
export async function statementOfOperations(
  db: Database,
  holderId: string,
  query: OperationsQuery,
  items: OperationItem[],
  all: OperationItem[],
  locale: Locale,
  at: Date,
): Promise<StatementOfOperations> {
  const [holder] = await db
    .select({ person: t.person, holder: t.holder })
    .from(t.holder)
    .innerJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(eq(t.holder.id, holderId))
  // The file's declarations first, as the suitability statement reads them.
  const identity = await declaredBlock(db, holderId, 'identity')
  const contact = await declaredBlock(db, holderId, 'contact')
  const person = holder?.person
  const firmId = holder?.holder.adviserFirmId ?? null
  const referentId = holder?.holder.referentAdviserId ?? null
  const [firm] = firmId
    ? await db
        .select({ name: t.organisation.legalName })
        .from(t.organisation)
        .where(eq(t.organisation.id, firmId))
    : []
  const [referent] = referentId
    ? await db
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, referentId))
    : []
  let fund = query.fund ? (all.find((i) => i.fund.id === query.fund)?.fund.name ?? null) : null
  if (query.fund && !fund) {
    const [row] = await db
      .select({ name: t.fund.name })
      .from(t.fund)
      .where(eq(t.fund.id, query.fund))
    fund = row?.name ?? null
  }
  return {
    locale,
    at,
    investor: {
      civility: str(identity.civility) ?? person?.civility ?? null,
      firstNames: str(identity.firstNames) ?? person?.firstNames ?? '',
      lastName: str(identity.lastName) ?? person?.lastName ?? '',
      address: addressOf(contact.address) ?? addressOf(person?.address),
    },
    adviser: firm
      ? {
          name: referent?.name ?? null,
          firm: firm.name,
        }
      : null,
    filters: {
      fund,
      type: query.type ? text(`operations.type.${query.type}` as MessageKey, locale) : null,
      year: query.year ?? null,
    },
    items,
  }
}
