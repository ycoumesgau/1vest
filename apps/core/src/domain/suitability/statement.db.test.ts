import { createHash, randomUUID } from 'node:crypto'
import { and, desc, eq, sql } from 'drizzle-orm'
import { PDFDocument } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authorize } from '../access/authorize'
import * as t from '../db/schema'
import { downloadUrl } from '../documents/service'
import { memoryStorage, type Storage, StorageUnavailable } from '../documents/storage'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { createDraft } from '../subscriptions/service'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import type { Answers } from './appropriateness'
import { eltifAssessment } from './preferences'
import {
  acknowledgeResult,
  appropriatenessOf,
  changePreferences,
  PREFERENCES_CHANGED,
  REFUSAL_PARAMETER,
  saveTestDraft,
  takeTest,
  testPassed,
} from './service'
import { STATEMENT_CATEGORY, statementFacts } from './statement'

/**
 * The suitability statement of an ELTIF sold directly (30(1); D1 `DocAdequation`): filed in
 * « Mes documents » after the test, suitable or not; generated again with the express consent,
 * both versions kept; none for a fund that is not an ELTIF, nor for a house refusal.
 */
let kit: Kit
const storage = memoryStorage()
const EPIC_A1 = shareClassId('vyc-onevest-yield-credit', 'A1')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const FR = { user: randomUUID(), holder: randomUUID() }
const EN = { user: randomUUID(), holder: randomUUID() }
/** Two more users of FR's holder: one who fills the file, one who only reads. */
const PREPARER = randomUUID()
const VIEWER = randomUUID()

/** Every knowledge answer right for an evergreen fund (VYC), some experience, a loss bearable. */
const GOOD: Answers = {
  K1: 'c',
  K2: 'c',
  K3: 'a',
  K4: 'b',
  K5: 'a',
  E1: ['shares', 'funds'],
  E2: '1_2',
  E3: '5k_20k',
  E4: 'no',
  O1: 'yes',
  O2: 'limited',
  O3: 'long_term_growth',
  // #35: no sustainability preference; an ELTIF's test asks it, another fund's drops it.
  S1: 'no',
}

/** A direct investor with an approved file, in a language. */
async function directInvestor(
  ids: { user: string; holder: string },
  locale: 'fr' | 'en',
  tag: string = locale,
) {
  const personId = randomUUID()
  await kit.db.insert(t.person).values({
    id: personId,
    civility: 'Mme',
    firstNames: 'Inès',
    lastName: `Démo-Déclaration-${tag}`,
    birthDate: '1991-07-22',
    nationalities: ['FR'],
  })
  await kit.db.insert(t.appUser).values({
    id: ids.user,
    email: `demo.mailbox+statement-${tag}@example.test`,
    audience: 'investor',
    displayName: `Inès Démo-Déclaration-${tag}`,
    personId,
    locale,
  })
  await kit.db
    .insert(t.holder)
    .values({ id: ids.holder, type: 'person', personId, channelOfOrigin: 'direct' })
  await kit.db.insert(t.accessGrant).values({
    userId: ids.user,
    scope: 'holder',
    holderId: ids.holder,
    role: 'signatory',
    startsAt: new Date('2026-01-01'),
  })
  await kit.db.insert(t.investorFile).values({
    holderId: ids.holder,
    version: 1,
    isCurrent: 'yes',
    status: 'approved',
    vigilanceLevel: 'standard',
    approvedBy: PEOPLE.compliance,
    approvedAt: new Date('2026-01-10'),
    nextReviewAt: '2029-01-10',
  })
}

beforeAll(async () => {
  kit = await openKit()
  await directInvestor(FR, 'fr')
  await directInvestor(EN, 'en')
  for (const [id, role] of [
    [PREPARER, 'preparer'],
    [VIEWER, 'viewer'],
  ] as const) {
    await kit.db.insert(t.appUser).values({
      id,
      email: `demo.mailbox+statement-${role}@example.test`,
      audience: 'investor',
      displayName: `Démo ${role}`,
    })
    await kit.db.insert(t.accessGrant).values({
      userId: id,
      scope: 'holder',
      holderId: FR.holder,
      role,
      startsAt: new Date('2026-01-01'),
    })
  }
}, 180_000)
afterAll(async () => kit?.close())

const order = async (who: typeof FR, shareClass = EPIC_A1) =>
  value(
    await createDraft(kit.db, await kit.as(who.user, 'investor'), {
      holderId: who.holder,
      shareClassId: shareClass,
      amount: 2_500_000,
    }),
  ).id
const statements = (subscriptionId: string) =>
  kit.db
    .select()
    .from(t.document)
    .where(
      and(
        eq(t.document.subscriptionId, subscriptionId),
        eq(t.document.category, STATEMENT_CATEGORY),
      ),
    )
    .orderBy(t.document.createdAt)
const currentFile = async (holderId: string) =>
  (
    await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  )[0]?.id
const n10 = async (documentId: string) =>
  (
    await kit.db
      .select({ to: t.notification.recipientUserId })
      .from(t.notification)
      .where(and(eq(t.notification.code, 'N10'), eq(t.notification.subjectId, documentId)))
  ).map((r) => r.to)
const pagesOf = async (key: string) =>
  (await PDFDocument.load(storage.objects.get(key) as Buffer)).getPageCount()

describe('the suitability statement', () => {
  it('is filed after a suitable test, in the investor’s documents, and tied to the result', async () => {
    const id = await order(FR)
    const result = value(
      await takeTest(kit.db, await kit.as(FR.user, 'investor'), id, GOOD, storage),
    )
    const [doc, ...more] = await statements(id)
    const bytes = storage.objects.get(doc?.storageKey as string) as Buffer
    expect([
      more.length,
      result.result,
      result.reportDocumentId,
      doc?.class,
      doc?.investorFileId,
      doc?.visibility,
      doc?.holderId,
      doc?.mimeType,
      doc?.language,
      doc?.title,
      doc?.pageCount,
      doc?.sizeBytes,
      doc?.sha256,
    ]).toEqual([
      0,
      'appropriate',
      doc?.id,
      'personal',
      null,
      'holder',
      FR.holder,
      'application/pdf',
      'fr',
      'Déclaration d’adéquation, 1vest Yield Credit',
      // #35: its fifth line, sustainability, runs it to two pages, « À retenir » on the second.
      2,
      bytes.length,
      createHash('sha256').update(bytes).digest('hex'),
    ])
    // The investor can open it from « Mes documents ».
    const { url } = value(
      await downloadUrl(kit.db, await kit.as(FR.user, 'investor'), storage, doc?.id as string),
    )
    expect(Boolean(doc?.storageKey) && url.includes(doc?.storageKey as string)).toBe(true)
    const [taken] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, id),
          eq(t.timelineEvent.action, 'suitability.test_taken'),
        ),
      )
    expect(taken?.after).toMatchObject({ result: 'appropriate', statementId: doc?.id })
  })

  it('is filed for a not-suitable result, then again with the consent, both versions kept', async () => {
    const id = await order(FR)
    const as = () => kit.as(FR.user, 'investor')
    const first = value(await takeTest(kit.db, await as(), id, { ...GOOD, O2: 'none' }, storage))
    expect(first.result).toBe('warning')
    const consented = value(await acknowledgeResult(kit.db, await as(), id, storage))
    const docs = await statements(id)
    expect([
      docs.length,
      first.reportDocumentId,
      consented.reportDocumentId,
      await pagesOf(docs[1]?.storageKey as string),
    ]).toEqual([2, docs[0]?.id, docs[1]?.id, 2])
    const [row] = await kit.db
      .select({ report: t.suitability.reportDocumentId })
      .from(t.suitability)
      .where(eq(t.suitability.id, first.id))
    const [ack] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, id),
          eq(t.timelineEvent.action, 'suitability.warning_acknowledged'),
        ),
      )
    // Each version is on the holder's timeline, the second marked as carrying the consent.
    const added = await kit.db
      .select({ subjectId: t.timelineEvent.subjectId, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.holderId, FR.holder), eq(t.timelineEvent.action, 'document.added')),
      )
    const versions = docs.map(
      (d) => added.find((e) => e.subjectId === d.id)?.after as Record<string, unknown> | undefined,
    )
    expect([row?.report, ack?.after, versions]).toEqual([
      docs[1]?.id,
      { attempt: 1, statementId: docs[1]?.id },
      docs.map((_, i) => ({
        category: STATEMENT_CATEGORY,
        subscriptionId: id,
        suitabilityId: first.id,
        withConsent: i === 1,
      })),
    ])
  })

  it('is in the investor’s language', async () => {
    const id = await order(EN)
    value(await takeTest(kit.db, await kit.as(EN.user, 'investor'), id, GOOD, storage))
    const [doc] = await statements(id)
    expect([doc?.language, doc?.title]).toEqual(['en', 'Suitability statement, 1vest Yield Credit'])
  })

  it('is not filed for a fund that is not an ELTIF; a house refusal states the assessment', async () => {
    const vce = await order(FR, VCE3_A)
    const standard = value(
      await takeTest(
        kit.db,
        await kit.as(FR.user, 'investor'),
        vce,
        { ...GOOD, K1: 'c', K5: 'a' },
        storage,
      ),
    )
    await kit.db
      .insert(t.parameter)
      .values({ key: REFUSAL_PARAMETER, value: 5 })
      .onConflictDoUpdate({ target: t.parameter.key, set: { value: 5 } })
    const refused = await order(EN)
    const blocked = value(
      await takeTest(
        kit.db,
        await kit.as(EN.user, 'investor'),
        refused,
        { ...GOOD, K1: 'a' },
        storage,
      ),
    )
    await kit.db.delete(t.parameter).where(eq(t.parameter.key, REFUSAL_PARAMETER))
    // The refusal closes the fund to her while it is valid: expired, for the tests below.
    await kit.db
      .update(t.suitability)
      .set({ validUntil: '2026-01-01' })
      .where(eq(t.suitability.subscriptionId, refused))
    // Nor at the acceptance of a warning on a fund that is not an ELTIF.
    const warned = await order(FR, VCE3_A)
    const fr = () => kit.as(FR.user, 'investor')
    const warning = value(
      await takeTest(
        kit.db,
        await fr(),
        warned,
        { ...GOOD, K1: 'c', K5: 'a', E1: ['none'], E2: '0' },
        storage,
      ),
    )
    const accepted = value(await acknowledgeResult(kit.db, await fr(), warned, storage))
    const [refusedDoc, ...more] = await statements(refused)
    const text = (
      await PDFDocument.load(storage.objects.get(refusedDoc?.storageKey as string) as Buffer)
    ).getTitle()
    expect([
      standard.result,
      standard.reportDocumentId,
      (await statements(vce)).length,
      warning.result,
      accepted.reportDocumentId,
      (await statements(warned)).length,
      blocked.result,
      blocked.reportDocumentId,
      more.length,
      text,
    ]).toEqual([
      'appropriate',
      null,
      0,
      'warning',
      null,
      0,
      'blocked',
      refusedDoc?.id,
      0,
      'Suitability statement, 1vest Yield Credit',
    ])
    // Every part matched: the statement says suitable, as assessed; the refusal is the house's.
    const facts = await kit.db.transaction(async (tx) => {
      const [row] = await tx.select().from(t.suitability).where(eq(t.suitability.id, blocked.id))
      return statementFacts(
        tx,
        await kit.as(EN.user, 'investor'),
        row as typeof t.suitability.$inferSelect,
        false,
      )
    })
    expect(facts.suitable).toBe(true)
  })
  it('reads the investor from the file’s declarations first, then from the person', async () => {
    const id = await order(FR)
    const w = await kit.as(FR.user, 'investor')
    const result = value(await takeTest(kit.db, w, id, GOOD, storage))
    const facts = (consent = false) =>
      kit.db.transaction(async (tx) => {
        const [row] = await tx.select().from(t.suitability).where(eq(t.suitability.id, result.id))
        const at = consent ? { warningAcknowledgedAt: new Date('2026-11-25T10:21:00Z') } : {}
        return statementFacts(
          tx,
          w,
          { ...(row as typeof t.suitability.$inferSelect), ...at },
          consent,
        )
      })
    const before = await facts()
    expect([
      before.investor.lastName,
      before.investor.address,
      before.financial,
      before.fund.unitMatching,
    ]).toEqual([
      'Démo-Déclaration-fr',
      null,
      { income: undefined, wealth: undefined, assets: undefined },
      // Read from the fund: no seed fund's rules allow units to be matched.
      false,
    ])
    // The test comes before the file is confirmed (INV-48): its blocks hold the declarations.
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, FR.holder))
    const address = {
      line1: '12 allée des Tilleuls',
      postalCode: '29000',
      city: 'Quimper',
      country: 'FR',
    }
    await kit.db.insert(t.fileBlock).values([
      {
        investorFileId: file?.id as string,
        kind: 'identity',
        version: 1,
        data: { civility: 'Mme', firstNames: 'Inès, Marie', lastName: 'Kervella' },
        source: 'holder',
      },
      {
        investorFileId: file?.id as string,
        kind: 'contact',
        version: 1,
        data: { address },
        source: 'holder',
      },
      {
        investorFileId: file?.id as string,
        kind: 'wealth_and_source_of_funds',
        version: 1,
        data: {
          incomeBand: '50k_to_100k',
          netWealthBand: '150k_to_300k',
          financialAssetsBand: '100k_to_150k',
        },
        source: 'holder',
      },
    ])
    const after = await facts()
    expect([
      after.investor.firstNames,
      after.investor.lastName,
      after.investor.birthDate,
      after.investor.address,
      after.financial,
    ]).toEqual([
      'Inès, Marie',
      'Kervella',
      '1991-07-22',
      address,
      { income: '50k_to_100k', wealth: '150k_to_300k', assets: '100k_to_150k' },
    ])
    // Neither a previous file's later block, nor what another party entered and the holder has
    // not confirmed, is the holder's declaration.
    const previous = randomUUID()
    await kit.db.insert(t.investorFile).values({
      id: previous,
      holderId: FR.holder,
      version: 0,
      status: 'approved',
    })
    await kit.db.insert(t.fileBlock).values([
      {
        investorFileId: previous,
        kind: 'contact',
        version: 3,
        data: { address: { ...address, city: 'Brest', postalCode: '29200' } },
        source: 'holder',
      },
      {
        investorFileId: file?.id as string,
        kind: 'identity',
        version: 2,
        data: { civility: 'Mme', firstNames: 'Inès', lastName: 'Saisie-Par-Autrui' },
        source: 'backoffice_from_email',
      },
    ])
    await kit.db
      .update(t.fileBlock)
      .set({ supersededAt: new Date() })
      .where(
        and(
          eq(t.fileBlock.investorFileId, file?.id as string),
          eq(t.fileBlock.kind, 'identity'),
          eq(t.fileBlock.version, 1),
        ),
      )
    const later = await facts(true)
    expect([
      later.investor.lastName,
      later.investor.address,
      later.consent?.name.replace(/\u00a0/g, ' '),
    ]).toEqual(['Kervella', address, 'Inès Kervella'])
  })

  it('is read as the holder’s other documents; only the holder takes the test and consents', async () => {
    const id = await order(FR)
    const as = () => kit.as(FR.user, 'investor')
    value(await takeTest(kit.db, await as(), id, { ...GOOD, O2: 'none' }, storage))
    value(await acknowledgeResult(kit.db, await as(), id, storage))
    const docs = await statements(id)
    const reads = async (user: string, documentId: string) =>
      (
        await authorize(kit.db, (await kit.as(user, 'investor')).rights, 'document.read', {
          kind: 'document',
          id: documentId,
        })
      ).allowed
    // A preparer opens and fills an order, yet the test and the consent are the holder's
    // (INV-46, INV-47): refused before anything is read of the order.
    const prepared = value(
      await createDraft(kit.db, await kit.as(PREPARER, 'investor'), {
        holderId: FR.holder,
        shareClassId: EPIC_A1,
        amount: 2_500_000,
      }),
    ).id
    const byPreparer = await takeTest(
      kit.db,
      await kit.as(PREPARER, 'investor'),
      prepared,
      { ...GOOD, O2: 'none' },
      storage,
    )
    const draftByPreparer = await saveTestDraft(
      kit.db,
      await kit.as(PREPARER, 'investor'),
      prepared,
      {
        answers: { K1: 'a' },
      },
    )
    const consentByPreparer = await acknowledgeResult(
      kit.db,
      await kit.as(PREPARER, 'investor'),
      prepared,
      storage,
    )
    expect([
      docs.length,
      (await n10(docs[0]?.id as string)).sort(),
      (await n10(docs[1]?.id as string)).sort(),
      await reads(PREPARER, docs[0]?.id as string),
      await reads(VIEWER, docs[0]?.id as string),
      byPreparer.ok ? 'ok' : byPreparer.status,
      consentByPreparer.ok ? 'ok' : consentByPreparer.status,
      draftByPreparer.ok ? 'ok' : draftByPreparer.status,
    ]).toEqual([2, [PREPARER, VIEWER].sort(), [PREPARER, VIEWER].sort(), true, true, 403, 403, 403])
  })

  it('stores no result when its statement cannot be written, nor without a bucket', async () => {
    const failing: Storage = {
      ...storage,
      write: async () => {
        throw new Error('storage: write 500')
      },
    }
    const id = await order(FR)
    const w = await kit.as(FR.user, 'investor')
    await expect(takeTest(kit.db, w, id, GOOD, failing)).rejects.toThrow('write 500')
    await expect(takeTest(kit.db, w, id, GOOD, null)).rejects.toBeInstanceOf(StorageUnavailable)
    const results = await kit.db
      .select({ id: t.suitability.id })
      .from(t.suitability)
      .where(eq(t.suitability.subscriptionId, id))
    // A fund that is not an ELTIF writes nothing, and needs no bucket.
    const vce = await order(FR, VCE3_A)
    const standard = await takeTest(kit.db, w, vce, { ...GOOD, K1: 'c', K5: 'a' }, null)
    // The consent without a bucket is refused the same way, and stays unrecorded.
    const warned = await order(FR)
    const warning = value(await takeTest(kit.db, w, warned, { ...GOOD, O2: 'none' }, storage))
    await expect(acknowledgeResult(kit.db, w, warned, null)).rejects.toBeInstanceOf(
      StorageUnavailable,
    )
    const [after] = await kit.db
      .select({ at: t.suitability.warningAcknowledgedAt })
      .from(t.suitability)
      .where(eq(t.suitability.id, warning.id))
    expect([
      results.length,
      (await statements(id)).length,
      standard.ok,
      after?.at,
      (await statements(warned)).length,
    ]).toEqual([0, 0, true, null, 1])
  })

  it('keeps a declared address only when whole, and still issues the statement', async () => {
    const file = (await currentFile(EN.holder)) as string
    await kit.db.insert(t.fileBlock).values({
      investorFileId: file,
      kind: 'contact',
      version: 1,
      data: {
        address: {
          line1: '3 rue des Lices',
          postalCode: '35000',
          city: 'Rennes',
          country: 'France',
        },
      },
      source: 'holder',
    })
    const id = await order(EN)
    const w = await kit.as(EN.user, 'investor')
    const result = value(await takeTest(kit.db, w, id, GOOD, storage))
    const facts = await kit.db.transaction(async (tx) => {
      const [row] = await tx.select().from(t.suitability).where(eq(t.suitability.id, result.id))
      return statementFacts(tx, w, row as typeof t.suitability.$inferSelect, false)
    })
    expect([facts.investor.address, (await statements(id)).length]).toEqual([null, 1])
  })
})

/** #35: sustainability preferences in an ELTIF's suitability test (D1 (suite) v35). */
describe('sustainability preferences', () => {
  const WANTS: Answers = { ...GOOD, S1: 'yes', S2: ['sfdr'], S2_sfdr: '10' }
  const passed = (id: string) => kit.db.transaction((tx) => testPassed(tx, id))
  const holderOf = async () => {
    const ids = { user: randomUUID(), holder: randomUUID() }
    await directInvestor(ids, 'fr', ids.user.slice(0, 8))
    return ids
  }

  it('is asked of an ELTIF only, S2 after « Oui », each detail of its criterion', async () => {
    const who = await holderOf()
    const me = await kit.as(who.user, 'investor')
    const id = await order(who)
    expect(value(await appropriatenessOf(kit.db, me, id)).ask.slice(-2)).toEqual(['S1', 'S2'])
    const { S1: _, ...without } = GOOD
    const refused = (a: Answers) => takeTest(kit.db, me, id, a, storage)
    expect(await refused(without)).toMatchObject({ ok: false, fields: { S1: 'required' } })
    expect(await refused({ ...GOOD, S1: 'yes' })).toMatchObject({
      ok: false,
      fields: { S2: 'required' },
    })
    expect(await refused({ ...GOOD, S1: 'yes', S2: ['sfdr', 'pai'] })).toMatchObject({
      ok: false,
      fields: { S2_sfdr: 'required', S2_pai: 'required' },
    })
    expect(await refused({ ...WANTS, S2_sfdr: '15' })).toMatchObject({
      ok: false,
      fields: { S2_sfdr: 'required' },
    })
    // A detail of a criterion not chosen, and S2 after « Non », are dropped.
    const taken = value(
      await takeTest(kit.db, me, id, { ...GOOD, S2: ['pai'], S2_taxonomy: '5' }, storage),
    )
    expect(Object.keys(taken.answers ?? {}).filter((k) => k.startsWith('S'))).toEqual(['S1'])
    // Another fund's test keeps none of it.
    const other = await order(who, VCE3_A)
    const plain = value(
      await takeTest(kit.db, me, other, { ...GOOD, K1: 'c', K5: 'a', ...WANTS }, storage),
    )
    expect(Object.keys(plain.answers ?? {}).filter((k) => k.startsWith('S'))).toEqual([])
    expect(value(await appropriatenessOf(kit.db, me, other)).ask).not.toContain('S1')
  })

  it('never makes the fund « non adapté »; she adapts her preferences for the order, recorded', async () => {
    const who = await holderOf()
    const me = await kit.as(who.user, 'investor')
    const id = await order(who)
    const taken = value(await takeTest(kit.db, me, id, WANTS, storage))
    expect([taken.result, taken.reasons]).toEqual(['appropriate', []])
    const read = value(await appropriatenessOf(kit.db, me, id)).latest
    expect(read?.sustainability).toEqual({
      preferences: { sfdr: 10 },
      gaps: ['sfdr'],
      commitments: { taxonomy: null, sfdr: null, pai: null, publishedOn: null },
      adaptedAt: null,
    })
    // The order does not go on before her adaptation, nor with a bare acknowledgement.
    expect(await passed(id)).toBe('sustainability_adaptation_required')
    expect(await acknowledgeResult(kit.db, me, id, storage)).toMatchObject({
      ok: false,
      fields: { sustainability: 'required' },
    })
    expect(await statements(id)).toHaveLength(1)
    const later = await kit.as(who.user, 'investor', new Date(Date.now() + 60_000))
    const done = value(
      await acknowledgeResult(kit.db, later, id, storage, { sustainability: true }),
    )
    expect([done.sustainabilityAdaptedAt?.getTime(), done.warningAcknowledgedAt]).toEqual([
      later.now.getTime(),
      null,
    ])
    expect(await passed(id)).toBeNull()
    // Her statement is issued again, « complétée à », the first kept.
    const [first, second] = await statements(id)
    expect([Boolean(first), second?.id]).toEqual([true, done.reportDocumentId])
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, id),
          eq(t.timelineEvent.action, 'suitability.sustainability_adapted'),
        ),
      )
    expect(line?.after).toEqual({ attempt: 1, criteria: ['sfdr'], statementId: second?.id })
    // Nothing left to give.
    expect(
      await acknowledgeResult(kit.db, later, id, storage, { sustainability: true }),
    ).toMatchObject({ ok: false, status: 409 })
    // Another user of the holder, who fills her file, does not adapt them for her.
    await kit.db.insert(t.accessGrant).values({
      userId: PREPARER,
      scope: 'holder',
      holderId: who.holder,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    // An order that user opened for her: the right to fill it holds, the adaptation is still
    // hers, refused before anything is read of it.
    const id2 = value(
      await createDraft(kit.db, await kit.as(PREPARER, 'investor'), {
        holderId: who.holder,
        shareClassId: EPIC_A1,
        amount: 2_500_000,
      }),
    ).id
    expect(
      await acknowledgeResult(kit.db, await kit.as(PREPARER, 'investor'), id2, storage, {
        sustainability: true,
      }),
    ).toMatchObject({ ok: false, status: 403 })
  })

  it('asks both boxes of a result not suitable, and keeps her preferences for her next ELTIF', async () => {
    const who = await holderOf()
    const me = await kit.as(who.user, 'investor')
    const id = await order(who)
    const taken = value(await takeTest(kit.db, me, id, { ...WANTS, O2: 'none' }, storage))
    expect(taken.result).toBe('warning')
    expect(await acknowledgeResult(kit.db, me, id, storage)).toMatchObject({
      ok: false,
      fields: { sustainability: 'required' },
    })
    expect(await passed(id)).toBe('acknowledgement_required')
    const done = value(await acknowledgeResult(kit.db, me, id, storage, { sustainability: true }))
    expect([Boolean(done.warningAcknowledgedAt), Boolean(done.sustainabilityAdaptedAt)]).toEqual([
      true,
      true,
    ])
    expect(await passed(id)).toBeNull()
    // A test of another fund in between holds no preferences: it does not hide hers.
    const plain = await order(who, VCE3_A)
    const after = await kit.as(who.user, 'investor', new Date(Date.now() + 120_000))
    const between = value(
      await takeTest(kit.db, after, plain, { ...GOOD, K1: 'c', K5: 'a' }, storage),
    )
    expect([between.result, 'S1' in (between.answers ?? {})]).toEqual(['appropriate', false])
    // Her next ELTIF order: her preferences are kept, neither S1 nor S2 is asked again.
    const next = await order(who)
    const state = value(await appropriatenessOf(kit.db, me, next))
    expect(state.ask.filter((q) => q.startsWith('S'))).toEqual([])
    const { S1: _a, S2: _b, S2_sfdr: _c, ...rest } = WANTS
    const again = value(await takeTest(kit.db, me, next, { ...rest, O1: 'yes' }, storage))
    expect([again.answers?.S1, again.answers?.S2, again.answers?.S2_sfdr]).toEqual([
      'yes',
      ['sfdr'],
      '10',
    ])
  })

  it('asks no adaptation of a refused result: nothing is written, nothing goes on', async () => {
    const who = await holderOf()
    const me = await kit.as(who.user, 'investor')
    const id = await order(who)
    await kit.db
      .insert(t.parameter)
      .values({ key: REFUSAL_PARAMETER, value: 5 })
      .onConflictDoUpdate({ target: t.parameter.key, set: { value: 5 } })
    const taken = value(await takeTest(kit.db, me, id, { ...WANTS, K1: 'a' }, storage))
    await kit.db.delete(t.parameter).where(eq(t.parameter.key, REFUSAL_PARAMETER))
    expect(taken.result).toBe('blocked')
    expect(await passed(id)).toBe('blocked')
    expect(
      await acknowledgeResult(kit.db, me, id, storage, { sustainability: true }),
    ).toMatchObject({ ok: false, status: 409 })
    const [row] = await kit.db.select().from(t.suitability).where(eq(t.suitability.id, taken.id))
    expect(row?.sustainabilityAdaptedAt).toBeNull()
    expect(await statements(id)).toHaveLength(1)
  })
})

describe('sustainability preferences changed from her file (#1110)', () => {
  const WANTS: Answers = { ...GOOD, S1: 'yes', S2: ['sfdr'], S2_sfdr: '10' }
  const passed = (id: string) => kit.db.transaction((tx) => testPassed(tx, id))
  const today = () => new Date().toISOString().slice(0, 10)

  it('needs a valid ELTIF assessment, is the holder’s in person, and answers 13 and 13 bis whole', async () => {
    const who = { user: randomUUID(), holder: randomUUID() }
    await directInvestor(who, 'fr', who.user.slice(0, 8))
    const me = await kit.as(who.user, 'investor')
    const change = (a: Answers, w = me) => changePreferences(kit.db, w, who.holder, a, storage)
    expect(await change({ S1: 'no' })).toMatchObject({ ok: false, status: 409 })
    expect(await eltifAssessment(kit.db, me.rights, who.holder, today())).toBeNull()
    const id = await order(who)
    value(await takeTest(kit.db, me, id, WANTS, storage))
    // Her own file shows the card; another's session, never.
    const other = await kit.as(PREPARER, 'investor')
    expect(await eltifAssessment(kit.db, me.rights, who.holder, today())).not.toBeNull()
    expect(await eltifAssessment(kit.db, other.rights, who.holder, today())).toBeNull()
    expect(await change({ S1: 'yes' })).toMatchObject({ ok: false, fields: { S2: 'required' } })
    expect(await change({ S1: 'yes', S2: ['sfdr', 5] as never, S2_sfdr: '10' })).toMatchObject({
      ok: false,
      fields: { S2: 'required' },
    })
    expect(await change({ S1: 'yes', S2: ['pai'] })).toMatchObject({
      ok: false,
      fields: { S2_pai: 'required' },
    })
    expect(await change({ S1: 'no' }, await kit.as(PREPARER, 'investor'))).toMatchObject({
      ok: false,
    })
    expect(await change({ S1: 'no' }, await kit.as(who.user, 'partner'))).toMatchObject({
      ok: false,
    })
    // Someone her file is shared with reads it, and still may not answer for her.
    await kit.db.insert(t.accessGrant).values({
      userId: VIEWER,
      scope: 'holder',
      holderId: who.holder,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    })
    const viewer = await kit.as(VIEWER, 'investor')
    expect(
      (await authorize(kit.db, viewer.rights, 'holder.read', { kind: 'holder', id: who.holder }))
        .allowed,
    ).toBe(true)
    expect(await change({ S1: 'no' }, viewer)).toMatchObject({ ok: false, status: 403 })
    expect(await eltifAssessment(kit.db, viewer.rights, who.holder, today())).toBeNull()
    // An entity's file she reads, as its contact: not hers in person, refused before anything.
    const lp = await kit.as(seedId('user', 'lp3-contact'), 'investor')
    const entity = seedId('holder', 'lp3-entity')
    expect(
      await authorize(kit.db, lp.rights, 'holder.read', { kind: 'holder', id: entity }),
    ).toMatchObject({
      allowed: true,
    })
    expect(await changePreferences(kit.db, lp, entity, { S1: 'no' }, storage)).toMatchObject({
      ok: false,
      status: 403,
    })
    const rows = await kit.db
      .select()
      .from(t.sustainabilityPreference)
      .where(eq(t.sustainabilityPreference.holderId, who.holder))
    expect(rows).toEqual([])
  })

  it('applies to her order still at its test and to her next ELTIF order; the result stays', async () => {
    const who = { user: randomUUID(), holder: randomUUID() }
    await directInvestor(who, 'fr', who.user.slice(0, 8))
    const me = await kit.as(who.user, 'investor')
    const id = await order(who)
    const taken = value(await takeTest(kit.db, me, id, WANTS, storage))
    const first = value(await acknowledgeResult(kit.db, me, id, storage, { sustainability: true }))
    expect(await passed(id)).toBeNull()
    const later = await kit.as(who.user, 'investor', new Date(Date.now() + 60_000))
    const changed = value(
      await changePreferences(
        kit.db,
        later,
        who.holder,
        // « Oui », PAI on climate; a share of a criterion not chosen is dropped.
        { S1: 'yes', S2: ['pai'], S2_pai: ['climate'], S2_sfdr: '10' },
        storage,
      ),
    )
    expect(changed.orders).toEqual([id])
    // The order at its test: the new preferences, a gap again, her adaptation no longer holds.
    const [row] = await kit.db.select().from(t.suitability).where(eq(t.suitability.id, taken.id))
    expect([row?.result, row?.validUntil, row?.sustainabilityAdaptedAt]).toEqual([
      taken.result,
      taken.validUntil,
      null,
    ])
    expect([row?.answers?.S2, row?.answers?.S2_pai, 'S2_sfdr' in (row?.answers ?? {})]).toEqual([
      ['pai'],
      ['climate'],
      false,
    ])
    expect(await passed(id)).toBe('sustainability_adaptation_required')
    // The order's own line: its result issued again, the criteria only.
    const [mine] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, PREFERENCES_CHANGED)),
      )
    expect((mine?.after as { criteria?: string[] } | undefined)?.criteria).toEqual(['pai'])
    const docs = await statements(id)
    expect([docs.length, docs.at(-1)?.id === first.reportDocumentId]).toEqual([3, false])
    // Her file: the assessment, her preferences as changed, when.
    const file = await eltifAssessment(kit.db, later.rights, who.holder, today())
    expect(file).toMatchObject({
      result: 'appropriate',
      preferences: { pai: ['climate'] },
      answeredAt: taken.doneAt,
      changedAt: later.now,
    })
    // Her next ELTIF order asks neither 13 nor 13 bis, and takes them.
    const next = await order(who)
    expect(value(await appropriatenessOf(kit.db, later, next)).ask).not.toContain('S1')
    const { S1: _a, S2: _b, S2_sfdr: _c, ...rest } = WANTS
    const again = value(await takeTest(kit.db, later, next, { ...rest, O1: 'yes' }, storage))
    expect([again.answers?.S1, again.answers?.S2, again.answers?.S2_pai]).toEqual([
      'yes',
      ['pai'],
      ['climate'],
    ])
    // « Non »: no preference, no gap.
    const after = await kit.as(who.user, 'investor', new Date(Date.now() + 120_000))
    value(await changePreferences(kit.db, after, who.holder, { S1: 'no', S2: ['pai'] }, storage))
    expect(await passed(id)).toBeNull()
    expect(
      (await eltifAssessment(kit.db, after.rights, who.holder, today()))?.preferences,
    ).toBeNull()
    // One line per change: the criteria, never the shares or the topics.
    const lines = await kit.db
      .select({ before: t.timelineEvent.before, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, who.holder),
          eq(t.timelineEvent.action, PREFERENCES_CHANGED),
        ),
      )
      .orderBy(t.timelineEvent.occurredAt)
    const sorted = (l?: { after: unknown }) => {
      const a = l?.after as { criteria: string[]; orders: string[] }
      return { ...a, orders: [...a.orders].sort() }
    }
    expect([lines[0]?.before, sorted(lines[0]), lines[1]?.before, sorted(lines[1])]).toEqual([
      { criteria: ['sfdr'] },
      { criteria: ['pai'], orders: [id] },
      { criteria: ['pai'] },
      { criteria: [], orders: [id, next].sort() },
    ])
  })

  it('leaves an order past its test, or refused, with the result and statement it has', async () => {
    const who = { user: randomUUID(), holder: randomUUID() }
    await directInvestor(who, 'fr', who.user.slice(0, 8))
    const me = await kit.as(who.user, 'investor')
    const open = await order(who)
    value(await takeTest(kit.db, me, open, WANTS, storage))
    const { S1: _a, S2: _b, S2_sfdr: _c, ...rest } = WANTS
    // Past its test: sent for her signature, its statement is the one she signs.
    const signing = await order(who)
    value(await takeTest(kit.db, me, signing, { ...rest, O1: 'yes' }, storage))
    await kit.db
      .update(t.subscription)
      .set({ status: 'awaiting_signature' })
      .where(eq(t.subscription.id, signing))
    // Refused: nothing goes on, the new preferences change nothing.
    const refused = await order(who)
    await kit.db
      .insert(t.parameter)
      .values({ key: REFUSAL_PARAMETER, value: 5 })
      .onConflictDoUpdate({ target: t.parameter.key, set: { value: 5 } })
    const blocked = value(
      await takeTest(kit.db, me, refused, { ...rest, O1: 'yes', K1: 'a' }, storage),
    )
    await kit.db.delete(t.parameter).where(eq(t.parameter.key, REFUSAL_PARAMETER))
    expect(blocked.result).toBe('blocked')
    // A test taken before question 13 existed: not given it.
    const older = await order(who)
    const before13 = value(await takeTest(kit.db, me, older, { ...rest, O1: 'yes' }, storage))
    await kit.db
      .update(t.suitability)
      .set({ answers: sql`${t.suitability.answers} - 'S1' - 'S2' - 'S2_sfdr'` })
      .where(eq(t.suitability.id, before13.id))
    const before = [(await statements(signing)).length, (await statements(refused)).length]
    const later = await kit.as(who.user, 'investor', new Date(Date.now() + 60_000))
    const changed = value(await changePreferences(kit.db, later, who.holder, { S1: 'no' }, storage))
    expect(changed.orders).toEqual([open])
    expect([(await statements(signing)).length, (await statements(refused)).length]).toEqual(before)
    const [row] = await kit.db.select().from(t.suitability).where(eq(t.suitability.id, blocked.id))
    expect(row?.answers?.S1).toBe('yes')
  })

  it('holds a warning once accepted, keeps her consent, leaves an expired result, and lets a fresher test win', async () => {
    const who = { user: randomUUID(), holder: randomUUID() }
    await directInvestor(who, 'fr', who.user.slice(0, 8))
    const me = await kit.as(who.user, 'investor')
    const id = await order(who)
    const warned = value(await takeTest(kit.db, me, id, { ...GOOD, O2: 'none' }, storage))
    expect(warned.result).toBe('warning')
    // Not accepted yet: no card, nothing to change.
    expect(await eltifAssessment(kit.db, me.rights, who.holder, today())).toBeNull()
    value(await acknowledgeResult(kit.db, me, id, storage))
    expect((await eltifAssessment(kit.db, me.rights, who.holder, today()))?.result).toBe('warning')
    // An order whose result has expired: left as it is.
    const stale = await order(who)
    const old = value(await takeTest(kit.db, me, stale, { ...GOOD, O1: 'yes' }, storage))
    await kit.db
      .update(t.suitability)
      .set({ validUntil: '2020-01-01' })
      .where(eq(t.suitability.id, old.id))
    const staleBefore = (await statements(stale)).length
    const later = await kit.as(who.user, 'investor', new Date(Date.now() + 60_000))
    const changed = value(
      await changePreferences(
        kit.db,
        later,
        who.holder,
        { S1: 'yes', S2: ['pai'], S2_pai: ['climate'] },
        storage,
      ),
    )
    expect(changed.orders).toEqual([id])
    expect((await statements(stale)).length).toBe(staleBefore)
    // The statement issued again keeps the consent she gave to the warning.
    const [issued] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'document.added'),
          sql`${t.timelineEvent.after}->>'suitabilityId' = ${warned.id}`,
        ),
      )
      .orderBy(desc(t.timelineEvent.occurredAt))
      .limit(1)
    expect((issued?.after as { withConsent?: boolean } | undefined)?.withConsent).toBe(true)
    // Her assessment expires; a fresher test asks 13 again, and its answer wins over the change.
    await kit.db
      .update(t.suitability)
      .set({ validUntil: '2020-01-01' })
      .where(eq(t.suitability.holderId, who.holder))
    const fresh = await order(who)
    const after = await kit.as(who.user, 'investor', new Date(Date.now() + 120_000))
    value(await takeTest(kit.db, after, fresh, { ...WANTS, O1: 'yes' }, storage))
    expect((await eltifAssessment(kit.db, after.rights, who.holder, today()))?.preferences).toEqual(
      {
        sfdr: 10,
      },
    )
  })
})
