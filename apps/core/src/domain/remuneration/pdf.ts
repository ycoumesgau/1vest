import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import type { Block, PageDocument, TableCell } from '../documents/pdf'
import { intlLocale, isoDay, unbroken } from '../suitability/statement'
import type { StatementView } from './service'

/**
 * PAR-53's two PDFs (D2 v147 `PAR-53-releve`, `PAR-53-facture`): the retrocession statement,
 * line by line in the screen's order, and the self-billed invoice 1vest draws up in the firm's
 * name, one line per fund and class. 1vest's own identifiers stay the design's placeholders;
 * the firm's are the seed's visibly fictitious ones.
 */
export type FirmParty = {
  name: string
  legalForm: string | null
  regulatedStatus: string | null
  /** ORIAS. */
  regulatoryNumber: string | null
  /** SIREN. */
  registrationNumber: string | null
  address: string | null
}

/** A firm's party block from its organisation row: its contact address, else its registered one. */
export function firmPartyOf(firm: {
  legalName: string
  legalForm: string | null
  regulatedStatus: string | null
  regulatoryNumber: string | null
  registrationNumber: string | null
  contactAddress: string | null
  address: { line1: string; line2?: string | null; postalCode: string; city: string } | null
}): FirmParty {
  const address = firm.contactAddress?.trim()
    ? firm.contactAddress.trim()
    : firm.address
      ? [firm.address.line1, firm.address.line2, `${firm.address.postalCode} ${firm.address.city}`]
          .filter(Boolean)
          .join(', ')
      : null
  return {
    name: firm.legalName,
    legalForm: firm.legalForm,
    regulatedStatus: firm.regulatedStatus,
    regulatoryNumber: firm.regulatoryNumber,
    registrationNumber: firm.registrationNumber,
    address,
  }
}

export type StatementFacts = {
  locale: Locale
  view: StatementView
  firm: FirmParty
  /** The last day of each class's lock-up (`min_subscriptions_nav`), null while unpublished. */
  lockUpUntil: Record<string, string | null>
}

/** Widths in px of the 666 px page. */
const STATEMENT = { who: 324, base: 104, rate: 76, days: 50, amount: 112 }
const INVOICE = { item: 310, quantity: 70, price: 108, vat: 60, amount: 118 }

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))

/** « d'Hélianthe Patrimoine », « de Cabinet Alcyon »: French elides before a vowel or an h. */
const ofName = (name: string, l: Locale) =>
  l === 'fr' ? (/^[aeiouyhàâéèêëîïôöûüœ]/i.test(name) ? `d'${name}` : `de ${name}`) : name

function words(l: Locale) {
  const tr = (key: string, values: Record<string, string | number> = {}) =>
    fill(text(key as MessageKey, l), values)
  const money = (minor: number) =>
    new Intl.NumberFormat(intlLocale(l), {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(minor / 100)
  const pct = (bp: number) =>
    new Intl.NumberFormat(intlLocale(l), {
      style: 'percent',
      minimumFractionDigits: bp % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(bp / 10_000)
  const navValue = (v: string) =>
    new Intl.NumberFormat(intlLocale(l), {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(Number(v))
  const list = (items: string[]) =>
    new Intl.ListFormat(intlLocale(l), { type: 'conjunction' }).format(items)
  const quarter = (v: StatementView) =>
    tr(`partner.pay.quarter.${v.period.q}`, { year: v.period.year })
  return { tr, money, pct, navValue, list, quarter }
}

/** The parties' blocks: a name in bold, then its status, address and identifiers. */
export function parties(f: { locale: Locale; firm: FirmParty }) {
  const { tr } = words(f.locale)
  const onevest: Block = {
    kind: 'box',
    paragraphs: [
      [{ text: tr('partner.pay.pdf.statement.issuer'), bold: true }],
      [{ text: tr('partner.pay.pdf.onevest.status') }],
      [{ text: tr('partner.pay.pdf.onevest.address') }],
      [{ text: tr('partner.pay.pdf.onevest.ids') }],
    ],
  }
  const firm = f.firm
  const status = firm.regulatedStatus
    ? firm.regulatedStatus
        .replace(/\s*\([^)]*\)\s*$/, '')
        .replace(/^./, (c) => c.toLocaleLowerCase(intlLocale(f.locale)))
    : null
  const siren = firm.registrationNumber?.replace(/\s+/g, '') ?? null
  const paragraphs = [
    [{ text: firm.name, bold: true }],
    status && firm.regulatoryNumber
      ? [
          {
            text: tr('partner.pay.pdf.firm.status', {
              form: firm.legalForm ?? '',
              status,
              orias: unbroken(firm.regulatoryNumber),
            }).replace(/^ · /, ''),
          },
        ]
      : null,
    firm.address ? [{ text: tr('partner.pay.pdf.firm.address', { address: firm.address }) }] : null,
    siren
      ? [
          {
            text: tr('partner.pay.pdf.firm.ids', {
              siren: unbroken(siren.replace(/(\d{3})(?=\d)/g, '$1 ')),
              vat: `FR00${siren}`,
            }),
          },
        ]
      : null,
  ].filter((p): p is { text: string; bold?: boolean }[] => p !== null)
  return { onevest, firm: { kind: 'box', paragraphs } satisfies Block }
}

const VAT_ROWS = (f: StatementFacts, net: string, gross: string): TableCell[][] => {
  const { tr, money, pct } = words(f.locale)
  const v = f.view
  const blank = (n: number): TableCell[] => Array.from({ length: n }, () => ({ text: '' }))
  const width = 4
  return [
    [{ text: net }, ...blank(width - 1), { text: money(v.amountBeforeTax) }],
    v.vatBp > 0
      ? [
          { text: tr('partner.pay.pdf.statement.vat', { rate: pct(v.vatBp) }) },
          ...blank(width - 1),
          { text: money(v.vat) },
        ]
      : [{ text: tr('partner.pay.pdf.statement.vat.none') }, ...blank(width)],
    [{ text: gross }, ...blank(width - 1), { text: money(v.amountWithTax) }],
  ]
}

const footer = (l: Locale, line: string) => [line, text('demo.banner', l)]

/** D2 `PAR-53-releve`: the statement as the firm files it. */
export function statementDocument(f: StatementFacts): PageDocument {
  const l = f.locale
  const v = f.view
  const { tr, money, pct, navValue, list, quarter } = words(l)
  const { onevest, firm } = parties(f)

  const rows: TableCell[][] = []
  for (const g of v.groups) {
    const locked = (() => {
      const until = f.lockUpUntil[g.shareClassId] ?? null
      return !until || until >= v.period.end
    })()
    const baseKey =
      g.base === 'min_subscriptions_nav' && !locked && g.navDate
        ? 'partner.pay.pdf.statement.group.min_subscriptions_nav.after'
        : `partner.pay.pdf.statement.group.${g.base}`
    rows.push([
      {
        text: `${g.fundName}, ${tr('partner.pay.pdf.class', { code: g.classCode })}`,
        note: tr(baseKey, { date: g.navDate ? isoDay(g.navDate) : '', rate: pct(g.rateBp) }),
      },
      { text: '' },
      { text: '' },
      { text: '' },
      { text: money(g.subtotal) },
    ])
    for (const line of g.lines) {
      const who = [
        line.name,
        line.via
          ? tr('partner.pay.statement.via', { company: line.via })
          : tr('partner.pay.pdf.own'),
        line.since ? tr('partner.pay.statement.since', { date: isoDay(line.since) }) : null,
      ]
        .filter(Boolean)
        .join(' · ')
      rows.push([
        { text: who },
        { text: money(line.baseAmount) },
        { text: pct(line.rateBp) },
        { text: String(line.days) },
        { text: money(line.amount) },
      ])
    }
  }
  const totals = VAT_ROWS(
    f,
    tr('partner.pay.pdf.statement.total', { lines: v.lineCount }),
    tr('partner.pay.pdf.statement.gross'),
  )

  // The notes: the formula, each NAV used, who came with a change of firm, the invoice.
  const notes: string[] = [tr('partner.pay.calc.formula')]
  for (const g of v.groups)
    if (g.base === 'nav_share' && g.navValue && g.navDate)
      notes.push(
        tr('partner.pay.pdf.statement.nav', {
          fund: g.fundShortName,
          nav: navValue(g.navValue),
          date: isoDay(g.navDate),
        }),
      )
  const arrivals = new Map<string, { names: string[]; days: number }>()
  for (const g of v.groups)
    for (const line of g.lines)
      if (line.since) {
        const at = arrivals.get(line.since) ?? { names: [], days: line.days }
        if (!at.names.includes(line.name)) at.names.push(line.name)
        arrivals.set(line.since, at)
      }
  for (const [since, { names, days }] of arrivals)
    notes.push(
      tr('partner.pay.pdf.statement.since', {
        names: namesOf(names, list),
        verb: tr(`partner.pay.pdf.statement.since.${names.length > 1 ? 'many' : 'one'}`),
        date: isoDay(since),
        days,
      }),
    )
  notes.push(tr('partner.pay.pdf.statement.invoiced', { number: v.invoice.number }))

  const blocks: Block[] = [
    { kind: 'title', text: tr('partner.pay.pdf.statement.title') },
    {
      kind: 'text',
      runs: [
        {
          text: tr('partner.pay.pdf.statement.period', {
            quarter: quarter(v),
            from: isoDay(v.period.start),
            to: isoDay(v.period.end),
          }),
        },
      ],
    },
    { kind: 'heading', text: tr('partner.pay.pdf.statement.by') },
    onevest,
    { kind: 'heading', text: tr('partner.pay.pdf.statement.for') },
    firm,
    {
      kind: 'table',
      columns: [
        { label: tr('partner.pay.pdf.statement.column.who'), width: STATEMENT.who },
        {
          label: tr('partner.pay.pdf.statement.column.base'),
          width: STATEMENT.base,
          align: 'right',
        },
        {
          label: tr('partner.pay.pdf.statement.column.rate'),
          width: STATEMENT.rate,
          align: 'right',
        },
        {
          label: tr('partner.pay.pdf.statement.column.days'),
          width: STATEMENT.days,
          align: 'right',
        },
        {
          label: tr('partner.pay.pdf.statement.column.amount'),
          width: STATEMENT.amount,
          align: 'right',
        },
      ],
      rows: [...rows, ...totals],
    },
    { kind: 'text', runs: [{ text: notes.join(' ') }] },
  ]
  const title = tr('partner.pay.pdf.statement.title')
  return {
    title,
    language: l,
    at: new Date(`${v.issuedOn}T08:00:00Z`),
    header: {
      first: `${tr('partner.pay.pdf.statement.number', { number: v.number })} · ${tr(
        'partner.pay.pdf.statement.issued',
        { date: isoDay(v.issuedOn) },
      )}`,
      next: `${title} · ${v.number}`,
    },
    footer: footer(l, tr('partner.pay.pdf.statement.footer', { firm: v.firm.name })),
    pageLabel: (n, total) => tr('partner.pay.pdf.page', { n, total }),
    blocks,
  }
}

/** D2 `PAR-53-facture`: the self-billed invoice, one line per fund and class. */
export function invoiceDocument(f: StatementFacts): PageDocument {
  const l = f.locale
  const v = f.view
  const { tr, money, pct, quarter } = words(l)
  const { onevest, firm } = parties(f)
  const of = ofName(v.firm.name, l)
  const vatCell = v.vatBp > 0 ? pct(v.vatBp) : '—'
  const rows: TableCell[][] = v.groups.map((g) => [
    {
      text: tr('partner.pay.pdf.invoice.item', { fund: g.fundName, code: g.classCode }),
      note: tr('partner.pay.pdf.invoice.item.note', { quarter: quarter(v), lines: g.lines.length }),
    },
    { text: '1' },
    { text: money(g.subtotal) },
    { text: vatCell },
    { text: money(g.subtotal) },
  ])
  const pairs = [
    ['date', isoDay(v.issuedOn)],
    [
      'period',
      tr('partner.pay.pdf.invoice.period.value', {
        from: isoDay(v.period.start),
        to: isoDay(v.period.end),
      }),
    ],
    ['nature', tr('partner.pay.pdf.invoice.nature.value')],
    ['reference', tr('partner.pay.pdf.invoice.reference.value', { number: v.number })],
    ['due', tr('partner.pay.pdf.invoice.due.value')],
    ...(v.payment.ibanEnd && v.payment.country
      ? [
          [
            'account',
            tr('partner.pay.pdf.invoice.account.value', {
              country: v.payment.country,
              end: v.payment.ibanEnd,
              of,
              firm: v.firm.name,
            }),
          ],
        ]
      : []),
  ] as const
  // The totals span the table: label in the first column, figure in the last.
  const totals = VAT_ROWS(f, tr('partner.pay.pdf.invoice.net'), tr('partner.pay.pdf.invoice.gross'))
  const blocks: Block[] = [
    { kind: 'tag', text: tr('partner.pay.pdf.invoice.stamp'), keepWithNext: true },
    { kind: 'title', text: tr('partner.pay.pdf.invoice.title', { number: v.invoice.number }) },
    {
      kind: 'text',
      runs: [{ text: tr('partner.pay.pdf.invoice.lead', { of, firm: v.firm.name }) }],
    },
    { kind: 'heading', text: tr('partner.pay.pdf.invoice.supplier') },
    firm,
    { kind: 'heading', text: tr('partner.pay.pdf.invoice.customer') },
    onevest,
    {
      kind: 'pairs',
      rows: pairs.map(([key, value]) => ({
        label: tr(`partner.pay.pdf.invoice.${key}`),
        value: [{ text: value }],
      })),
    },
    {
      kind: 'table',
      columns: [
        { label: tr('partner.pay.pdf.invoice.column.item'), width: INVOICE.item },
        {
          label: tr('partner.pay.pdf.invoice.column.quantity'),
          width: INVOICE.quantity,
          align: 'right',
        },
        {
          label: tr('partner.pay.pdf.invoice.column.price'),
          width: INVOICE.price,
          align: 'right',
        },
        { label: tr('partner.pay.pdf.invoice.column.vat'), width: INVOICE.vat, align: 'right' },
        {
          label: tr('partner.pay.pdf.invoice.column.amount'),
          width: INVOICE.amount,
          align: 'right',
        },
      ],
      rows: [...rows, ...totals],
    },
    { kind: 'text', runs: [{ text: tr('partner.pay.pdf.invoice.terms') }] },
    { kind: 'text', runs: [{ text: tr('partner.pay.pdf.invoice.accept') }] },
  ]
  const title = tr('partner.pay.pdf.invoice.title', { number: v.invoice.number })
  return {
    title,
    language: l,
    at: new Date(`${v.issuedOn}T08:00:00Z`),
    header: { first: title, next: title },
    footer: footer(l, tr('partner.pay.pdf.invoice.footer')),
    pageLabel: (n, total) => tr('partner.pay.pdf.page', { n, total }),
    blocks,
  }
}

/** « Antoine et Corentin Mercadier » when they share a last name, else each in full. */
function namesOf(names: string[], list: (items: string[]) => string) {
  const split = names.map((n) => {
    const i = n.lastIndexOf(' ')
    return i < 0 ? { first: '', last: n } : { first: n.slice(0, i), last: n.slice(i + 1) }
  })
  const last = split[0]?.last
  if (names.length > 1 && split.every((s) => s.last === last && s.first))
    return `${list(split.map((s) => s.first))} ${last}`
  return list(names)
}

/** `Releve-retrocessions-HEL-2026-T3.pdf`, `Facture-AF-2026-T3-0042.pdf`. */
export const pdfFileName = (v: StatementView, kind: 'statement' | 'invoice', l: Locale) =>
  `${text(`partner.pay.pdf.${kind}.file` as MessageKey, l)}-${
    kind === 'statement' ? v.number : v.invoice.number
  }.pdf`
