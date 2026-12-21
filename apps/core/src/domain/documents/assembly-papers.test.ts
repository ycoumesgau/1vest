import { describe, expect, it } from 'vitest'
import { seedRows } from '../seed'
import { type Paper, paperKey, paperOf, paperTitle, renderPaper } from './assembly-papers'
import { isSeedDocumentKey, withSeedDocuments } from './seed-documents'
import { memoryStorage } from './storage'

const FUND = 'onevest-direct-lending-viii'
const PAPERS: Paper[] = [
  { kind: 'convocation', fund: FUND, day: '2027-01-19' },
  { kind: 'minutes', fund: FUND, day: '2026-06-18' },
  { kind: 'letter', fund: FUND, opens: '2026-12-10', closes: '2026-12-31' },
  { kind: 'resolution', fund: FUND, day: '2026-12-10', rank: 2, of: 3 },
]
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1')

describe('the papers of the seed’s assemblies and consultation (INV-29)', () => {
  it('a key names its paper, and only a paper of a fund the seed files', () => {
    for (const p of PAPERS) {
      expect(paperOf(paperKey(p))).toEqual(p)
      expect(isSeedDocumentKey(paperKey(p))).toBe(true)
    }
    expect(paperOf(`generic/onevest-capital-europe-3/seed-paper/minutes-2026-06-18.pdf`)).toBeNull()
    expect(paperOf(`generic/${FUND}/seed-paper/resolution-2026-12-10-4-of-3.pdf`)).toBeNull()
    expect(paperOf(`generic/${FUND}/seed-paper/resolution-2026-12-10-1-of-4.pdf`)).toBeNull()
    expect(paperOf(`generic/${FUND}/rapport-annuel.pdf`)).toBeNull()
  })

  it('renders each kind as a PDF, in the clear, with its title', async () => {
    for (const p of PAPERS) {
      const bytes = await renderPaper(paperKey(p))
      expect(bytes).not.toBeNull()
      expect(text(bytes as Uint8Array).startsWith('%PDF')).toBe(true)
    }
    expect(await renderPaper('generic/x/seed-paper/minutes-2026-06-18.pdf')).toBeNull()
    expect(paperTitle(PAPERS[0] as Paper)).toBe(
      'Convocation à l’assemblée annuelle des porteurs du 19/01/2027',
    )
  })

  it('the store renders one at its first read, as the statements', async () => {
    const store = memoryStorage()
    const served = withSeedDocuments(store, {
      form: async () => null,
      statement: async () => null,
      eventNotice: async () => null,
      fundReport: async () => null,
      fundTerms: async () => null,
    })
    const key = paperKey(PAPERS[2] as Paper)
    const bytes = await served.read(key)
    expect(bytes && text(bytes).startsWith('%PDF')).toBe(true)
    expect(store.objects.has(key)).toBe(true)
  })

  it('every paper the seed files is one the store renders, on a simulated fund for its holders', () => {
    const PAPER_CATEGORIES = [
      'assembly_notice',
      'assembly_minutes',
      'consultation_letter',
      'resolution_text',
    ]
    const rows = seedRows()
      .flatMap(([, list]) => list)
      .filter((r) => PAPER_CATEGORIES.includes(String(r.category))) as {
      storageKey: string
      title: string
      visibility: string
      class: string
    }[]
    expect(rows.length).toBe(10)
    for (const row of rows) {
      const paper = paperOf(row.storageKey)
      expect(paper).not.toBeNull()
      expect(row.title).toBe(paperTitle(paper as Paper))
      expect(row.visibility).toBe('fund_holders')
      expect(row.class).toBe('generic')
    }
  })
})
