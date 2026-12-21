import { describe, expect, it } from 'vitest'
import type { Block } from '../documents/pdf'
import { entryFeeOf, type FormFacts, formDocument, formVersion } from './form'

const facts = (over: Partial<FormFacts> = {}): FormFacts => ({
  locale: 'fr',
  reference: 'SUB-2026-0042',
  holder: 'Camille VASSEUR',
  fund: '1vest Capital Europe 3',
  shareClass: { code: 'A', isin: 'FR0014000000' },
  amount: 2_000_000,
  entryFeeBp: 200,
  holdingForm: 'pure_registered',
  at: new Date('2026-11-29T14:00:00Z'),
  declared: ['kid', 'regulation'],
  signed: [],
  ...over,
})

const textOf = (blocks: Block[]) => JSON.stringify(blocks).replace(/[  ]/g, ' ')

describe('the subscription form (INV-54)', () => {
  it('takes a new version when what it prints changes: the holder’s name, the documents declared, the language', () => {
    const sub = { id: 'x', reference: 'SUB-1', amount: 100 } as Parameters<typeof formVersion>[0]
    const v = formVersion(sub, ['regulation'], 'Camille VASSEUR', 'fr')
    expect(formVersion(sub, ['regulation'], 'Camille VASSEUR', 'fr')).toBe(v)
    expect(formVersion(sub, ['regulation'], 'Camille VASSEUR-DURAND', 'fr') === v).toBe(false)
    expect(formVersion(sub, ['kid', 'regulation'], 'Camille VASSEUR', 'fr') === v).toBe(false)
    expect(formVersion(sub, ['regulation'], 'Camille VASSEUR', 'en') === v).toBe(false)
    expect(
      formVersion({ ...sub, amount: 200 }, ['regulation'], 'Camille VASSEUR', 'fr') === v,
    ).toBe(false)
  })

  it('declares read only the documents the order reads (a class with no KID: the rules alone)', () => {
    const both = textOf(formDocument(facts()).blocks)
    const rules = textOf(formDocument(facts({ declared: ['regulation'] })).blocks)
    const none = textOf(formDocument(facts({ declared: [] })).blocks)
    expect(both.includes('avoir lu le document d’informations clés et le règlement')).toBe(true)
    expect(rules.includes('déclare avoir lu le règlement du fonds avant de signer')).toBe(true)
    expect(rules.includes('informations clés')).toBe(false)
    expect(none.includes('déclare avoir lu')).toBe(false)
  })

  it('says « Bon pour souscription » with the amount in figures and in words', () => {
    const text = textOf(formDocument(facts()).blocks)
    expect(text.includes('Bon pour souscription de parts A à hauteur de 20 000 euros.')).toBe(true)
    expect(text.includes('Soit, en lettres : vingt mille euros.')).toBe(true)
    // The fee of 2 % and the total to pay, as the order reads them.
    expect(text.includes('400,00 € (2 % du montant souscrit)')).toBe(true)
    expect(text.includes('20 400,00 €')).toBe(true)
    expect(text.includes('code ISIN FR0014000000')).toBe(true)
  })

  it('waits for its signatures, then names each one', () => {
    expect(textOf(formDocument(facts()).blocks).includes('Signature électronique par code')).toBe(
      true,
    )
    const signed = textOf(
      formDocument(
        facts({
          signed: [
            { name: 'Camille Vasseur', at: new Date('2026-11-29T14:05:00Z') },
            { name: 'Julien Abadie', at: new Date('2026-11-29T15:10:00Z') },
          ],
        }),
      ).blocks,
    )
    expect(
      signed.includes('Signé électroniquement par Camille Vasseur le 29 novembre 2026 à 15:05.'),
    ).toBe(true)
    expect(
      signed.includes('Signé électroniquement par Julien Abadie le 29 novembre 2026 à 16:10.'),
    ).toBe(true)
  })

  it('is written in English for an English reader, with British words', () => {
    const text = textOf(formDocument(facts({ locale: 'en', amount: 1_250_050 })).blocks)
    expect(text.includes('up to 12,500.50 euros')).toBe(true)
    expect(text.includes('twelve thousand five hundred euros and fifty cents')).toBe(true)
  })

  it('rounds the entry fee half up to the cent', () => {
    expect(entryFeeOf(1_000_025, 200)).toBe(20_001)
    expect(entryFeeOf(0, 200)).toBe(0)
  })
})
