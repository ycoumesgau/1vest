import { createHash } from 'node:crypto'
import { and, asc, desc, eq, inArray, notInArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { seedStatementKey } from '../documents/seed-documents'
import { memoryStorage, type Storage } from '../documents/storage'
import { centralise } from '../payments/centralisation'
import { lastRestore, listCentralisations, previewCentralisation } from '../reads/backoffice'
import { seedId } from '../seed/ids'
import { SEED_ORDERS } from '../seed/people'
import { firstClosedGate, gatePassed } from '../subscriptions/service'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { restoreCheckpoint } from './checkpoints'
import {
  CHECKPOINT_DOCUMENT_KEYS,
  type CheckpointDocumentKey,
  checkpointPaper,
  checkpointPdf,
} from './documents'
import { MONTCLAR } from './montclar'

/**
 * BO-94's checkpoints: the seed, then a prepared state, restored by an administrator. The retail
 * ones are S-A's order of client 1, before the back office's two gates and after them; the
 * institutional one is BO-42's file. The tests run in order: each restore starts from the last.
 */
let kit: Kit
/**
 * A checkpoint rests on the soft reset and asks no code (owner, 15 December 2026): the
 * environment sets none, and no call sends one.
 */
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
}
const admin = () => kit.as(PEOPLE.admin, 'backoffice')
type Subscription = typeof t.subscription.$inferSelect

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

// The orders beside the seed's past ones, which every restore keeps.
const subscriptions = () =>
  kit.db
    .select()
    .from(t.subscription)
    .where(notInArray(t.subscription.id, [...SEED_ORDERS]))
const checkpoints = async () =>
  (await kit.db.select().from(t.demoCheckpoint)).map((r) => [r.key, r.restoredBy])
const pendingHits = async () =>
  (
    await kit.db
      .select({ id: t.screeningHit.id })
      .from(t.screeningHit)
      .where(eq(t.screeningHit.decision, 'pending'))
  ).length
/** Calendar days between two instants, in Paris. */
const day = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
const days = (from: Date, to: Date) =>
  Math.round((Date.parse(day(to)) - Date.parse(day(from))) / 86_400_000)

describe('a demo checkpoint', () => {
  it('prepares client 1’s order signed, with both gates to do', async () => {
    // A statement of the seed rendered at a first read: rendered again after the restore.
    const rendered = seedStatementKey(seedId('holder', 'client-1'), '2026-09-30')
    await kit.storage.write(rendered, Buffer.from('%PDF-1.7'))
    const done = value(
      await restoreCheckpoint(
        kit.db,
        await admin(),
        'retail_to_check',
        { confirm: 'retail_to_check' },
        env,
        kit.storage,
      ),
    )
    // Its signed form is one object of the bucket, written again at each restore.
    const [form] = await kit.db
      .select({ key: t.document.storageKey })
      .from(t.document)
      .where(
        and(
          eq(t.document.subscriptionId, done.subscriptionId),
          eq(t.document.category, 'subscription_form'),
        ),
      )
    expect(form?.key).toBe('demo/checkpoints/client-1-subscription-form.pdf')
    expect(await kit.storage.read(rendered)).toBe(null)
    // The seed's six past orders come back with it, done, as the seed writes them.
    const past = await kit.db
      .select({
        id: t.subscription.id,
        status: t.subscription.status,
        ownerRole: t.subscription.ownerRole,
      })
      .from(t.subscription)
      .where(inArray(t.subscription.id, [...SEED_ORDERS]))
    expect(past.map((p) => [p.id, p.status, p.ownerRole]).sort()).toEqual(
      SEED_ORDERS.map((id) => [id, 'units_issued', 'none']).sort(),
    )
    const [sub, ...others] = await subscriptions()
    expect([others.length, sub?.id, sub?.status, sub?.amount, sub?.middleOfficeCheckedAt]).toEqual([
      0,
      done.subscriptionId,
      'under_review',
      2_000_000,
      null,
    ])
    const gates = await kit.db.transaction(async (tx) => [
      await gatePassed(tx, sub as Subscription, 'signature'),
      await gatePassed(tx, sub as Subscription, 'investor_file'),
    ])
    // Signed; the file's gate waits on the namesake found by the subscription's screening.
    expect([gates, await pendingHits()]).toEqual([[true, false], 1])
    // A state, not a replay: no e-mail leaves; the restore is on the timeline and in BO-94.
    expect(await kit.db.select().from(t.outboxMessage)).toEqual([])
    const [line] = await kit.db
      .select({ by: t.timelineEvent.actorUserId })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'demo.checkpoint'))
    expect([line?.by, await checkpoints()]).toEqual([
      PEOPLE.admin,
      [['retail_to_check', PEOPLE.admin]],
    ])
  })

  it('is an administrator’s, confirmed by its key, and refused without touching the demo', async () => {
    const [before] = await subscriptions()
    for (const who of [kit.middle, kit.adviser]) {
      const refused = refusal(
        await restoreCheckpoint(
          kit.db,
          await who(),
          'retail_funded',
          { confirm: 'retail_funded' },
          env,
          kit.storage,
        ),
      )
      expect(refused !== 'ok' && [403, 404].includes(refused.status)).toBe(true)
    }
    expect(
      refusal(
        await restoreCheckpoint(
          kit.db,
          await admin(),
          'retail_funded',
          { confirm: 'reset' },
          env,
          kit.storage,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { confirm: 'required' } })
    expect(
      refusal(
        await restoreCheckpoint(
          kit.db,
          await admin(),
          'other',
          { confirm: 'other' },
          env,
          kit.storage,
        ),
      ),
    ).toMatchObject({ status: 404 })
    // In production before the demo mailbox, the personas are absent: nothing to prepare.
    expect(
      refusal(
        await restoreCheckpoint(
          kit.db,
          await admin(),
          'retail_funded',
          { confirm: 'retail_funded' },
          {
            VERCEL_ENV: 'production',
            AUTH_SECRET: TEST_SECRET,
          },
        ),
      ),
    ).toMatchObject({ status: 400, fields: { checkpoint: 'needs_demo_mailbox' } })
    // The last restore is untouched: a reset would have removed both.
    expect([(await subscriptions()).map((s) => s.id), await checkpoints()]).toEqual([
      [before?.id],
      [['retail_to_check', PEOPLE.admin]],
    ])
  })

  it('prepares the same order funded, ready for centralisation, from any state', async () => {
    const done = value(
      await restoreCheckpoint(
        kit.db,
        await admin(),
        'retail_funded',
        { confirm: 'retail_funded' },
        env,
        kit.storage,
      ),
    )
    const [sub, ...others] = await subscriptions()
    expect([others.length, sub?.id, sub?.status, sub?.middleOfficeCheckedBy]).toEqual([
      0,
      done.subscriptionId,
      'funded',
      PEOPLE.middle,
    ])
    const matched = await kit.db
      .select({ id: t.payment.id })
      .from(t.payment)
      .where(
        and(eq(t.payment.subscriptionId, done.subscriptionId), eq(t.payment.status, 'matched')),
      )
    // No gate holds the issue of the units: centralisation may run.
    const closed = await kit.db.transaction((tx) =>
      firstClosedGate(tx, sub as Subscription, 'units_issued'),
    )
    expect([matched.length, await pendingHits(), closed]).toEqual([1, 0, null])
    // The earlier checkpoint is gone: one restore at a time.
    expect(await checkpoints()).toEqual([['retail_funded', PEOPLE.admin]])
    // BO-94 tells the last restore: this checkpoint, by the administrator.
    expect(value(await lastRestore(kit.db, (await admin()).rights)).lastRestore).toMatchObject({
      kind: 'checkpoint',
      checkpoint: 'retail_funded',
      by: { id: PEOPLE.admin },
    })

    // BO-81: the preview tells what the run then does, and the run is listed after it.
    const middle = async () => (await kit.as(PEOPLE.middle, 'backoffice')).rights
    const shareClassId = (sub as Subscription).shareClassId as string
    const [nav] = await kit.db
      .select({ date: t.nav.date })
      .from(t.nav)
      .where(eq(t.nav.shareClassId, shareClassId))
      .orderBy(desc(t.nav.date))
      .limit(1)
    const cutOffDate = nav?.date as string
    // An ELTIF's withdrawal period still running waits; a file back in review holds the order.
    const previewed = async () =>
      value(await previewCentralisation(kit.db, await middle(), { shareClassId, cutOffDate }))
    const lineOf = async () =>
      (await previewed()).lines.find((l) => l.subscriptionId === done.subscriptionId)
    const later = new Date(Date.now() + 86_400_000)
    await kit.db
      .update(t.subscription)
      .set({ withdrawalEndsAt: later })
      .where(eq(t.subscription.id, done.subscriptionId))
    expect(await lineOf()).toMatchObject({
      state: 'withdrawal_period',
      withdrawalEndsAt: later,
      unitsScaled: null,
      remainder: null,
    })
    await kit.db
      .update(t.subscription)
      .set({ withdrawalEndsAt: null })
      .where(eq(t.subscription.id, done.subscriptionId))
    const holderOf = (sub as Subscription).holderId as string
    const fileStatus = async (status: 'in_review' | 'approved') =>
      kit.db
        .update(t.investorFile)
        .set({ status })
        .where(and(eq(t.investorFile.holderId, holderOf), eq(t.investorFile.isCurrent, 'yes')))
    await fileStatus('in_review')
    const held = await previewed()
    expect(held.lines.find((l) => l.subscriptionId === done.subscriptionId)).toMatchObject({
      state: 'held',
      gate: 'investor_file',
      unitsScaled: null,
    })
    expect(held.totals.count).toBe(held.lines.filter((l) => l.state === 'ready').length)
    // The totals are the ready lines' only: the held order counts for nothing.
    const readyOf = (p: typeof held) => p.lines.filter((l) => l.state === 'ready')
    expect(held.totals.amount).toBe(readyOf(held).reduce((n, l) => n + l.amount, 0))
    expect(readyOf(held).some((l) => l.subscriptionId === done.subscriptionId)).toBe(false)
    await fileStatus('approved')
    const preview = await previewed()
    const line = preview.lines.find((l) => l.subscriptionId === done.subscriptionId)
    expect([preview.blocking, line?.state, line?.holderName]).toEqual([
      [],
      'ready',
      'Camille Vasseur',
    ])
    expect(preview.totals.count).toBe(preview.lines.filter((l) => l.state === 'ready').length)
    expect(preview.totals.currency).toBe('EUR')
    const run = value(
      await centralise(kit.db, await kit.as(PEOPLE.middle, 'backoffice'), memoryStorage(), {
        shareClassId,
        cutOffDate,
      }),
    )
    const issued = run.issued.find((i) => i.subscriptionId === done.subscriptionId)
    expect(issued?.unitsScaled).toBe(line?.unitsScaled)
    // The remainder is what the units leave of the amount, in cents.
    const [op] = await kit.db
      .select({ navValue: t.operation.navValue, amount: t.operation.amount })
      .from(t.operation)
      .where(eq(t.operation.subscriptionId, done.subscriptionId))
    const [cls] = await kit.db
      .select({ unitDecimals: t.shareClass.unitDecimals })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, shareClassId))
    const paid =
      ((line?.unitsScaled as number) / 10 ** (cls?.unitDecimals ?? 0)) * Number(op?.navValue)
    expect(line?.remainder).toBe(Math.round((op?.amount as number) - paid * 100))
    const runs = value(await listCentralisations(kit.db, await middle())).items
    expect(runs[0]).toMatchObject({
      id: run.centralisationId,
      runBy: { id: PEOPLE.middle },
      cutOffDate,
      shareClass: { id: shareClassId },
      totals: { count: run.issued.length, unitsScaled: issued?.unitsScaled },
    })
    expect(runs[0]?.totals).toMatchObject({ amount: op?.amount, currency: 'EUR' })
    // Each run counts only what it issued: a later run of no order on the page counts nothing.
    const [navRow] = await kit.db
      .select({ id: t.centralisation.navId })
      .from(t.centralisation)
      .where(eq(t.centralisation.id, run.centralisationId as string))
    const [empty] = await kit.db
      .insert(t.centralisation)
      .values({
        shareClassId,
        cutOffDate,
        navId: navRow?.id as string,
        runBy: PEOPLE.middle,
        subscriptionIds: [],
        createdAt: new Date(Date.now() + 1000),
      })
      .returning({ id: t.centralisation.id })
    const both = value(await listCentralisations(kit.db, await middle())).items
    expect(both.map((r) => [r.id, r.totals.count, r.totals.amount])).toEqual([
      [empty?.id, 0, 0],
      [run.centralisationId, run.issued.length, op?.amount],
    ])
    await kit.db.delete(t.centralisation).where(eq(t.centralisation.id, empty?.id as string))
    // Nothing is left to issue; a day with no NAV blocks the run, and the preview wrote nothing.
    const after = value(
      await previewCentralisation(kit.db, await middle(), { shareClassId, cutOffDate }),
    )
    expect(after.lines.some((l) => l.subscriptionId === done.subscriptionId)).toBe(false)
    const missing = value(
      await previewCentralisation(kit.db, await middle(), {
        shareClassId,
        cutOffDate: '2026-11-14',
      }),
    )
    expect([missing.blocking, missing.nav, missing.totals.unitsScaled]).toEqual([
      ['no_published_nav'],
      null,
      null,
    ])
    // Whoever may not run it does not read it.
    for (const [key, audience, status] of [
      [PEOPLE.compliance, 'backoffice', 404],
      [PEOPLE.adviser, 'partner', 404],
    ] as const) {
      const rights = (await kit.as(key, audience)).rights
      expect(
        await previewCentralisation(kit.db, rights, { shareClassId, cutOffDate }),
        key,
      ).toMatchObject({ ok: false, status })
      expect(await listCentralisations(kit.db, rights), key).toMatchObject({ ok: false, status })
    }
  })

  it('prepares BO-42’s institutional file: in review, with the graph proposed', async () => {
    const done = value(
      await restoreCheckpoint(
        kit.db,
        await admin(),
        'institutional_in_progress',
        { confirm: 'institutional_in_progress' },
        env,
        kit.storage,
      ),
    )
    const [sub, ...others] = await subscriptions()
    expect([others.length, sub?.id, sub?.status, sub?.amount, sub?.holderId]).toEqual([
      0,
      done.subscriptionId,
      'kyb_in_progress',
      500_000_000,
      MONTCLAR.holder,
    ])
    const [file] = await kit.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, MONTCLAR.file))
    // In review by compliance; the submission screened the entity and its two declared owners.
    const runs = await kit.db
      .select({
        person: t.screeningRun.personId,
        organisation: t.screeningRun.organisationId,
        hits: t.screeningRun.hitCount,
      })
      .from(t.screeningRun)
      .where(
        and(
          eq(t.screeningRun.investorFileId, MONTCLAR.file),
          eq(t.screeningRun.trigger, 'file_submitted'),
        ),
      )
    expect([file?.status, new Set(runs.map((r) => r.person ?? r.organisation))]).toEqual([
      'in_review',
      new Set([MONTCLAR.entity, MONTCLAR.persons.hugues, MONTCLAR.persons.aurelie]),
    ])
    expect(runs.map((r) => r.hits)).toEqual([0, 0, 0])
    // The preparer took the start link: preparer only, as Hugues Montclar administers the
    // group's team (D1 v252 `Equipe`, #611).
    const grants = await kit.db
      .select({ role: t.accessGrant.role })
      .from(t.accessGrant)
      .where(
        and(
          eq(t.accessGrant.userId, MONTCLAR.preparer),
          eq(t.accessGrant.clientGroupId, MONTCLAR.group),
        ),
      )
    expect(grants.map((g) => g.role).sort()).toEqual(['preparer'])

    // The graph, as BO-42 draws it.
    const sc = (
      await kit.db
        .select({ id: t.organisation.id })
        .from(t.organisation)
        .where(eq(t.organisation.legalName, 'SC Montclar Patrimoine'))
    )[0]?.id
    const name: Record<string, string> = {
      [MONTCLAR.persons.hugues]: 'Hugues',
      [MONTCLAR.persons.aurelie]: 'Aurélie',
      [MONTCLAR.persons.bastien]: 'Bastien',
      [MONTCLAR.entity]: 'SAS',
      [sc as string]: 'SC',
    }
    const graph = await kit.db
      .select()
      .from(t.relationship)
      .where(inArray(t.relationship.toOrganisationId, [MONTCLAR.entity, sc as string]))
      .orderBy(
        asc(t.relationship.type),
        asc(t.relationship.percentageBp),
        asc(t.relationship.status),
        asc(t.relationship.toOrganisationId),
      )
    expect(
      graph.map((r) => [
        name[(r.fromPersonId ?? r.fromOrganisationId) as string],
        r.type,
        name[r.toOrganisationId as string],
        r.percentageBp,
        r.status,
      ]),
    ).toEqual([
      ['Hugues', 'owns_capital', 'SAS', 2000, 'validated'],
      ['Bastien', 'owns_capital', 'SC', 4000, 'proposed'],
      ['SC', 'owns_capital', 'SAS', 8000, 'validated'],
      ['Aurélie', 'legal_representative', 'SAS', null, 'proposed'],
      ['Hugues', 'legal_representative', 'SAS', null, 'validated'],
      // The SC's manager, who votes for it (INV-28, `seed/people.ts`).
      ['Hugues', 'legal_representative', 'SC', null, 'validated'],
      ['Hugues', 'usufruct', 'SC', 6000, 'validated'],
      ['Aurélie', 'bare_ownership', 'SC', 6000, 'validated'],
      ['Hugues', 'beneficial_owner', 'SAS', 6800, 'validated'],
    ])
    // The AI proposed the one ownership link to validate, read in the SC's statutes, page 4.
    const [proposal, ...more] = await kit.db.select().from(t.aiProposal)
    expect([
      more.length,
      proposal?.status,
      proposal?.content.relationshipId,
      proposal?.content.page,
    ]).toEqual([0, 'proposed', MONTCLAR.proposed, 4])

    // BO-42's order of days, counted back from the restore.
    const now = new Date()
    const step = async (action: string) =>
      (
        await kit.db
          .select({ at: t.timelineEvent.occurredAt })
          .from(t.timelineEvent)
          .where(
            and(eq(t.timelineEvent.subjectId, MONTCLAR.file), eq(t.timelineEvent.action, action)),
          )
      )[0]?.at as Date
    const [screened] = await kit.db
      .select({ at: t.screeningRun.ranAt })
      .from(t.screeningRun)
      .where(eq(t.screeningRun.investorFileId, MONTCLAR.file))
    const validatedAt = graph.find((r) => r.type === 'beneficial_owner')?.validatedAt
    const powersAt = graph.find(
      (r) => r.type === 'legal_representative' && r.status === 'validated',
    )?.validatedAt
    expect([
      days(sub?.createdAt as Date, now),
      days(await step('file.submitted'), now),
      days(screened?.at as Date, now),
      days(await step('file.review_started'), now),
      days(validatedAt as Date, now),
      days(powersAt as Date, now),
    ]).toEqual([15, 3, 3, 3, 2, 1])
    // « Pièces »: the four items its documents answer are received with them, and the people's
    // item with each person's identity piece (INV-64, so that no card holds the file).
    const items = await kit.db
      .select({
        kind: t.requirement.kind,
        status: t.requirement.status,
        doc: t.requirement.documentId,
      })
      .from(t.requirement)
      .where(eq(t.requirement.investorFileId, MONTCLAR.file))
    expect(
      items
        .filter((i) => i.status === 'received' && i.doc)
        .map((i) => i.kind)
        .sort(),
    ).toEqual([
      'articles_of_association',
      'ownership_chart',
      'people_identity_documents',
      'registration_extract',
      'signatory_powers',
      // INV-65's form, signed on paper, so that the file could go with its graph proposed.
      'tax_self_certification',
    ])
    expect(await kit.db.select().from(t.outboxMessage)).toEqual([])
  })

  it('files real papers: each row names the bytes the bucket holds (issue #28)', async () => {
    const rows = async () =>
      kit.db
        .select({
          key: t.document.storageKey,
          size: t.document.sizeBytes,
          sha: t.document.sha256,
          pages: t.document.pageCount,
          at: t.document.createdAt,
        })
        .from(t.document)
        .where(inArray(t.document.storageKey, [...CHECKPOINT_DOCUMENT_KEYS]))
    const filed = []
    for (const checkpoint of ['retail_to_check', 'institutional_in_progress'] as const) {
      value(
        await restoreCheckpoint(
          kit.db,
          await admin(),
          checkpoint,
          { confirm: checkpoint },
          env,
          kit.storage,
        ),
      )
      filed.push(...(await rows()))
    }
    // Each paper as it renders on its row's day: the rows and the bucket name those bytes.
    const byKey = (a: { key: string }, b: { key: string }) => a.key.localeCompare(b.key)
    const sorted = [...filed].sort(byKey)
    expect(sorted.map((r) => r.key)).toEqual([...CHECKPOINT_DOCUMENT_KEYS].sort())
    const expected = await Promise.all(
      sorted.map(async (row) => {
        const pdf = await checkpointPdf(row.key as CheckpointDocumentKey, row.at)
        return { ...row, size: pdf.sizeBytes, sha: pdf.sha256, pages: pdf.pageCount }
      }),
    )
    expect(sorted).toEqual(expected)
    // The bucket holds those very bytes, a real PDF each, of more than one byte.
    const stored = await Promise.all(
      sorted.map(async ({ key }) => {
        const bytes = await kit.storage.read(key)
        return [
          bytes?.subarray(0, 5).toString('ascii'),
          bytes ? createHash('sha256').update(bytes).digest('hex') : null,
        ]
      }),
    )
    expect(stored).toEqual(expected.map((e) => ['%PDF-', e.sha]))
  })

  it('files papers that say what the graph read in them, on the page the reading names', async () => {
    // Every share the graph took from a Montclar paper is written in that paper.
    const read = await kit.db
      .select({
        key: t.document.storageKey,
        at: t.document.createdAt,
        bp: t.relationship.percentageBp,
      })
      .from(t.relationship)
      .innerJoin(t.document, eq(t.document.id, t.relationship.sourceDocumentId))
      .where(inArray(t.document.storageKey, [...CHECKPOINT_DOCUMENT_KEYS]))
    const shares = read.filter((r) => r.bp !== null)
    expect(shares.length).toBeGreaterThanOrEqual(5)
    expect(
      shares.map((r) => [
        r.key,
        r.bp,
        JSON.stringify(checkpointPaper(r.key as CheckpointDocumentKey, r.at).blocks).includes(
          `${(r.bp ?? 0) / 100} %`,
        ),
      ]),
    ).toEqual(shares.map((r) => [r.key, r.bp, true]))
    // The reading's proposal points to the page of the paper that holds Bastien Montclar's share.
    const [proposal] = await kit.db
      .select({ content: t.aiProposal.content })
      .from(t.aiProposal)
      .where(eq(t.aiProposal.tool, 'graph.propose_relationship'))
    const { documentId, page } = (proposal?.content ?? {}) as { documentId: string; page: number }
    const [doc] = await kit.db
      .select({ key: t.document.storageKey, at: t.document.createdAt })
      .from(t.document)
      .where(eq(t.document.id, documentId))
    const key = doc?.key as CheckpointDocumentKey
    const paper = checkpointPaper(key, doc?.at as Date)
    const at = paper.blocks.findIndex(
      (b) => b.kind === 'table' && JSON.stringify(b).includes('Bastien MONTCLAR'),
    )
    expect([key, (await checkpointPdf(key, doc?.at as Date)).placement[at]]).toEqual([
      'demo/checkpoints/montclar-statuts-sc.pdf',
      page,
    ])
  })

  it('leaves the bucket as its rows say when a restore fails after writing a paper', async () => {
    value(
      await restoreCheckpoint(
        kit.db,
        await admin(),
        'retail_to_check',
        { confirm: 'retail_to_check' },
        env,
        kit.storage,
      ),
    )
    const report = 'demo/checkpoints/client-1-suitability-report.pdf'
    const filed = async () =>
      (
        await kit.db
          .select({ sha: t.document.sha256 })
          .from(t.document)
          .where(eq(t.document.storageKey, report))
      ).map((r) => r.sha)
    const before = await filed()
    // Restored again, its report written, then the signed form's write fails: rolled back.
    const failing: Storage = {
      ...kit.storage,
      write: async (key, ...rest) => {
        if (key === 'demo/checkpoints/client-1-subscription-form.pdf') {
          throw new Error('storage: write 504')
        }
        return kit.storage.write(key, ...rest)
      },
    }
    const failed = await restoreCheckpoint(
      kit.db,
      await admin(),
      'retail_to_check',
      { confirm: 'retail_to_check' },
      env,
      failing,
    ).then(
      (r) => (r.ok ? 'restored' : 'refused'),
      (e: Error) => e.message,
    )
    const bytes = await kit.storage.read(report)
    expect([
      failed,
      before.length,
      await filed(),
      bytes ? createHash('sha256').update(bytes).digest('hex') : null,
    ]).toEqual(['storage: write 504', 1, before, before[0]])
  })

  it('writes no paper when the restore is refused', async () => {
    const storage = memoryStorage()
    const answers = []
    for (const [who, confirm] of [
      [kit.middle, 'institutional_in_progress'],
      [kit.adviser, 'institutional_in_progress'],
      [admin, 'reset'],
    ] as const) {
      const refused = refusal(
        await restoreCheckpoint(
          kit.db,
          await who(),
          'institutional_in_progress',
          { confirm },
          env,
          storage,
        ),
      )
      answers.push(refused === 'ok' ? 200 : refused.status)
    }
    expect([answers.every((s) => s >= 400), [...storage.objects.keys()]]).toEqual([true, []])
  })
})
