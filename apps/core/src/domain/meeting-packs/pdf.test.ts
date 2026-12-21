import { t as text } from '@1vest/i18n'
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { renderPdf } from '../documents/pdf'
import { colours } from '../documents/pdf-colours.fixture'
import {
  firmColor,
  type PackFacts,
  packDocument,
  packFileName,
  renderPack,
  withFigures,
} from './pdf'
import type { PackView } from './service'

/**
 * The meeting pack's PDF (PAR-71, rule 3; D2 v153): the cover first, then the kept sections in
 * the adviser's order, the assistant's texts marked, the risk lines where the brand guide puts
 * them (R6 under the look-through; R1, R2 and R5 under a presented fund).
 */
const CLASS = '11111111-1111-4111-8111-111111111111'
const section = (
  over: Partial<PackView['sections'][number]> & Pick<PackView['sections'][number], 'key' | 'kind'>,
): PackView['sections'][number] => ({
  shareClassId: null,
  kept: true,
  text: null,
  textByHand: false,
  textFactsOn: null,
  factsChanged: false,
  facts: {},
  ...over,
})

const view: PackView = {
  id: '22222222-2222-4222-8222-222222222222',
  for: { kind: 'client', id: '33333333-3333-4333-8333-333333333333', name: 'Camille Vasseur' },
  purpose: 'fund_presentation',
  purposeText: null,
  language: 'fr',
  funds: [
    {
      shareClassId: CLASS,
      fundId: 'f',
      fund: '1vest Capital Europe 3',
      shortName: 'VCE 3',
      shareClass: 'A',
    },
  ],
  sections: [
    section({ key: 'file', kind: 'file', text: 'Mon texte.', textByHand: true }),
    section({ key: 'portfolio', kind: 'portfolio', text: 'Texte IA.' }),
    section({ key: 'look_through', kind: 'look_through', text: 'Estimation.' }),
    section({ key: 'next_steps', kind: 'next_steps', kept: false, text: 'Non retenue.' }),
    section({
      key: `fund_presented:${CLASS}`,
      kind: 'fund_presented',
      shareClassId: CLASS,
      facts: {
        fund: '1vest Capital Europe 3',
        fundType: 'closed_end',
        shareClass: 'A',
        isin: 'FR0000000000',
        riskIndicator: 6,
        entryFeeCapPercent: 5,
        ongoingCostsPercent: 2.35,
        lockUpYears: 10,
        horizonYears: 12,
        kid: { title: 'DIC part A' },
      },
    }),
  ],
  note: 'Mot du conseiller.',
  noteByHand: true,
  assembly: 'done',
  assembledAt: '2026-12-02T09:00:00.000Z',
  assembledBy: { id: 'u', name: 'Julien Abadie' },
  assemblyFailedAt: null,
  regenerated: false,
  meetingChangedAt: null,
  needsRegeneration: false,
  holdersChanged: false,
  version: '2026-12-02T10:00:00.000Z',
  share: { members: [], companies: [] },
  validatedAt: '2026-12-02T10:00:00.000Z',
  validatedBy: { id: 'u', name: 'Julien Abadie' },
  meetingOn: null,
  review: null,
  createdAt: '2026-12-02T08:00:00.000Z',
  createdBy: { id: 'u', name: 'Julien Abadie' },
  shared: null,
}
const facts: PackFacts = {
  view,
  firm: {
    name: 'Hélianthe Patrimoine',
    status: 'Conseiller en investissements financiers',
    number: '00 000 000',
    association: 'Association de démonstration',
    address: null,
    phone: null,
    color: '#7a1f5c',
  },
  adviser: { name: 'Julien Abadie', email: 'julien@example.test', phone: null },
  at: new Date('2026-12-02T10:00:00.000Z'),
  preparedAt: new Date('2026-12-02T10:00:00.000Z'),
}
const words = (b: { kind: string }) =>
  'text' in b
    ? String((b as { text: string }).text)
    : 'runs' in b
      ? (b as { runs: { text: string }[] }).runs.map((r) => r.text).join('')
      : 'paragraphs' in b
        ? (b as { paragraphs: { text: string }[][] }).paragraphs
            .flat()
            .map((r) => r.text)
            .join('')
        : ''

describe('the pack’s document', () => {
  // The 2026 identity (the owner, 14/12/2026): the co-branded pack stays neutral, no band on its
  // pages; only its bronze changes, on the cover and under its headings.
  it('keeps the plain look, in bronze, never the band of a document 1vest issues', async () => {
    const pages = await colours((await renderPack(packDocument(facts))).bytes)
    const all = (k: 'fills' | 'strokes', c: string) => pages.some((p) => p[k].has(c))
    expect([
      all('fills', '#111418'),
      pages[0]?.fills.has('#dcbd96'),
      all('strokes', '#dcbd96'),
    ]).toEqual([false, true, true])
  })

  it('draws the kept sections in the adviser’s order, marks the assistant’s, and puts the risk lines', () => {
    const doc = packDocument(facts)
    const blocks = doc.pages.blocks.map((b) => [b.kind, words(b)] as const)
    const headings = blocks.filter(([k]) => k === 'heading').map(([, w]) => w)
    expect(headings).toEqual([
      'Votre dossier',
      'Votre portefeuille',
      'Ce que vous détenez à travers vos fonds',
      'Fonds présenté\u00a0: VCE 3',
    ])
    const all = blocks.map(([, w]) => w)
    expect(all.includes('Non retenue.')).toBe(false)
    expect(all.includes('Mot du conseiller.')).toBe(true)
    const ai = `${text('partner.pack.ai_tag', 'fr')} ${text('partner.pack.ai', 'fr')}`
    // The mark follows the assistant's texts only, never the adviser's.
    const next = (w: string) => all[all.indexOf(w) + 1]
    expect(next('Mon texte.')).not.toBe(ai)
    expect(next('Texte IA.')).toBe(ai)
    expect(all.includes(text('partner.pack.r6', 'fr'))).toBe(true)
    for (const r of ['partner.pack.r1', 'partner.pack.r2', 'partner.pack.r5'] as const) {
      expect(all.includes(text(r, 'fr'))).toBe(true)
    }
    expect(all.some((w) => w.includes('Indicateur de risque\u00a0: 6 sur 7.'))).toBe(true)
    // The fees as published: the entry fee's cap and the ongoing costs (PAR-71's table).
    expect(all.some((w) => w.includes('Frais d’entrée\u00a0: 5\u00a0% au plus.'))).toBe(true)
    expect(all.some((w) => w.includes('Frais courants\u00a0: 2,35\u00a0% par an.'))).toBe(true)
    // A closed-end fund: its lock-up, not the evergreen's holding period.
    expect(all.some((w) => w.includes('Durée de blocage\u00a0: 10 ans.'))).toBe(true)
    expect(all.some((w) => w.includes('Durée de détention recommandée'))).toBe(false)
    expect(all.includes('Joint\u00a0: DIC part A.')).toBe(true)
    expect(doc.cover.risk).toBe(text('partner.pack.r1', 'fr'))
    // The firm's colour tints the rule above « Votre conseiller »; none stored: ink (D2 v165).
    expect(doc.cover.firmColor).toBe('#7a1f5c')
    expect(packDocument({ ...facts, firm: { ...facts.firm, color: null } }).cover.firmColor).toBe(
      null,
    )
    // Read from `organisation.branding` as PAR-61 will store it: the accent, `#rrggbb`.
    expect(firmColor({ colors: { accent: '#7A1F5C' } })).toBe('#7a1f5c')
    expect([firmColor(null), firmColor({}), firmColor({ colors: { accent: 'red' } })]).toEqual([
      null,
      null,
      null,
    ])
    expect(doc.cover.status).toEqual([
      'Conseiller en investissements financiers',
      text('partner.pack.cover.orias', 'fr').replace('{{number}}', '00 000 000'),
      'Membre de Association de démonstration',
    ])
    expect(packFileName(view)).toBe('dossier-de-rendez-vous-2026-12-02.pdf')
    // R2 right after the portfolio's figures; R10 at the foot of the cover and of every page.
    const r2 = text('partner.pack.r2', 'fr')
    expect(all[all.indexOf('Texte IA.') + 2]).toBe(r2)
    expect(doc.cover.footer.includes(text('demo.banner', 'fr'))).toBe(true)
    expect(doc.pages.footer.includes(text('demo.banner', 'fr'))).toBe(true)
  })

  it('marks the note when the assistant wrote it, and writes in the pack’s language', () => {
    const drafted = packDocument({ ...facts, view: { ...view, noteByHand: false } })
    const all = drafted.pages.blocks.map(words)
    const ai = `${text('partner.pack.ai_tag', 'fr')} ${text('partner.pack.ai', 'fr')}`
    expect(all[all.indexOf('Mot du conseiller.') + 1]).toBe(ai)
    const en = packDocument({ ...facts, view: { ...view, language: 'en' } })
    expect(en.cover.risk).toBe(text('partner.pack.r1', 'en'))
    expect(packFileName({ ...view, language: 'en' }).endsWith('2026-12-02.pdf')).toBe(true)
  })

  it('prints each section’s figures, then its text, marked as the adviser’s or the assistant’s (D2 v164, 2 and 8)', () => {
    const figured: PackView = {
      ...view,
      sections: [
        section({
          key: 'portfolio',
          kind: 'portfolio',
          text: 'Texte IA.',
          facts: {
            holders: [
              {
                holder: 'Camille Vasseur',
                positions: [
                  {
                    fund: '1vest Capital Europe 3',
                    shareClass: 'A',
                    units: 331,
                    valueEur: 52466.81,
                    nav: { valueEur: 158.51, date: '2026-11-13' },
                  },
                  {
                    fund: 'Qorval Founders Club',
                    shareClass: 'A',
                    units: 353,
                    valueEur: 36937.92,
                    nav: { valueEur: 104.64, date: '2026-06-30' },
                  },
                ],
              },
            ],
          },
        }),
        section({
          key: 'look_through',
          kind: 'look_through',
          facts: {
            funds: [
              {
                fund: '1vest Capital Europe 3',
                report: { asOf: '2026-06-30' },
                companies: [
                  { name: 'Société A', weightPercent: 12.5, estimatedExposureEur: 6500 },
                  { name: 'Société B', weightPercent: 8, estimatedExposureEur: 4200 },
                ],
              },
            ],
          },
        }),
        section({
          key: 'fund_life',
          kind: 'fund_life',
          text: 'Mon texte.',
          textByHand: true,
          facts: {
            funds: [
              {
                fund: 'VCE 3',
                navs: [{ shareClass: 'A', nav: { valueEur: 158.51, date: '2026-11-13' } }],
                // A document's date that is not a day: left out, the render goes on.
                documents: [
                  { title: 'Rapport annuel', date: '2026-06-30' },
                  { title: 'Note sans date', date: 'Wed Dec 02' },
                ],
              },
            ],
            distributions: [{ date: '2026-07-15', fund: 'QFC', amountEur: 120 }],
          },
        }),
        section({
          key: 'file',
          kind: 'file',
          facts: {
            files: [
              {
                holder: 'Camille Vasseur',
                file: { status: 'approved', dueOn: null, nextReviewAt: '2027-03-01' },
                awaiting: 'client',
              },
            ],
          },
        }),
        section({
          key: 'next_steps',
          kind: 'next_steps',
          facts: {
            subscriptions: [
              {
                holder: 'Camille Vasseur',
                fund: 'VFC 3',
                amountEur: 20000,
                statusLabel: 'À signer',
                awaiting: 'client',
              },
            ],
          },
        }),
      ],
    }
    const blocks = packDocument({ ...facts, view: figured }).pages.blocks
    expect(
      ['Rapport annuel', 'Note sans date'].map((t) => JSON.stringify(blocks).includes(t)),
    ).toEqual([true, false])
    const at = (title: string) =>
      blocks.findIndex((b) => b.kind === 'heading' && words(b) === title)
    const ai = `${text('partner.pack.ai_tag', 'fr')} ${text('partner.pack.ai', 'fr')}`
    // « Votre portefeuille »: key figures, the positions, then the text and its mark, then R2.
    const p = at('Votre portefeuille')
    expect(blocks.slice(p + 1, p + 6).map((b) => b.kind)).toEqual([
      'figures',
      'table',
      'text',
      'note',
      'note',
    ])
    const fig = blocks[p + 1] as Extract<(typeof blocks)[number], { kind: 'figures' }>
    expect(fig.items[0]?.label).toBe('Valeur de vos parts')
    expect(fig.items[0]?.value.replace(/\s/g, '')).toBe('89404,73€')
    expect(fig.items[0]?.note).toBe('2 fonds · Valeurs liquidatives du 30/06/2026 au 13/11/2026')
    const table = blocks[p + 2] as Extract<(typeof blocks)[number], { kind: 'table' }>
    expect(table.columns.map((c) => c.label)).toEqual(['Fonds', 'Parts', 'Valeur'])
    expect(table.rows.map((r) => r[0]?.text)).toEqual([
      '1vest Capital Europe 3',
      'Qorval Founders Club',
    ])
    expect(table.rows[0]?.[2]?.text.replace(/\s/g, '')).toBe('52466,81€')
    expect(words(blocks[p + 4] as (typeof blocks)[number])).toBe(ai)
    // The look-through: bars, dated, then R6; no text, so no mark.
    const l = at('Ce que vous détenez à travers vos fonds')
    expect(blocks.slice(l + 1, l + 5).map((b) => b.kind)).toEqual([
      'subheading',
      'bars',
      'note',
      'note',
    ])
    const bars = blocks[l + 2] as Extract<(typeof blocks)[number], { kind: 'bars' }>
    expect(bars.items.map((i) => [i.label, i.value])).toEqual([
      ['Société A', 6500],
      ['Société B', 4200],
    ])
    expect(words(blocks[l + 3] as (typeof blocks)[number])).toBe(
      'Rapport du 30/06/2026\u00a0; montants estimés.',
    )
    expect(words(blocks[l + 4] as (typeof blocks)[number])).toBe(text('partner.pack.r6', 'fr'))
    // « Vie de vos fonds »: a dated list, the latest first; the adviser's text marked as his.
    const v = at('Vie de vos fonds')
    const list = blocks[v + 1] as Extract<(typeof blocks)[number], { kind: 'bullets' }>
    expect(list.items.map((i) => i.slice(0, 10))).toEqual([
      '13/11/2026',
      '15/07/2026',
      '30/06/2026',
    ])
    expect(list.items[1]).toBe('15/07/2026 · QFC · Distribution\u00a0: 120\u00a0€')
    expect(words(blocks[v + 2] as (typeof blocks)[number])).toBe('Mon texte.')
    expect(words(blocks[v + 3] as (typeof blocks)[number])).toBe(text('partner.pack.by_hand', 'fr'))
    // « Votre dossier » and « Prochaines étapes »: status tables, for the client to read.
    const d = blocks[at('Votre dossier') + 1] as Extract<(typeof blocks)[number], { kind: 'table' }>
    expect(d.rows[0]?.map((c) => c.text)).toEqual([
      'Camille Vasseur',
      'Validé',
      '01/03/2027',
      'Vous',
    ])
    const n = blocks[at('Prochaines étapes') + 1] as Extract<
      (typeof blocks)[number],
      { kind: 'table' }
    >
    expect(n.rows[0]?.map((c) => c.text.replace(/\s/g, ''))).toEqual([
      'VFC3',
      'CamilleVasseur',
      '20000€',
      'Àsigner',
    ])
    // A cleared text: the figures alone, no mark, nothing said of it in the PDF.
    expect(blocks[at('Votre dossier') + 2]?.kind).toBe('heading')
  })

  it('counts the cover, the content and the attached document’s pages', async () => {
    const rendered = await renderPack(packDocument(facts))
    const pdf = await PDFDocument.load(rendered.bytes)
    expect(pdf.getPageCount()).toBe(rendered.pages)
    expect(rendered.pages >= 2).toBe(true)
    // An attached document's pages come after the content, which follows the cover.
    const kid = await PDFDocument.create()
    kid.addPage()
    kid.addPage()
    const withKid = await renderPack(packDocument(facts), [await kid.save()])
    expect(withKid.pages).toBe(rendered.pages + 2)
  })

  it('reads its cover first, then the content, then an attached document with its own structure (RGAA 13.3)', async () => {
    const kid = await renderPdf(packDocument(facts).pages)
    const pack = await PDFDocument.load((await renderPack(packDocument(facts), [kid.bytes])).bytes)
    const keys = pack
      .getPages()
      .map((p) => (p.node.get(PDFName.of('StructParents')) as PDFNumber | undefined)?.asNumber())
    const content = kid.pages
    // The content's pages keep 0…n-1, the cover takes the next key, the attached pages the keys
    // after it: none names the pack's own elements.
    expect(keys).toEqual([
      content,
      ...Array.from({ length: content }, (_, i) => i),
      ...Array.from({ length: kid.pages }, (_, i) => content + 1 + i),
    ])
    const root = pack.catalog.lookup(PDFName.of('StructTreeRoot'), PDFDict)
    const document = root.lookup(PDFName.of('K'), PDFDict)
    const nums = root
      .lookup(PDFName.of('ParentTree'), PDFDict)
      .lookup(PDFName.of('Nums'), PDFArray)
      .asArray()
    const tree = new Map<number, PDFArray>()
    for (let i = 0; i < nums.length; i += 2)
      tree.set((nums[i] as PDFNumber).asNumber(), pack.context.lookup(nums[i + 1], PDFArray))
    expect(root.lookup(PDFName.of('ParentTreeNextKey'), PDFNumber).asNumber()).toBe(2 * content + 1)
    const pages = pack.getPages()
    for (const [i, page] of pages.entries()) {
      const elements = tree.get(keys[i] as number)
      expect(elements !== undefined && elements.size() > 0, `page ${i}`).toBe(true)
      // Each element of an attached page names that page, and hangs under the pack's Document.
      for (const ref of elements?.asArray() ?? []) {
        const element = pack.context.lookup(ref, PDFDict)
        expect(element.get(PDFName.of('Pg')) === page.ref, `page ${i}`).toBe(true)
        expect(element.get(PDFName.of('P')) === root.get(PDFName.of('K')), `page ${i}`).toBe(true)
      }
    }
    // The attached document's elements come last in the reading order, after the pack's own.
    const kids = document.lookup(PDFName.of('K'), PDFArray).asArray()
    const last = pack.context.lookup(kids[kids.length - 1], PDFDict)
    expect(last.get(PDFName.of('Pg')) === pages[pages.length - 1]?.ref).toBe(true)
  })

  it('gives the page each section’s figures in the pack’s language, and none for figures it cannot draw', () => {
    const portfolio = section({
      key: 'portfolio',
      kind: 'portfolio',
      facts: {
        holders: [
          {
            holder: 'Camille Vasseur',
            positions: [
              {
                fund: '1vest Capital Europe 3',
                shareClass: 'A',
                units: 331,
                valueEur: 52466.81,
                nav: { valueEur: 158.51, date: '2026-11-13' },
              },
            ],
          },
        ],
      },
    })
    const table = (v: PackView) =>
      withFigures(v).sections[0]?.figures.find((b) => b.kind === 'table') as
        | { columns: { label: string }[] }
        | undefined
    expect(table({ ...view, language: 'en', sections: [portfolio] })?.columns[0]?.label).toBe(
      text('partner.pack.fig.col.fund', 'en'),
    )
    expect(table({ ...view, language: 'fr', sections: [portfolio] })?.columns[0]?.label).toBe(
      text('partner.pack.fig.col.fund', 'fr'),
    )
    // Facts it cannot read: the page still opens, the section with no figures; logged by kind.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const broken = { ...portfolio, facts: { holders: [{ holder: 'X', positions: [null] }] } }
    expect(withFigures({ ...view, sections: [broken] }).sections[0]?.figures).toEqual([])
    expect(logged).toHaveBeenCalledWith('meeting pack figures failed', 'portfolio', 'TypeError')
    logged.mockRestore()
  })
})
