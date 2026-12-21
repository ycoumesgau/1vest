// INV-48's cards from the file as `core` reads it (D1 v208 `RecapDossierSaisi`): the values in
// words, their origin, the PEP block read with the tax residence, and each card's state.

import { describe, expect, it, vi } from 'vitest'
import type { Block } from './core'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { recapCards } = await import('./recap')
const { texts } = await import('./text')

const x = texts('fr')
const AT = '2026-11-30T09:00:00Z'

const block = (kind: string, data: Record<string, unknown>, more: Partial<Block> = {}) => ({
  id: `b-${kind}`,
  kind,
  version: 1,
  data,
  validUntil: null,
  status: 'submitted',
  source: 'holder',
  enteredBy: null,
  confirmedByHolderAt: null,
  validatedAt: null,
  createdAt: AT,
  ...more,
})

const IDENTITY = block('identity', {
  civility: 'Mme',
  firstNames: 'Inès Marie',
  lastName: 'Kervella',
  birthDate: '1984-03-12',
  birthCountry: 'FR',
  birthPlace: 'Quimper',
  birthDepartment: '29',
  nationalities: ['FR'],
  idDocument: { type: 'identity_card', number: 'X4RTBPFW4', expiresOn: '2031-06-02' },
})
const CONTACT = block('contact', {
  address: { line1: '12 rue de Siam', postalCode: '29200', city: 'Brest', country: 'FR' },
  proof: { documentId: 'doc-proof' },
  phone: '+33 6 12 34 56 78',
  email: 'ines@example.org',
})
const TAX = block('tax_residence', {
  residences: [{ country: 'FR', tin: '1 84 03 29 232 001' }],
  usPerson: false,
  sameAddress: true,
})
const PEP = block('pep_status', { isPep: false, closeToPep: false })
const BANK = block('bank_details', {
  iban: 'FR7630001007941234567890185',
  bic: 'BDFEFRPPXXX',
  accountHolder: 'Inès Kervella',
  documentId: 'doc-rib',
})
const SITUATION = block('wealth_and_source_of_funds', {
  professionalStatus: 'employee',
  profession: 'Ingénieure',
  incomeBand: 'from_50k_to_100k',
  netWealthBand: 'from_300k_to_800k',
  financialAssetsBand: 'from_100k_to_300k',
  sourceOfFunds: ['savings', 'inheritance_or_gift'],
})
const DOCS = [
  { id: 'doc-proof', title: 'Facture électricité.pdf' },
  { id: 'doc-rib', title: 'RIB.pdf', uploadedBySide: 'partner' },
]
const ALL = [IDENTITY, CONTACT, SITUATION, TAX, PEP, BANK]

const card = (cards: ReturnType<typeof recapCards>, id: string) => {
  const found = cards.find((c) => c.id === id)
  if (!found) throw new Error(`no card ${id}`)
  return found
}
const value = (cards: ReturnType<typeof recapCards>, id: string, label: string) =>
  card(cards, id).items.find((i) => i.label === label)

describe('recapCards', () => {
  it('lays the five cards in the order of the rail, the PEP block with the tax residence', () => {
    const cards = recapCards(ALL, [], DOCS, x)
    expect(cards.map((c) => c.id)).toEqual([
      'c-identity',
      'c-contact',
      'c-situation',
      'c-tax',
      'c-bank',
    ])
    expect(card(cards, 'c-tax').blockIds).toEqual(['b-tax_residence', 'b-pep_status'])
    expect(card(cards, 'c-tax').step).toBe('residence-fiscale')
  })

  it('says each value in words, as D1 writes them', () => {
    const cards = recapCards(ALL, [], DOCS, x)
    expect(value(cards, 'c-identity', 'Nom et prénoms')?.value).toBe('Madame Inès Marie KERVELLA')
    expect(value(cards, 'c-identity', 'Naissance')?.value).toBe('12/03/1984, à Quimper (29)')
    expect(value(cards, 'c-identity', 'Nationalité')?.value).toBe('Française')
    expect(value(cards, 'c-identity', 'Pièce')?.value).toBe(
      'Carte nationale d’identité n° X4RTBPFW4, valable jusqu’au 02/06/2031',
    )
    expect(value(cards, 'c-contact', 'Adresse de résidence')?.value).toBe(
      '12 rue de Siam, 29200 Brest, France',
    )
    expect(value(cards, 'c-contact', 'Adresse fiscale')?.value).toBe('La même')
    expect(value(cards, 'c-tax', 'Pays de résidence fiscale')?.value).toBe('France')
    expect(value(cards, 'c-tax', 'Citoyen ou résident fiscal des États-Unis')?.value).toBe('Non')
    expect(value(cards, 'c-tax', 'Fonction publique importante')?.value).toBe(
      'Non, ni pour vous ni pour un proche',
    )
    expect(value(cards, 'c-situation', 'Situation')?.value).toBe('Salariée, ingénieure')
    expect(value(cards, 'c-situation', 'Origine du patrimoine')?.value).toBe(
      'Épargne, héritage ou donation',
    )
    expect(value(cards, 'c-bank', 'IBAN (fictif)')?.value).toBe('FR76 3000 1007 9412 3456 7890 185')
  })

  it('marks what was typed, a piece by its name, and the e-mail with no origin', () => {
    const cards = recapCards(ALL, [], DOCS, x)
    expect(value(cards, 'c-identity', 'Nom et prénoms')?.from?.text).toBe(x.say('inv.from.you'))
    const proof = value(cards, 'c-contact', 'Justificatif de domicile')
    expect(proof?.value).toBe('Facture électricité.pdf')
    expect(proof?.from?.text).toBe(x.say('inv.from.uploaded'))
    expect(value(cards, 'c-bank', 'RIB')?.from?.text).toBe(x.say('inv.from.uploaded.adviser'))
    expect(value(cards, 'c-contact', 'E-mail')?.from).toBeUndefined()
  })

  it('leaves out a piece the file does not name, rather than a blank line', () => {
    const cards = recapCards(ALL, [], [], x)
    expect(value(cards, 'c-contact', 'Justificatif de domicile') === undefined).toBe(true)
  })

  it('shows a code with no words as it is, rather than failing the page', () => {
    const odd = { ...SITUATION, data: { ...SITUATION.data, sourceOfFunds: ['savings', 'lottery'] } }
    const cards = recapCards([IDENTITY, CONTACT, odd, TAX, PEP, BANK], [], DOCS, x)
    expect(value(cards, 'c-situation', 'Origine du patrimoine')?.value).toBe('Épargne, lottery')
  })

  it('reads a card to confirm, done once every block is confirmed, to complete when lacking', () => {
    const confirmed = { confirmedByHolderAt: '2026-11-25T10:00:00Z' }
    const blocks = [
      block('identity', IDENTITY.data, confirmed),
      CONTACT,
      { ...SITUATION, missing: ['incomeBand'] },
      block('tax_residence', TAX.data, confirmed),
      PEP,
    ]
    const cards = recapCards(blocks, ['bank_details'], DOCS, x)
    expect(card(cards, 'c-identity').state).toBe('done')
    expect(card(cards, 'c-identity').confirmedOn).toBe('25/11/2026')
    expect(card(cards, 'c-contact').state).toBe('confirm')
    expect(card(cards, 'c-situation').state).toBe('complete')
    // The PEP block is not confirmed: the tax card is not done.
    expect(card(cards, 'c-tax').state).toBe('confirm')
    expect(card(cards, 'c-bank').state).toBe('complete')
    expect(card(cards, 'c-bank').items).toEqual([])
  })

  it('reads a card whose block is not written yet as to complete, the PEP block too', () => {
    const cards = recapCards([IDENTITY, CONTACT, SITUATION, TAX], [], DOCS, x)
    expect(card(cards, 'c-bank').state).toBe('complete')
    expect(card(cards, 'c-tax').state).toBe('complete')
    expect(card(cards, 'c-identity').state).toBe('confirm')
  })

  it('reads a blocking point as a card to complete', () => {
    const cards = recapCards(
      [...ALL.slice(0, 5), { ...BANK, points: [{ level: 'blocking' }] }],
      [],
      DOCS,
      x,
    )
    expect(card(cards, 'c-bank').state).toBe('complete')
  })

  it('never offers « Confirmer » on a card with nothing to read', () => {
    const cards = recapCards([block('identity', {}), ...ALL.slice(1)], [], DOCS, x)
    expect(card(cards, 'c-identity').items).toEqual([])
    expect(card(cards, 'c-identity').state).toBe('complete')
    expect(card(cards, 'c-contact').state).toBe('confirm')
  })
})
