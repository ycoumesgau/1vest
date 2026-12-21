import { describe, expect, it } from 'vitest'
import { renderPdf } from '../documents/pdf'
import { dedicatedIbanOf, passesIbanCheck } from './expected'
import { DEMO_BIC, groupedIban, isRest, plainName, type RibFacts, ribDocument } from './rib'

/** SOUS-2026-00042 as D0 v107 `RibPdf-souscription` draws it. */
const facts = (over: Partial<RibFacts> = {}): RibFacts => ({
  locale: 'fr',
  holder: 'Camille Vasseur',
  fund: '1vest Capital Europe 3',
  beneficiary: 'FCPR 1vest Capital Europe 3',
  iban: dedicatedIbanOf('SOUS-2026-00042'),
  reference: 'DEMO-SOUS-2026-00042',
  orderReference: 'SOUS-2026-00042',
  amount: 2_000_000,
  rest: false,
  signedAt: new Date('2026-11-25T10:00:00Z'),
  at: new Date('2026-12-01T10:00:00Z'),
  ...over,
})

const textOf = (doc: ReturnType<typeof ribDocument>) => JSON.stringify(doc.blocks)

describe('the RIB of an order (#1264, D0 v107)', () => {
  it('says the IBAN is fictitious before the details, and never gives a real one', () => {
    const doc = ribDocument(facts())
    const banner = doc.blocks.findIndex((b) => b.kind === 'banner')
    const box = doc.blocks.findIndex((b) => b.kind === 'box')
    expect(banner).toBeGreaterThan(-1)
    expect(banner < box).toBe(true)
    expect(textOf(doc)).toContain('n’envoyez aucun virement vers ces coordonnées')
    expect(textOf(doc)).toContain(groupedIban(facts().iban))
    expect(passesIbanCheck(facts().iban)).toBe(false)
    expect(textOf(doc)).toContain(DEMO_BIC)
    expect(textOf(doc)).toContain('Banque de démonstration (fictive)')
  })

  it('gives the reference the screen gives, the amount and the day the form was signed', () => {
    const said = textOf(ribDocument(facts()))
    expect(said).toContain('DEMO-SOUS-2026-00042')
    expect(said.replace(/[  ]/g, ' ')).toContain('20 000,00 €')
    expect(said).toContain('Bulletin signé le')
    expect(said).toContain('25/11/2026')
    expect(textOf(ribDocument(facts({ rest: true })))).toContain('Reste à régler')
  })

  it('is one page, titled after the order, in the reader’s language', async () => {
    const doc = ribDocument(facts({ locale: 'en' }))
    expect(doc.title).toBe('Bank details, SOUS-2026-00042')
    expect(textOf(doc)).toContain('Demonstration document: send no transfer to these details.')
    const { pages } = await renderPdf(ribDocument(facts()))
    expect(pages).toBe(1)
  })
})

describe('the RIB’s amount and its file name', () => {
  it('asks for the rest only once another transfer of the order came', () => {
    expect(isRest([{ id: 'p1', status: 'expected' }], 'p1')).toBe(false)
    expect(
      isRest(
        [
          { id: 'p1', status: 'expected' },
          { id: 'p0', status: 'received' },
        ],
        'p1',
      ),
    ).toBe(true)
    expect(
      isRest(
        [
          { id: 'p1', status: 'expected' },
          { id: 'p0', status: 'matched' },
        ],
        'p1',
      ),
    ).toBe(true)
    expect(
      isRest(
        [
          { id: 'p1', status: 'expected' },
          { id: 'p0', status: 'cancelled' },
        ],
        'p1',
      ),
    ).toBe(false)
    // A first part, to check, is still a part that came; one sent back is not.
    expect(
      isRest(
        [
          { id: 'p1', status: 'expected' },
          { id: 'p0', status: 'mismatch' },
        ],
        'p1',
      ),
    ).toBe(true)
    expect(
      isRest(
        [
          { id: 'p1', status: 'expected' },
          { id: 'p0', status: 'rejected' },
        ],
        'p1',
      ),
    ).toBe(false)
  })
  it('keeps a header-safe file name, whatever the builders wrote', () => {
    expect(plainName('onevest-rib-souscription-SOUS-2026-0042.pdf')).toBe(
      'onevest-rib-souscription-SOUS-2026-0042.pdf',
    )
    expect(plainName('rib "x"\r\nSet-Cookie: a.pdf')).toBe('rib-x-Set-Cookie-a.pdf')
    expect(plainName('«»')).toBe('rib.pdf')
  })
})
