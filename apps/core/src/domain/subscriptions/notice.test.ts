import { describe, expect, it } from 'vitest'
import type { Block, TableCell } from '../documents/pdf'
import { renderPdf } from '../documents/pdf'
import { toMicro, unitsFor } from '../payments/centralisation'
import {
  type SubscriptionNoticeFacts,
  subscriptionNoticeDocument,
  subscriptionNoticeTitle,
} from './notice'

/** D1 (suite) v11 `DocAvisSouscription`, first state: Camille Vasseur, advised, by transfer. */
const ADVISED: SubscriptionNoticeFacts = {
  locale: 'fr',
  issuedAt: new Date('2026-12-10T09:00:00Z'),
  reference: 'SOUS-2026-00041',
  holder: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
  address: { line1: '14 rue des Tanneurs', postalCode: '69005', city: 'Lyon', country: 'FR' },
  manager: '1vest Asset Management',
  fund: '1vest Capital Europe 3',
  classCode: 'A',
  isin: 'FR1V63091634',
  unitDecimals: 3,
  custodian: null,
  channel: { kind: 'advised', firm: 'Hélianthe Patrimoine', adviser: 'Julien Abadie' },
  signedAt: new Date('2026-11-25T08:58:00Z'),
  receivedAt: new Date('2026-11-30T10:00:00Z'),
  centralisation: '2026-12-03',
  nav: { value: '158.470000', example: true },
  executedAt: new Date('2026-12-10T09:00:00Z'),
  amount: 2_000_000,
  entryFeeBp: 200,
  fee: 40_000,
  unitsScaled: 126_206,
  remainder: 14,
  received: 2_040_000,
  method: 'transfer',
  iban: 'FR76 0000 DEMO 0000 0000 0000 017',
  leftScaled: 457_206,
}
/** The frame's second state: direct, by direct debit, without an entry fee. */
const DIRECT: SubscriptionNoticeFacts = {
  ...ADVISED,
  channel: { kind: 'direct' },
  entryFeeBp: null,
  fee: 0,
  received: 2_000_000,
  method: 'direct_debit',
}

const nbsp = (s: string) => s.replace(/[  ]/g, ' ')
const pairsOf = (blocks: Block[]) =>
  Object.fromEntries(
    blocks.flatMap((b) =>
      b.kind === 'pairs'
        ? b.rows.map((r) => [r.label, nbsp(r.value.map((v) => v.text).join(''))])
        : [],
    ),
  )
const textsOf = (blocks: Block[]) =>
  blocks.flatMap((b) => (b.kind === 'text' ? [nbsp(b.runs.map((r) => r.text).join(''))] : []))
const cell = (c: TableCell) => nbsp(c.text) + (c.tag ? ` [${c.tag}]` : '') + (c.bold ? ' (b)' : '')
const tablesOf = (blocks: Block[]) =>
  blocks.flatMap((b) =>
    b.kind === 'table' ? [[b.columns.map((c) => c.label), ...b.rows.map((r) => r.map(cell))]] : [],
  )
const headingsOf = (blocks: Block[]) =>
  blocks.flatMap((b) => (b.kind === 'heading' ? [b.text] : []))

describe('the subscription’s execution notice (D1 (suite) v11 `DocAvisSouscription`, #919)', () => {
  it('advised, by transfer: the registrar’s header and the frame’s lines, word for word', async () => {
    const doc = subscriptionNoticeDocument(ADVISED)
    expect(doc.issuer).toEqual({
      mark: 'T',
      name: 'Ternaclair Banque',
      line: 'Ternaclair Titres · Dépositaire et teneur de registre',
      color: '#45494f',
      tag: 'Exemple de démonstration',
    })
    expect(doc.header.first).toBe('Édité le 10/12/2026')
    expect(doc.title).toBe('Avis-opere-SOUS-2026-00041.pdf')
    expect(doc.blocks.slice(0, 2)).toEqual([
      { kind: 'title', text: 'Avis d’opéré' },
      { kind: 'note', text: 'Souscription de parts de fonds' },
    ])
    expect(headingsOf(doc.blocks)).toEqual([
      'Destinataire',
      'L’opération',
      'Les dates',
      'Le détail',
      'Le règlement',
    ])
    expect(pairsOf(doc.blocks)).toEqual({
      'Référence de l’opération': 'SOUS-2026-00041',
      Sens: 'Souscription (entrée de parts)',
      Valeur: '1vest Capital Europe 3, part A · FR1V63091634',
      'Société de gestion du fonds': '1vest Asset Management',
      Titulaire: 'Madame Camille VASSEUR',
      'Mode de détention': 'Nominatif pur, inscrit chez Ternaclair Titres',
      Canal: 'Conseillé, Hélianthe Patrimoine (Julien Abadie)',
      'Bulletin signé le': '25/11/2026 à 09:58',
      'Fonds reçus le': '30/11/2026',
      Centralisation: '03/12/2026 à 12 h',
      'Date de valeur': '03/12/2026, valeur liquidative du jour',
      'Date d’exécution': '10/12/2026',
      'Montant reçu': '20 400,00 €, par virement',
      'Compte débité': 'FR76 •••• •••• •••• •••• •••• 017',
      'Solde de parts après l’opération': '457,206',
    })
    expect(tablesOf(doc.blocks)).toEqual([
      [
        ['Ligne', 'Taux', 'Montant'],
        ['Montant souscrit', '', '20 000,00 €'],
        ['Droit d’entrée, versé à Hélianthe Patrimoine, votre conseiller', '2,00 %', '400,00 €'],
        ['Montant investi dans le fonds', '', '20 000,00 € (b)'],
      ],
      [
        ['Parts émises', 'Valeur liquidative', 'Parts', 'Contre-valeur'],
        [
          'Parts souscrites, au millième',
          '158,47 € [Exemple de démonstration]',
          '126,206 (b)',
          '19 999,86 €',
        ],
        ['Reliquat de l’arrondi au millième de part, acquis au fonds', '', '', '0,14 €'],
      ],
    ])
    expect(textsOf(doc.blocks)).toEqual([
      'Conservez cet avis : il atteste l’exécution de l’opération et l’inscription des parts à votre nom.',
    ])
    expect(doc.footer.map(nbsp)).toEqual([
      'Ternaclair Banque est un établissement fictif, créé pour une démonstration : il n’a ni agrément ni existence. Aucune opération réelle n’a eu lieu, ce document n’a aucune valeur. Dans cette démonstration, la valeur liquidative du 03/12/2026 est un exemple, pas une valeur publiée.',
    ])
    const { bytes, pages } = await renderPdf(doc)
    expect([Buffer.from(bytes).subarray(0, 5).toString(), pages]).toEqual(['%PDF-', 1])
  })

  it('direct, by direct debit: no entry fee, the channel « Direct »', () => {
    const doc = subscriptionNoticeDocument(DIRECT)
    const pairs = pairsOf(doc.blocks)
    expect([pairs.Canal, pairs['Montant reçu']]).toEqual(['Direct', '20 000,00 €, par prélèvement'])
    expect(tablesOf(doc.blocks)[0]?.[2]).toEqual(['Sans droit d’entrée', '', '0,00 €'])
    // An advised order without a fee says so too; a direct one with a fee names nobody.
    expect(
      tablesOf(subscriptionNoticeDocument({ ...ADVISED, fee: 0, entryFeeBp: 0 }).blocks)[0]?.[2],
    ).toEqual(['Sans droit d’entrée', '', '0,00 €'])
    expect(
      tablesOf(
        subscriptionNoticeDocument({ ...ADVISED, channel: { kind: 'direct' } }).blocks,
      )[0]?.[2],
    ).toEqual(['Droit d’entrée', '2,00 %', '400,00 €'])
  })

  it('a published NAV carries no tag and no demonstration sentence; the remainder stays at 0,01 €', () => {
    const doc = subscriptionNoticeDocument({
      ...ADVISED,
      nav: { value: '158.470000', example: false },
      remainder: 1,
    })
    const units = tablesOf(doc.blocks)[1]
    expect(units?.[1]?.[1]).toBe('158,47 €')
    expect(units?.[2]?.[3]).toBe('0,01 €')
    expect(doc.footer.map(nbsp)[0]?.includes('valeur liquidative')).toBe(false)
  })

  it('administered: her account keeper issues it, and says it did not', async () => {
    const doc = subscriptionNoticeDocument({ ...ADVISED, custodian: 'Banque Orvane' })
    expect(doc.issuer).toMatchObject({
      mark: 'B',
      name: 'Banque Orvane',
      line: 'Teneur de compte conservateur',
    })
    expect(pairsOf(doc.blocks)['Mode de détention']).toBe(
      'Nominatif administré, compte chez Banque Orvane',
    )
    expect(nbsp(doc.footer[0] ?? '').startsWith('Avis établi pour une démonstration')).toBe(true)
    expect((doc.footer[0] ?? '').includes('Ternaclair')).toBe(false)
    expect((await renderPdf(doc)).pages).toBe(1)
  })

  it('names the rounding by the class’s decimals, and writes whole units without decimals', () => {
    const whole = subscriptionNoticeDocument({ ...ADVISED, unitDecimals: 0, unitsScaled: 126 })
    expect(
      tablesOf(whole.blocks)[1]
        ?.slice(1)
        .map((r) => r[0]),
    ).toEqual(['Parts souscrites', 'Reliquat de l’arrondi à la part entière, acquis au fonds'])
    expect(tablesOf(whole.blocks)[1]?.[1]?.[2]).toBe('126 (b)')
    const four = subscriptionNoticeDocument({ ...ADVISED, unitDecimals: 4, unitsScaled: 1_262_060 })
    expect(tablesOf(four.blocks)[1]?.[1]?.[0]).toBe('Parts souscrites, à 4 décimales')
  })

  it('in English (D1 (suite) v11 `DocAvisSouscriptionEN`), with its title in each language', async () => {
    const doc = subscriptionNoticeDocument({ ...ADVISED, locale: 'en' })
    // One page still, with a second address line and a longer adviser's name.
    const long = subscriptionNoticeDocument({
      ...ADVISED,
      locale: 'en',
      address: {
        ...ADVISED.address,
        line2: 'Bâtiment B, 3e étage',
      } as SubscriptionNoticeFacts['address'],
      channel: {
        kind: 'advised',
        firm: 'Hélianthe Patrimoine',
        adviser: 'Marie-Christine de Villeneuve',
      },
    })
    expect((await renderPdf(long)).pages).toBe(1)
    expect(doc.title).toBe('Contract-note-SOUS-2026-00041.pdf')
    const pairs = pairsOf(doc.blocks)
    expect([pairs['Form of holding'], pairs.Channel, pairs.Centralisation]).toEqual([
      'Pure registered, with Ternaclair Titres',
      'Advised, Hélianthe Patrimoine (Julien Abadie)',
      '03/12/2026 at 12 noon',
    ])
    expect(tablesOf(doc.blocks)[1]?.[2]?.[0]).toBe(
      'Remainder of rounding to the thousandth of a unit, retained by the fund',
    )
    expect(tablesOf(doc.blocks)[0]?.[2]?.slice(1)).toEqual(['2.00%', '€400.00'])
    expect(subscriptionNoticeTitle('1vest Capital Europe 3', 'fr')).toBe(
      'Avis d’opéré · Souscription 1vest Capital Europe 3',
    )
    expect(subscriptionNoticeTitle('1vest Capital Europe 3', 'en')).toBe(
      'Contract note · Subscription 1vest Capital Europe 3',
    )
  })

  it('the frame’s figures are the centralisation’s: 20 000 € at 158,47 € buy 126,206 units, 0,14 € left', () => {
    expect(unitsFor(2_000_000, 3, toMicro('158.470000'))).toEqual({
      unitsScaled: 126_206,
      remainder: 14,
    })
  })
})
