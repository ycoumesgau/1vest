import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { getFirm } from '../firm/service'
import { getStaffFirm } from '../reads/firms'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import {
  type AgreementEngine,
  type AgreementRead,
  nextAgreementVersion,
  prepareAgreementUpload,
  readAgreement,
  saveAgreementVersion,
  VERSION_SAVED,
} from './agreement-version'
import { agreementPdf, getFirmDocuments } from './firm-documents'
import { termsOf } from './service'

/**
 * BO-51 « Première convention » (D3 v187 `BO-51-premiere-convention`,
 * `BO-51-premiere-enregistree`): Cabinet Telvorin Conseil has no agreement; the middle office
 * drops the one it signed, whose reading fills the two days, the terms and the classes of its
 * annex, and saves version 1. No class is open to the firm before its first day.
 */

let kit: Kit
const storage = memoryStorage()
const TELVORIN = seedId('organisation', 'firm-telvorin')
const HEAD = seedId('user', 'telvorin-head')
const NOW = new Date('2026-12-06T10:00:00Z')
const VCE3 = shareClassId('onevest-capital-europe-3', 'A')
const VCE3_C = shareClassId('onevest-capital-europe-3', 'C')
const VCE3_D = shareClassId('onevest-capital-europe-3', 'D')
const VFC3 = shareClassId('onevest-founders-club-3', 'A')
const AMBITION = shareClassId('onevest-momentum-europe-2026', 'A')
const VYC = shareClassId('vyc-onevest-yield-credit', 'A1')
const QFC = shareClassId('qorval-founders-club', 'A')
const GROWTH = shareClassId('onevest-scale-up-fund-iv', 'I')
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF\n')

const as = (key = PEOPLE.middle) => kit.as(key, 'backoffice', NOW)

/** The frame's agreement: signed on 02/12/2026, in force on 01/01/2027, four classes. */
const read: AgreementRead = {
  signedOn: '2026-12-02',
  signedPage: 7,
  startsOn: '2027-01-01',
  startsArticle: '1',
  annexPage: 7,
  pageCount: 7,
  terms: {
    model: 'retrocession',
    modelArticle: '5',
    frequency: 'quarterly',
    frequencyArticle: '6',
    minimumAmount: 5000,
    minimumArticle: '6',
    invoicingMode: 'self_billing',
    invoicingArticle: '7',
  },
  rates: [
    {
      fund: '1vest Capital Europe 3',
      classCode: 'A',
      entryFeeBp: 400,
      retrocessionShareBp: 4000,
    },
    {
      fund: '1vest Founders Club 3',
      classCode: 'A',
      entryFeeBp: 300,
      retrocessionShareBp: null,
    },
    {
      fund: '1vest Momentum Europe 2026',
      classCode: 'A',
      entryFeeBp: 500,
      retrocessionShareBp: null,
    },
    {
      fund: '1vest Yield Credit',
      classCode: 'A1',
      entryFeeBp: 200,
      retrocessionShareBp: null,
    },
    // A closed fund enters no first agreement: never matched.
    {
      fund: 'Qorval Founders Club',
      classCode: 'A',
      entryFeeBp: null,
      retrocessionShareBp: 3200,
    },
  ],
}
const engine: AgreementEngine = { agreement: async () => read }

async function dropped() {
  const up = value(
    await prepareAgreementUpload(kit.db, await as(), storage, TELVORIN, {
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await storage.write(up.key, PDF, 'application/pdf')
  return up.key
}

const terms = {
  model: 'retrocession',
  frequency: 'quarterly',
  minimumAmount: 5000,
  invoicingMode: 'self_billing',
}
const rates = (over: Record<string, Record<string, unknown>> = {}) =>
  [
    { shareClassId: VCE3, entryFeeCapBp: 400, retrocessionBp: 4000 },
    { shareClassId: VFC3, entryFeeCapBp: 300, retrocessionBp: null },
    { shareClassId: AMBITION, entryFeeCapBp: 500, retrocessionBp: null },
    { shareClassId: VYC, entryFeeCapBp: 200, retrocessionBp: null },
  ].map((r) => ({ ...r, ...(over[r.shareClassId] ?? {}) }))

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('a first agreement', () => {
  it('opens on the classes of the open funds of the catalogue, none with a rate', async () => {
    const d = value(await nextAgreementVersion(kit.db, (await as()).rights, TELVORIN, NOW))
    expect(d).toMatchObject({ version: 1, follows: null })
    const ids = d.classes.map((c) => c.shareClassId)
    for (const id of [VCE3, VCE3_D, VFC3, AMBITION, VYC]) expect(ids.includes(id)).toBe(true)
    // A class kept for professional investors, a closed fund, an institutional fund: none.
    for (const id of [VCE3_C, QFC, GROWTH]) expect(ids.includes(id)).toBe(false)
    expect(d.classes.every((c) => c.entryFeeCapBp === null && c.retrocessionBp === null)).toBe(true)
    const vce = d.classes.find((c) => c.shareClassId === VCE3)
    expect(vce).toMatchObject({ open: true, entryFeeMaxBp: 400, takesRetro: true })
    expect(vce?.rule).toMatchObject({ maxBp: 5000, unit: 'pct_of_fee' })
    // « Rétrocession au distributeur : aucune » in the fund's rules: « Aucune ».
    expect(d.classes.find((c) => c.shareClassId === VCE3_D)?.takesRetro).toBe(false)
    expect(d.classes.find((c) => c.shareClassId === VFC3)?.takesRetro).toBe(false)
  })

  it('reads the two days, the terms and the classes of the annex, and no other', async () => {
    const p = value(
      await readAgreement(kit.db, await as(), storage, engine, TELVORIN, {
        key: await dropped(),
        mimeType: 'application/pdf',
      }),
    )
    expect(p).toMatchObject({
      version: 1,
      follows: null,
      signedOn: '2026-12-02',
      startsOn: '2027-01-01',
      annexPage: 7,
      terms: { model: 'retrocession', minimumAmount: 5000, invoicingMode: 'self_billing' },
      termsArticles: { from: '5', to: '7' },
    })
    expect(p.rates).toEqual([
      { shareClassId: VCE3, entryFeeCapBp: 400, retrocessionBp: 4000 },
      { shareClassId: VFC3, entryFeeCapBp: 300, retrocessionBp: null },
      { shareClassId: AMBITION, entryFeeCapBp: 500, retrocessionBp: null },
      { shareClassId: VYC, entryFeeCapBp: 200, retrocessionBp: null },
    ])
  })

  it('keeps none of the terms the engine gives outside what a first agreement takes', async () => {
    const odd = {
      ...read,
      terms: {
        model: 'commission',
        modelArticle: '5',
        frequency: 'monthly',
        frequencyArticle: '6',
        minimumAmount: 100_000_001,
        minimumArticle: '6',
        invoicingMode: 'by_post',
        invoicingArticle: '7',
      },
    }
    const p = value(
      await readAgreement(
        kit.db,
        await as(),
        storage,
        { agreement: async () => odd } as AgreementEngine,
        TELVORIN,
        { key: await dropped(), mimeType: 'application/pdf' },
      ),
    )
    expect(p.terms).toMatchObject({
      model: null,
      frequency: null,
      minimumAmount: null,
      invoicingMode: null,
    })
    // Nothing kept, nothing cited.
    expect(p.termsArticles).toBeNull()
  })

  it('refuses missing terms, no class, a retrocession the class does not take', async () => {
    const w = await as()
    const key = await dropped()
    const base = { key, signedOn: '2026-12-02', startsOn: '2027-01-01' }
    expect(
      refusal(
        await saveAgreementVersion(kit.db, w, storage, TELVORIN, { ...base, rates: rates() }),
      ),
    ).toMatchObject({
      fields: {
        'terms.model': 'required',
        'terms.frequency': 'required',
        'terms.invoicingMode': 'required',
      },
    })
    expect(
      refusal(
        await saveAgreementVersion(kit.db, w, storage, TELVORIN, {
          ...base,
          terms: { ...terms, minimumAmount: -1 },
          rates: rates(),
        }),
      ),
    ).toMatchObject({ fields: { 'terms.minimumAmount': 'amount' } })
    expect(
      refusal(
        await saveAgreementVersion(kit.db, w, storage, TELVORIN, { ...base, terms, rates: [] }),
      ),
    ).toMatchObject({ fields: { rates: 'none' } })
    expect(
      refusal(
        await saveAgreementVersion(kit.db, w, storage, TELVORIN, {
          ...base,
          terms,
          rates: [
            ...rates({ [VFC3]: { retrocessionBp: 3000 } }),
            { shareClassId: QFC, entryFeeCapBp: null, retrocessionBp: 3200 },
            { shareClassId: VCE3_C, entryFeeCapBp: 400, retrocessionBp: null },
          ],
        }),
      ),
    ).toMatchObject({
      fields: {
        [`rates.${VFC3}.retrocessionBp`]: 'none_in_agreement',
        [`rates.${QFC}`]: 'not_in_agreement',
        [`rates.${VCE3_C}`]: 'not_in_agreement',
      },
    })
    // Entry fees only: no retrocession on any class.
    expect(
      refusal(
        await saveAgreementVersion(kit.db, w, storage, TELVORIN, {
          ...base,
          terms: { ...terms, model: 'no_retrocession' },
          rates: rates(),
        }),
      ),
    ).toMatchObject({ fields: { [`rates.${VCE3}.retrocessionBp`]: 'none_in_agreement' } })
    expect(
      refusal(
        await saveAgreementVersion(kit.db, w, storage, TELVORIN, {
          ...base,
          terms,
          rates: rates({ [VCE3]: { retrocessionBp: 5100 } }),
        }),
      ),
    ).toMatchObject({ fields: { [`rates.${VCE3}.retrocessionBp`]: 'above_max' } })
    expect(
      await kit.db
        .select()
        .from(t.distributionTerms)
        .where(eq(t.distributionTerms.adviserFirmId, TELVORIN)),
    ).toEqual([])
  })

  it('saves version 1 with its terms and its classes, none open before its first day', async () => {
    const w = await as()
    const saved = value(
      await saveAgreementVersion(kit.db, w, storage, TELVORIN, {
        key: await dropped(),
        title: 'convention-telvorin-v1-signee.pdf',
        signedOn: '2026-12-02',
        startsOn: '2027-01-01',
        terms,
        rates: rates(),
      }),
    )
    expect(saved).toMatchObject({ version: 1, startsOn: '2027-01-01', follows: null })
    const [v1] = await kit.db
      .select()
      .from(t.distributionTerms)
      .where(eq(t.distributionTerms.adviserFirmId, TELVORIN))
    expect(v1).toMatchObject({
      version: 1,
      status: 'in_force',
      signedOn: '2026-12-02',
      startsOn: '2027-01-01',
      endsOn: null,
      model: 'retrocession',
      frequency: 'quarterly',
      minimumAmount: 5000,
      invoicingMode: 'self_billing',
      signedDocumentId: saved.documentId,
    })
    const rows = await kit.db
      .select()
      .from(t.distributionAgreement)
      .where(eq(t.distributionAgreement.adviserFirmId, TELVORIN))
    expect(rows.map((r) => [r.shareClassId, r.startsOn, r.endsOn, r.entryFeeCapBp])).toEqual(
      expect.arrayContaining([
        [VCE3, '2027-01-01', null, 400],
        [VFC3, '2027-01-01', null, 300],
        [AMBITION, '2027-01-01', null, 500],
        [VYC, '2027-01-01', null, 200],
      ]),
    )
    expect(rows).toHaveLength(4)
    // 40 % of 1,80 % of the NAV: 72 basis points of the NAV.
    expect(rows.find((r) => r.shareClassId === VCE3)?.retrocessionBp).toBe(72)
    const [doc] = await kit.db
      .select()
      .from(t.document)
      .where(and(eq(t.document.id, saved.documentId), eq(t.document.adviserFirmId, TELVORIN)))
    expect(doc).toMatchObject({ class: 'firm', category: 'distribution_agreement' })
    // The timeline keeps the terms recorded, as nothing precedes them; staff only.
    const lines = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, TELVORIN), eq(t.timelineEvent.action, VERSION_SAVED)),
      )
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({
      visibleToClient: 'no',
      before: null,
      after: { version: 1, follows: null, terms, documentId: saved.documentId },
    })
    // « Convention à venir » until its first day, which the partner reads as the version to come.
    const firm = value(await getStaffFirm(kit.db, w.rights, TELVORIN, NOW))
    expect(firm.agreement).toMatchObject({ status: 'upcoming', since: '2027-01-01', version: 1 })
    expect(await termsOf(kit.db, TELVORIN, '2026-12-31')).toMatchObject({ version: 1 })
    // The next save follows version 1.
    const next = value(await nextAgreementVersion(kit.db, w.rights, TELVORIN, NOW))
    expect(next).toMatchObject({ version: 2, follows: { version: 1, startsOn: '2027-01-01' } })
  })

  it('reads « À venir » on the firm side, and never a draft', async () => {
    const head = (await kit.as(HEAD, 'partner', NOW)).rights
    const docs = value(await getFirmDocuments(kit.db, head, null, NOW))
    expect(docs.agreements.map((a) => [a.version, a.status, a.startsOn])).toEqual([
      [1, 'upcoming', '2027-01-01'],
    ])
    // Its first statement follows its first quarter (D2 v188 `PAR-51-a-venir`, 7 d).
    expect(docs.nextIssuedOn).toBe('2027-04-15')
    // PAR-60: signed, to come on its first day; nothing in force before it.
    expect(value(await getFirm(kit.db, head, null, NOW)).agreement).toMatchObject({
      signedOn: '2026-12-02',
      inForce: false,
      startsOn: '2027-01-01',
      next: null,
    })
    // A draft (D3 `BO-51-convention-etats`, 8): not signed, never the firm's to read.
    const [draft] = await kit.db
      .insert(t.distributionTerms)
      .values({
        adviserFirmId: TELVORIN,
        version: 2,
        signedOn: '2026-12-05',
        startsOn: '2027-06-01',
        status: 'draft',
        model: 'retrocession',
        invoicingMode: 'self_billing',
      })
      .returning({ id: t.distributionTerms.id })
    const again = value(await getFirmDocuments(kit.db, head, null, NOW))
    expect(again.agreements.map((a) => a.version)).toEqual([1])
    expect(refusal(await agreementPdf(kit.db, head, draft?.id as string))).toMatchObject({
      status: 404,
    })
  })
})
