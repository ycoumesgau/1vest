import { describe, expect, it } from 'vitest'
import { type Block, type PageDocument, renderPdf } from './pdf'
import { colours } from './pdf-colours.fixture'

/** The pages of a generated document: a block is never split from what it is kept with. */
const doc = (blocks: Block[]): PageDocument => ({
  title: 'Test',
  language: 'fr',
  at: new Date('2026-11-26T09:00:00Z'),
  header: { first: 'Première page', next: 'Page suivante' },
  footer: ['Mention légale.', 'Démonstration.'],
  pageLabel: (n, total) => `Page ${n} sur ${total}`,
  blocks,
})
const para = (n: number): Block => ({
  kind: 'text',
  runs: [{ text: Array.from({ length: n * 12 }, () => 'mot').join(' ') }],
})
const line: Block = { kind: 'text', runs: [{ text: 'Une ligne.' }] }
/** One-line paragraphs that leave room for two more on the first page, and no more. */
async function filler() {
  const { placement } = await renderPdf(doc(Array.from({ length: 80 }, () => line)))
  const fit = placement.filter((p) => p === 1).length
  return Array.from({ length: fit - 2 }, () => line)
}

describe('a generated document', () => {
  // The 2026 identity (the owner, 14/12/2026): a document 1vest issues carries the ink band on
  // its first page only; a paper it did not issue, or a bank's, keeps its look.
  it('draws the 2026 band on the first page of a document 1vest issues, and there only', async () => {
    const long = doc([
      { kind: 'heading', text: 'Titre' },
      ...Array.from({ length: 80 }, () => line),
    ])
    const [house, other] = await Promise.all([renderPdf(long), renderPdf({ ...long, logo: false })])
    const [first, next] = (await colours(house.bytes)).map((p) => p.fills)
    const plain = (await colours(other.bytes))[0]
    expect([first?.has('#111418'), next?.has('#111418'), plain?.fills.has('#111418')]).toEqual([
      true,
      false,
      false,
    ])
    // The bronze everywhere: the band's field, and the rule under a plain paper's heading.
    expect([first?.has('#dcbd96'), plain?.strokes.has('#dcbd96')]).toEqual([true, true])
    // A bank's document keeps its look: its own colour, no band, no ink table head.
    const bank = await renderPdf({
      ...long,
      blocks: [
        ...long.blocks,
        { kind: 'table', columns: [{ label: 'A', width: 300 }], rows: [[{ text: 'a' }]] },
      ],
      issuer: { mark: 'TC', name: 'Banque', line: 'Service', color: '#7a1f3d' },
    })
    expect((await colours(bank.bytes)).some((p) => p.fills.has('#111418'))).toBe(false)
    // The band takes room on the first page only: the next ones hold as many lines as before.
    const perPage = (placement: number[], n: number) => placement.filter((p) => p === n).length
    expect(perPage(house.placement, 1) < perPage(other.placement, 1)).toBe(true)
    expect(perPage(house.placement, 2)).toBe(perPage(other.placement, 2))
  })

  it('draws the house logo unless told not to, for a paper 1vest did not issue', async () => {
    const page = doc([line])
    const [house, other] = await Promise.all([renderPdf(page), renderPdf({ ...page, logo: false })])
    // The logo's paths are most of a one-line page's drawing.
    expect(house.bytes.length - other.bytes.length > 1000).toBe(true)
  })

  it('keeps a heading on the page of the block that follows it', async () => {
    const room = await filler()
    // The heading alone would fit; with its paragraph it does not, so both go on.
    const alone = await renderPdf(doc([...room, { ...line, kind: 'text' }, line]))
    expect(alone.placement.slice(-2)).toEqual([1, 1])
    const { placement } = await renderPdf(
      doc([...room, { kind: 'heading', text: 'Titre' }, para(6)]),
    )
    expect(placement.slice(-2)).toEqual([2, 2])
  })

  it('keeps a block marked so with the next, and starts a page where asked', async () => {
    const kept = await renderPdf(
      doc([...(await filler()), { ...line, keepWithNext: true }, para(6)]),
    )
    expect(kept.placement.slice(-2)).toEqual([2, 2])
    const broken = await renderPdf(doc([para(1), { ...para(1), breakBefore: true }]))
    expect([broken.pages, broken.placement]).toEqual([2, [1, 2]])
  })

  it('splits a table between rows and repeats its header row on each page it runs onto', async () => {
    const columns = [
      { label: 'Date', width: 72 },
      { label: 'Opération et état', width: 492 },
      { label: 'Montant', width: 102, align: 'right' as const },
    ]
    const row = (n: number) => [
      { text: `0${n % 9}/11/2026` },
      { text: 'Souscription', badge: { text: 'Parts émises', tone: 'success' as const } },
      { text: '1 000,00 €' },
    ]
    const table: Block = {
      kind: 'table',
      columns,
      rows: Array.from({ length: 40 }, (_, i) => row(i)),
    }
    const long = await renderPdf(doc([{ kind: 'heading', text: 'Opérations' }, table, line]))
    const [at] = long.tables
    // Every row once, in order, on the pages the header is drawn on, each page holding rows.
    expect(at?.rows.length).toBe(40)
    expect(at?.rows).toEqual([...(at?.rows ?? [])].sort((a, b) => a - b))
    expect(at?.headers).toEqual([...new Set(at?.rows)])
    expect((at?.headers.length ?? 0) >= 2).toBe(true)
    expect(long.pages).toBe(at?.rows.at(-1))
    // A heading goes on with the table's header and first row, not the whole table.
    const room = await filler()
    const kept = await renderPdf(
      doc([...room, { kind: 'heading', text: 'Opérations' }, { ...table, rows: [row(1)] }]),
    )
    expect(kept.placement.slice(-2)).toEqual([2, 2])
    const short = await renderPdf(doc([{ kind: 'heading', text: 'Opérations' }, table]))
    expect(short.placement).toEqual([1, 1])
  })

  it('wraps a badge longer than its column inside it, the row growing', async () => {
    const columns = [
      { label: 'Opération et état', width: 188 },
      { label: 'Montant', width: 102, align: 'right' as const },
    ]
    const rows = (label: string) =>
      Array.from({ length: 40 }, () => [
        { text: 'Souscription', badge: { text: label, tone: 'neutral' as const } },
        { text: '1 000,00 €' },
      ])
    const pages = async (label: string) =>
      (await renderPdf(doc([{ kind: 'table', columns, rows: rows(label) }]))).pages
    const long = 'Fonds reçus, parts émises à la prochaine date de prise en compte'
    expect((await pages(long)) > (await pages('À signer'))).toBe(true)
  })

  it('draws a pair’s tag after its value', async () => {
    const pairs = (value: string, tag?: string): Block => ({
      kind: 'pairs',
      rows: Array.from({ length: 30 }, () => ({
        label: 'Valeur de la part',
        value: [{ text: value }],
        ...(tag ? { tag } : {}),
      })),
    })
    const render = (block: Block) => renderPdf(doc([block]))
    const [plain, tagged] = await Promise.all([
      render(pairs('160,12 € au 31/12/2026')),
      render(pairs('160,12 € au 31/12/2026', 'Exemple de démonstration')),
    ])
    // Drawn: its frame and its words, on the same line as a short value.
    expect(tagged.bytes.length - plain.bytes.length > 1000).toBe(true)
    expect(tagged.pages).toBe(plain.pages)
  })

  it('draws an issuer’s header in place of the logo, taller, over its rule', async () => {
    const issuer = {
      mark: 'T',
      name: 'Ternaclair Banque',
      line: 'Ternaclair Titres · Dépositaire et teneur de registre',
      color: '#45494f',
      tag: 'Exemple de démonstration',
    }
    // Marks of 3 px and their gap, 12 px a step: fine enough to see a header 19 px taller.
    const lines: Block[] = Array.from({ length: 300 }, () => ({ kind: 'mark' }))
    const fits = async (page: PageDocument) =>
      (await renderPdf(page)).placement.filter((p) => p === 1).length
    const [house, bank] = await Promise.all([fits(doc(lines)), fits({ ...doc(lines), issuer })])
    // Its monogram of 34 px and its tag over the date push the content down.
    expect(bank < house).toBe(true)
    // Never the house's logo beside it, whatever `logo` says.
    const [withLogo, without] = await Promise.all([
      renderPdf({ ...doc([line]), issuer }),
      renderPdf({ ...doc([line]), issuer, logo: false }),
    ])
    expect(withLogo.bytes.length).toBe(without.bytes.length)
  })

  it('draws a table cell’s tag after its text, in a column aligned right', async () => {
    const table = (tag?: string): Block => ({
      kind: 'table',
      columns: [
        { label: 'Quantité', width: 190 },
        { label: 'Parts', width: 90, align: 'right' },
        { label: 'Valeur liquidative', width: 256, align: 'right' },
        { label: 'Montant réglé', width: 130, align: 'right' },
      ],
      rows: Array.from({ length: 60 }, () => [
        { text: 'Parts rachetées' },
        { text: '50' },
        { text: '160,12 €', ...(tag ? { tag } : {}) },
        { text: '8 006,00 €', bold: true },
      ]),
    })
    const [plain, tagged] = await Promise.all([
      renderPdf(doc([table()])),
      renderPdf(doc([table('Exemple de démonstration')])),
    ])
    expect(tagged.bytes.length - plain.bytes.length > 1000).toBe(true)
    // On the value’s line: no row grows, so the rows of two pages break at the same row.
    expect(tagged.tables).toEqual(plain.tables)
  })
})
