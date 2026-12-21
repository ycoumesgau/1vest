import { describe, expect, it } from 'vitest'
import { type Block, renderPdf } from '../documents/pdf'
import { type AgreementFacts, agreementDocument, agreementFileName } from './agreement-pdf'

/** D2 v174 `PAR-51-convention-1` to `-3` (signed) and `PAR-03-convention-1`, `-3` (the model). */
const firm = {
  name: 'Hélianthe Patrimoine',
  legalForm: 'SAS',
  regulatedStatus: 'Conseiller en investissements financiers (CIF)',
  regulatoryNumber: '00 000 001',
  registrationNumber: '999 000 001',
  address: '8 quai de la Démonstration, 69002 Lyon',
}
const signed = (
  over: Partial<Extract<AgreementFacts, { form: 'signed' }>> = {},
): AgreementFacts => ({
  form: 'signed',
  locale: 'fr',
  firm,
  representative: { name: 'Nadia Ferrand', title: 'présidente' },
  reference: 'CD-HEL-2026',
  version: 1,
  signedOn: '2026-01-15',
  startsOn: '2026-01-15',
  endsOn: '2029-01-14',
  status: 'in_force',
  open: [
    {
      fundName: '1vest Capital Europe 3',
      classCode: 'A',
      isin: 'FR1V63091634',
      retrocessionBp: 81,
      entryFeeCapBp: 400,
    },
    {
      fundName: '1vest Founders Club 3',
      classCode: 'A',
      isin: 'FR1V52213678',
      retrocessionBp: null,
      entryFeeCapBp: null,
    },
  ],
  closed: [
    {
      fundName: 'Qorval Founders Club',
      classCode: 'A',
      isin: 'FR1V70605384',
      retrocessionBp: 80,
      entryFeeCapBp: null,
    },
  ],
  earlier: [],
  fingerprint: '7c419e0b00000000000000000000000000000000000000000000000000000000052d8',
  ...over,
})
const model = (locale: 'fr' | 'en' = 'fr'): AgreementFacts => ({
  form: 'model',
  year: 2026,
  locale,
  firm: { ...firm, name: 'Corvelle Patrimoine', legalForm: null },
  representative: { name: 'Hugo Tervaneau', title: 'dirigeant' },
})

const of = <K extends Block['kind']>(blocks: Block[], kind: K) =>
  blocks.filter((b): b is Extract<Block, { kind: K }> => b.kind === kind)
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')
const texts = (blocks: Block[]) =>
  of(blocks, 'text').map((b) => plain(b.runs.map((r) => r.text).join('')))
const runs = (p: { text: string }[]) => plain(p.map((r) => r.text).join(''))

describe('the distribution agreement as a PDF', () => {
  it('prints the signed version: its number, its term, the parties and the annex', async () => {
    const doc = agreementDocument(signed())
    expect(plain(doc.header.first)).toBe(
      'Convention n° CD-HEL-2026 (fictif) · version 1\nSignée le 15/01/2026 · en vigueur',
    )
    expect(texts(doc.blocks)[0]).toContain('trois ans')
    const [between, and] = of(doc.blocks, 'columns')[0]?.columns ?? []
    expect(between?.paragraphs.map(runs)[0]).toBe('1vest Asset Management')
    expect(and?.paragraphs.map(runs).slice(0, 2)).toEqual([
      'Hélianthe Patrimoine',
      'SAS · conseiller en investissements financiers, ORIAS n° 00 000 001 (fictif)',
    ])
    expect(and?.paragraphs.map(runs)[3]).toContain('Nadia Ferrand, présidente')
    const [open, closed] = of(doc.blocks, 'table')
    expect(open?.columns.reduce((s, c) => s + c.width, 0)).toBe(666)
    expect(open?.rows.map((r) => r.map((c) => plain(c.text)))).toEqual([
      ['1vest Capital Europe 3, part A', 'FR1V63091634', '0,81 % (81 pb)', '4 %'],
      ['1vest Founders Club 3, part A', 'FR1V52213678', 'Aucune', expect.any(String)],
    ])
    expect(closed?.rows.map((r) => r.map((c) => plain(c.text)))).toEqual([
      ['Qorval Founders Club, part A', '0,80 % (80 pb)'],
    ])
    expect(texts(doc.blocks).at(-1)).toBe('Avenants : aucun à ce jour.')
    expect(doc.watermark).toBeUndefined()
    expect(of(doc.blocks, 'columns').some((c) => c.dashed)).toBe(false)
    expect(agreementFileName(signed())).toBe('Convention-distribution-CD-HEL-2026-v1.pdf')
    const { bytes } = await renderPdf(doc)
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
  })

  it('names an amendment and the versions before it', () => {
    const doc = agreementDocument(
      signed({
        version: 2,
        signedOn: '2027-02-15',
        startsOn: '2027-03-01',
        endsOn: null,
        earlier: [{ version: 1, signedOn: '2026-01-15' }],
      }),
    )
    expect(plain(doc.header.first).split('\n')[0]).toContain('n° 1')
    expect(texts(doc.blocks).at(-1)).toBe(
      'Versions antérieures : la convention signée le 15/01/2026.',
    )
  })

  it('prints the model: « MODÈLE » across the pages, the annex empty, signatures to give', () => {
    const doc = agreementDocument(model())
    expect(plain(doc.header.first)).toBe('Modèle 2026\nÀ lire avant de signer')
    expect(doc.watermark).toBe('MODÈLE')
    // The annex's table has its header and no row yet (`PAR-03-convention-3`).
    expect(of(doc.blocks, 'table').map((b) => b.rows.length)).toEqual([0])
    const signatures = of(doc.blocks, 'columns').at(-1)
    expect(signatures?.dashed).toBe(true)
    // No legal form: the status stands alone, capitalised.
    const and = of(doc.blocks, 'columns')[0]?.columns[1]?.paragraphs.map(runs)
    expect(and?.[1]).toBe('Conseiller en investissements financiers, ORIAS n° 00 000 001 (fictif)')
    expect(agreementFileName(model())).toBe('Convention-distribution-modele-2026.pdf')
    expect(agreementDocument(model('en')).watermark).toBe('MODEL')
  })
})

describe('the model of the agreement', () => {
  it('is drawn once per language and year, an anonymous caller asking again and again', async () => {
    const { agreementModelPdf } = await import('./firm-documents')
    const day = new Date('2026-12-05T10:00:00Z')
    const first = agreementModelPdf('fr', day)
    expect(agreementModelPdf('fr', day)).toBe(first)
    expect(agreementModelPdf('en', day)).not.toBe(first)
    expect(agreementModelPdf('fr', new Date('2027-01-05T10:00:00Z'))).not.toBe(first)
    expect((await first).fileName).toMatch(/2026/)
  }, 30_000)
})
