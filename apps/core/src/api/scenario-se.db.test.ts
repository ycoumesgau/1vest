import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as t from '../domain/db/schema'
import { RISK_COUNTRIES_DEFAULT, RISK_COUNTRIES_PARAMETER } from '../domain/files/risk'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { type Json, openRoutes, type RouteKit } from './route-kit'

/**
 * Scenario S-E through the API, with no screen (foundations 8.4; #574, lot 9): keeping a file up
 * to date, and its variant with no answer. A review date comes, the night opens the update; BO-45
 * and PAR-26 list it; the adviser reminds the client once in 48 hours; the client confirms that
 * nothing changed; compliance reads the risk grid recomputed with BO-94's list of countries and
 * keeps the level it proposes, the next review following it. With no answer, the night reminds
 * the client, tells the adviser, proposes a restriction; compliance restricts the file, which
 * takes no new order from the adviser, then the night opens compliance's review, and compliance lifts the
 * restriction with a reason, the update still owed. Every step goes through a route, with a
 * session opened by a code; only the passing of time is written to the database, as the review
 * dates the night reads.
 */
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

let kit: RouteKit
let admin: string
let middle: string
let compliance: string
let compliance2: string
let adviser: string

beforeAll(async () => {
  kit = await openRoutes()
  vi.stubEnv('DEMO_MAILBOX', 'demo.mailbox@example.test')
  admin = await kit.signIn('bo-admin', 'backoffice')
  middle = await kit.signIn('bo-middle', 'backoffice')
  compliance = await kit.signIn('bo-compliance', 'backoffice')
  compliance2 = await kit.signIn('bo-compliance2', 'backoffice')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
}, 240_000)
afterAll(async () => kit?.close())

/** A day counted from today (UTC), as the review dates are written. */
const dayFrom = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

/** Time passes: the file's review date moves back, as the night reads it. */
const reviewOn = (fileId: string, date: string) =>
  kit.db.update(t.investorFile).set({ nextReviewAt: date }).where(eq(t.investorFile.id, fileId))

const act = (token: string, audience: string, id: string, action: string, body: Json = {}) =>
  kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience, id, action },
    { token, body },
  )

/** The administrator's « Lancer » of the daily run (BO-44, the night's run in the demo). */
async function night() {
  const run = await kit.call(
    'POST',
    '[audience]/schedule/run',
    { audience: 'backoffice' },
    {
      token: admin,
    },
  )
  expect(run.status, JSON.stringify(run.body)).toBe(200)
  return run.body
}

async function fileRow(fileId: string) {
  const [row] = await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
  return row as typeof t.investorFile.$inferSelect
}

/** BO-45's line of a file, as a back-office session reads it. */
async function bo45(token: string, fileId: string) {
  const read = await kit.call(
    'GET',
    '[audience]/file-reviews',
    { audience: 'backoffice' },
    {
      token,
    },
  )
  expect(read.status).toBe(200)
  return (read.body.files as Json[]).find((f) => f.fileId === fileId)
}

/** PAR-26's line of a subscriber, as the adviser reads it. */
async function par26(holderId: string) {
  const read = await kit.call(
    'GET',
    '[audience]/updates-due',
    { audience: 'partner' },
    { token: adviser, query: { holder: holderId } },
  )
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  const lines = Object.values(read.body).find(
    (v) => Array.isArray(v) && (v as Json[]).some((l) => l.holderId === holderId),
  ) as Json[] | undefined
  return lines?.find((l) => l.holderId === holderId)
}

const openTasks = async (fileId: string, kind: string) =>
  (
    await kit.db
      .select({ id: t.task.id })
      .from(t.task)
      .where(
        and(eq(t.task.investorFileId, fileId), eq(t.task.kind, kind), eq(t.task.status, 'open')),
      )
  ).length

const lines = async (fileId: string, action: string) =>
  (
    await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, action)))
  ).length

const notices = async (fileId: string, code: string) =>
  (
    await kit.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(and(eq(t.notification.subjectId, fileId), eq(t.notification.code, code)))
  ).length

/** BO-41 « Risque »: the grid's factors and the level it proposes. */
async function risk(fileId: string) {
  const read = await kit.call(
    'GET',
    '[audience]/files/[id]/risk',
    {
      audience: 'backoffice',
      id: fileId,
    },
    { token: compliance },
  )
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  return read.body as { proposed: string; factors: { code: string; raised: boolean }[] }
}

/** A new order for the holder, started by the adviser (S-A, step 1). */
const order = (holderId: string) =>
  kit.call(
    'POST',
    '[audience]/subscriptions',
    { audience: 'partner' },
    {
      token: adviser,
      body: { holderId, shareClassId: VCE3_A, amount: 1_000_000, entryFeeBp: 300 },
    },
  )

describe('S-E, the file kept up to date', () => {
  const HOLDER = seedId('holder', 'client-1')
  const FILE = seedId('investor_file', 'client-1')

  it('opens the update at its date, the client answers after a reminder, the risk recomputed', async () => {
    const client = await kit.signIn('client1', 'investor')
    expect((await fileRow(FILE)).status).toBe('approved')

    // 1. The review date has come: the night opens the update and tells the client (N11).
    await reviewOn(FILE, dayFrom(-1))
    const toldBefore = await notices(FILE, 'N11')
    const report = await night()
    expect(report.updatesDue as number).toBeGreaterThanOrEqual(1)
    expect([(await fileRow(FILE)).status, (await fileRow(FILE)).escalationState]).toEqual([
      'update_due',
      'none',
    ])
    expect(await notices(FILE, 'N11')).toBeGreaterThan(toldBefore)

    // 2. BO-45 lists it overdue; the level is compliance's alone, never the middle office's.
    const line = await bo45(compliance, FILE)
    expect(line).toMatchObject({ status: 'update_due', bucket: 'overdue' })
    expect(line?.vigilanceLevel).toBe('standard')
    expect((await bo45(middle, FILE))?.vigilanceLevel).toBeNull()
    // PAR-26 lists it for the adviser, who can remind the client.
    const due = await par26(HOLDER)
    expect(due).toMatchObject({ fileId: FILE, status: 'update_due' })
    expect((due?.remind as Json | null)?.reachable).toBe(true)

    // 3. The adviser reminds her (« Relancer »), at most once in 48 hours (PAR-26).
    const remind = () =>
      kit.call(
        'POST',
        '[audience]/holders/[id]/file/reminders',
        { audience: 'partner', id: HOLDER },
        { token: adviser },
      )
    const first = await remind()
    expect([first.status, first.body.sent], JSON.stringify(first.body)).toEqual([200, true])
    const held = await remind()
    expect([held.status, held.body.sent]).toEqual([200, false])
    expect(held.body.nextAt as string).toBe(first.body.nextAt)
    expect(await lines(FILE, 'file.reminded')).toBe(1)
    expect(((await bo45(compliance, FILE))?.reminders as Json | undefined)?.count).toBe(1)
    // The reminder moves the escalation on: the night sends no second one.
    expect((await fileRow(FILE)).escalationState).toBe('investor_reminded')

    // 4. The client updates her file: her source of funds now includes an inheritance. The
    // changed block waits for compliance; she sends the update with her code (INV-48).
    const wealth = await kit.call(
      'GET',
      '[audience]/holders/[id]/file',
      { audience: 'investor', id: HOLDER },
      { token: client },
    )
    const block = (wealth.body.blocks as Json[]).find(
      (x) => x.kind === 'wealth_and_source_of_funds',
    ) as Json
    const saved = await kit.call(
      'PUT',
      '[audience]/files/[id]/blocks/[kind]',
      { audience: 'investor', id: FILE, kind: 'wealth_and_source_of_funds' },
      {
        token: client,
        body: {
          data: { ...(block.data as Json), sourceOfFunds: ['savings', 'inheritance_or_gift'] },
        },
      },
    )
    expect([saved.status, saved.body.status], JSON.stringify(saved.body)).toEqual([
      200,
      'pending_validation',
    ])
    const sent = await kit.confirmFile(client, FILE)
    expect([sent.status, sent.body.status], JSON.stringify(sent.body)).toEqual([200, 'in_review'])
    expect(await openTasks(FILE, 'review_file')).toBeGreaterThanOrEqual(1)
    // Her update received leaves BO-45's « En retard ».
    expect((await bo45(compliance, FILE))?.bucket).not.toBe('overdue')
    // BO-41 « Ce qui a changé »: compliance validates the changed block.
    const validated = await act(compliance, 'backoffice', FILE, 'validate_block', {
      kind: 'wealth_and_source_of_funds',
      version: saved.body.version,
    })
    expect([validated.status, validated.body.status], JSON.stringify(validated.body)).toEqual([
      200,
      'up_to_date',
    ])

    // 5. The grid as the file stands, then recomputed with BO-94's list of countries at risk,
    // which compliance changed meanwhile to hold her country of residence.
    const before = await risk(FILE)
    expect(before.proposed).toBe('standard')
    const listed = await kit.call(
      'PUT',
      '[audience]/parameters/[key]',
      { audience: 'backoffice', key: RISK_COUNTRIES_PARAMETER },
      { token: compliance, body: { value: [...RISK_COUNTRIES_DEFAULT, 'FR'] } },
    )
    expect(listed.status, JSON.stringify(listed.body)).toBe(200)
    const after = await risk(FILE)
    expect(after.factors.find((f) => f.code === 'country')?.raised).toBe(true)
    expect(after.proposed).toBe('enhanced')

    // The items the update asked: what her pieces answer accepted, the rest waived (BO-41).
    const items = await kit.db
      .select({ id: t.requirement.id, kind: t.requirement.kind, status: t.requirement.status })
      .from(t.requirement)
      .where(
        and(
          eq(t.requirement.investorFileId, FILE),
          inArray(t.requirement.status, ['requested', 'received']),
        ),
      )
    for (const item of items) {
      const decided = await kit.call(
        'POST',
        '[audience]/requirements/[id]/actions/[action]',
        {
          audience: 'backoffice',
          id: item.id,
          action: item.status === 'received' ? 'accept' : 'waive',
        },
        { token: compliance, body: { reason: 'Reçu par courrier' } },
      )
      expect(decided.status, `${item.kind}: ${JSON.stringify(decided.body)}`).toBe(200)
    }

    // 6. Compliance keeps the level proposed: enhanced takes a second person (principle 5).
    const kept = await act(compliance, 'backoffice', FILE, 'approve', { level: 'enhanced' })
    expect(kept.status, JSON.stringify(kept.body)).toBe(200)
    expect((await fileRow(FILE)).status).toBe('in_review')
    expect((await act(compliance, 'backoffice', FILE, 'approve')).status).toBe(403)
    const second = await act(compliance2, 'backoffice', FILE, 'approve')
    expect(second.status, JSON.stringify(second.body)).toBe(200)
    const approved = await fileRow(FILE)
    expect([approved.status, approved.vigilanceLevel, approved.escalationState]).toEqual([
      'approved',
      'enhanced',
      'none',
    ])
    // The next review follows the level kept: within the year at the enhanced level.
    expect((approved.nextReviewAt as string) > dayFrom(0)).toBe(true)
    expect((approved.nextReviewAt as string) <= dayFrom(366)).toBe(true)
    expect((await bo45(compliance, FILE))?.status).toBe('approved')

    // BO-94's list as it was, for the variant below.
    const back = await kit.call(
      'PUT',
      '[audience]/parameters/[key]',
      { audience: 'backoffice', key: RISK_COUNTRIES_PARAMETER },
      { token: compliance, body: { value: [...RISK_COUNTRIES_DEFAULT] } },
    )
    expect(back.status).toBe(200)
  })
})

describe('S-E, the variant with no answer', () => {
  const HOLDER = seedId('holder', 'client-barthes')
  let FILE: string

  it('reminds, tells the adviser, restricts on compliance’s decision, and lifts it', async () => {
    const [current] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    FILE = current?.id as string
    expect((await fileRow(FILE)).status).toBe('approved')

    // 1. Sixteen days past her review date: the update opens and the night reminds her; with no
    // account of her own, the reminder is a line her adviser reads.
    await reviewOn(FILE, dayFrom(-16))
    await night()
    expect([(await fileRow(FILE)).status, (await fileRow(FILE)).escalationState]).toEqual([
      'update_due',
      'investor_reminded',
    ])
    expect(await lines(FILE, 'file.reminded')).toBe(1)

    // 2. Thirty days: the adviser is told; PAR-26 says so.
    await reviewOn(FILE, dayFrom(-31))
    await night()
    expect((await fileRow(FILE)).escalationState).toBe('adviser_notified')
    expect((await par26(HOLDER))?.adviserToldAt).toBeTruthy()

    // 3. Sixty days: a restriction is proposed to compliance, never applied by the night.
    await reviewOn(FILE, dayFrom(-61))
    await night()
    expect((await fileRow(FILE)).status).toBe('update_due')
    expect(await openTasks(FILE, 'decide_restriction')).toBe(1)
    expect((await bo45(compliance, FILE))?.restrictionProposedAt).toBeTruthy()
    // Proposed only: an order still starts.
    const open = await order(HOLDER)
    expect(open.status, JSON.stringify(open.body)).toBe(201)

    // 4. Compliance decides it, with a reason; the middle office may not.
    expect(
      (await act(middle, 'backoffice', FILE, 'restrict', { reason: 'Sans réponse' })).status,
    ).toBe(403)
    expect((await act(compliance, 'backoffice', FILE, 'restrict', { reason: ' ' })).status).toBe(
      400,
    )
    const restricted = await act(compliance, 'backoffice', FILE, 'restrict', {
      reason: 'Aucune réponse après deux relances',
    })
    expect(restricted.status, JSON.stringify(restricted.body)).toBe(200)
    expect([(await fileRow(FILE)).status, (await fileRow(FILE)).escalationState]).toEqual([
      'restricted',
      'operations_restricted',
    ])
    expect(await openTasks(FILE, 'decide_restriction')).toBe(0)
    expect((await bo45(compliance, FILE))?.restriction).toMatchObject({
      reason: 'Aucune réponse après deux relances',
    })
    // The adviser reads the restriction, never its reason (staff only).
    expect((await par26(HOLDER))?.restriction).toEqual({
      at: expect.any(String),
    })

    // 5. Restricted, the file takes no new order (8.4).
    const refused = await order(HOLDER)
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(JSON.stringify(refused.body)).toContain('file_restricted')

    // 6. Ninety days: compliance's review opens.
    await reviewOn(FILE, dayFrom(-91))
    await night()
    expect((await fileRow(FILE)).escalationState).toBe('compliance_review')
    expect(await openTasks(FILE, 'review_file')).toBeGreaterThanOrEqual(1)

    // 7. Compliance's decision: the restriction lifted, with a reason; the update stays owed and
    // the escalation at compliance's review. New orders start again.
    expect((await act(compliance, 'backoffice', FILE, 'lift_restriction')).status).toBe(400)
    const lifted = await act(compliance, 'backoffice', FILE, 'lift_restriction', {
      reason: 'Entretien téléphonique, pièces promises',
    })
    expect(lifted.status, JSON.stringify(lifted.body)).toBe(200)
    expect([(await fileRow(FILE)).status, (await fileRow(FILE)).escalationState]).toEqual([
      'update_due',
      'compliance_review',
    ])
    expect((await bo45(compliance, FILE))?.restrictionLifted).toMatchObject({
      reason: 'Entretien téléphonique, pièces promises',
    })
    expect((await par26(HOLDER))?.restrictionLifted).toEqual({ at: expect.any(String) })
    const again = await order(HOLDER)
    expect(again.status, JSON.stringify(again.body)).toBe(201)
  })
})
