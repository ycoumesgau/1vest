import { and, eq, gte, isNotNull, lt } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { attestationContent } from '../households/attestation'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { getFirmRemuneration } from './firm-remuneration'
import {
  closeSpotCheck,
  dueOnError,
  firmSpotChecks,
  queueDueSpotChecks,
  relaunchSpotCheckRequest,
  SPOT_CHECK_EMAIL,
  SPOT_CHECK_TASK,
  sendSpotCheck,
} from './spot-checks'

/**
 * BO-51 « Contrôler par sondage » (D3 v200, D2 v194 to v196, #850): sending a check, its checks
 * all or nothing, one e-mail to the firm's heads a Paris day, the column's states, « Clore le
 * contrôle » and its task. The middle office only.
 */
let kit: Kit
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const NADIA = seedId('user', 'adviser-admin')
const NOW = new Date('2026-12-07T10:00:00Z')
const DUE = '2026-12-21'
const HOLDER = `holder:${seedId('person', 'nobody')}`

let households: string[] = []

async function helianthSends() {
  const nadia = await kit.as(NADIA, 'partner', NOW)
  const facts = value(await attestationContent(kit.db, nadia, 2026))
  // A holder alone in the list, as `attestationContent` writes one with no household.
  const [model] = facts.content.list
  if (model) facts.content.list.push({ ...model, householdId: HOLDER })
  await kit.db
    .update(t.qualityAttestation)
    .set({
      status: 'sent',
      step: 3,
      signedBy: NADIA,
      signedAt: new Date('2026-11-28T15:00:00Z'),
      content: facts.content,
      services: { statement: true, range: true, other: null },
    })
    .where(
      and(eq(t.qualityAttestation.adviserFirmId, HELIANTHE), eq(t.qualityAttestation.year, 2026)),
    )
  return facts.content
}

const middle = (now = NOW) => kit.as(PEOPLE.middle, 'backoffice', now)
const send = async (input: Record<string, unknown>, now = NOW, key = PEOPLE.middle) =>
  sendSpotCheck(kit.db, await kit.as(key, 'backoffice', now), HELIANTHE, 2026, {
    version: 1,
    dueOn: DUE,
    ...input,
  })

beforeAll(async () => {
  kit = await openKit()
  const content = await helianthSends()
  households = content.list.map((h) => h.householdId).filter((id) => !id.startsWith('holder:'))
}, 180_000)
afterAll(async () => kit?.close())

describe('dueOnError (the panel and core, D3 v200 states 2 to 4)', () => {
  it('takes tomorrow up to the limit, and nothing else', () => {
    const today = '2026-11-30'
    expect(dueOnError('2026-12-01', today, 60)).toBeNull()
    expect(dueOnError('2027-01-29', today, 60)).toBeNull()
    expect(dueOnError('2027-01-30', today, 60)).toBe('beyond')
    expect(dueOnError('2026-11-30', today, 60)).toBe('past')
    expect(dueOnError('2026-11-31', today, 60)).toBe('format')
    expect(dueOnError('14-12-2026', today, 60)).toBe('format')
    expect(dueOnError(undefined, today, 60)).toBe('format')
  })
})

describe('sendSpotCheck (« Envoyer N demandes »)', () => {
  it('is the middle office’s: sales and the compliance read « introuvable » or are refused', async () => {
    const [one] = households
    for (const key of [PEOPLE.sales, PEOPLE.compliance]) {
      const answer = refusal(await send({ householdIds: [one] }, NOW, key))
      expect(answer !== 'ok' && [403, 404].includes(answer.status)).toBe(true)
    }
    const nadia = await kit.as(NADIA, 'partner', NOW)
    expect(
      refusal(await sendSpotCheck(kit.db, nadia, HELIANTHE, 2026, { version: 1 })),
    ).toMatchObject({ status: 404 })
  })

  it('refuses before writing anything: no household, a bad date, another version, a stranger', async () => {
    const [one] = households
    expect(refusal(await send({ householdIds: [] }))).toMatchObject({
      fields: { householdIds: 'required' },
    })
    expect(refusal(await send({ householdIds: [one, one] }))).toMatchObject({
      fields: { householdIds: 'duplicate' },
    })
    expect(refusal(await send({ householdIds: [one], dueOn: '2026-12-07' }))).toMatchObject({
      fields: { dueOn: 'past' },
    })
    expect(refusal(await send({ householdIds: [one], dueOn: '2027-02-06' }))).toMatchObject({
      fields: { dueOn: 'beyond' },
    })
    expect(refusal(await send({ householdIds: [one], dueOn: '31/12/2026' }))).toMatchObject({
      fields: { dueOn: 'format' },
    })
    expect(refusal(await send({ householdIds: [one], version: 2 }))).toMatchObject({
      status: 409,
      current: 'corrected',
    })
    // A holder alone in the list (`holder:…`) has no household row: refused, not a crash.
    expect(refusal(await send({ householdIds: [HOLDER] }))).toMatchObject({
      fields: { householdIds: 'unknown' },
    })
    const stranger = seedId('household', 'nobody')
    expect(refusal(await send({ householdIds: [stranger] }))).toMatchObject({
      fields: { householdIds: 'unknown' },
    })
    const checks = await kit.db
      .select()
      .from(t.spotCheck)
      .where(eq(t.spotCheck.adviserFirmId, HELIANTHE))
    expect(checks).toHaveLength(0)
  })

  it('sends one request per household, its line, the heads’ notice and one e-mail', async () => {
    const [a, b, c] = households
    const sent = value(await send({ householdIds: [a, b, c] }))
    expect(sent).toMatchObject({ requests: 3, dueOn: DUE })
    const requests = await kit.db.select().from(t.request).where(eq(t.request.spotCheckId, sent.id))
    expect(requests.map((r) => r.householdId).sort()).toEqual([a, b, c].sort())
    expect(requests.every((r) => r.status === 'open' && r.addresseeRole === 'firm')).toBe(true)
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, HELIANTHE),
          eq(t.timelineEvent.action, 'spot_check.sent'),
        ),
      )
    expect(line?.after).toMatchObject({ checkId: sent.id, households: 3, dueOn: DUE, year: 2026 })
    expect(line?.visibleToClient).toBe('no')
    const mails = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.template, SPOT_CHECK_EMAIL))
    expect(mails).toHaveLength(1)
    expect(mails[0]?.recipientUserId).toBe(NADIA)
    // Rule 9: what the e-mail carries names no client and no amount.
    expect(Object.keys(mails[0]?.params ?? {}).sort()).toEqual(
      ['civility', 'count', 'dueOn', 'lastName', 'locale', 'name', 'year'].sort(),
    )
    expect(mails[0]?.params).toMatchObject({ count: '3', dueOn: DUE, year: '2026' })
  })

  it('refuses a household still waiting, all or nothing; the same day adds to the e-mail', async () => {
    const [a, , , d, e] = households
    expect(refusal(await send({ householdIds: [d, a] }))).toMatchObject({
      fields: { householdIds: 'requested' },
    })
    const later = new Date('2026-12-07T15:00:00Z')
    value(await send({ householdIds: [d, e], dueOn: '2026-12-18' }, later))
    const mails = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.template, SPOT_CHECK_EMAIL))
    // One a Paris day: the second check adds its two, the earliest date stays.
    expect(mails).toHaveLength(1)
    expect(mails[0]?.params).toMatchObject({ count: '5', dueOn: '2026-12-18' })
  })
})

describe('the column, « Clore le contrôle » and its task', () => {
  it('reads each household’s state; the draw leaves out every household asked', async () => {
    const [a] = households
    const s = await firmSpotChecks(kit.db, HELIANTHE, 2026, NOW)
    expect(s.checks).toHaveLength(2)
    expect(s.households[a as string]?.state).toBe('requested')
    expect(s.requested).toHaveLength(5)
    expect(s.settings).toEqual({ draw: 3, horizonDays: 60, defaultDays: 14 })
    // The tab carries it.
    const tab = value(await getFirmRemuneration(kit.db, (await middle()).rights, HELIANTHE, NOW))
    expect(tab.attestation?.spotChecks.checks).toHaveLength(2)
    // From its date, a request with no answer is late.
    const late = await firmSpotChecks(kit.db, HELIANTHE, 2026, new Date('2026-12-21T09:00:00Z'))
    expect(late.households[a as string]?.state).toBe('late')
  })

  it('closes only once every answer is in or the date came; then « Sans réponse »', async () => {
    const [first] = await kit.db
      .select()
      .from(t.spotCheck)
      .where(and(eq(t.spotCheck.adviserFirmId, HELIANTHE), eq(t.spotCheck.dueOn, DUE)))
    if (!first) throw new Error('no check')
    expect(
      refusal(await closeSpotCheck(kit.db, await middle(), HELIANTHE, 2026, first.id)),
    ).toMatchObject({ status: 409, current: 'waiting' })
    // The middle office's only: sales and compliance are refused, a partner reads « introuvable »;
    // another firm's address, a year or an id that is none, too; nothing is written.
    const late = new Date('2026-12-22T10:00:00Z')
    for (const key of [PEOPLE.sales, PEOPLE.compliance]) {
      const answer = refusal(
        await closeSpotCheck(
          kit.db,
          await kit.as(key, 'backoffice', late),
          HELIANTHE,
          2026,
          first.id,
        ),
      )
      expect(answer !== 'ok' && [403, 404].includes(answer.status)).toBe(true)
    }
    const nadia = await kit.as(NADIA, 'partner', late)
    expect(refusal(await closeSpotCheck(kit.db, nadia, HELIANTHE, 2026, first.id))).toMatchObject({
      status: 404,
    })
    const elsewhere = seedId('organisation', 'nobody')
    for (const [firm, year, id] of [
      [elsewhere, 2026, first.id],
      [HELIANTHE, Number.NaN, first.id],
      [HELIANTHE, 2026, '-'.repeat(36)],
    ] as const)
      expect(
        refusal(await closeSpotCheck(kit.db, await middle(late), firm, year, id)),
      ).toMatchObject({ status: 404 })
    const [still] = await kit.db.select().from(t.spotCheck).where(eq(t.spotCheck.id, first.id))
    expect(still?.closedAt).toBeNull()
    // One answer by a message, as the partner portal writes it.
    const [asked] = await kit.db.select().from(t.request).where(eq(t.request.spotCheckId, first.id))
    if (!asked) throw new Error('no request')
    await kit.db.insert(t.requestMessage).values({
      requestId: asked.id,
      authorUserId: NADIA,
      body: 'La revue a été proposée par courrier.',
      createdAt: new Date('2026-12-09T09:00:00Z'),
    })
    await kit.db
      .update(t.request)
      .set({ status: 'answered', answeredAt: new Date('2026-12-09T09:00:00Z') })
      .where(eq(t.request.id, asked.id))
    // The dates came (the 18th and the 21st): the daily pass opens one task a check, once.
    const at = new Date('2026-12-21T02:15:00Z')
    const sys = await kit.as(PEOPLE.admin, 'backoffice', at)
    const opened = await kit.db.transaction((tx) => queueDueSpotChecks(tx, sys))
    expect(opened).toBe(2)
    expect(await kit.db.transaction((tx) => queueDueSpotChecks(tx, sys))).toBe(0)
    const [task] = await kit.db.select().from(t.task).where(eq(t.task.spotCheckId, first.id))
    expect(task).toMatchObject({
      kind: SPOT_CHECK_TASK,
      role: 'middle_office',
      assigneeUserId: PEOPLE.middle,
      status: 'open',
    })
    const s = await firmSpotChecks(kit.db, HELIANTHE, 2026, at)
    expect(s.checks.find((c) => c.id === first.id)).toMatchObject({
      closable: true,
      messages: 1,
      late: 2,
    })
    const closed = value(await closeSpotCheck(kit.db, await middle(at), HELIANTHE, 2026, first.id))
    expect(closed.closedAt).toEqual(at)
    const after = await firmSpotChecks(kit.db, HELIANTHE, 2026, at)
    expect(after.checks.find((c) => c.id === first.id)).toMatchObject({
      closable: false,
      unanswered: 2,
      messages: 1,
    })
    const [done] = await kit.db.select().from(t.task).where(eq(t.task.spotCheckId, first.id))
    expect(done?.status).toBe('done')
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'spot_check.closed'))
    expect(line?.after).toMatchObject({ reports: 0, messages: 1, unanswered: 2 })
    expect(
      refusal(await closeSpotCheck(kit.db, await middle(at), HELIANTHE, 2026, first.id)),
    ).toMatchObject({ status: 409, current: 'closed' })
  })
})

describe('1vest writes again (BO-24, D3 v202 `-suite` 3 to 5)', () => {
  it('reopens the answered request and the closed check, its closing kept; the task comes back with the rule', async () => {
    const [first] = await kit.db
      .select()
      .from(t.spotCheck)
      .where(and(eq(t.spotCheck.adviserFirmId, HELIANTHE), eq(t.spotCheck.dueOn, DUE)))
    if (!first) throw new Error('no check')
    const [asked] = await kit.db
      .select()
      .from(t.request)
      .where(and(eq(t.request.spotCheckId, first.id), eq(t.request.status, 'answered')))
    if (!asked?.householdId) throw new Error('no answered request')
    const at = new Date('2026-12-22T10:00:00Z')
    const write = async (body: unknown, key = PEOPLE.middle, firm = HELIANTHE) =>
      relaunchSpotCheckRequest(
        kit.db,
        await kit.as(key, 'backoffice', at),
        firm,
        2026,
        first.id,
        asked.id,
        { body },
      )
    // The middle office's only, a message required, on its own firm's check.
    for (const key of [PEOPLE.sales, PEOPLE.compliance]) {
      const answer = refusal(await write('Merci de joindre la lettre.', key))
      expect(answer !== 'ok' && [403, 404].includes(answer.status)).toBe(true)
    }
    expect(refusal(await write('  '))).toMatchObject({ fields: { body: 'required' } })
    expect(
      refusal(await write('Merci.', PEOPLE.middle, seedId('organisation', 'nobody'))),
    ).toMatchObject({ status: 404 })
    // The check's date passed: today plus the proposed days (14).
    expect(value(await write('Merci de joindre l’accusé de réception.'))).toEqual({
      dueOn: '2027-01-05',
      reopened: true,
    })
    const s = await firmSpotChecks(kit.db, HELIANTHE, 2026, at)
    const view = s.checks.find((c) => c.id === first.id)
    expect(view).toMatchObject({
      closed: false,
      closedOn: '2026-12-21',
      reopenedOn: '2026-12-22',
      relaunched: [{ householdId: asked.householdId, dueOn: '2027-01-05' }],
      closable: false,
    })
    const survey = s.households[asked.householdId]
    expect(survey).toMatchObject({
      state: 'requested',
      relaunchedOn: '2026-12-22',
      dueOn: '2027-01-05',
    })
    expect(survey?.answer?.role).toBe('firm_admin')
    expect(survey?.thread.map((m) => m.role)).toEqual(['firm_admin', 'onevest'])
    expect(
      refusal(await closeSpotCheck(kit.db, await middle(at), HELIANTHE, 2026, first.id)),
    ).toMatchObject({ status: 409, current: 'waiting' })
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'spot_check.relaunched'))
    expect(line?.after).toMatchObject({ dueOn: '2027-01-05', reopened: true })
    // At the relaunched date the rule opens a new task, once; the first stays done.
    const later = new Date('2027-01-05T02:15:00Z')
    const sys = await kit.as(PEOPLE.admin, 'backoffice', later)
    const tasks = () => kit.db.select().from(t.task).where(eq(t.task.spotCheckId, first.id))
    await kit.db.transaction((tx) => queueDueSpotChecks(tx, sys))
    await kit.db.transaction((tx) => queueDueSpotChecks(tx, sys))
    expect((await tasks()).map((x) => x.status).sort()).toEqual(['done', 'open'])
  })
})

describe('the day’s e-mail, after it', () => {
  it('writes no e-mail to a head who switched « Demandes de 1vest » off, nor a second one once it left', async () => {
    const [, , , , , f, g] = households
    expect(g).toBeDefined()
    const [pref] = await kit.db
      .insert(t.notificationPreference)
      .values({ userId: NADIA, category: 'onevest_requests', channel: 'email', enabled: false })
      .returning()
    value(await send({ householdIds: [f] }, new Date('2026-12-07T16:00:00Z')))
    // The e-mails of 7 December only (a relaunch on the 22nd wrote its own).
    const mails = () =>
      kit.db
        .select()
        .from(t.outboxMessage)
        .where(
          and(
            eq(t.outboxMessage.template, SPOT_CHECK_EMAIL),
            lt(t.outboxMessage.createdAt, new Date('2026-12-08T00:00:00Z')),
          ),
        )
    expect((await mails())[0]?.params).toMatchObject({ count: '5' })
    await kit.db
      .delete(t.notificationPreference)
      .where(eq(t.notificationPreference.id, pref?.id as string))
    // The day's e-mail left: the next check that day writes none.
    await kit.db
      .update(t.outboxMessage)
      .set({ status: 'sent', sentAt: new Date('2026-12-07T16:05:00Z') })
      .where(
        and(
          eq(t.outboxMessage.template, SPOT_CHECK_EMAIL),
          lt(t.outboxMessage.createdAt, new Date('2026-12-08T00:00:00Z')),
        ),
      )
    value(await send({ householdIds: [g] }, new Date('2026-12-07T17:00:00Z')))
    const after = await mails()
    expect(after).toHaveLength(1)
    expect(after[0]?.params).toMatchObject({ count: '5' })
  })
})

describe('a relaunch, its e-mail and its household', () => {
  const at = new Date('2026-12-22T11:00:00Z')
  it('counts a request relaunched twice the same day once, and opens its sheet', async () => {
    const [relaunched] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'spot_check.relaunched'))
    if (!relaunched?.after) throw new Error('no relaunch')
    const { checkId, requestId } = relaunched.after as { checkId: string; requestId: string }
    value(
      await relaunchSpotCheckRequest(
        kit.db,
        await middle(at),
        HELIANTHE,
        2026,
        checkId,
        requestId,
        {
          body: 'Et la page 2, merci.',
        },
      ),
    )
    const mails = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.template, SPOT_CHECK_EMAIL),
          gte(t.outboxMessage.createdAt, new Date('2026-12-22T00:00:00Z')),
        ),
      )
    expect(mails).toHaveLength(1)
    expect(mails[0]?.params).toMatchObject({ count: '1' })
    expect(mails[0]?.params.path).toMatch(/^\/clients\/(foyers\/)?[0-9a-f-]{36}#demandes-onevest$/)
  })

  it('refuses to reopen a request whose household waits on a later check', async () => {
    const [closed] = await kit.db
      .select()
      .from(t.request)
      .where(and(isNotNull(t.request.spotCheckId), eq(t.request.status, 'closed')))
    if (!closed?.householdId || !closed.spotCheckId) throw new Error('no closed request')
    value(await send({ householdIds: [closed.householdId], dueOn: '2027-01-10' }, at))
    expect(
      refusal(
        await relaunchSpotCheckRequest(
          kit.db,
          await middle(at),
          HELIANTHE,
          2026,
          closed.spotCheckId,
          closed.id,
          { body: 'Merci.' },
        ),
      ),
    ).toMatchObject({ status: 409, current: 'household_waiting' })
  })

  it('reads a firm id that is no id as no firm, and keeps a check’s request to itself', async () => {
    const [any] = await kit.db.select().from(t.request).where(isNotNull(t.request.spotCheckId))
    if (!any?.spotCheckId) throw new Error('no request')
    expect(
      refusal(await closeSpotCheck(kit.db, await middle(at), 'x', 2026, any.spotCheckId)),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await relaunchSpotCheckRequest(
          kit.db,
          await middle(at),
          'x',
          2026,
          any.spotCheckId,
          any.id,
          {
            body: 'Merci.',
          },
        ),
      ),
    ).toMatchObject({ status: 404 })
    // The database holds it too: a check's request has no other subject, and is the firm's.
    await expect(
      kit.db.update(t.request).set({ addresseeRole: 'investor' }).where(eq(t.request.id, any.id)),
    ).rejects.toThrow()
  })
})
