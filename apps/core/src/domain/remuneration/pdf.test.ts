import { describe, expect, it } from 'vitest'
import { type Block, renderPdf } from '../documents/pdf'
import { invoiceDocument, pdfFileName, type StatementFacts, statementDocument } from './pdf'
import type { StatementView } from './service'

/** D2 v147 `PAR-53-releve` and `PAR-53-facture`, on two of its groups. */
const line = (over: Partial<StatementView['groups'][number]['lines'][number]>) => ({
  holderId: 'h',
  name: 'Léonie Barthès',
  via: null,
  since: null,
  baseAmount: 4_747_800,
  rateBp: 81,
  days: 92,
  amount: 9_693,
  ...over,
})
const view = (over: Partial<StatementView> = {}): StatementView => ({
  id: 's',
  number: 'HEL-2026-T3',
  period: { start: '2026-07-01', end: '2026-09-30', year: 2026, q: 3 },
  startsOn: null,
  issuedOn: '2026-10-15',
  amountBeforeTax: 13_331,
  status: 'issued',
  holdReasons: [],
  paidOn: null,
  firm: { id: 'f', name: 'Hélianthe Patrimoine' },
  periodDays: 92,
  groups: [
    {
      shareClassId: 'vce',
      fundName: '1vest Capital Europe 3',
      fundShortName: 'VCE 3',
      classCode: 'A',
      base: 'nav_share',
      navValue: '158.260000',
      navDate: '2026-09-25',
      rateBp: 81,
      feeBp: 180,
      subtotal: 12_924,
      lines: [
        line({}),
        line({
          name: 'Antoine Mercadier',
          since: '2026-08-16',
          baseAmount: 3_165_200,
          days: 46,
          amount: 3_231,
        }),
      ],
    },
    {
      shareClassId: 'eso',
      fundName: '1vest Flexible Opportunities 3',
      fundShortName: 'VFO 3',
      classCode: 'A',
      base: 'min_subscriptions_nav',
      navValue: null,
      navDate: null,
      rateBp: 90,
      feeBp: 250,
      subtotal: 2_268,
      lines: [
        line({
          name: 'Corentin Mercadier',
          since: '2026-08-16',
          baseAmount: 2_000_000,
          rateBp: 90,
          days: 46,
          amount: 2_268,
        }),
      ],
    },
  ],
  lineCount: 3,
  vatBp: 2_000,
  vat: 2_666,
  amountWithTax: 15_997,
  invoice: {
    number: 'AF-2026-T3-0042',
    issuer: 'onevest',
    mode: 'self_billing',
    documentId: null,
    receivedAt: null,
    receivedBy: null,
  },
  approvedAt: null,
  refusal: null,
  payment: {
    ibanEnd: '0042',
    country: 'FR76',
    verifiedOn: '2026-09-01',
    vatRegime: 'standard',
    refusedAt: null,
  },
  ...over,
})
const facts = (over: Partial<StatementFacts> = {}): StatementFacts => ({
  locale: 'fr',
  view: view(),
  firm: {
    name: 'Hélianthe Patrimoine',
    legalForm: 'SAS',
    regulatedStatus: 'Conseiller en investissements financiers (CIF)',
    regulatoryNumber: '00 000 000',
    registrationNumber: '999 000 001',
    address: '8 quai de la Démonstration, 69002 Lyon',
  },
  lockUpUntil: { eso: null },
  ...over,
})
const of = <K extends Block['kind']>(blocks: Block[], kind: K) =>
  blocks.filter((b): b is Extract<Block, { kind: K }> => b.kind === kind)
const plain = (s: string) => s.replace(/[  ]/g, ' ')
const texts = (blocks: Block[]) =>
  of(blocks, 'text').map((b) => plain(b.runs.map((r) => r.text).join('')))

describe('the statement as a PDF', () => {
  it('names the parties, then the groups and their lines in the screen order', () => {
    const doc = statementDocument(facts())
    expect(plain(doc.header.first)).toBe('Relevé n° HEL-2026-T3 (fictif) · Émis le 15/10/2026')
    expect(texts(doc.blocks)[0]).toBe('3e trimestre 2026, du 01/07/2026 au 30/09/2026')
    const [onevest, firm] = of(doc.blocks, 'box').map((b) =>
      b.paragraphs.map((p) => plain(p.map((r) => r.text).join(''))),
    )
    expect(onevest?.[0]).toBe('1vest Asset Management')
    expect(firm).toEqual([
      'Hélianthe Patrimoine',
      'SAS · conseiller en investissements financiers, ORIAS n° 00 000 000 (fictif)',
      '8 quai de la Démonstration, 69002 Lyon (fictive)',
      'SIREN 999 000 001 · TVA FR00999000001 (fictifs)',
    ])
    const [table] = of(doc.blocks, 'table')
    expect(table?.columns.reduce((s, c) => s + c.width, 0)).toBe(666)
    const rows = table?.rows.map((r) => r.map((c) => plain(c.text)))
    expect(rows?.[0]).toEqual(['1vest Capital Europe 3, part A', '', '', '', '129,24 €'])
    expect(plain(table?.rows[0]?.[0]?.note ?? '')).toBe(
      'Assiette : valeur des parts au 25/09/2026 · taux annuel 0,81 %',
    )
    expect(rows?.[1]).toEqual([
      'Léonie Barthès · En nom propre',
      '47 478,00 €',
      '0,81 %',
      '92',
      '96,93 €',
    ])
    expect(rows?.[2]?.[0]).toBe(
      'Antoine Mercadier · En nom propre · au cabinet depuis le 16/08/2026',
    )
    expect(plain(table?.rows[3]?.[0]?.note ?? '')).toBe(
      'Assiette : souscriptions, période de blocage · taux annuel 0,90 %',
    )
    expect(rows?.slice(-3).map((r) => [r[0], r.at(-1)])).toEqual([
      ['Total hors taxes, 3 lignes', '133,31 €'],
      ['TVA à 20 %', '26,66 €'],
      ['Total toutes taxes comprises', '159,97 €'],
    ])
  })

  it('explains the NAV, the arrivals and the invoice; the lock-up once it ends', () => {
    const doc = statementDocument(facts())
    expect(texts(doc.blocks).at(-1)).toBe(
      "Montant = assiette × taux annuel × jours ÷ 365. Pour VCE 3, l'assiette est le nombre de parts multiplié par la dernière valeur liquidative publiée du trimestre, 158,26 € le 25/09/2026. Antoine et Corentin Mercadier sont au cabinet depuis le 16/08/2026 : 46 jours. Ces montants sont facturés par la facture d'autofacturation AF-2026-T3-0042, payée une fois le relevé approuvé.",
    )
    expect(doc.footer[0]).toContain('Hélianthe Patrimoine')
    const groups = view().groups
    const after = statementDocument(
      facts({
        lockUpUntil: { eso: '2026-08-31' },
        view: view({
          groups: [
            {
              ...(groups[1] as StatementView['groups'][number]),
              navValue: '18.25',
              navDate: '2026-09-25',
            },
          ],
        }),
      }),
    )
    expect(plain(of(after.blocks, 'table')[0]?.rows[0]?.[0]?.note ?? '')).toBe(
      'Assiette : souscriptions ou valeur des parts au 25/09/2026, la plus basse · taux annuel 0,90 %',
    )
  })

  it('writes the franchise mention when no VAT is due, and in English', () => {
    const franchise = statementDocument(
      facts({ view: view({ vatBp: 0, vat: 0, amountWithTax: 13_331 }) }),
    )
    const rows = of(franchise.blocks, 'table')[0]?.rows ?? []
    expect(rows.at(-2)?.[0]?.text).toBe(
      'TVA non applicable, article 293 B du code général des impôts',
    )
    const en = statementDocument(facts({ locale: 'en' }))
    expect(en.title).toBe('Retrocession statement')
    expect(pdfFileName(view(), 'statement', 'fr')).toBe('Releve-retrocessions-HEL-2026-T3.pdf')
    expect(pdfFileName(view(), 'invoice', 'en')).toBe('Invoice-AF-2026-T3-0042.pdf')
  })
})

describe('the self-billed invoice as a PDF', () => {
  it('bills one line per fund and class, in the firm name, to its masked account', () => {
    const doc = invoiceDocument(facts())
    expect(of(doc.blocks, 'tag')[0]?.text).toBe('Autofacturation')
    expect(texts(doc.blocks)[0]).toContain("au nom et pour le compte d'Hélianthe Patrimoine")
    const [pairs] = of(doc.blocks, 'pairs')
    expect(pairs?.rows.map((r) => [r.label, plain(r.value[0]?.text ?? '')])).toEqual([
      ["Date d'émission", '15/10/2026'],
      ['Période', 'Du 01/07/2026 au 30/09/2026'],
      ["Nature de l'opération", 'Prestation de services'],
      ['Référence', 'Relevé de rétrocessions n° HEL-2026-T3 (fictif)'],
      ['Échéance', "Paiement par virement dans le mois qui suit l'approbation du relevé par 1vest"],
      ['Compte à créditer', "FR76 •••• •••• 0042, au nom d'Hélianthe Patrimoine"],
    ])
    const [table] = of(doc.blocks, 'table')
    expect(table?.columns.reduce((s, c) => s + c.width, 0)).toBe(666)
    expect(table?.rows[0]?.map((c) => plain(c.text))).toEqual([
      'Rétrocessions sur frais de gestion, 1vest Capital Europe 3, part A',
      '1',
      '129,24 €',
      '20 %',
      '129,24 €',
    ])
    expect(plain(table?.rows[0]?.[0]?.note ?? '')).toBe('3e trimestre 2026 · 2 lignes du relevé')
    expect(
      table?.rows
        .at(-1)
        ?.map((c) => plain(c.text))
        .filter(Boolean),
    ).toEqual(['Total toutes taxes comprises, net à payer', '159,97 €'])
    // English names the firm without the French elision; no account, no line.
    const en = invoiceDocument(
      facts({
        locale: 'en',
        view: view({ payment: { ...view().payment, ibanEnd: null, country: null } }),
      }),
    )
    expect(texts(en.blocks)[0]).toContain('on behalf of Hélianthe Patrimoine')
    expect(of(en.blocks, 'pairs')[0]?.rows.length).toBe(5)
  })

  it('renders both as PDFs', async () => {
    for (const doc of [statementDocument(facts()), invoiceDocument(facts())]) {
      const { bytes } = await renderPdf(doc)
      expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe('%PDF-')
    }
  })
})
