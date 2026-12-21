import { type Locale, t as text } from '@1vest/i18n'
import fontkit from '@pdf-lib/fontkit'
import { type Color, PDFDocument, type PDFFont, type PDFImage, type PDFPage, rgb } from 'pdf-lib'
import { FONTS } from '../documents/fonts'
import { type Block, LOGO, LOGO_BOX, type PageDocument, renderPdf } from '../documents/pdf'
import { appendTagged, tagBefore } from '../documents/tagged'
import { intlLocale } from '../suitability/statement'
import type { PackView } from './service'

/**
 * The meeting pack's PDF (PAR-71, rule 3; D2 v153 « PAR-71 · Couverture du PDF » and the pages of
 * « PAR-71 · Dossier de rendez-vous »): a cover with 1vest's logo and the firm's side by side,
 * the purpose, the date, who it is for, the adviser and the firm's regulatory status, the risk
 * line and what the document is; then the kept sections in the adviser's order, each its
 * commentary, marked when the assistant wrote it, « Fonds présenté » with its key facts, its
 * risk lines and its key information document. The firm's logo after 1vest's (PAR-61); without
 * one, its name stands in its place, as the kit's `FirmLogo` draws it.
 */

export type PackFacts = {
  view: PackView
  firm: {
    name: string
    status: string | null
    number: string | null
    association: string | null
    address: string | null
    phone: string | null
    /** The firm's accent as PAR-61 stores it, already made readable; null when none. */
    color: string | null
    /** PAR-61: the logo as an image the PDF embeds, when the firm has one. */
    logo?: { type: 'image/png' | 'image/jpeg'; bytes: Uint8Array } | null
  }
  adviser: { name: string; email: string; phone: string | null }
  /** The day the pack says: when it was read, else assembled. */
  at: Date
  /** When its figures were read: the last assembly, else `at` (page 2's head, D2 v182 14 f). */
  preparedAt: Date
}

export type PackDocument = { title: string; cover: Cover; pages: PageDocument }

export type Cover = {
  firm: string
  /** The rule above « Votre conseiller »: the firm's colour, else 1vest's ink (D2 v165). */
  firmColor: string | null
  /**
   * PAR-61: the firm's logo when it is an image the PDF embeds (PNG, JPEG); an SVG, or none,
   * gives the firm's name in its place.
   */
  firmLogo?: { type: 'image/png' | 'image/jpeg'; bytes: Uint8Array } | null
  kicker: string
  title: string
  forLine: string
  adviserLabel: string
  adviser: string[]
  statusLabel: string
  status: string[]
  risk: string
  footer: string[]
}

const PARIS = 'Europe/Paris'
const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))
const say = (key: string, l: Locale, values: Record<string, string | number> = {}) =>
  fill(text(key as Parameters<typeof text>[0], l), values)

const day = (d: Date | string, l: Locale) =>
  new Intl.DateTimeFormat(intlLocale(l), { timeZone: PARIS, dateStyle: 'short' }).format(
    typeof d === 'string' ? new Date(`${d.slice(0, 10)}T12:00:00Z`) : d,
  )
const euros = (n: number, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n)

/** A section's title, as « Contenu » and the page name it. */
export function sectionTitle(
  s: PackView['sections'][number],
  funds: PackView['funds'],
  l: Locale,
): string {
  if (s.kind !== 'fund_presented') return say(`partner.pack.section.${s.kind}`, l)
  const f = funds.find((x) => x.shareClassId === s.shareClassId)
  return say('partner.pack.section.fund_presented', l, { fund: f?.shortName ?? f?.fund ?? '' })
}

/** « Fonds présenté »: its key facts as published, each sentence only when the fund gives it. */
function fundLines(facts: Record<string, unknown>, l: Locale): string[] {
  const f = facts as {
    fund?: string
    fundType?: string
    shareClass?: string
    isin?: string | null
    nav?: { valueEur: number; date: string } | null
    minimumAmountEur?: number | null
    entryFeeCapPercent?: number | null
    ongoingCostsPercent?: number | null
    riskIndicator?: number | null
    horizonYears?: number | null
    lockUpYears?: number | null
    kid?: { title: string } | null
  }
  const parts = [
    f.isin
      ? say('partner.pack.fund.class_isin', l, { class: f.shareClass ?? '', isin: f.isin })
      : say('partner.pack.fund.class', l, { class: f.shareClass ?? '' }),
    f.nav
      ? say('partner.pack.fund.nav', l, { nav: euros(f.nav.valueEur, l), date: day(f.nav.date, l) })
      : null,
    typeof f.minimumAmountEur === 'number'
      ? say('partner.pack.fund.minimum', l, { amount: euros(f.minimumAmountEur, l) })
      : null,
    typeof f.entryFeeCapPercent === 'number'
      ? say('partner.pack.fund.entry_fee', l, {
          rate: new Intl.NumberFormat(intlLocale(l), { maximumFractionDigits: 2 }).format(
            f.entryFeeCapPercent,
          ),
        })
      : null,
    typeof f.ongoingCostsPercent === 'number'
      ? say('partner.pack.fund.ongoing_costs', l, {
          rate: new Intl.NumberFormat(intlLocale(l), { maximumFractionDigits: 2 }).format(
            f.ongoingCostsPercent,
          ),
        })
      : null,
    typeof f.riskIndicator === 'number'
      ? say('partner.pack.fund.sri', l, { sri: f.riskIndicator })
      : null,
    // An evergreen fund has no lock-up: its recommended holding period (PAR-71's table).
    f.fundType === 'evergreen'
      ? typeof f.horizonYears === 'number'
        ? say('partner.pack.fund.horizon', l, { years: f.horizonYears })
        : null
      : typeof f.lockUpYears === 'number'
        ? say('partner.pack.fund.lockup', l, { years: f.lockUpYears })
        : null,
  ].filter((p): p is string => Boolean(p))
  return [
    parts.join(' '),
    say('partner.pack.r1', l),
    say('partner.pack.r2', l),
    say('partner.pack.r5', l),
    ...(f.kid ? [say('partner.pack.fund.kid', l, { title: f.kid.title })] : []),
  ]
}

const units = (n: number, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), { maximumFractionDigits: 3 }).format(n)
const percent = (n: number, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), { style: 'percent', maximumFractionDigits: 1 }).format(
    n / 100,
  )
/** A label of the house's catalogue, else nothing: a code is never printed for the client. */
const label = (key: string, l: Locale) =>
  (text as (k: string, l: Locale) => string | undefined)(key, l) === undefined ? '' : say(key, l)

type Position = {
  fund: string
  shareClass: string
  units: number
  valueEur: number | null
  nav: { valueEur: number; date: string } | null
}

/** « Votre portefeuille »: the value and its NAV dates as key figures, then the positions. */
function portfolioFigures(facts: Record<string, unknown>, l: Locale): Block[] {
  const holders = (facts.holders as { holder: string; positions: Position[] }[] | undefined) ?? []
  const all = holders.flatMap((h) => h.positions)
  if (all.length === 0) return []
  const total = all.reduce((n, p) => n + (p.valueEur ?? 0), 0)
  const dates = all
    .map((p) => p.nav?.date)
    .filter((d): d is string => Boolean(d))
    .sort()
  const from = dates[0]
  const to = dates[dates.length - 1]
  const navs =
    from && to
      ? from === to
        ? say('partner.pack.fig.nav', l, { date: day(from, l) })
        : say('partner.pack.fig.navs', l, { from: day(from, l), to: day(to, l) })
      : null
  const funds = new Set(all.map((p) => p.fund)).size
  const several = holders.filter((h) => h.positions.length > 0).length > 1
  const row = (p: Position) => [
    { text: p.fund, ...(several ? { indent: 12 } : {}) },
    { text: units(p.units, l) },
    { text: p.valueEur === null ? '' : euros(p.valueEur, l) },
  ]
  return [
    {
      kind: 'figures',
      items: [
        {
          label: say('partner.pack.fig.value', l),
          value: euros(Math.round(total * 100) / 100, l),
          note: [say('partner.pack.fig.funds', l, { n: funds }), navs].filter(Boolean).join(' · '),
        },
      ],
    },
    {
      kind: 'table',
      columns: [
        { label: say('partner.pack.fig.col.fund', l), width: 426 },
        { label: say('partner.pack.fig.col.units', l), width: 100, align: 'right' },
        { label: say('partner.pack.fig.col.value', l), width: 140, align: 'right' },
      ],
      rows: several
        ? holders
            .filter((h) => h.positions.length > 0)
            .flatMap((h) => [
              [
                { text: h.holder, bold: true },
                { text: '' },
                {
                  text: euros(
                    Math.round(h.positions.reduce((n, p) => n + (p.valueEur ?? 0), 0) * 100) / 100,
                    l,
                  ),
                  bold: true,
                },
              ],
              ...h.positions.map(row),
            ])
        : all.map(row),
    },
  ]
}

/** « Ce que vous détenez à travers vos fonds »: each fund's largest lines as bars, dated. */
function lookThroughFigures(facts: Record<string, unknown>, l: Locale): Block[] {
  type Company = { name: string; weightPercent: number | null; estimatedExposureEur: number | null }
  const funds =
    (facts.funds as
      | { fund: string; report: { asOf: string } | null; companies: Company[] }[]
      | undefined) ?? []
  const out: Block[] = []
  for (const f of funds) {
    const lines = f.companies.filter((c) => c.weightPercent !== null || c.estimatedExposureEur)
    if (lines.length === 0) continue
    const inEuros = lines.every((c) => typeof c.estimatedExposureEur === 'number')
    out.push({ kind: 'subheading', text: f.fund, keepWithNext: true })
    out.push({
      kind: 'bars',
      items: lines.map((c) => ({
        label: c.name,
        value: inEuros ? (c.estimatedExposureEur as number) : (c.weightPercent ?? 0),
        text: inEuros
          ? euros(Math.round(c.estimatedExposureEur as number), l)
          : percent(c.weightPercent ?? 0, l),
      })),
    })
    if (f.report) {
      out.push({
        kind: 'note',
        text: say('partner.pack.fig.report', l, { date: day(f.report.asOf, l) }),
      })
    }
  }
  return out
}

/** « Vie de vos fonds »: a dated list, the latest first. */
function fundLifeFigures(facts: Record<string, unknown>, l: Locale): Block[] {
  type Life = {
    fund: string
    navs: { shareClass: string; nav: { valueEur: number; date: string } | null }[]
    documents: { title: string; date: string | null }[]
  }
  const funds = (facts.funds as Life[] | undefined) ?? []
  const distributions =
    (facts.distributions as
      | { date: string; fund: string; amountEur: number | null }[]
      | undefined) ?? []
  const items: { date: string; text: string }[] = []
  // A date that is not a day (a document's free text) is left out, never a failed render.
  const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}/.test(d)
  for (const f of funds) {
    for (const n of f.navs) {
      if (!n.nav || !isDay(n.nav.date)) continue
      const line = say('partner.pack.fig.nav_line', l, {
        class: n.shareClass,
        nav: euros(n.nav.valueEur, l),
      })
      items.push({ date: n.nav.date, text: `${day(n.nav.date, l)} · ${f.fund} · ${line}` })
    }
    for (const d of f.documents) {
      if (d.date && isDay(d.date))
        items.push({ date: d.date, text: `${day(d.date, l)} · ${f.fund} · ${d.title}` })
    }
  }
  for (const d of distributions) {
    if (!isDay(d.date)) continue
    const amount = d.amountEur === null ? '' : euros(d.amountEur, l)
    items.push({
      date: d.date,
      text: `${day(d.date, l)} · ${d.fund} · ${say('partner.pack.fig.distribution', l, { amount })}`,
    })
  }
  if (items.length === 0) return []
  items.sort((a, b) => b.date.localeCompare(a.date))
  return [{ kind: 'bullets', items: items.map((i) => i.text) }]
}

/** « Votre dossier »: a table of each subscriber's file, its next review, whom it waits on. */
function fileFigures(facts: Record<string, unknown>, l: Locale): Block[] {
  type File = {
    holder: string
    file: { status: string; dueOn: string | null; nextReviewAt: string | null } | null
    awaiting: string | null
  }
  const files = ((facts.files as File[] | undefined) ?? []).filter((f) => f.file)
  if (files.length === 0) return []
  return [
    {
      kind: 'table',
      columns: [
        { label: say('partner.pack.fig.col.holder', l), width: 216 },
        { label: say('partner.pack.fig.col.file', l), width: 190 },
        { label: say('partner.pack.fig.col.review', l), width: 120 },
        { label: say('partner.pack.fig.col.awaiting', l), width: 140 },
      ],
      rows: files.map((f) => {
        const on = f.file?.dueOn ?? f.file?.nextReviewAt ?? null
        return [
          { text: f.holder },
          {
            text: label(`partner.clients.file.${f.file?.status}`, l),
          },
          { text: on ? day(on, l) : '' },
          {
            text: f.awaiting ? label(`partner.pack.fig.awaiting.${f.awaiting}`, l) : '',
          },
        ]
      }),
    },
  ]
}

/** « Prochaines étapes »: the subscriptions still open, a status table. */
function nextStepsFigures(facts: Record<string, unknown>, l: Locale): Block[] {
  type Open = {
    holder: string | null
    fund: string | null
    amountEur: number | null
    statusLabel: string | null
    awaiting: string | null
  }
  const open = (facts.subscriptions as Open[] | undefined) ?? []
  if (open.length === 0) return []
  return [
    {
      kind: 'table',
      columns: [
        { label: say('partner.pack.fig.col.fund', l), width: 196 },
        { label: say('partner.pack.fig.col.holder', l), width: 150 },
        { label: say('partner.pack.fig.col.amount', l), width: 110, align: 'right' },
        { label: say('partner.pack.fig.col.status', l), width: 210 },
      ],
      rows: open.map((o) => [
        { text: o.fund ?? '' },
        { text: o.holder ?? '' },
        { text: typeof o.amountEur === 'number' ? euros(o.amountEur, l) : '' },
        { text: o.statusLabel ?? '' },
      ]),
    },
  ]
}

/** A section's figures, as ViewPdf draws them (D2 v164, #568 item 8). */
function figures(s: PackView['sections'][number], l: Locale): Block[] {
  switch (s.kind) {
    case 'portfolio':
      return portfolioFigures(s.facts, l)
    case 'look_through':
      return lookThroughFigures(s.facts, l)
    case 'fund_life':
      return fundLifeFigures(s.facts, l)
    case 'file':
      return fileFigures(s.facts, l)
    case 'next_steps':
      return nextStepsFigures(s.facts, l)
    case 'fund_presented':
      return fundLines(s.facts, l).map((line) => ({ kind: 'text', runs: [{ text: line }] }))
  }
}

/**
 * The pack as PAR-71's page reads it: each section with the figures its PDF prints, in the pack's
 * language (D2 v164, item 8), so that the preview draws what the PDF will, from the same blocks.
 */
export const withFigures = (v: PackView) => ({
  ...v,
  sections: v.sections.map((s) => ({ ...s, figures: drawable(s, v.language) })),
})

/**
 * A section's figures for the page, or none when they cannot be drawn: the page still opens, to
 * edit, regenerate or read the rest; the export of such a pack fails as it did before.
 */
function drawable(s: PackView['sections'][number], l: Locale): Block[] {
  try {
    return figures(s, l)
  } catch (e) {
    // The kind and the error's name only: never the facts, which hold the clients' positions.
    console.error('meeting pack figures failed', s.kind, e instanceof Error ? e.name : 'unknown')
    return []
  }
}

/** Page 2's head (D2 v164, item 2): whom the pack is for, who prepared it and when. */
function headOf(f: PackFacts, l: Locale) {
  return {
    title: say('partner.pack.head', l, { name: f.view.for.name }),
    // The day of the figures: the assembly's (D2 v182 14 f).
    by: say('partner.pack.by', l, { adviser: f.adviser.name, date: day(f.preparedAt, l) }),
  }
}

/**
 * The pack as PAR-71's page reads it (`GET meeting-packs/{id}`): its sections with their figures,
 * the cover and page 2's head as the PDF prints them, from the same facts (the adviser who read
 * it, else who created it; the day it was read, else assembled; the pack's firm and its status).
 */
export function packPage(f: PackFacts) {
  return {
    ...withFigures(f.view),
    cover: coverOf(f, f.view.language),
    head: headOf(f, f.view.language),
  }
}

/**
 * The pages after the cover: what the preview shows, page by page. Each section: its figures,
 * then its text (D2 v164, item 8), marked as the assistant's or as the adviser's (item 2); a
 * section whose text was cleared shows its figures alone.
 */
function contentBlocks(f: PackFacts, l: Locale): Block[] {
  const { view } = f
  const head = headOf(f, l)
  const blocks: Block[] = [
    { kind: 'title', text: head.title },
    { kind: 'text', runs: [{ text: head.by }] },
  ]
  const ai = `${say('partner.pack.ai_tag', l)} ${say('partner.pack.ai', l)}`
  if (view.note) {
    blocks.push({ kind: 'box', paragraphs: [[{ text: view.note }]] })
    // A draft of the assistant the adviser kept as it was is marked as every other one.
    if (!view.noteByHand) blocks.push({ kind: 'note', text: ai })
  }
  for (const s of view.sections) {
    if (!s.kept) continue
    blocks.push({ kind: 'heading', text: sectionTitle(s, view.funds, l) })
    blocks.push(...figures(s, l))
    if (s.text) {
      blocks.push({ kind: 'text', runs: [{ text: s.text }] })
      blocks.push({ kind: 'note', text: s.textByHand ? say('partner.pack.by_hand', l) : ai })
    }
    // R2 next to past values and gains (brand guide), R6 under the companies named.
    if (s.kind === 'portfolio' || s.kind === 'fund_life') {
      blocks.push({ kind: 'note', text: say('partner.pack.r2', l) })
    }
    if (s.kind === 'look_through') blocks.push({ kind: 'note', text: say('partner.pack.r6', l) })
  }
  return blocks
}

const purposeOf = (v: PackView, l: Locale) =>
  v.purpose === 'other' && v.purposeText
    ? v.purposeText
    : say(`partner.pack.purpose.${v.purpose}`, l)

/**
 * The firm's accent, as the kit names it (`firmAccent`), from `organisation.branding`: PAR-61
 * stores it already made readable. Null when it stores none or not a `#rrggbb`.
 */
export function firmColor(branding: { colors?: Record<string, string> } | null | undefined) {
  const accent = branding?.colors?.accent
  return typeof accent === 'string' && /^#[0-9a-f]{6}$/i.test(accent) ? accent.toLowerCase() : null
}

/** The cover (D2 v153 « PAR-71 · Couverture du PDF »), in the pack's language. */
function coverOf(f: PackFacts, l: Locale): Cover {
  return {
    firm: f.firm.name,
    firmColor: f.firm.color,
    firmLogo: f.firm.logo ?? null,
    // « Date du rendez-vous », else the day the pack says (D2 v182 14 f).
    kicker: `${purposeOf(f.view, l)} · ${day(f.view.meetingOn ?? f.at, l)}`,
    title: say('partner.pack.title', l),
    forLine: say('partner.pack.cover.for', l, { name: f.view.for.name }),
    adviserLabel: say('partner.pack.cover.adviser', l),
    adviser: [
      f.adviser.name,
      say('partner.pack.cover.role', l, { firm: f.firm.name }),
      f.adviser.email,
      ...(f.adviser.phone ? [f.adviser.phone] : []),
      ...(f.firm.address ? [f.firm.address] : []),
    ],
    statusLabel: say('partner.pack.cover.status', l),
    status: [
      ...(f.firm.status ? [f.firm.status] : []),
      ...(f.firm.number ? [say('partner.pack.cover.orias', l, { number: f.firm.number })] : []),
      ...(f.firm.association
        ? [say('partner.pack.cover.member', l, { association: f.firm.association })]
        : []),
    ],
    risk: say('partner.pack.r1', l),
    footer: [say('partner.pack.foot', l), say('demo.banner', l)],
  }
}

/** The pack's document: its cover, then its pages, in the pack's language. */
export function packDocument(f: PackFacts): PackDocument {
  const l = f.view.language
  const title = say('partner.pack.doc_title', l, { date: day(f.at, l) })
  const cover = coverOf(f, l)
  return {
    title,
    cover,
    pages: {
      title,
      language: l,
      at: f.at,
      header: { first: f.firm.name, next: f.firm.name },
      // Co-branded with the firm: the plain look, its bronze only (the owner, 14/12/2026).
      look: 'neutral',
      // R10 on every page, as every PDF of the demo.
      footer: [say('partner.pack.foot', l), say('demo.banner', l)],
      // The cover is page 1.
      pageLabel: (n, total) => say('ui.builder.page', l, { n: n + 1, total: total + 1 }),
      blocks: contentBlocks(f, l),
    },
  }
}

export const packFileName = (v: PackView) =>
  say('partner.pack.file', v.language, {
    date: (v.validatedAt ?? v.assembledAt ?? v.createdAt).slice(0, 10),
  })

// ---------- The cover (D2 v153 « PAR-71 · Couverture du PDF », 794 × 1123 px) ----------

const PX = 0.75
const A4 = { width: 595.28, height: 841.89 }
const PAD = { top: 64 * PX, side: 64 * PX, bottom: 48 * PX }
const WIDTH = A4.width - 2 * PAD.side
const hex = (h: string): Color =>
  rgb(
    Number.parseInt(h.slice(1, 3), 16) / 255,
    Number.parseInt(h.slice(3, 5), 16) / 255,
    Number.parseInt(h.slice(5, 7), 16) / 255,
  )
const NAVY = hex('#23282f')
const SLATE = hex('#565a60')
const ACCENT = hex('#dcbd96')
const GREY = hex('#cbc7c0')
const RULE = hex('#85888d')

type Fonts = { text: PDFFont; bold: PDFFont; display: PDFFont }
type Style = { font: keyof Fonts; size: number; line: number; color: Color }

const FOOT: Omit<Style, 'color'> = { font: 'text', size: 13 * PX, line: 18 * PX }

function lines(s: string, width: number, font: PDFFont, size: number): string[] {
  const out: string[] = []
  for (const para of s.split('\n')) {
    let line = ''
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word
      if (line && font.widthOfTextAtSize(next, size) > width) {
        out.push(line)
        line = word
      } else line = next
    }
    out.push(line)
  }
  return out
}

/** Writes wrapped text from `top` (px of the page from its top, in points); the next top. */
function write(
  page: PDFPage,
  fonts: Fonts,
  s: string,
  left: number,
  top: number,
  width: number,
  style: Style,
  align: 'left' | 'right' = 'left',
): number {
  const font = fonts[style.font]
  let y = top
  for (const line of lines(s, width, font, style.size)) {
    const w = font.widthOfTextAtSize(line, style.size)
    page.drawText(line, {
      x: align === 'right' ? left + width - w : left,
      // The baseline of a line of `line` height, its glyphs centred in it.
      y: A4.height - y - (style.line + style.size * 0.7) / 2,
      size: style.size,
      font,
      color: style.color,
    })
    y += style.line
  }
  return y
}

function drawCover(
  page: PDFPage,
  fonts: Fonts,
  c: Cover,
  label: string,
  firmLogo: PDFImage | null = null,
) {
  // Both brands, side by side, a rule between (28 px high).
  const logoH = 28 * PX
  const scale = logoH / LOGO_BOX.height
  for (const p of LOGO) {
    page.drawSvgPath(p.d, {
      x: PAD.side,
      y: A4.height - PAD.top,
      scale,
      color: hex(p.fill),
      borderWidth: 0,
    })
  }
  const ruleX = PAD.side + LOGO_BOX.width * scale + 20 * PX
  page.drawRectangle({
    x: ruleX,
    y: A4.height - PAD.top - logoH / 2 - 16 * PX,
    width: PX,
    height: 32 * PX,
    color: RULE,
  })
  if (firmLogo) {
    // PAR-61: after 1vest's, at the same height or smaller, never recoloured.
    const fit = firmLogo.scaleToFit(WIDTH / 2, logoH)
    page.drawImage(firmLogo, {
      x: ruleX + 20 * PX,
      y: A4.height - PAD.top - logoH / 2 - fit.height / 2,
      width: fit.width,
      height: fit.height,
    })
  } else {
    // No logo stored: the firm's name in its place, ink, 600, 20 px (D2 v165, item 12).
    write(page, fonts, c.firm, ruleX + 20 * PX, PAD.top, WIDTH / 2, {
      font: 'display',
      size: 20 * PX,
      line: 28 * PX,
      color: NAVY,
    })
  }
  // 200 px under the brands: the bronze mark, the purpose and date, the title, who it is for.
  let y = PAD.top + logoH + 200 * PX
  page.drawRectangle({
    x: PAD.side,
    y: A4.height - y - 4 * PX,
    width: 64 * PX,
    height: 4 * PX,
    color: ACCENT,
  })
  y += 4 * PX + 16 * PX
  y = write(page, fonts, c.kicker, PAD.side, y, WIDTH, { ...FOOT, color: SLATE }) + 16 * PX
  y =
    write(page, fonts, c.title, PAD.side, y, WIDTH, {
      font: 'display',
      size: 28 * PX,
      line: 34 * PX,
      color: NAVY,
    }) +
    16 * PX
  write(page, fonts, c.forLine, PAD.side, y, WIDTH, {
    font: 'display',
    size: 20 * PX,
    line: 25 * PX,
    color: NAVY,
  })

  // From the bottom up: the footer, then the adviser's box above it.
  const footLines = [c.risk, ...c.footer].map((s) => lines(s, WIDTH, fonts.text, FOOT.size).length)
  const footHeight =
    16 * PX +
    footLines.reduce((n, k) => n + k * FOOT.line, 0) +
    footLines.length * 8 * PX +
    FOOT.line
  const footTop = A4.height - PAD.bottom - footHeight
  page.drawLine({
    start: { x: PAD.side, y: A4.height - footTop },
    end: { x: PAD.side + WIDTH, y: A4.height - footTop },
    thickness: PX,
    color: GREY,
  })
  let f = footTop + 16 * PX
  f = write(page, fonts, c.risk, PAD.side, f, WIDTH, { ...FOOT, color: NAVY }) + 8 * PX
  for (const s of c.footer)
    f = write(page, fonts, s, PAD.side, f, WIDTH, { ...FOOT, color: SLATE }) + 8 * PX
  write(page, fonts, label, PAD.side, f, WIDTH, { ...FOOT, color: SLATE }, 'right')

  const col = (WIDTH - 24 * PX) / 2
  const rows = (items: string[]) =>
    FOOT.line + 4 * PX + 24 * PX + items.length * (FOOT.line + 4 * PX)
  const boxHeight = 24 * PX * 2 + Math.max(rows(c.adviser), rows(c.status))
  const boxTop = footTop - boxHeight
  // The one element the firm's colour tints, a 6 px rule above « Votre conseiller » (D2 v165,
  // item 12, as PAR-61's card band); 1vest's ink when the firm stores none.
  page.drawRectangle({
    x: PAD.side,
    y: A4.height - boxTop,
    width: WIDTH,
    height: 6 * PX,
    color: c.firmColor ? hex(c.firmColor) : NAVY,
  })
  const column = (left: number, label: string, items: string[], strongFirst: boolean) => {
    let y = boxTop + 24 * PX
    y = write(page, fonts, label, left, y, col, { ...FOOT, color: SLATE }) + 4 * PX
    items.forEach((s, i) => {
      const style: Style =
        strongFirst && i === 0
          ? { font: 'bold', size: 16 * PX, line: 24 * PX, color: NAVY }
          : { ...FOOT, color: NAVY }
      y = write(page, fonts, s, left, y, col, style) + 4 * PX
    })
  }
  column(PAD.side, c.adviserLabel, c.adviser, true)
  column(PAD.side + col + 24 * PX, c.statusLabel, c.status, false)
}

/**
 * The PDF: the cover, then the pages `renderPdf` lays out, numbered from 2; then each attached
 * key information document, whole, as published (« Joint : … »).
 */
export async function renderPack(
  doc: PackDocument,
  attached: Uint8Array[] = [],
): Promise<{ bytes: Uint8Array; pages: number }> {
  const content = await renderPdf(doc.pages)
  const pdf = await PDFDocument.load(content.bytes, { updateMetadata: false })
  pdf.registerFontkit(fontkit)
  const load = (b64: string) => pdf.embedFont(Buffer.from(b64, 'base64'), { subset: true })
  const fonts: Fonts = {
    text: await load(FONTS.text),
    bold: await load(FONTS.textBold),
    display: await load(FONTS.display),
  }
  const total = content.pages + 1
  const cover = pdf.insertPage(0, [A4.width, A4.height])
  // The cover is read first (RGAA 13.3); an attached document's pages come last, its structure
  // with them (`appendTagged`).
  const tags = tagBefore(pdf)
  tags?.page(cover)
  const logo = doc.cover.firmLogo
  const image = !logo
    ? null
    : await (logo.type === 'image/png' ? pdf.embedPng(logo.bytes) : pdf.embedJpg(logo.bytes)).catch(
        () => null,
      )
  drawCover(
    cover,
    fonts,
    doc.cover,
    say('ui.builder.page', doc.pages.language, { n: 1, total }),
    image,
  )
  tags?.finish()
  for (const bytes of attached) {
    appendTagged(pdf, await PDFDocument.load(bytes, { ignoreEncryption: true }))
  }
  return { bytes: await pdf.save({ useObjectStreams: true }), pages: pdf.getPageCount() }
}
