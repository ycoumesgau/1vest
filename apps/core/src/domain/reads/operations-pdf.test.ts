import { describe, expect, it } from 'vitest'
import type { Block } from '../documents/pdf'
import type { OperationItem } from './operations'
import { operationsDocument, type StatementOfOperations } from './operations-pdf'

/** D1 v220 `DocOperations` (frames.md 6.113): what the statement holds, block by block. */
const item = (over: Partial<OperationItem>): OperationItem => ({
  id: 'op',
  date: '2025-11-14',
  type: 'subscription',
  fund: { id: 'f', name: '1vest Capital Europe 3' },
  positionId: 'p',
  entity: null,
  subscriptionId: null,
  requestId: null,
  status: null,
  unitsScaled: 331,
  unitDecimals: 0,
  navValue: '151.120000',
  amount: 5_152_134,
  currency: 'EUR',
  heldScaled: null,
  cumulative: null,
  dated: false,
  example: false,
  navKind: 'nav',
  ...over,
})
const distribution = item({
  id: 'd',
  date: '2026-06-30',
  type: 'distribution',
  unitsScaled: null,
  navValue: null,
  amount: 555_000,
  heldScaled: 37,
  cumulative: { asOf: '2026-06-30', perUnit: '150.000000' },
  navKind: null,
})
const open = item({
  id: 'o',
  date: '2026-11-24',
  status: 'awaiting_signature',
  unitsScaled: null,
  navValue: null,
  amount: 2_000_000,
  navKind: null,
})
const facts = (over: Partial<StatementOfOperations> = {}): StatementOfOperations => ({
  locale: 'fr',
  at: new Date('2026-11-30T17:45:00Z'),
  investor: {
    civility: 'Mme',
    firstNames: 'Camille',
    lastName: 'Vasseur',
    address: { line1: '14 rue des Tanneurs', postalCode: '69005', city: 'Lyon', country: 'FR' },
  },
  adviser: { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' },
  filters: { fund: null, type: null, year: null },
  items: [open, distribution, item({})],
  ...over,
})
const of = <K extends Block['kind']>(blocks: Block[], kind: K) =>
  blocks.filter((b): b is Extract<Block, { kind: K }> => b.kind === kind)
const plain = (s: string) => s.replace(/[  ]/g, ' ')

describe('the statement of operations', () => {
  it('names the investor, the adviser, the filters and the count', () => {
    const doc = operationsDocument(facts())
    const [pairs] = of(doc.blocks, 'pairs')
    const rows = pairs?.rows.map((r) => [r.label, plain(r.value.map((v) => v.text).join(''))])
    expect(rows).toEqual([
      ['Investisseur', 'Madame Camille VASSEUR. 14 rue des Tanneurs, 69005 Lyon, France.'],
      ['Votre conseiller', 'Julien Abadie, Hélianthe Patrimoine.'],
      [
        'Filtres appliqués',
        'Fonds : tous vos fonds. Type d’opération : tous les types. Année : toutes les années. ',
      ],
      ['Résultat', '3 opérations.'],
    ])
    expect(plain(doc.header.first)).toBe('Établi le 30/11/2026 à 18:45')
    expect(plain(doc.header.next)).toBe(
      'Relevé de vos opérations · Madame Camille VASSEUR · 30/11/2026',
    )
    // A direct client has no adviser line; a chosen filter is in bold; one operation is singular.
    const direct = operationsDocument(
      facts({
        adviser: null,
        filters: { fund: 'VCE 3', type: null, year: '2025' },
        items: [item({})],
      }),
    )
    const [p] = of(direct.blocks, 'pairs')
    expect(p?.rows.map((r) => r.label)).toEqual(['Investisseur', 'Filtres appliqués', 'Résultat'])
    expect(p?.rows[1]?.value.filter((v) => v.bold).map((v) => v.text)).toEqual(['VCE 3', '2025'])
    expect(p?.rows[2]?.value[0]?.text).toBe('1 opération.')
  })

  it('writes each line as the screen: the badge by state, the distribution per unit, a dash', () => {
    const [table] = of(operationsDocument(facts()).blocks, 'table')
    expect(table?.columns.map((c) => c.width)).toEqual([72, 186, 188, 40, 78, 102])
    const cells = table?.rows.map((r) => r.map((c) => ({ ...c, text: plain(c.text) })))
    expect(cells?.[0]?.[2]).toEqual({
      text: 'Souscription',
      badge: { text: 'À signer', tone: 'warning' },
    })
    expect(cells?.[0]?.slice(3).map((c) => c.text)).toEqual(['—', '—', '20 000,00 €'])
    expect(cells?.[1]?.[2]).toMatchObject({
      text: 'Distributions reçues',
      badge: { text: 'Reçues', tone: 'success' },
    })
    expect(plain(cells?.[1]?.[2]?.note ?? '')).toBe('cumul au rapport, 150 € par part')
    expect(cells?.[1]?.slice(3).map((c) => c.text)).toEqual(['37', '—', '+5 550,00 €'])
    expect(cells?.[2]?.map((c) => c.text)).toEqual([
      '14/11/2025',
      '1vest Capital Europe 3',
      'Souscription',
      '331',
      '151,12 €',
      '51 521,34 €',
    ])
    expect(cells?.[2]?.[2]?.badge).toEqual({ text: 'Parts émises', tone: 'success' })
    // An order the back office holds is neutral; an amount not known is to be confirmed.
    const [other] = of(
      operationsDocument(facts({ items: [item({ status: 'under_review', amount: null })] })).blocks,
      'table',
    )
    expect(other?.rows[0]?.[2]?.badge?.tone).toBe('neutral')
    expect(other?.rows[0]?.[5]).toEqual({ text: 'Montant à confirmer', muted: true })
  })

  it('writes a distribution a fund event paid as a payment of its day, not the reports’ total', () => {
    const paid = { ...distribution, id: 'e', date: '2026-12-13', dated: true }
    const [table] = of(operationsDocument(facts({ items: [paid] })).blocks, 'table')
    const cell = table?.rows[0]?.[2]
    expect(cell).toMatchObject({ text: 'Distribution', badge: { text: 'Reçue', tone: 'success' } })
    expect(plain(cell?.note ?? '')).toBe('150 € par part')
    // No « rapports au … » note under a payment: the reports' note counts cumulated days only.
    const bullets = (items: OperationItem[]) =>
      of(operationsDocument(facts({ items })).blocks, 'bullets')[0]?.items.length
    expect(bullets([paid, item({})])).toBe(bullets([item({})]))
    expect(bullets([distribution, item({})])).toBe((bullets([item({})]) ?? 0) + 1)
  })

  it('adds the notes that apply: distributions, and the example of the demonstration', () => {
    const notes = (f: StatementOfOperations) => {
      const doc = operationsDocument(f)
      return {
        bullets: of(doc.blocks, 'bullets')[0]?.items.length,
        tag: of(doc.blocks, 'tag').length,
        texts: of(doc.blocks, 'text').map((b) => plain(b.runs.map((r) => r.text).join(''))),
      }
    }
    expect(notes(facts())).toMatchObject({ bullets: 4, tag: 0 })
    expect(notes(facts({ items: [item({})] })).bullets).toBe(3)
    const seeded = notes(
      facts({ items: [item({ example: true }), item({ example: true, navKind: 'nominal' })] }),
    )
    expect(seeded.tag).toBe(1)
    expect(
      seeded.texts.includes(
        'Dans cette démonstration, les dates de souscription sont des exemples. La valeur de la part du 14/11/2025 est celle publiée.',
      ),
    ).toBe(true)
    const nominal = notes(facts({ items: [item({ example: true, navKind: 'nominal' })] }))
    expect(
      nominal.texts.includes(
        'Dans cette démonstration, les dates de souscription sont des exemples.',
      ),
    ).toBe(true)
  })

  it('is in English with the English frame’s words', () => {
    const doc = operationsDocument(facts({ locale: 'en' }))
    const [table] = of(doc.blocks, 'table')
    expect(table?.columns.map((c) => c.label)).toEqual([
      'Date',
      'Fund',
      'Transaction and status',
      'Units',
      'Unit value',
      'Amount',
    ])
    expect(table?.rows[1]?.[5]?.text).toBe('+€5,550.00')
    expect(table?.rows[0]?.[2]?.badge?.text).toBe('To sign')
    expect(doc.title).toBe('Statement of your transactions')
  })
})
