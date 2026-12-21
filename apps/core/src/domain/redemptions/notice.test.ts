import { describe, expect, it } from 'vitest'
import type { Block, TableCell } from '../documents/pdf'
import { renderPdf } from '../documents/pdf'
import { maskedIban, type NoticeFacts, noticeDocument, noticeTitle } from './notice'

/** D1 suite v5 `DocAvisOpere`, state « exécuté en entier »: Camille Vasseur, RACH-2026-00007. */
const WHOLE: NoticeFacts = {
  locale: 'fr',
  issuedAt: new Date('2027-01-08T09:00:00Z'),
  reference: 'RACH-2026-00007',
  holder: { civility: 'Mme', firstNames: 'Camille', lastName: 'Vasseur' },
  address: { line1: '14 rue des Tanneurs', postalCode: '69005', city: 'Lyon', country: 'FR' },
  manager: '1vest Asset Management',
  fund: '1vest Capital Europe 3',
  classCode: 'A',
  unitDecimals: 3,
  kind: 'units',
  askedScaled: 50_000,
  askedAmount: null,
  servedScaled: 50_000,
  paid: 800_600,
  partly: false,
  reason: null,
  nav: { date: '2026-12-31', value: '160.120000', example: true },
  iban: 'FR76 0000 DEMO 0000 0000 0000 017',
  leftScaled: 281_000,
  confirmedAt: new Date('2026-11-27T17:42:00Z'),
  centralisation: '2026-12-31',
  executedAt: new Date('2027-01-08T09:00:00Z'),
}
const IN_PART: NoticeFacts = {
  ...WHOLE,
  partly: true,
  servedScaled: 30_000,
  paid: 480_360,
  leftScaled: 301_000,
  reason: { kind: 'cap', capBp: 500 },
}

const nbsp = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')
/** Every pair of the page, label → value as one string. */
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
const cell = (c: TableCell) =>
  nbsp(c.text) + (c.tag ? ` [${c.tag}]` : '') + (c.muted ? ' (muted)' : '')
/** The detail's rows, each cell as text with its tag. */
const rowsOf = (blocks: Block[]) =>
  blocks.flatMap((b) => (b.kind === 'table' ? b.rows.map((r) => r.map(cell)) : []))
const headingsOf = (blocks: Block[]) =>
  blocks.flatMap((b) => (b.kind === 'heading' ? [b.text] : []))

describe('the redemption’s execution notice, a bank’s document (D1 suite v5 `DocAvisOpere`, #841)', () => {
  it('executed in full: the bank’s header, the frame’s lines, the demonstration’s value tagged', async () => {
    const doc = noticeDocument(WHOLE)
    expect(doc.issuer).toEqual({
      mark: 'T',
      name: 'Ternaclair Banque',
      line: 'Ternaclair Titres · Dépositaire et teneur de registre',
      color: '#45494f',
      tag: 'Exemple de démonstration',
    })
    expect(doc.header.first).toBe('Édité le 08/01/2027')
    expect(doc.title).toBe('Avis-opere-RACH-2026-00007.pdf')
    expect(doc.blocks.slice(0, 2)).toEqual([
      { kind: 'title', text: 'Avis d’opéré' },
      { kind: 'note', text: 'Rachat de parts de fonds' },
    ])
    expect(headingsOf(doc.blocks)).toEqual([
      'Destinataire',
      'L’opération',
      'Les dates',
      'Le détail',
      'Le règlement',
    ])
    const addressee = doc.blocks.find((b) => b.kind === 'aside')
    expect(
      addressee?.kind === 'aside'
        ? addressee.lines.map((l) => nbsp(l.map((r) => r.text).join('')))
        : [],
    ).toEqual(['Madame Camille VASSEUR', '14 rue des Tanneurs', '69005 Lyon', 'France'])
    expect(pairsOf(doc.blocks)).toEqual({
      'Référence de l’opération': 'RACH-2026-00007',
      Sens: 'Rachat (sortie de parts)',
      Valeur: '1vest Capital Europe 3, part A',
      'Société de gestion du fonds': '1vest Asset Management',
      Titulaire: 'Madame Camille VASSEUR',
      'Ordre confirmé le': '27/11/2026 à 18:42',
      Centralisation: '31/12/2026 à 17 h',
      'Date de valeur': '31/12/2026, valeur liquidative du jour',
      'Date d’exécution': '08/01/2027',
      'Règlement prévu': 'Au plus tard le 31/01/2027',
      'Montant réglé': '8 006,00 €, sans frais de rachat',
      'Compte crédité': 'FR76 •••• •••• •••• •••• •••• 017',
      'Solde de parts après l’opération': '281',
    })
    expect(rowsOf(doc.blocks)).toEqual([
      ['Parts rachetées', '50', '160,12 € [Exemple de démonstration]', '8 006,00 €'],
    ])
    expect(textsOf(doc.blocks)).toEqual([
      'Conservez cet avis : il atteste l’exécution de l’opération. Le règlement arrive sur le compte crédité au plus tard à la date prévue ; cet avis n’est pas réédité au règlement.',
    ])
    expect(doc.footer.map(nbsp)).toEqual([
      'Ternaclair Banque est un établissement fictif, créé pour une démonstration : il n’a ni agrément ni existence. Aucune opération réelle n’a eu lieu, ce document n’a aucune valeur. Dans cette démonstration, la valeur liquidative du 31/12/2026 est un exemple, pas une valeur publiée.',
    ])
    // Nothing of the house's own document: no logo, no bronze mark, no 1vest legal footer.
    expect(doc.blocks.some((b) => b.kind === 'mark')).toBe(false)
    const { bytes, pages } = await renderPdf(doc)
    expect([Buffer.from(bytes).subarray(0, 5).toString(), pages]).toEqual(['%PDF-', 1])
  })

  it('in part under the fund’s cap: the units asked, its rate, and the units not carried over', () => {
    const doc = noticeDocument(IN_PART)
    expect(pairsOf(doc.blocks).Sens).toBe('Rachat (sortie de parts), exécuté en partie')
    expect(rowsOf(doc.blocks)).toEqual([
      ['Parts demandées', '50', '', ''],
      ['Parts rachetées', '30', '160,12 € [Exemple de démonstration]', '4 803,60 €'],
    ])
    expect(textsOf(doc.blocks)[0]).toBe(
      'Motif de l’exécution partielle : ce trimestre, les rachats ont été limités à 5 % de l’actif du fonds : chaque demande a été servie en proportion. Les 20 parts non servies ne sont pas reportées.',
    )
    expect(pairsOf(doc.blocks)['Solde de parts après l’opération']).toBe('301')
    // Without a published rate, no rate.
    expect(
      textsOf(noticeDocument({ ...IN_PART, reason: { kind: 'cap', capBp: null } }).blocks)[0],
    ).toBe(
      'Motif de l’exécution partielle : ce trimestre, les rachats ont été limités : chaque demande a été servie en proportion. Les 20 parts non servies ne sont pas reportées.',
    )
  })

  it('in part for want of units: the units available; by amount, those served alone', () => {
    expect(textsOf(noticeDocument({ ...IN_PART, reason: { kind: 'units_held' } }).blocks)[0]).toBe(
      'Motif de l’exécution partielle : seules 30 des 50 parts demandées étaient disponibles à la date de la centralisation. Les 20 parts non servies ne sont pas reportées.',
    )
    const byAmount = noticeDocument({
      ...IN_PART,
      kind: 'amount',
      askedAmount: 800_000,
      reason: { kind: 'units_held' },
    })
    expect(textsOf(byAmount.blocks)[0]).toBe(
      'Motif de l’exécution partielle : seules 30 parts étaient disponibles à la date de la centralisation. La partie non servie de la demande n’est pas reportée.',
    )
    // One unit: the singular, as INV-26 says it.
    expect(
      textsOf(
        noticeDocument({ ...IN_PART, servedScaled: 1_000, reason: { kind: 'units_held' } }).blocks,
      )[0],
    ).toBe(
      'Motif de l’exécution partielle : seule 1 des 50 parts demandées était disponible à la date de la centralisation. Les 49 parts non servies ne sont pas reportées.',
    )
    expect(textsOf(noticeDocument({ ...IN_PART, servedScaled: 49_000 }).blocks)[0]).toBe(
      'Motif de l’exécution partielle : ce trimestre, les rachats ont été limités à 5 % de l’actif du fonds : chaque demande a été servie en proportion. La part non servie n’est pas reportée.',
    )
  })

  it('by amount, at a published value: « Montant demandé » first, no tag, no demo sentence', () => {
    const doc = noticeDocument({
      ...WHOLE,
      kind: 'amount',
      askedAmount: 800_000,
      askedScaled: 50_470,
      servedScaled: 50_470,
      paid: 808_125,
      nav: { ...WHOLE.nav, example: false },
    })
    expect(rowsOf(doc.blocks)).toEqual([
      ['Montant demandé', '', '', '8 000,00 € (muted)'],
      ['Parts rachetées', '50,470', '160,12 €', '8 081,25 €'],
    ])
    expect(doc.footer.map(nbsp)).toEqual([
      'Ternaclair Banque est un établissement fictif, créé pour une démonstration : il n’a ni agrément ni existence. Aucune opération réelle n’a eu lieu, ce document n’a aucune valeur.',
    ])
  })

  it('in English for a holder who chose it (`DocAvisOpereEN`), and a company by its name', () => {
    const doc = noticeDocument({
      ...IN_PART,
      locale: 'en',
      holder: { company: 'Holding Ardent' },
      address: null,
      manager: null,
    })
    expect([doc.title, doc.header.first, doc.issuer?.line]).toEqual([
      'Contract-note-RACH-2026-00007.pdf',
      'Issued on 08/01/2027',
      'Ternaclair Titres · Depositary and registrar',
    ])
    const pairs = pairsOf(doc.blocks)
    expect([
      pairs.Direction,
      pairs.Security,
      pairs.Holder,
      pairs['Fund management company'],
      pairs['Amount settled'],
      pairs['Value date'],
    ]).toEqual([
      'Redemption (units out), executed in part',
      '1vest Capital Europe 3, class A',
      'Holding Ardent',
      undefined,
      '€4,803.60, no redemption fee',
      '31/12/2026, net asset value of the day',
    ])
    expect(textsOf(doc.blocks)[0]).toBe(
      'Reason for partial execution: this quarter, redemptions were capped at 5% of the fund’s assets: each request was served in proportion. The 20 units not served are not carried over.',
    )
    expect(noticeTitle('2026-12-31', 'en')).toBe('Contract note, redemption of 31/12/2026')
  })

  it('masks any IBAN to its country, check digits and last 3 characters', () => {
    expect(maskedIban('FR76 0000 DEMO 0000 0000 0000 017')).toBe(
      'FR76 •••• •••• •••• •••• •••• 017',
    )
    expect(maskedIban('DE89370400440532013000')).toBe('DE89 •••• •••• •••• 000')
  })
})
