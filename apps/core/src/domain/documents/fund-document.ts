import { createHash } from 'node:crypto'
import { codeCatalogue, type MessageKey } from '@1vest/i18n'
import {
  type FactData,
  type FundData,
  type HoldingData,
  loadFactData,
  loadFundData,
  loadHoldingData,
} from '../seed/funds'
import type { StandIn } from './demo-kid'
import { type Block, type PageDocument, renderPdf } from './pdf'

/**
 * A fund's document as the demonstration serves it: a model `core` renders, of the nature, the
 * title and the number of pages the seed gives it (`seed/data/funds.json`). It says on every page
 * that it is a model and holds no contractual text. A page the platform cites shows what is cited
 * there: the portfolio lines of a report (`holdings.json`), its breakdown by sector
 * (`fund-facts.json`), so that « page 11 » opens on the lines themselves.
 *
 * Its bytes are pinned (`seed/data/fund-documents.json`) and rendered into the bucket the first
 * time they are read (`fundDocumentStandIn`): the repository holds no PDF.
 */
type Fund = FundData['funds'][number]
type FundDocument = Fund['documents'][number]

export type FundDocumentInput = {
  fund: Fund
  document: FundDocument
  /** The table of companies this document prints, when it is the report the seed reads it from. */
  holdings: HoldingData['funds'][number] | null
  /** The breakdown by sector it prints, likewise. */
  sectors: FactData['sectors'][number] | null
}

/** The day they were made: in the file, so that the same document always renders the same bytes. */
export const FUND_DOCUMENT_AT = new Date('2026-12-21T09:00:00.000Z')

const KINDS = ['regulation', 'kid', 'annual_report', 'periodic_report'] as const
type Kind = (typeof KINDS)[number]
const kindOf = (kind: string): Kind => KINDS.find((k) => k === kind) ?? 'periodic_report'

const day = (iso: string, locale: 'fr' | 'en') =>
  locale === 'fr'
    ? iso.split('-').reverse().join('/')
    : new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(`${iso}T00:00:00.000Z`))

const share = (bp: number, locale: 'fr' | 'en') =>
  locale === 'fr' ? `${(bp / 100).toFixed(1).replace('.', ',')} %` : `${(bp / 100).toFixed(1)}%`

export function fundDocumentPages(input: FundDocumentInput): PageDocument {
  const { fund, document } = input
  const locale = document.language ?? 'fr'
  // The code's own texts, never the CMS's: the bytes must stay the ones the seed pinned.
  const texts = codeCatalogue(locale)
  const say = (key: MessageKey, values: Record<string, string | number> = {}) =>
    texts[key].replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name] ?? ''))
  const kind = kindOf(document.kind)
  const outline = texts[`fund_doc.outline.${kind}`].split('|')
  const total = Math.max(1, document.pageCount)
  const classCode = document.shareClass
    ? (fund.shareClasses.find((c) => c.isin === document.shareClass)?.code ?? null)
    : null

  /** What the platform cites on a page: the lines and the sectors the seed ties to it. */
  const cited = (page: number): Block[] => {
    const blocks: Block[] = []
    const lines = input.holdings?.holdings.filter((h) => h.page === page) ?? []
    if (input.holdings && lines.length > 0) {
      blocks.push(
        {
          kind: 'subheading',
          text: say('fund_doc.holdings.heading', { date: day(input.holdings.asOf, locale) }),
        },
        {
          kind: 'table',
          columns: [
            { label: texts['fund_doc.holdings.company'], width: 230 },
            { label: texts['fund_doc.holdings.sector'], width: 210 },
            { label: texts['fund_doc.holdings.country'], width: 126 },
            { label: texts['fund_doc.holdings.weight'], width: 100, align: 'right' },
          ],
          rows: lines.map((h) => [
            { text: h.name, bold: true },
            { text: h.sector },
            { text: h.country },
            { text: share(h.weightBp, locale) },
          ]),
        },
        { kind: 'note', text: texts['fund_doc.holdings.note'] },
      )
    }
    if (input.sectors && input.sectors.page === page) {
      blocks.push({
        kind: 'bars',
        items: input.sectors.items.map((s) => ({
          label: s[locale],
          value: s.weightBp,
          text: share(s.weightBp, locale),
        })),
      })
    }
    return blocks
  }

  const blocks: Block[] = [
    { kind: 'mark' },
    { kind: 'title', text: document.title },
    { kind: 'tag', text: texts['fund_doc.tag'] },
    {
      kind: 'banner',
      tone: 'warning',
      title: texts['fund_doc.banner.title'],
      text: texts['fund_doc.banner.text'],
    },
    { kind: 'heading', text: texts['fund_doc.about'] },
    {
      kind: 'pairs',
      rows: [
        { label: texts['fund_doc.fund'], value: [{ text: fund.name }] },
        { label: texts['fund_doc.manager'], value: [{ text: fund.managementCompany }] },
        ...(fund.depositary
          ? [{ label: texts['fund_doc.depositary'], value: [{ text: fund.depositary }] }]
          : []),
        { label: texts['fund_doc.kind'], value: [{ text: texts[`fund_doc.kind.${kind}`] }] },
        ...(classCode ? [{ label: texts['fund_doc.class'], value: [{ text: classCode }] }] : []),
        { label: texts['fund_doc.pages'], value: [{ text: String(total) }] },
      ],
    },
    { kind: 'heading', text: texts['fund_doc.contents'] },
    { kind: 'bullets', items: outline },
    ...cited(1),
  ]
  for (let page = 2; page <= total; page += 1) {
    // The sections share the pages after the first, in order.
    const at = Math.min(outline.length - 1, Math.floor(((page - 2) * outline.length) / (total - 1)))
    const section = outline[at] ?? ''
    blocks.push(
      { kind: 'heading', text: section, breakBefore: true },
      { kind: 'text', runs: [{ text: say('fund_doc.section.text', { section }) }] },
      ...cited(page),
    )
  }
  return {
    title: `${document.title} · ${fund.name}`,
    language: locale,
    at: FUND_DOCUMENT_AT,
    header: { first: texts['fund_doc.header'], next: texts['fund_doc.header'] },
    footer: [texts['ui.footer.legal'], texts['demo.banner']],
    pageLabel: (n, of) => say('fund_doc.page', { n, total: of }),
    watermark: texts['fund_doc.watermark'],
    blocks,
  }
}

export type FundDocumentPdf = {
  bytes: Buffer
  sha256: string
  sizeBytes: number
  pageCount: number
}

export async function fundDocumentPdf(input: FundDocumentInput): Promise<FundDocumentPdf> {
  // In the clear: the portal reads its number of pages from the file's text (`pagesOf`).
  const { bytes, pages } = await renderPdf(fundDocumentPages(input), { objectStreams: false })
  const buffer = Buffer.from(bytes)
  return {
    bytes: buffer,
    sha256: createHash('sha256').update(buffer).digest('hex'),
    sizeBytes: buffer.length,
    pageCount: pages,
  }
}

/** Every fund document of the seed, with what its model prints. */
export function fundDocumentInputs(
  funds: FundData = loadFundData(),
  holdings: HoldingData = loadHoldingData(),
  facts: FactData = loadFactData(),
): FundDocumentInput[] {
  return funds.funds.flatMap((fund) =>
    fund.documents.map((document) => ({
      fund,
      document,
      holdings: holdings.funds.find((h) => h.report === document.file) ?? null,
      sectors: facts.sectors.find((s) => s.report === document.file) ?? null,
    })),
  )
}

const KEY = /^generic\/([a-z0-9-]+\/[a-z0-9-]+)-([0-9a-f]{64})\.pdf$/

let inputs: Map<string, FundDocumentInput> | null = null

/**
 * A fund document's model (`seedDocumentKey`): the bytes its key names, when the seed holds the
 * file and this code renders that digest; null otherwise.
 */
export const fundDocumentStandIn: StandIn = async (key) => {
  const m = KEY.exec(key)
  if (!m) return null
  inputs ??= new Map(fundDocumentInputs().map((i) => [i.document.file, i]))
  const input = inputs.get(`${m[1]}.pdf`)
  if (!input) return null
  const pdf = await fundDocumentPdf(input)
  return pdf.sha256 === m[2] ? pdf : null
}
