// INV-80 « Documents » (D1 v227 `Documents`, `DocumentsFonds`, `MDocuments`): each row's title and
// line as drawn, and the « Type » filter by kind (both reports one « Rapport »).

import { describe, expect, it, vi } from 'vitest'
import type { Fund, FundDocument } from './core'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { docOf, typesOf } = await import('./documents')
const { texts } = await import('./text')

const x = texts('fr')
const flat = (s: string) => s.replace(/[  ]/g, ' ')
const doc = (more: Partial<FundDocument>): FundDocument => ({
  id: 'd',
  category: 'regulation',
  title: 'RG_2026.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 1,
  publishedAt: '2026-10-20',
  ...more,
})
const fund = { shareClasses: [{ id: 'class-a', code: 'A' }] } as unknown as Fund
const row = (d: FundDocument) => docOf(d, 'f', '1vest Capital Europe 3', x, fund)

describe('docOf', () => {
  it('names each kind of fund document as DocumentsFonds draws it', () => {
    const rules = row(doc({}))
    expect(flat(rules.title)).toBe('Règlement du fonds, version du 20/10/2026')
    expect(flat(rules.meta)).toBe('1vest Capital Europe 3 · Règlement · 20/10/2026')
    const report = row(doc({ category: 'annual_report', periodEnd: '2026-06-30' }))
    expect(flat(report.title)).toBe('Rapport annuel 2026')
    expect(flat(report.meta)).toBe('1vest Capital Europe 3 · Rapport · exercice clos le 30/06/2026')
    const kid = row(doc({ category: 'kid', shareClassId: 'class-a', publishedAt: '2026-02-01' }))
    expect(flat(kid.title)).toBe('Document d’informations clés, part A')
    expect(flat(kid.meta)).toBe(
      '1vest Capital Europe 3 · Document d’informations clés · février 2026',
    )
  })

  it('names a statement by the day it stands at, and leaves the type out on a phone', () => {
    const statement = docOf(
      doc({ category: 'statement', periodEnd: '2026-09-30', publishedAt: '2026-10-02' }),
      null,
      'Tous vos fonds',
      x,
    )
    expect(flat(statement.title)).toBe('Relevé de portefeuille au 30/09/2026')
    expect(flat(statement.meta)).toBe('Tous vos fonds · Relevé de portefeuille · 02/10/2026')
    expect(flat(statement.metaShort)).toBe('Tous vos fonds · 02/10/2026')
  })

  it('filters both reports under one « Rapport »', () => {
    const docs = [
      row(doc({ id: 'a', category: 'annual_report', periodEnd: '2026-06-30' })),
      row(doc({ id: 'p', category: 'periodic_report' })),
      row(doc({ id: 'r' })),
    ]
    expect(typesOf(docs, x)).toStrictEqual([
      { value: 'report', label: 'Rapport' },
      { value: 'regulation', label: 'Règlement' },
    ])
    expect(docs.filter((d) => d.category === 'report')).toHaveLength(2)
  })

  it('names in the « Type » filter a fund event’s notice, an RIB, a proof of address and a suitability report', () => {
    const docs = [
      'event_notice',
      'bank_statement_header',
      'proof_of_address',
      'suitability_report',
    ].map((category) => docOf(doc({ category, title: 'Avis' }), null, 'Vos documents', x))
    expect(typesOf(docs, x).map((t) => t.label)).toStrictEqual([
      'Avis d’échéance',
      'Justificatif de domicile',
      'Rapport d’adéquation',
      'Relevé d’identité bancaire',
    ])
  })

  it('names a piece her adviser joined by its kind, never by a code or its file’s name', () => {
    const proof = docOf(
      doc({ category: 'residence_proof', title: 'attestation-residence.pdf', publishedAt: null }),
      null,
      'Vos documents',
      x,
    )
    expect(proof.title).toBe('Justificatif de résidence fiscale')
    expect(
      typesOf([proof, docOf(doc({ category: 'identity_document' }), null, '', x)], x),
    ).toStrictEqual([
      { value: 'residence_proof', label: 'Justificatif de résidence fiscale' },
      { value: 'identity_document', label: 'Pièce d’identité' },
    ])
  })

  it('names a redemption’s notice by its operation, under « Avis d’opéré » (D1 v283, #841)', () => {
    const notice = docOf(
      doc({
        category: 'contract_note',
        // Stored in the holder's language; read in the reader's.
        title: 'Contract note, redemption of 31/12/2026',
        redemption: { centralisation: '2026-12-31' },
        publishedAt: '2027-01-08T09:00:00.000Z',
      }),
      'f',
      '1vest Capital Europe 3',
      x,
    )
    expect(flat(notice.title)).toBe('Avis d’opéré, rachat du 31/12/2026')
    expect(flat(notice.meta)).toBe('1vest Capital Europe 3 · Avis d’opéré · 08/01/2027')
    expect(typesOf([notice], x)).toStrictEqual([{ value: 'contract_note', label: 'Avis d’opéré' }])
  })

  it('names a subscription’s notice by its fund, in the reader’s language (#919)', () => {
    const notice = docOf(
      doc({
        category: 'contract_note',
        title: 'Contract note · Subscription 1vest Capital Europe 3',
        subscriptionNotice: { fund: '1vest Capital Europe 3' },
        publishedAt: '2026-12-10T09:00:00.000Z',
      }),
      'f',
      '1vest Capital Europe 3',
      x,
    )
    expect(flat(notice.title)).toBe('Avis d’opéré · Souscription 1vest Capital Europe 3')
  })
})
