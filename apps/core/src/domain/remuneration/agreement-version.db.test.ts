import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { CAPS } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { parisDay } from '../documents/received'
import { memoryStorage } from '../documents/storage'
import { getFirm } from '../firm/service'
import { getStaffFirm, staffAgreementPdf } from '../reads/firms'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { ReadingUnavailable } from '../subscriptions/paper-reading'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import {
  AGREEMENT_CATEGORY,
  type AgreementEngine,
  type AgreementRead,
  droppedPageCount,
  nextAgreementVersion,
  prepareAgreementUpload,
  readAgreement,
  saveAgreementVersion,
  VERSION_SAVED,
} from './agreement-version'
import { agreementPdf, getFirmDocuments } from './firm-documents'
import { termsOf } from './service'

/**
 * BO-51 « Enregistrer une nouvelle version » (D3 v176 `BO-51-nouvelle-version`,
 * `BO-51-version-enregistree`; #572 step 3c): the signed agreement dropped and read, the next
 * version saved from its first day, the one it follows ending the day before.
 */
let kit: Kit
const storage = memoryStorage()
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const BREVANDEL = seedId('organisation', 'firm-brevandel')
const VAUCLAIR = seedId('organisation', 'firm-vauclair')
const NADIA = seedId('user', 'adviser-admin')
const NOW = new Date('2026-12-06T10:00:00Z')
const VCE3 = shareClassId('onevest-capital-europe-3', 'A')
const VFC3 = shareClassId('onevest-founders-club-3', 'A')
const AMBITION = shareClassId('onevest-momentum-europe-2026', 'A')
const VYC = shareClassId('vyc-onevest-yield-credit', 'A1')
const QFC = shareClassId('qorval-founders-club', 'A')
const VFO3 = shareClassId('onevest-flexible-opportunities-3', 'A')
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF\n')

const as = (key = PEOPLE.middle, audience: 'backoffice' | 'partner' = 'backoffice') =>
  kit.as(key, audience, NOW)

/** The annex of the frame: VCE 3's retrocession from 45 % to 48 %, the rest unchanged. */
const read: AgreementRead = {
  signedOn: '2026-11-26',
  signedPage: 6,
  startsOn: '2027-01-01',
  startsArticle: '1',
  annexPage: 5,
  pageCount: 6,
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
      retrocessionShareBp: 4800,
    },
    {
      fund: '1vest Founders Club 3',
      classCode: 'A',
      entryFeeBp: 400,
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
    {
      fund: 'Qorval Founders Club',
      classCode: 'A',
      entryFeeBp: null,
      retrocessionShareBp: 3200,
    },
    {
      fund: '1vest Flexible Opportunities 3',
      classCode: 'A',
      entryFeeBp: null,
      retrocessionShareBp: 3600,
    },
    // A line of no class of the agreement is never matched.
    {
      fund: '1vest Private Solutions',
      classCode: 'A1',
      entryFeeBp: 300,
      retrocessionShareBp: null,
    },
  ],
}
let calls = 0
const engine: AgreementEngine = {
  agreement: async () => {
    calls += 1
    return read
  },
}

/** A signed agreement uploaded under the firm's key, as the drawer's step 1 leaves it. */
async function dropped(firm = HELIANTHE) {
  const w = await as()
  const up = value(
    await prepareAgreementUpload(kit.db, w, storage, firm, {
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await storage.write(up.key, PDF, 'application/pdf')
  return up.key
}

/** The rates of the frame's version 3, by class. */
const rates = (over: Record<string, Record<string, unknown>> = {}) =>
  [
    { shareClassId: VCE3, entryFeeCapBp: 400, retrocessionBp: 5000 },
    { shareClassId: VFC3, entryFeeCapBp: 400, retrocessionBp: null },
    { shareClassId: AMBITION, entryFeeCapBp: 500, retrocessionBp: null },
    { shareClassId: VYC, entryFeeCapBp: 200, retrocessionBp: null },
    { shareClassId: QFC, entryFeeCapBp: null, retrocessionBp: 3200 },
    { shareClassId: VFO3, entryFeeCapBp: null, retrocessionBp: 3600 },
  ].map((r) => ({ ...r, ...(over[r.shareClassId] ?? {}) }))

const versions = async (firm = HELIANTHE) =>
  kit.db
    .select()
    .from(t.distributionTerms)
    .where(eq(t.distributionTerms.adviserFirmId, firm))
    .orderBy(t.distributionTerms.version)

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('who may record a version', () => {
  it('is the middle office: sales, compliance, the administrator and the firm read « introuvable »', async () => {
    for (const key of [PEOPLE.sales, PEOPLE.compliance, PEOPLE.admin]) {
      const w = await as(key)
      const prep = await prepareAgreementUpload(kit.db, w, storage, HELIANTHE, {
        mimeType: 'application/pdf',
        sizeBytes: 10,
      })
      expect(prep.ok).toBe(false)
      expect((await readAgreement(kit.db, w, storage, engine, HELIANTHE, {})).ok).toBe(false)
      expect((await saveAgreementVersion(kit.db, w, storage, HELIANTHE, {})).ok).toBe(false)
      expect((await nextAgreementVersion(kit.db, w.rights, HELIANTHE, NOW)).ok).toBe(false)
    }
    const nadia = await as(NADIA, 'partner')
    expect(
      refusal(await saveAgreementVersion(kit.db, nadia, storage, HELIANTHE, {})),
    ).toMatchObject({ status: 404 })
    expect(calls).toBe(0)
  })

  it('takes a PDF only, under a key of the firm', async () => {
    const w = await as()
    expect(
      refusal(
        await prepareAgreementUpload(kit.db, w, storage, HELIANTHE, {
          mimeType: 'image/png',
          sizeBytes: 10,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { mimeType: 'not_accepted' } })
    const key = await dropped()
    expect(key.startsWith(`firms/${HELIANTHE}/agreements/`)).toBe(true)
    // Another firm's key is not this firm's file.
    expect(
      refusal(
        await readAgreement(kit.db, w, storage, engine, VAUCLAIR, {
          key,
          mimeType: 'application/pdf',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { key: 'not_this_firms' } })
  })
})

describe('nextAgreementVersion', () => {
  it("opens on the version followed's classes and rates, before anything is dropped", async () => {
    const d = value(await nextAgreementVersion(kit.db, (await as()).rights, HELIANTHE, NOW))
    expect(d).toMatchObject({
      version: 2,
      follows: { version: 1, startsOn: '2026-01-15', endsOn: '2029-01-14' },
    })
    expect(d.classes.map((c) => c.shareClassId)).toEqual([VCE3, VFC3, AMBITION, VYC, VFO3, QFC])
    expect(d.classes[0]).toMatchObject({ entryFeeCapBp: 400, retrocessionBp: 4500 })
    expect(d.readingCap).toBe(30)
    // Rates and no recorded terms (D3 v179, 11): nothing to follow, and no first agreement.
    expect(
      refusal(await nextAgreementVersion(kit.db, (await as()).rights, BREVANDEL, NOW)),
    ).toMatchObject({ status: 409, current: 'rates_only' })
    expect(
      refusal(await nextAgreementVersion(kit.db, (await as()).rights, 'not-a-firm', NOW)),
    ).toMatchObject({ status: 404 })
    // Past its last day, version 1 is followed by nothing (the button is hidden too).
    expect(
      refusal(
        await nextAgreementVersion(
          kit.db,
          (await as()).rights,
          HELIANTHE,
          new Date('2029-06-01T10:00:00Z'),
        ),
      ),
    ).toMatchObject({ status: 409, current: 'ended' })
  })
})

describe('readAgreement', () => {
  it("fills the two days and the annex's rates of the version followed's classes, nothing filed", async () => {
    const key = await dropped()
    const before = calls
    const p = value(
      await readAgreement(kit.db, await as(), storage, engine, HELIANTHE, {
        key,
        mimeType: 'application/pdf',
      }),
    )
    expect(calls).toBe(before + 1)
    expect(p).toMatchObject({
      version: 2,
      follows: { version: 1, startsOn: '2026-01-15', endsOn: '2029-01-14' },
      signedOn: '2026-11-26',
      signedPage: 6,
      startsOn: '2027-01-01',
      startsArticle: '1',
      annexPage: 5,
    })
    // As BO-51's table lists them: an open fund's classes, those with a retrocession first, then
    // the closed funds' that pay one, each by fund name.
    expect(p.classes.map((c) => c.shareClassId)).toEqual([VCE3, VFC3, AMBITION, VYC, VFO3, QFC])
    expect(p.rates).toEqual([
      { shareClassId: VCE3, entryFeeCapBp: 400, retrocessionBp: 4800 },
      { shareClassId: VFC3, entryFeeCapBp: 400, retrocessionBp: null },
      { shareClassId: AMBITION, entryFeeCapBp: 500, retrocessionBp: null },
      { shareClassId: VYC, entryFeeCapBp: 200, retrocessionBp: null },
      // A closed fund takes no entry fee.
      { shareClassId: VFO3, entryFeeCapBp: null, retrocessionBp: 3600 },
      { shareClassId: QFC, entryFeeCapBp: null, retrocessionBp: 3200 },
    ])
    // The version followed's retrocession as the rule counts it: 45 % of the fee.
    expect(p.classes[0]).toMatchObject({ retrocessionBp: 4500, rule: { feeBp: 180, maxBp: 5000 } })
    const filed = await kit.db.select().from(t.document).where(eq(t.document.storageKey, key))
    expect(filed).toEqual([])
  })

  it('says so when no engine reads, and refuses a firm with no version to follow', async () => {
    const key = await dropped()
    await expect(
      readAgreement(kit.db, await as(), storage, null, HELIANTHE, {
        key,
        mimeType: 'application/pdf',
      }),
    ).rejects.toBeInstanceOf(ReadingUnavailable)
    // The pages are still counted from the file (« PDF, 6 pages », D3 v187, states 3 and 12),
    // for the firm's own key only.
    await storage.write(
      key,
      Buffer.from('%PDF-1.4\n1 0 obj << /Type /Pages /Count 6 /Kids [] >> endobj\n%%EOF\n'),
      'application/pdf',
      true,
    )
    expect(await droppedPageCount(storage, HELIANTHE, { key, mimeType: 'application/pdf' })).toBe(6)
    expect(
      await droppedPageCount(storage, BREVANDEL, { key, mimeType: 'application/pdf' }),
    ).toBeNull()
    // A reading that gives no page count leaves the file's.
    const silent: AgreementEngine = { agreement: async () => ({ ...read, pageCount: null }) }
    const counted = value(
      await readAgreement(kit.db, await as(), storage, silent, HELIANTHE, {
        key,
        mimeType: 'application/pdf',
      }),
    )
    expect(counted.pageCount).toBe(6)
    expect(
      refusal(
        await readAgreement(kit.db, await as(), storage, engine, BREVANDEL, {
          key: await dropped(BREVANDEL),
          mimeType: 'application/pdf',
        }),
      ),
    ).toMatchObject({ status: 409, error: 'wrong_status', current: 'rates_only' })
  })
})

describe("the day's caps (#160)", () => {
  const capAt = (feature: 'uploads' | 'readings', value: number | null) =>
    setLimit(kit.db, CAPS[feature].parameter, value)
  afterAll(async () => {
    await capAt('uploads', null)
    await capAt('readings', null)
  })

  it('counts the upload and the reading in the day’s caps, and refuses past them', async () => {
    const key = await dropped()
    await capAt('uploads', 0)
    expect(
      refusal(
        await prepareAgreementUpload(kit.db, await as(), storage, HELIANTHE, {
          mimeType: 'application/pdf',
          sizeBytes: PDF.length,
        }),
      ),
    ).toMatchObject({ status: 429, feature: 'uploads' })
    await capAt('readings', 0)
    const before = calls
    expect(
      refusal(
        await readAgreement(kit.db, await as(), storage, engine, HELIANTHE, {
          key,
          mimeType: 'application/pdf',
        }),
      ),
    ).toMatchObject({ status: 429, feature: 'readings' })
    expect(calls).toBe(before)
    await capAt('uploads', null)
    await capAt('readings', null)
  })
})

describe('saveAgreementVersion', () => {
  it('refuses a rate above the maximum, a closed fund with an entry fee, a missing or foreign class', async () => {
    const w = await as()
    const key = await dropped()
    const base = { key, signedOn: '2026-11-26', startsOn: '2027-01-01' }
    const above = await saveAgreementVersion(kit.db, w, storage, HELIANTHE, {
      ...base,
      rates: rates({
        [VCE3]: { retrocessionBp: 5100 },
        [VFC3]: { entryFeeCapBp: 450 },
        [QFC]: { entryFeeCapBp: 100 },
        [AMBITION]: { retrocessionBp: 100 },
      }),
    })
    expect(refusal(above)).toMatchObject({
      status: 400,
      fields: {
        [`rates.${VCE3}.retrocessionBp`]: 'above_max',
        [`rates.${VFC3}.entryFeeCapBp`]: 'above_max',
        [`rates.${QFC}.entryFeeCapBp`]: 'closed_fund',
        [`rates.${AMBITION}.retrocessionBp`]: 'none_in_agreement',
      },
    })
    const missing = await saveAgreementVersion(kit.db, w, storage, HELIANTHE, {
      ...base,
      rates: [
        ...rates().filter((r) => r.shareClassId !== VFO3),
        {
          shareClassId: shareClassId('vyo-onevest-yield-opportunities', 'A1'),
          entryFeeCapBp: 100,
        },
      ],
    })
    expect(refusal(missing)).toMatchObject({
      fields: {
        [`rates.${VFO3}`]: 'rate',
        [`rates.${shareClassId('vyo-onevest-yield-opportunities', 'A1')}`]: 'not_in_agreement',
      },
    })
    // A first day before version 1's, a signature to come: the two refusals of D3 v187, state 8.
    expect(
      refusal(
        await saveAgreementVersion(kit.db, w, storage, HELIANTHE, {
          ...base,
          startsOn: '2026-01-15',
          rates: rates(),
        }),
      ),
    ).toMatchObject({ fields: { startsOn: 'not_after_version' } })
    expect(
      refusal(
        await saveAgreementVersion(kit.db, w, storage, HELIANTHE, {
          ...base,
          signedOn: '2026-12-07',
          rates: rates(),
        }),
      ),
    ).toMatchObject({ fields: { signedOn: 'in_future' } })
    expect((await versions()).map((v) => v.version)).toEqual([1])
  })

  it('takes a first day before the signature, even inside a quarter already issued (state 8)', async () => {
    const w = await as()
    const key = await dropped()
    // Saved in a transaction rolled back, so the versions the next tests read stay as they are.
    class Rollback extends Error {}
    let saved: Awaited<ReturnType<typeof saveAgreementVersion>> | undefined
    const lines = () =>
      kit.db
        .select({ id: t.retroLine.id, rateBp: t.retroLine.rateBp, feeBp: t.retroLine.feeBp })
        .from(t.retroLine)
        .where(eq(t.retroLine.adviserFirmId, HELIANTHE))
        .orderBy(t.retroLine.id)
    const issued = await lines()
    let split: { endsOn: (string | null)[]; startsOn: string[] } | undefined
    let during: typeof issued = []
    await kit.db
      .transaction(async (tx) => {
        const db = tx as unknown as typeof kit.db
        saved = await saveAgreementVersion(db, w, storage, HELIANTHE, {
          key,
          signedOn: '2026-11-26',
          startsOn: '2026-06-30',
          rates: rates(),
        })
        const rows = await db
          .select()
          .from(t.distributionAgreement)
          .where(
            and(
              eq(t.distributionAgreement.adviserFirmId, HELIANTHE),
              eq(t.distributionAgreement.shareClassId, VCE3),
            ),
          )
        split = {
          endsOn: rows.filter((r) => r.startsOn === '2026-01-15').map((r) => r.endsOn),
          startsOn: rows.filter((r) => r.startsOn !== '2026-01-15').map((r) => r.startsOn),
        }
        during = await db
          .select({ id: t.retroLine.id, rateBp: t.retroLine.rateBp, feeBp: t.retroLine.feeBp })
          .from(t.retroLine)
          .where(eq(t.retroLine.adviserFirmId, HELIANTHE))
          .orderBy(t.retroLine.id)
        throw new Rollback()
      })
      .catch((e: unknown) => {
        if (!(e instanceof Rollback)) throw e
      })
    // Hélianthe's statements run to 30/06/2026: they keep the rates stored on their lines.
    expect(saved?.ok).toBe(true)
    expect(split).toEqual({ endsOn: ['2026-06-29'], startsOn: ['2026-06-30'] })
    expect(issued.length > 0).toBe(true)
    expect(during).toEqual(issued)
    expect((await versions()).map((v) => v.version)).toEqual([1])
  })

  it('saves the next version from its first day; the one it follows, and its rows, end the day before', async () => {
    const w = await as()
    const key = await dropped()
    const saved = value(
      await saveAgreementVersion(kit.db, w, storage, HELIANTHE, {
        key,
        title: 'convention-helianthe-v2-signee.pdf',
        signedOn: '2026-11-26',
        startsOn: '2027-01-01',
        // 48 % of the fee: its explanation; the rate is kept in basis points of the NAV.
        rates: rates({ [VCE3]: { retrocessionBp: 4800 } }),
      }),
    )
    expect(saved).toMatchObject({
      version: 2,
      startsOn: '2027-01-01',
      follows: { version: 1, endsOn: '2026-12-31' },
    })
    const [v1, v2] = await versions()
    expect(v1).toMatchObject({ status: 'in_force', startsOn: '2026-01-15', endsOn: '2026-12-31' })
    expect(v2).toMatchObject({
      status: 'in_force',
      signedOn: '2026-11-26',
      startsOn: '2027-01-01',
      endsOn: '2029-01-14',
      model: v1?.model,
      invoicingMode: v1?.invoicingMode,
      signedDocumentId: saved.documentId,
    })
    const rows = await kit.db
      .select()
      .from(t.distributionAgreement)
      .where(eq(t.distributionAgreement.adviserFirmId, HELIANTHE))
    const of = (id: string, from: string) =>
      rows.find((r) => r.shareClassId === id && r.startsOn === from)
    expect(of(VCE3, '2026-01-15')).toMatchObject({ endsOn: '2026-12-31', retrocessionBp: 81 })
    // 48 % of 1,80 % is 0,864 % of the NAV: 86 basis points, the unit of a retrocession (the
    // owner, 7 December 2026); the next version reads it back as « 48 », its explanation.
    expect(of(VCE3, '2027-01-01')).toMatchObject({
      endsOn: '2029-01-14',
      retrocessionBp: 86,
      entryFeeCapBp: 400,
    })
    const after = value(
      await nextAgreementVersion(kit.db, w.rights, HELIANTHE, new Date('2027-01-02T10:00:00Z')),
    )
    expect(after.classes.find((c) => c.shareClassId === VCE3)?.retrocessionBp).toBe(4800)
    expect(of(QFC, '2027-01-01')).toMatchObject({ retrocessionBp: 80, entryFeeCapBp: null })
    // A class the annex does not list (a closed fund's that pays nothing) runs on, untouched.
    expect(of(shareClassId('onevest-flexible-opportunities-3', 'C'), '2026-01-15')).toMatchObject({
      endsOn: '2029-01-14',
    })
    expect(rows.filter((r) => r.startsOn === '2027-01-01')).toHaveLength(6)
    // The file the firm signed, the firm's own, visible to it.
    const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, saved.documentId))
    expect(doc).toMatchObject({
      class: 'firm',
      category: AGREEMENT_CATEGORY,
      adviserFirmId: HELIANTHE,
      visibility: 'holder',
      storageKey: key,
      title: 'convention-helianthe-v2-signee.pdf',
    })
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, HELIANTHE), eq(t.timelineEvent.action, VERSION_SAVED)),
      )
    expect(line).toMatchObject({ visibleToClient: 'no' })
    // A version to come is followed from after its first day only.
    expect(
      refusal(
        await saveAgreementVersion(kit.db, w, storage, HELIANTHE, {
          key,
          signedOn: '2026-11-30',
          startsOn: '2027-01-01',
          rates: rates(),
        }),
      ),
    ).toMatchObject({ fields: { startsOn: 'not_after_version' } })
    // The same file never saves a second version.
    expect(
      refusal(
        await saveAgreementVersion(kit.db, w, storage, HELIANTHE, {
          key,
          signedOn: '2026-11-30',
          startsOn: '2027-06-01',
          rates: rates(),
        }),
      ),
    ).toMatchObject({ fields: { key: 'already_filed' } })
  })

  it('keeps the basis points of a rate sent back as the draft shows it (78 bp reads « 43 % »)', async () => {
    const w = await as()
    const [first, second] = [await dropped(), await dropped()]
    class Rollback extends Error {}
    let stored: (number | null)[] = []
    let shown: number | null | undefined
    await kit.db
      .transaction(async (tx) => {
        const db = tx as unknown as typeof kit.db
        // 43,33 % of 1,80 % is 78 bp; the draft explains it « 43 % », which alone would be 77.
        value(
          await saveAgreementVersion(db, w, storage, HELIANTHE, {
            key: first,
            signedOn: '2026-12-01',
            startsOn: '2027-04-01',
            rates: rates({ [VCE3]: { retrocessionBp: 4333 } }),
          }),
        )
        const draft = value(await nextAgreementVersion(db, w.rights, HELIANTHE, NOW))
        shown = draft.classes.find((c) => c.shareClassId === VCE3)?.retrocessionBp
        value(
          await saveAgreementVersion(db, w, storage, HELIANTHE, {
            key: second,
            signedOn: '2026-12-02',
            startsOn: '2027-07-01',
            rates: draft.classes.map((c) => ({
              shareClassId: c.shareClassId,
              entryFeeCapBp: c.entryFeeCapBp,
              retrocessionBp: c.retrocessionBp,
            })),
          }),
        )
        const rows = await db
          .select()
          .from(t.distributionAgreement)
          .where(
            and(
              eq(t.distributionAgreement.adviserFirmId, HELIANTHE),
              eq(t.distributionAgreement.shareClassId, VCE3),
              inArray(t.distributionAgreement.startsOn, ['2027-04-01', '2027-07-01']),
            ),
          )
          .orderBy(t.distributionAgreement.startsOn)
        stored = rows.map((r) => r.retrocessionBp)
        throw new Rollback()
      })
      .catch((e: unknown) => {
        if (!(e instanceof Rollback)) throw e
      })
    expect(shown).toBe(4300)
    expect(stored).toEqual([78, 78])
  })

  it('reads the new version « À venir » and keeps the version of the day as the agreement', async () => {
    const firm = value(await getStaffFirm(kit.db, (await as()).rights, HELIANTHE, NOW))
    expect(firm.versions.map((v) => [v.version, v.state])).toEqual([
      [2, 'upcoming'],
      [1, 'in_force'],
    ])
    expect(firm.terms?.version).toBe(1)
    expect(firm.agreement).toMatchObject({ status: 'in_force', version: 1, endsOn: '2026-12-31' })
    // Its last day still belongs to version 1.
    const lastDay = value(
      await getStaffFirm(kit.db, (await as()).rights, HELIANTHE, new Date('2026-12-31T12:00:00Z')),
    )
    expect(lastDay.agreement).toMatchObject({ status: 'in_force', version: 1 })
    expect(lastDay.terms?.version).toBe(1)
    // On its first day, the new version is the agreement and the one it followed is replaced.
    const later = value(
      await getStaffFirm(kit.db, (await as()).rights, HELIANTHE, new Date('2027-01-02T10:00:00Z')),
    )
    expect(later.versions.map((v) => [v.version, v.state])).toEqual([
      [2, 'in_force'],
      [1, 'replaced'],
    ])
    expect(later.terms?.version).toBe(2)
    // The rates of the day: version 1's before, version 2's from its first day.
    expect(firm.rates.find((r) => r.shareClassId === VCE3)?.retrocessionBp).toBe(81)
    // Version 2 was saved above at 48 % of the 1,80 % fee: 86 bp of the NAV, the stored unit.
    expect(later.rates.find((r) => r.shareClassId === VCE3)?.retrocessionBp).toBe(86)
  })

  it('lists for the firm head the version to come at the top, never two « en vigueur »', async () => {
    const head = (await as(NADIA, 'partner')).rights
    const before = value(await getFirmDocuments(kit.db, head, null, NOW))
    // Version 2 is listed from the day it is recorded, « À venir » (D2 v188 `PAR-51-a-venir`, 7 a);
    // version 1 stays the one in force until 31/12/2026, and says what replaces it.
    expect(before.agreements.map((a) => [a.version, a.status, a.endsOn])).toEqual([
      [2, 'upcoming', '2029-01-14'],
      [1, 'in_force', '2026-12-31'],
    ])
    expect(before.agreements[1]?.replacedBy).toEqual({ version: 2, startsOn: '2027-01-01' })
    // PAR-60 « Cabinet » (7 b): the end of the version in force, and the next one.
    const cabinet = value(await getFirm(kit.db, head, null, NOW))
    expect(cabinet.agreement).toMatchObject({
      inForce: true,
      validUntil: '2026-12-31',
      next: { version: 2, signedOn: '2026-11-26', startsOn: '2027-01-01' },
    })
    const lastDay = value(
      await getFirmDocuments(kit.db, head, null, new Date('2026-12-31T12:00:00Z')),
    )
    expect(lastDay.agreements.map((a) => [a.version, a.status])).toEqual([
      [2, 'upcoming'],
      [1, 'in_force'],
    ])
    const after = value(
      await getFirmDocuments(kit.db, head, null, new Date('2027-01-02T10:00:00Z')),
    )
    expect(after.agreements.map((a) => [a.version, a.status])).toEqual([
      [2, 'in_force'],
      [1, 'ended'],
    ])
    expect(after.agreements[1]?.replacedBy).toEqual({ version: 2, startsOn: '2027-01-01' })
    const later = value(await getFirm(kit.db, head, null, new Date('2027-01-02T10:00:00Z')))
    expect(later.agreement).toMatchObject({ inForce: true, validUntil: '2029-01-14', next: null })
    // A draft to come beside the version in force (D3 `BO-51-convention-etats`, 8) is never the
    // firm's « Version suivante », nor the end of the one in force. Rolled back after.
    class Rollback extends Error {}
    let withDraft: Awaited<ReturnType<typeof getFirm>> | undefined
    await kit.db
      .transaction(async (tx) => {
        await tx.insert(t.distributionTerms).values({
          adviserFirmId: HELIANTHE,
          version: 3,
          signedOn: '2027-01-02',
          startsOn: '2027-06-01',
          status: 'draft',
          model: 'retrocession',
          invoicingMode: 'self_billing',
        })
        withDraft = await getFirm(
          tx as unknown as typeof kit.db,
          head,
          null,
          new Date('2027-01-02T10:00:00Z'),
        )
        throw new Rollback()
      })
      .catch((e: unknown) => {
        if (!(e instanceof Rollback)) throw e
      })
    expect(withDraft?.ok && withDraft.value.agreement).toMatchObject({
      validUntil: '2029-01-14',
      next: null,
    })
  })

  it("gives the partner's and the run's terms of today, never the one to come", async () => {
    const w = await as()
    const key = await dropped()
    value(
      await saveAgreementVersion(kit.db, w, storage, HELIANTHE, {
        key,
        signedOn: '2026-12-01',
        startsOn: '2028-06-01',
        rates: rates(),
      }),
    )
    // From version 2's first day, its terms, but the agreement's first day stays version 1's:
    // a statement's period is never cut by an amendment.
    expect(await termsOf(kit.db, HELIANTHE, '2026-12-31')).toMatchObject({ version: 1 })
    expect(await termsOf(kit.db, HELIANTHE, '2027-01-02')).toMatchObject({
      version: 2,
      startsOn: '2027-01-01',
      firstDay: '2026-01-15',
    })
    const today = parisDay(new Date())
    const terms = await termsOf(kit.db, HELIANTHE)
    expect(terms?.version).not.toBe(3)
    expect(terms && terms.startsOn <= today && (!terms.endsOn || terms.endsOn >= today)).toBe(true)
  })

  it("keeps the agreement's term: no version past its last day, none stretched beyond it", async () => {
    const w = await as()
    const d = value(await nextAgreementVersion(kit.db, w.rights, VAUCLAIR, NOW))
    expect(d.follows).toMatchObject({ version: 1, endsOn: '2028-02-29' })
    const up = value(
      await prepareAgreementUpload(kit.db, w, storage, VAUCLAIR, {
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    await storage.write(up.key, PDF, 'application/pdf')
    const entry = (startsOn: string) => ({
      key: up.key,
      signedOn: '2026-12-01',
      startsOn,
      rates: d.classes.map((c) => ({
        shareClassId: c.shareClassId,
        entryFeeCapBp: c.entryFeeCapBp,
        retrocessionBp: c.retrocessionBp,
      })),
    })
    // A first day after the agreement's last is a renewal, not a version that follows.
    expect(
      refusal(await saveAgreementVersion(kit.db, w, storage, VAUCLAIR, entry('2028-03-01'))),
    ).toMatchObject({ fields: { startsOn: 'after_agreement_end' } })
    const saved = value(
      await saveAgreementVersion(kit.db, w, storage, VAUCLAIR, entry('2027-06-01')),
    )
    expect(saved.follows).toEqual({ version: 1, endsOn: '2027-05-31' })
    const [v1, v2] = await versions(VAUCLAIR)
    expect(v1).toMatchObject({ version: 1, endsOn: '2027-05-31' })
    // The amendment ends with the agreement, and so do its rates: nothing is paid after it.
    expect(v2).toMatchObject({ version: 2, startsOn: '2027-06-01', endsOn: '2028-02-29' })
    const rows = await kit.db
      .select()
      .from(t.distributionAgreement)
      .where(eq(t.distributionAgreement.adviserFirmId, VAUCLAIR))
    const fresh = rows.filter((r) => r.startsOn === '2027-06-01')
    expect(fresh.length).toBeGreaterThan(0)
    expect(fresh.every((r) => r.endsOn === '2028-02-29')).toBe(true)
    expect(rows.every((r) => r.endsOn !== null && r.endsOn <= '2028-02-29')).toBe(true)
    // The signed file is the firm's own: a version never points at another firm's.
    const [helianthe] = (await versions()).filter((v) => v.signedDocumentId)
    await expect(
      kit.db
        .update(t.distributionTerms)
        .set({ signedDocumentId: helianthe?.signedDocumentId ?? null })
        .where(eq(t.distributionTerms.id, v2?.id ?? '')),
    ).rejects.toThrow()
  })

  it("serves the file the firm signed as the version's PDF, to the middle office and the firm head", async () => {
    const [, v2] = await versions()
    if (!v2) throw new Error('version 2 not saved')
    const staff = value(
      await staffAgreementPdf(kit.db, (await as()).rights, HELIANTHE, v2.id, 'fr', storage, NOW),
    )
    expect(Buffer.from(staff.bytes).equals(PDF)).toBe(true)
    expect(staff.fileName).toBe('convention-helianthe-v2-signee.pdf')
    // The firm's own file stays with those who run the retrocessions: sales read it rendered.
    const sales = value(
      await staffAgreementPdf(
        kit.db,
        (await as(PEOPLE.sales)).rights,
        HELIANTHE,
        v2.id,
        'fr',
        storage,
        NOW,
      ),
    )
    expect(Buffer.from(sales.bytes).equals(PDF)).toBe(false)
    expect(Buffer.from(sales.bytes).subarray(0, 5).toString()).toBe('%PDF-')
    const firm = value(
      await agreementPdf(kit.db, (await as(NADIA, 'partner')).rights, v2.id, 'fr', storage, NOW),
    )
    expect(Buffer.from(firm.bytes).equals(PDF)).toBe(true)
    // Each read traced.
    const reads = await kit.db
      .select()
      .from(t.documentAccess)
      .where(eq(t.documentAccess.documentId, v2.signedDocumentId as string))
    expect(reads).toHaveLength(2)
    // The seed's version keeps its rendered PDF.
    const [v1] = await versions()
    const rendered = value(
      await staffAgreementPdf(
        kit.db,
        (await as()).rights,
        HELIANTHE,
        v1?.id ?? '',
        'fr',
        storage,
        NOW,
      ),
    )
    expect(Buffer.from(rendered.bytes).subarray(0, 5).toString()).toBe('%PDF-')
    expect(Buffer.from(rendered.bytes).equals(PDF)).toBe(false)
  })
})
