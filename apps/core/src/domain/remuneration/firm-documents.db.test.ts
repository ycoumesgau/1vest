import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { insertLaunchedQuarter } from '../seed'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { agreementFacts, agreementPdf, getFirmDocuments } from './firm-documents'

/**
 * PAR-51 « Documents du cabinet » in `core` (D2 v172): Hélianthe's agreement and the statements
 * issued in its name, read by its head only.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const ADMIN = seedId('user', 'adviser-admin')
const LORMEL = seedId('user', 'other-adviser')
const Q3 = seedId('retro_statement', 'firm-helianthe:2026-T3')

beforeAll(async () => {
  kit = await openKit()
  // 2026 Q3 as BO-84 launches it (#438).
  await insertLaunchedQuarter(kit.db)
}, 180_000)
afterAll(async () => kit?.close())

describe('PAR-51, the firm’s documents', () => {
  it('lists the agreement in force and the statements issued, the most recent first', async () => {
    const head = (await kit.as(ADMIN, 'partner')).rights
    const view = value(await getFirmDocuments(kit.db, head, null, new Date('2026-12-01T10:00:00Z')))
    expect(view.firm).toEqual({ id: FIRM, name: 'Hélianthe Patrimoine' })
    // « Signée le 15/01/2026 par Nadia Ferrand et 1vest · valable jusqu'au 14/01/2029 ».
    expect(view.agreements).toEqual([
      {
        id: seedId('distribution_terms', 'firm-helianthe:1'),
        version: 1,
        signedOn: '2026-01-15',
        startsOn: '2026-01-15',
        endsOn: '2029-01-14',
        status: 'in_force',
        signedBy: 'Nadia Ferrand',
        replacedBy: null,
      },
    ])
    expect(
      view.statements.map((s) => [
        s.number,
        s.period.q,
        s.issuedOn,
        s.amountBeforeTax,
        s.paidOn,
        s.invoice?.issuer ?? null,
      ]),
    ).toEqual([
      // Q3's invoice waits in « Rémunération »: « À valider dans Rémunération ».
      ['HEL-2026-T3', 3, '2026-10-15', 271_928, null, null],
      ['HEL-2026-T2', 2, '2026-07-15', 262_302, '2026-08-20', 'onevest'],
      ['HEL-2026-T1', 1, '2026-04-15', 217_410, '2026-05-20', 'onevest'],
    ])
    expect(view.statements[0]?.id).toBe(Q3)
    expect(view.nextIssuedOn).toBe('2027-01-15')
  })

  it('refuses an adviser who is not the head, and hides it from another firm', async () => {
    const julien = (await kit.as(PEOPLE.adviser, 'partner')).rights
    expect(refusal(await getFirmDocuments(kit.db, julien))).toMatchObject({ status: 403 })
    const other = (await kit.as(LORMEL, 'partner')).rights
    expect(refusal(await getFirmDocuments(kit.db, other, FIRM))).toMatchObject({ status: 404 })
    const client = (await kit.as(PEOPLE.client, 'investor')).rights
    expect(refusal(await getFirmDocuments(kit.db, client))).toMatchObject({ status: 404 })
  })

  it('prints the signed agreement with its parties, its head and the classes of its annex', async () => {
    const head = (await kit.as(ADMIN, 'partner')).rights
    const TERMS = seedId('distribution_terms', 'firm-helianthe:1')
    const facts = value(await agreementFacts(kit.db, head, TERMS))
    if (facts.form !== 'signed') throw new Error('signed expected')
    expect(facts.reference).toBe('CD-HEL-2026')
    expect(facts.firm.name).toBe('Hélianthe Patrimoine')
    expect(facts.representative).toEqual({ name: 'Nadia Ferrand', title: 'présidente' })
    // Hélianthe's convention (30/11): four open classes, QFC and VFO 3 closed, never VYO.
    const names = (cs: { fundName: string; classCode: string }[]) =>
      cs.map((c) => `${c.fundName} ${c.classCode}`)
    // The class with a retrocession first (D2 v174), then the others by name.
    expect(names(facts.open)).toEqual([
      '1vest Capital Europe 3 A',
      '1vest Founders Club 3 A',
      '1vest Momentum Europe 2026 A',
      '1vest Yield Credit A1',
    ])
    expect(facts.open[0]).toMatchObject({ retrocessionBp: 81, entryFeeCapBp: 400 })
    expect(facts.closed.map((c) => [`${c.fundName} ${c.classCode}`, c.retrocessionBp])).toEqual([
      ['1vest Flexible Opportunities 3 A', 90],
      ['Qorval Founders Club A', 80],
    ])
    expect(facts.earlier).toEqual([])
    const pdf = value(await agreementPdf(kit.db, head, TERMS))
    expect(pdf.fileName).toBe('Convention-distribution-CD-HEL-2026-v1.pdf')
    expect(new TextDecoder().decode(pdf.bytes.slice(0, 5))).toBe('%PDF-')
  })

  it('refuses the agreement to an adviser, and hides it from another firm and a missing id', async () => {
    const TERMS = seedId('distribution_terms', 'firm-helianthe:1')
    const julien = (await kit.as(PEOPLE.adviser, 'partner')).rights
    expect(refusal(await agreementPdf(kit.db, julien, TERMS))).toMatchObject({ status: 403 })
    const other = (await kit.as(LORMEL, 'partner')).rights
    expect(refusal(await agreementPdf(kit.db, other, TERMS))).toMatchObject({ status: 404 })
    const client = (await kit.as(PEOPLE.client, 'investor')).rights
    expect(refusal(await agreementPdf(kit.db, client, TERMS))).toMatchObject({ status: 404 })
    const head = (await kit.as(ADMIN, 'partner')).rights
    expect(
      refusal(await agreementPdf(kit.db, head, '00000000-0000-4000-8000-000000000000')),
    ).toMatchObject({ status: 404 })
  })
})
