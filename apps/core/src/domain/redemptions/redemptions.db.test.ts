import { and, eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authorize, type Rights } from '../access/authorize'
import { directUnits, firmUnits } from '../access/firm-units'
import { digest } from '../auth/secrets'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { listPaymentsToSend } from '../events/reads'
import { sendPayment } from '../events/service'
import { updateNav } from '../funds/service'
import { listDocuments } from '../reads'
import { listPositions } from '../reads/positions'
import { ledgerOf } from '../remuneration/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import {
  CLIENT_HOLDER,
  type Kit,
  openKit,
  PEOPLE,
  refusal,
  TEST_SECRET,
  user,
  value,
} from '../test-kit'
import type { Tx, Writer } from '../write'
import { amountOf, unitsForAmount } from './compute'
import { noticeFacts } from './notice'
import { getRedemptionRequest, listFundRedemptions, redemptionTerms } from './reads'
import { centraliseRun, executeRun, previewRun, removeRunCap, setRunCap } from './run'
import {
  askRedemption,
  availableUnits,
  cancelRedemption,
  confirmRedemption,
  prepareRedemption,
  type RedemptionAsk,
  type RedemptionRequest,
  redemptionAct,
  requestRedemptionCode,
  sendRedemptionDraft,
  tellOutcome,
  updateRedemptionDraft,
} from './service'

/** Redemptions (INV-26, PAR-21, BO-83): the requests, their centralisation and execution. */
/** The store a run files each notice in (#841). */
const store = memoryStorage()
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

/** The seed's VCE 3 position of the client, its fund, a NAV of its class. */
async function vce() {
  const [row] = await kit.db
    .select({ classId: t.shareClass.id, fundId: t.shareClass.fundId })
    .from(t.redemptionRequest)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
    .where(eq(t.redemptionRequest.holderId, CLIENT_HOLDER))
    .limit(1)
  if (!row) throw new Error('seed: no redemption request of the client')
  const [nav] = await kit.db
    .select({ id: t.nav.id })
    .from(t.nav)
    .where(eq(t.nav.shareClassId, row.classId))
    .limit(1)
  if (!nav) throw new Error('seed: no NAV of VCE 3')
  return { ...row, navId: nav.id }
}

describe('the schema', () => {
  it('holds a run to its steps: a cap with its reason, centralised then executed at a NAV', async () => {
    const { fundId } = await vce()
    const run = (values: Partial<typeof t.redemptionRun.$inferInsert>) =>
      kit.db.insert(t.redemptionRun).values({ fundId, centralisationDate: '2031-01-31', ...values })
    const now = new Date()
    const by = PEOPLE.middle
    await expect(run({ capRatioBp: 7_415 })).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_cap' },
    })
    // Each clause alone: a share without its reason, its author, its time; a share above 100 %.
    await expect(run({ capRatioBp: 7_415, capSetBy: by, capSetAt: now })).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_cap' },
    })
    await expect(run({ capRatioBp: 7_415, capReason: 'r', capSetAt: now })).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_cap' },
    })
    await expect(run({ capRatioBp: 7_415, capReason: 'r', capSetBy: by })).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_cap' },
    })
    await expect(
      run({ capRatioBp: 10_001, capReason: 'r', capSetBy: by, capSetAt: now }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_run_cap' } })
    await expect(run({ status: 'centralised' })).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_steps' },
    })
    await expect(run({ centralisedAt: now, centralisedBy: by })).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_steps' },
    })
    const centralised = { centralisedAt: now, centralisedBy: by }
    await expect(run({ status: 'centralised', centralisedAt: now })).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_steps' },
    })
    await expect(
      run({ status: 'executed', ...centralised, executedAt: now, navDate: '2031-02-03' }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_run_steps' } })
    await expect(
      run({ status: 'executed', ...centralised, executedAt: now, executedBy: by }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_run_steps' } })
    await expect(
      run({ status: 'centralised', ...centralised, navDate: '2031-02-03' }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_run_steps' } })
    // Executed in all but its status.
    await expect(
      run({
        status: 'centralised',
        ...centralised,
        executedAt: now,
        executedBy: by,
        navDate: '2031-02-03',
      }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_run_steps' } })
    await run({
      status: 'executed',
      capRatioBp: 7_415,
      capReason: 'r',
      capSetBy: by,
      capSetAt: now,
      centralisedAt: now,
      centralisedBy: by,
      navDate: '2031-02-03',
      executedAt: now,
      executedBy: by,
    })
    // One run per fund and centralisation day.
    await expect(run({})).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_fund_date_key' },
    })
    // A J5 run (`journey`, D3 v206): centralised at once, executed at a demo value above zero;
    // several on one day; a demo value on no other run.
    const executed = { ...centralised, navDate: '2031-02-03', executedAt: now, executedBy: by }
    const demo = (values: Partial<typeof t.redemptionRun.$inferInsert>) =>
      run({ journey: true, status: 'executed', ...executed, demoNav: '160.00', ...values })
    await expect(run({ status: 'executed', ...executed, demoNav: '160.00' })).rejects.toMatchObject(
      { cause: { constraint: 'redemption_run_steps' } },
    )
    await expect(run({ journey: true })).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_steps' },
    })
    await expect(demo({ demoNav: null })).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_steps' },
    })
    await expect(demo({ demoNav: '0' })).rejects.toMatchObject({
      cause: { constraint: 'redemption_run_steps' },
    })
    await expect(
      demo({ status: 'centralised', navDate: null, executedAt: null, executedBy: null }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_run_steps' } })
    await demo({})
    await demo({})
    await run({ journey: true, status: 'centralised', ...centralised })
  })

  it('serves a request once a run takes it, and executes it with its line, amount and NAV', async () => {
    const { classId, fundId, navId } = await vce()
    const now = new Date()
    const [run] = await kit.db
      .insert(t.redemptionRun)
      .values({ fundId, centralisationDate: '2031-02-28' })
      .returning({ id: t.redemptionRun.id })
    const [line] = await kit.db
      .insert(t.operation)
      .values({
        holderId: CLIENT_HOLDER,
        shareClassId: classId,
        type: 'redemption',
        unitsScaled: 1_000,
        amount: 16_640,
        valueDate: '2031-03-03',
      })
      .returning({ id: t.operation.id })
    const base = {
      holderId: CLIENT_HOLDER,
      shareClassId: classId,
      kind: 'units',
      unitsScaled: 1_000,
      requestedBy: PEOPLE.client,
      requestedAt: now,
      confirmedAt: now,
    } as const
    const request = (values: Partial<typeof t.redemptionRequest.$inferInsert>) =>
      kit.db.insert(t.redemptionRequest).values({ ...base, status: 'requested', ...values })
    // « Tout racheter » is asked in units.
    await expect(
      request({ allUnits: true, kind: 'amount', amount: 16_640, unitsScaled: null }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_request_all_units' } })
    // Only a request an adviser prepared waits for her code.
    await expect(
      request({ status: 'awaiting_confirmation', confirmedAt: null }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_request_prepared' } })
    await request({
      status: 'awaiting_confirmation',
      confirmedAt: null,
      requestedBy: PEOPLE.adviser,
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
    })
    // A draft is the firm's, and confirmed by nobody yet.
    const firm = {
      requestedBy: PEOPLE.adviser,
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
    }
    await expect(request({ status: 'draft', confirmedAt: null })).rejects.toMatchObject({
      cause: { constraint: 'redemption_request_prepared' },
    })
    await expect(request({ ...firm, status: 'draft' })).rejects.toMatchObject({
      cause: { constraint: 'redemption_request_confirmed' },
    })
    await request({ ...firm, status: 'draft', confirmedAt: null })
    // Centralised without a run, or a run without the units it serves.
    await expect(request({ status: 'centralised' })).rejects.toMatchObject({
      cause: { constraint: 'redemption_request_served' },
    })
    await expect(request({ runId: run?.id, status: 'centralised' })).rejects.toMatchObject({
      cause: { constraint: 'redemption_request_served' },
    })
    // Still « Demande reçue » once a run took it.
    await expect(request({ runId: run?.id, servedScaled: 1_000 })).rejects.toMatchObject({
      cause: { constraint: 'redemption_request_served' },
    })
    const taken = { runId: run?.id, servedScaled: 1_000 }
    await request({ ...taken, status: 'centralised' })
    // Executed without its line, or its line without the amount paid and the NAV.
    await expect(request({ ...taken, status: 'executed', executedAt: now })).rejects.toMatchObject({
      cause: { constraint: 'redemption_request_executed' },
    })
    const executed = {
      ...taken,
      status: 'executed',
      executedAt: now,
      operationId: line?.id,
    } as const
    await expect(request({ ...executed, navId })).rejects.toMatchObject({
      cause: { constraint: 'redemption_request_executed' },
    })
    // Its line and amount with no NAV row: a guided journey's run executed at a value entered for
    // the demonstration (D3 v206), which its line holds.
    await request({ ...executed, paidAmount: 16_640 })
    await kit.db
      .delete(t.redemptionRequest)
      .where(eq(t.redemptionRequest.operationId, line?.id as string))
    // A line written but the request still waiting for its NAV.
    await expect(
      request({ ...taken, status: 'centralised', operationId: line?.id, paidAmount: 1, navId }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_request_executed' } })
    // Not executed: nothing paid, no line.
    await expect(
      request({
        ...taken,
        status: 'not_executed',
        executedAt: now,
        operationId: line?.id,
        paidAmount: 0,
        navId,
      }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_request_executed' } })
    await expect(
      request({ ...taken, servedScaled: 0, status: 'not_executed' }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_request_executed' } })
    await request({ ...taken, servedScaled: 0, status: 'not_executed', executedAt: now })
    const paid = { operationId: line?.id, paidAmount: 16_640, navId, executedAt: now }
    await request({ ...taken, ...paid, status: 'executed', reference: 'RACH-2031-00001' })
    // One request per ledger line, one per reference.
    await expect(
      request({ ...taken, ...paid, status: 'partly_executed', reference: 'RACH-2031-00002' }),
    ).rejects.toMatchObject({ cause: { constraint: 'redemption_request_operation_key' } })
    await expect(request({ reference: 'RACH-2031-00001' })).rejects.toMatchObject({
      cause: { constraint: 'redemption_request_reference_key' },
    })
  })
})

const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
/** A Monday in December 2026: requests received now go to the centralisation of 29/01/2027. */
const MONDAY = new Date('2026-12-07T10:00:00Z')
const at = (iso: string) => new Date(iso)

async function heldBy(holderId: string, classId = VCE3_A) {
  const [p] = await kit.db
    .select({ units: t.position.unitsScaled, cost: t.position.cost })
    .from(t.position)
    .where(and(eq(t.position.holderId, holderId), eq(t.position.shareClassId, classId)))
  return p ?? { units: 0, cost: 0 }
}

/** The code sent to her for an act (#563), as the domain's caller gets it. */
async function codeFor(w: Writer, holderId: string, act: RedemptionAsk & { requestId?: string }) {
  // The tests' clocks are fixed: each code is asked a moment after the last, as she would.
  const later = { ...w, now: new Date(w.now.getTime() + ++asked) }
  const sent = value(await requestRedemptionCode(kit.db, later, holderId, act, TEST_SECRET))
  lastTo = sent.to
  return sent.code
}
let asked = 0
/** Where the last code went, as its answer names it. */
let lastTo = ''

/** Her confirmation of a request her adviser prepared, with the code sent for it. */
async function confirmWithCode(w: Writer, id: string) {
  const code = await codeFor(w, CLIENT_HOLDER, { requestId: id })
  return confirmRedemption(kit.db, w, id, { code }, TEST_SECRET)
}

const NO_CODE = { code: '000000' }

async function notices(subjectId: string, code: string) {
  return (
    await kit.db
      .select({ to: t.notification.recipientUserId, target: t.notification.target })
      .from(t.notification)
      .where(and(eq(t.notification.subjectId, subjectId), eq(t.notification.code, code)))
  ).sort((a, b) => a.to.localeCompare(b.to))
}

describe('a request prepared by the firm (PAR-21) and confirmed by her (INV-26)', () => {
  it('drafts by amount the fund’s way, sends it with its reference, and takes it on her word', async () => {
    const adviser = await kit.as(PEOPLE.adviser, 'partner', MONDAY)
    // D2 `PAR-21-rachat`: 8 000,00 € at 158,51 € → 50,470 parts, rounded down to the thousandth.
    const draft = value(
      await prepareRedemption(kit.db, adviser, CLIENT_HOLDER, {
        shareClassId: VCE3_A,
        kind: 'amount',
        amount: 800_000,
      }),
    )
    expect(draft).toMatchObject({
      status: 'draft',
      kind: 'amount',
      amount: 800_000,
      unitsScaled: 50_470,
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
      reference: null,
      confirmedAt: null,
    })
    // A draft is the firm's: she can neither confirm nor cancel it, and reads none of it.
    const client = await kit.as(PEOPLE.client, 'investor', MONDAY)
    expect(await confirmRedemption(kit.db, client, draft.id, NO_CODE, TEST_SECRET)).toEqual({
      ok: false,
      status: 404,
    })
    expect(
      await requestRedemptionCode(
        kit.db,
        client,
        CLIENT_HOLDER,
        { requestId: draft.id },
        TEST_SECRET,
      ),
    ).toEqual({ ok: false, status: 404 })
    expect(await cancelRedemption(kit.db, client, draft.id)).toEqual({ ok: false, status: 404 })
    // In units, never more than the firm's units of her (331 parts, D2).
    expect(
      refusal(
        await updateRedemptionDraft(kit.db, adviser, draft.id, {
          shareClassId: VCE3_A,
          kind: 'units',
          unitsScaled: 331_001,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { unitsScaled: 'above_held' } })
    // By amount, never more than their value at the last NAV: 331 × 158,51 € = 52 466,81 €.
    expect(
      refusal(
        await updateRedemptionDraft(kit.db, adviser, draft.id, {
          shareClassId: VCE3_A,
          kind: 'amount',
          amount: 5_246_682,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { amount: 'above_held' } })
    const units = value(
      await updateRedemptionDraft(kit.db, adviser, draft.id, {
        shareClassId: VCE3_A,
        kind: 'units',
        unitsScaled: 50_000,
      }),
    )
    expect(units).toMatchObject({ kind: 'units', unitsScaled: 50_000, amount: null })
    // Each save keeps its row of the timeline (rule 7), staff's and the firm's only.
    const saves = await kit.db
      .select({ shown: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, draft.id),
          eq(t.timelineEvent.action, 'redemption.draft_saved'),
        ),
      )
    expect(saves).toEqual([{ shown: 'no' }])
    // Her phone, to read the push N1 sends with its subject, for its text (#561).
    const [phone] = await kit.db
      .insert(t.device)
      .values({ userId: PEOPLE.client, platform: 'ios', pushToken: 'token-de-rachat' })
      .returning({ id: t.device.id })
    const sent = value(await sendRedemptionDraft(kit.db, adviser, draft.id))
    const [push] = await kit.db
      .select({ params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientAddress, phone?.id as string),
          eq(t.outboxMessage.template, 'push.N1'),
        ),
      )
    await kit.db
      .update(t.device)
      .set({ revokedAt: MONDAY })
      .where(eq(t.device.id, phone?.id as string))
    expect(push?.params.subjectType).toBe('redemption_request')
    expect(sent.status).toBe('awaiting_confirmation')
    expect(sent.reference).toMatch(/^RACH-2026-\d{5}$/)
    // N1 tells her, and opens the request (#561); never the adviser who sent it.
    expect(await notices(draft.id, 'N1')).toEqual([
      { to: PEOPLE.client, target: `/portefeuille/rachats/${draft.id}` },
    ])
    // « Le code part à c•••••@… » (D1 v250): her own sign-in address, to her session alone, and
    // the same one the code's answer names.
    const [her] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
    const masked = `${her?.email.slice(0, 1)}•••••@${her?.email.split('@')[1]}`
    expect(value(await getRedemptionRequest(kit.db, client.rights, draft.id)).codeTo).toBe(masked)
    expect(value(await getRedemptionRequest(kit.db, adviser.rights, draft.id)).codeTo).toBe(null)
    expect(refusal(await sendRedemptionDraft(kit.db, adviser, draft.id))).toMatchObject({
      status: 409,
      current: 'awaiting_confirmation',
    })
    // The adviser never confirms in her place (#560), even with a signatory grant on her holder:
    // a signatory confirms in her own session, in the investor portal.
    expect(
      refusal(await confirmRedemption(kit.db, adviser, draft.id, NO_CODE, TEST_SECRET)),
    ).toMatchObject({ status: 403 })
    const [granted] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: PEOPLE.adviser,
        scope: 'holder',
        holderId: CLIENT_HOLDER,
        role: 'signatory',
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.accessGrant.id })
    try {
      const signing = await kit.as(PEOPLE.adviser, 'partner', MONDAY)
      expect(
        refusal(await confirmRedemption(kit.db, signing, draft.id, NO_CODE, TEST_SECRET)),
      ).toMatchObject({ status: 403 })
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, granted?.id as string))
    }
    // Without the code sent for it, nothing is confirmed; the code leaves in the outbox only.
    expect(
      refusal(await confirmRedemption(kit.db, client, draft.id, NO_CODE, TEST_SECRET)),
    ).toMatchObject({ status: 400 })
    const confirmed = value(await confirmWithCode(client, draft.id))
    const [mailed] = await kit.db
      .select({ params: t.outboxMessage.params, to: t.outboxMessage.recipientUserId })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.template, 'signature-code'))
      .orderBy(sql`${t.outboxMessage.createdAt} DESC`)
      .limit(1)
    expect([mailed?.to, mailed?.params.mode, 'code' in (mailed?.params ?? {})]).toEqual([
      PEOPLE.client,
      'redemption',
      false,
    ])
    expect(confirmed).toMatchObject({
      status: 'requested',
      confirmedAt: MONDAY,
      cutOffDate: '2027-01-29',
    })
    // The code's answer names the address the page named (D1 v250, five dots).
    expect(lastTo).toBe(masked)
    // Received, it no longer waits for a code: no address is named.
    expect(value(await getRedemptionRequest(kit.db, client.rights, draft.id)).codeTo).toBe(null)
    await kit.db
      .update(t.redemptionRequest)
      .set({ status: 'cancelled', cancelledAt: MONDAY, cancelledBy: PEOPLE.client })
      .where(eq(t.redemptionRequest.id, draft.id))
  })

  it('keeps a code to its holder, and to a right still held when it is checked', async () => {
    // A fixture: she is also a signatory of another holder, whose firm prepared a request.
    const [other] = await kit.db
      .select({ id: t.holder.id, firmId: t.holder.adviserFirmId })
      .from(t.position)
      .innerJoin(t.holder, eq(t.holder.id, t.position.holderId))
      .where(and(eq(t.position.shareClassId, VCE3_A), sql`${t.holder.id} <> ${CLIENT_HOLDER}`))
      .limit(1)
    if (!other) throw new Error('seed: another VCE 3 holder')
    const [grant] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: PEOPLE.client,
        scope: 'holder',
        holderId: other.id,
        role: 'signatory',
        startsAt: new Date('2026-01-01'), // before the session reads it, whatever the clock
      })
      .returning({ id: t.accessGrant.id })
    const [theirs] = await kit.db
      .insert(t.redemptionRequest)
      .values({
        holderId: other.id,
        shareClassId: VCE3_A,
        kind: 'units',
        unitsScaled: 1_000,
        status: 'awaiting_confirmation',
        adviserFirmId: other.firmId ?? seedId('organisation', 'firm-helianthe'),
        requestedBy: PEOPLE.adviser,
        requestedAt: MONDAY,
        reference: 'RACH-2026-90100',
      })
      .returning()
    const id = theirs?.id as string
    try {
      const client = await kit.as(PEOPLE.client, 'investor', MONDAY)
      // A code of her own holder, sealed for this very act, does not confirm the other's request.
      const rowId = crypto.randomUUID()
      await kit.db.insert(t.signatureCode).values({
        id: rowId,
        holderId: CLIENT_HOLDER,
        userId: PEOPLE.client,
        purpose: 'redemption',
        codeHash: digest(
          TEST_SECRET,
          'code',
          `${redemptionAct({ requestId: id })}:${rowId}:123456`,
        ),
        // The latest of her codes, as if just sent: only its holder sets it apart.
        expiresAt: new Date(MONDAY.getTime() + 3_600_000 + 600_000),
        createdAt: new Date(MONDAY.getTime() + 3_600_000),
      })
      expect(
        refusal(await confirmRedemption(kit.db, client, id, { code: '123456' }, TEST_SECRET)),
      ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
      // Out of the way: it is later than the codes the next tests ask at their fixed clock.
      await kit.db.delete(t.signatureCode).where(eq(t.signatureCode.id, rowId))
      // Her own holder's code is never sent for another holder's request.
      expect(
        await requestRedemptionCode(kit.db, client, CLIENT_HOLDER, { requestId: id }, TEST_SECRET),
      ).toEqual({ ok: false, status: 404 })
      const forOther = await codeFor(client, other.id, { requestId: id })
      // Her right on the other holder ends before the code is checked: it is refused.
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: MONDAY })
        .where(eq(t.accessGrant.id, grant?.id as string))
      const after = await kit.as(PEOPLE.client, 'investor', MONDAY)
      expect(await confirmRedemption(kit.db, after, id, { code: forOther }, TEST_SECRET)).toEqual({
        ok: false,
        status: 404,
      })
    } finally {
      await kit.db
        .update(t.redemptionRequest)
        .set({ status: 'cancelled', cancelledAt: MONDAY, cancelledBy: PEOPLE.adviser })
        .where(eq(t.redemptionRequest.id, id))
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: MONDAY })
        .where(eq(t.accessGrant.id, grant?.id as string))
    }
  })

  it('replaces her earlier code with the next, five an hour, a code for a holder only', async () => {
    // A clock of its own: the other tests' codes are not in this hour.
    const DAY = at('2026-12-15T10:00:00Z')
    const adviser = await kit.as(PEOPLE.adviser, 'partner', DAY)
    const client = await kit.as(PEOPLE.client, 'investor', DAY)
    const d = value(
      await prepareRedemption(kit.db, adviser, CLIENT_HOLDER, {
        shareClassId: VCE3_A,
        kind: 'units',
        unitsScaled: 1_000,
      }),
    )
    value(await sendRedemptionDraft(kit.db, adviser, d.id))
    try {
      const ask = () =>
        requestRedemptionCode(kit.db, client, CLIENT_HOLDER, { requestId: d.id }, TEST_SECRET)
      value(await ask())
      const codes = () =>
        kit.db
          .select({ attempts: t.signatureCode.attempts, expiresAt: t.signatureCode.expiresAt })
          .from(t.signatureCode)
          .where(
            and(
              eq(t.signatureCode.holderId, CLIENT_HOLDER),
              sql`${t.signatureCode.createdAt} >= ${DAY.toISOString()}::timestamptz`,
            ),
          )
          .orderBy(t.signatureCode.createdAt)
      value(await ask())
      // The first is spent the moment the second is sent: it ends now, its attempts used.
      const [first, second] = await codes()
      expect([first?.attempts, first?.expiresAt.getTime()]).toEqual([3, DAY.getTime()])
      expect(second?.attempts).toBe(0)
      for (let i = 0; i < 3; i++) value(await ask())
      expect(await ask()).toMatchObject({ ok: false, status: 429 })
      // The table holds a redemption's code to its holder, and only a redemption's.
      const row = {
        userId: PEOPLE.client,
        codeHash: 'x',
        expiresAt: DAY,
        createdAt: DAY,
      }
      await expect(
        kit.db.insert(t.signatureCode).values({ ...row, purpose: 'redemption' }),
      ).rejects.toMatchObject({ cause: { constraint: 'signature_code_subject' } })
      await expect(
        kit.db.insert(t.signatureCode).values({
          ...row,
          purpose: 'attestation',
          adviserFirmId: seedId('organisation', 'firm-helianthe'),
          holderId: CLIENT_HOLDER,
        }),
      ).rejects.toMatchObject({ cause: { constraint: 'signature_code_subject' } })
    } finally {
      await kit.db
        .update(t.redemptionRequest)
        .set({ status: 'cancelled', cancelledAt: DAY, cancelledBy: PEOPLE.client })
        .where(eq(t.redemptionRequest.id, d.id))
      // Its codes go: the hour of the other tests' fixed clock counts every later one.
      await kit.db
        .delete(t.signatureCode)
        .where(
          and(
            eq(t.signatureCode.holderId, CLIENT_HOLDER),
            sql`${t.signatureCode.createdAt} >= ${DAY.toISOString()}::timestamptz`,
          ),
        )
    }
  })

  it('takes no amount on a class whose rules give no rounding (open point 18)', async () => {
    const adviser = await kit.as(PEOPLE.adviser, 'partner', MONDAY)
    await kit.db
      .update(t.shareClass)
      .set({ redemptionRounding: null })
      .where(eq(t.shareClass.id, VCE3_A))
    try {
      expect(
        refusal(
          await prepareRedemption(kit.db, adviser, CLIENT_HOLDER, {
            shareClassId: VCE3_A,
            kind: 'amount',
            amount: 100_000,
          }),
        ),
      ).toMatchObject({ status: 400, fields: { amount: 'no_rounding' } })
      const terms = value(
        await redemptionTerms(kit.db, adviser.rights, CLIENT_HOLDER, VCE3_A, { now: MONDAY }),
      )
      expect(terms.shareClass.rounding).toBe(null)
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({ redemptionRounding: 'down' })
        .where(eq(t.shareClass.id, VCE3_A))
    }
  })

  it('numbers the year’s references in order', async () => {
    const adviser = await kit.as(PEOPLE.adviser, 'partner', MONDAY)
    const refs: string[] = []
    for (const n of [1_000, 2_000]) {
      const d = value(
        await prepareRedemption(kit.db, adviser, CLIENT_HOLDER, {
          shareClassId: VCE3_A,
          kind: 'units',
          unitsScaled: n,
        }),
      )
      refs.push(value(await sendRedemptionDraft(kit.db, adviser, d.id)).reference as string)
      value(await cancelRedemption(kit.db, await kit.as(PEOPLE.client, 'investor', MONDAY), d.id))
    }
    const [a, b] = refs.map((r) => Number(r.slice(10)))
    expect(b).toBe((a as number) + 1)
  })

  it('refuses another firm, her own direct units to the firm, and her alone on advised units', async () => {
    const other = await kit.as(user('other-adviser'), 'partner', MONDAY)
    expect(
      await prepareRedemption(kit.db, other, CLIENT_HOLDER, {
        shareClassId: VCE3_A,
        kind: 'all',
      }),
    ).toEqual({ ok: false, status: 404 })
    // Her VCE 3 units were all bought through the firm: she asks through it (PositionRachat).
    const client = await kit.as(PEOPLE.client, 'investor', MONDAY)
    // Never on her behalf, even in her own portal (#560).
    expect(
      await askRedemption(
        kit.db,
        { ...client, onBehalfOfHolderId: CLIENT_HOLDER },
        CLIENT_HOLDER,
        { shareClassId: VCE3_A, kind: 'units', unitsScaled: 1_000 },
        NO_CODE,
        TEST_SECRET,
      ),
    ).toMatchObject({ ok: false, status: 403 })
    expect(
      refusal(
        await requestRedemptionCode(
          kit.db,
          client,
          CLIENT_HOLDER,
          { shareClassId: VCE3_A, kind: 'all' },
          TEST_SECRET,
        ),
      ),
    ).toMatchObject({ status: 400, fields: { shareClassId: 'advised' } })
  })

  it('lets her cancel until 5 pm on the day of its centralisation, the firm its draft only', async () => {
    const adviser = await kit.as(PEOPLE.adviser, 'partner', MONDAY)
    const client = await kit.as(PEOPLE.client, 'investor', MONDAY)
    const d = value(
      await prepareRedemption(kit.db, adviser, CLIENT_HOLDER, {
        shareClassId: VCE3_A,
        kind: 'units',
        unitsScaled: 10_000,
      }),
    )
    value(await sendRedemptionDraft(kit.db, adviser, d.id))
    // Sent, it is hers: the firm no longer withdraws it (PAR-21 draws no withdrawal).
    expect(refusal(await cancelRedemption(kit.db, adviser, d.id))).toMatchObject({
      status: 409,
      current: 'awaiting_confirmation',
    })
    const name = async (id: string) =>
      (
        await kit.db
          .select({ name: t.appUser.displayName })
          .from(t.appUser)
          .where(eq(t.appUser.id, id))
      )[0]?.name
    // Not confirmed yet: nobody to name (D2 v182 `PAR-21-rachat-fin`).
    expect(
      value(await getRedemptionRequest(kit.db, adviser.rights, d.id, { now: MONDAY })),
    ).toMatchObject({ confirmedByName: null, cancelledByName: null })
    value(await confirmWithCode(client, d.id))
    // « Confirmée par Camille Vasseur » (D2 v182): who confirmed it, to the firm too.
    expect(
      value(await getRedemptionRequest(kit.db, adviser.rights, d.id, { now: MONDAY }))
        .confirmedByName,
    ).toBe(await name(PEOPLE.client))
    // Its own line only: the seed's RACH-2026-00007, confirmed with no line, names nobody.
    const seeded = seedId('redemption_request', 'client-1:onevest-capital-europe-3')
    expect(
      value(await getRedemptionRequest(kit.db, adviser.rights, seeded, { now: MONDAY }))
        .confirmedByName,
    ).toBe(null)
    // « …, avec un code reçu par e-mail. » (D1 v256 #641): how she confirmed it, to her page.
    expect(
      value(await getRedemptionRequest(kit.db, client.rights, d.id, { now: MONDAY })).confirmedWith,
    ).toEqual({ method: 'email_code' })
    // How she confirmed it, and on which phone, is hers: the firm reads none of it.
    expect(
      value(await getRedemptionRequest(kit.db, adviser.rights, d.id, { now: MONDAY }))
        .confirmedWith,
    ).toBe(null)
    expect(refusal(await cancelRedemption(kit.db, adviser, d.id))).toMatchObject({
      status: 409,
      current: 'requested',
    })
    // 29/01/2027 at 5 pm Paris is 16:00 UTC.
    const late = await kit.as(PEOPLE.client, 'investor', at('2027-01-29T16:00:00Z'))
    expect(refusal(await cancelRedemption(kit.db, late, d.id))).toMatchObject({
      status: 409,
      current: 'cut_off',
    })
    const inTime = await kit.as(PEOPLE.client, 'investor', at('2027-01-29T15:59:00Z'))
    expect(value(await cancelRedemption(kit.db, inTime, d.id))).toMatchObject({
      status: 'cancelled',
      cancelledBy: PEOPLE.client,
    })
    // « Annulée par Camille Vasseur » (D2 v182 10 e): who cancelled it, to the firm.
    expect(
      value(await getRedemptionRequest(kit.db, adviser.rights, d.id, { now: MONDAY })),
    ).toMatchObject({ cancelledByName: await name(PEOPLE.client) })
    expect(await name(PEOPLE.client)).toBeTruthy()
  })

  it('asks her direct units back by herself, all of them less what she already asked', async () => {
    // A fixture: her VCE 3 orders made direct, and the seed's request of 50 units as if she had
    // asked it herself: it holds 50 back.
    const ops = await kit.db
      .select({ subscriptionId: t.operation.subscriptionId })
      .from(t.operation)
      .where(
        and(
          eq(t.operation.holderId, CLIENT_HOLDER),
          eq(t.operation.shareClassId, VCE3_A),
          eq(t.operation.type, 'subscription'),
        ),
      )
    const ids = ops.map((o) => o.subscriptionId as string)
    await kit.db
      .update(t.subscription)
      .set({ channel: 'direct' })
      .where(inArray(t.subscription.id, ids))
    const seeded = seedId('redemption_request', 'client-1:onevest-capital-europe-3')
    await kit.db
      .update(t.redemptionRequest)
      .set({ adviserFirmId: null })
      .where(eq(t.redemptionRequest.id, seeded))
    try {
      const client = await kit.as(PEOPLE.client, 'investor', MONDAY)
      const { units } = await heldBy(CLIENT_HOLDER)
      // What her open requests of her own hold back: the seed's 50 units, and the rows above.
      const { available } = await availableUnits(kit.db, CLIENT_HOLDER, VCE3_A, 'direct')
      expect(available <= units - 50_000).toBe(true)
      // A code asked for 50 units does not confirm 60 (#563); it is sealed for its act.
      const fifty = { shareClassId: VCE3_A, kind: 'units', unitsScaled: 50 } as const
      const sealed = await codeFor(client, CLIENT_HOLDER, fifty)
      expect(
        refusal(
          await askRedemption(
            kit.db,
            client,
            CLIENT_HOLDER,
            { ...fifty, unitsScaled: 60 },
            { code: sealed },
            TEST_SECRET,
          ),
        ),
      ).toMatchObject({ status: 400, fields: { code: 'invalid' } })
      const everything = { shareClassId: VCE3_A, kind: 'all' } as const
      const all = value(
        await askRedemption(
          kit.db,
          client,
          CLIENT_HOLDER,
          everything,
          { code: await codeFor(client, CLIENT_HOLDER, everything) },
          TEST_SECRET,
        ),
      )
      expect(all).toMatchObject({
        status: 'requested',
        allUnits: true,
        kind: 'units',
        unitsScaled: available,
        adviserFirmId: null,
        cutOffDate: '2027-01-29',
      })
      expect(all.reference).toMatch(/^RACH-2026-/)
      // « Demandée par vous …, avec un code reçu par e-mail. »: from her request's own line.
      expect(
        value(await getRedemptionRequest(kit.db, client.rights, all.id, { now: MONDAY }))
          .confirmedWith,
      ).toEqual({ method: 'email_code' })
      // Nothing left for the firm to prepare on them (#262).
      const adviser = await kit.as(PEOPLE.adviser, 'partner', MONDAY)
      expect(
        refusal(
          await prepareRedemption(kit.db, adviser, CLIENT_HOLDER, {
            shareClassId: VCE3_A,
            kind: 'units',
            unitsScaled: 1_000,
          }),
        ),
      ).toMatchObject({ status: 400, fields: { shareClassId: 'none' } })
      value(await cancelRedemption(kit.db, client, all.id))
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ channel: 'advised' })
        .where(inArray(t.subscription.id, ids))
      await kit.db
        .update(t.redemptionRequest)
        .set({ adviserFirmId: seedId('organisation', 'firm-helianthe') })
        .where(eq(t.redemptionRequest.id, seeded))
    }
  })
})

describe('a run of BO-83', () => {
  /** Requests received in December 2026, for the centralisation of Friday 29/01/2027. */
  const DATE = '2027-01-29'
  const holders = async () =>
    (
      await kit.db
        .select({ id: t.position.holderId, units: t.position.unitsScaled })
        .from(t.position)
        .where(eq(t.position.shareClassId, VCE3_A))
        .orderBy(t.position.holderId)
    ).filter((p) => p.units >= 100_000)

  it('previews, caps with a reason, centralises from 5 pm, executes at the next NAV', async () => {
    const middle = await kit.as(PEOPLE.middle, 'backoffice', at('2027-01-29T15:00:00Z'))
    // Whatever earlier tests left for this day leaves it.
    await kit.db
      .update(t.redemptionRequest)
      .set({ status: 'cancelled', cancelledAt: MONDAY, cancelledBy: PEOPLE.client })
      .where(
        and(eq(t.redemptionRequest.cutOffDate, DATE), eq(t.redemptionRequest.status, 'requested')),
      )
    // Her, whose users are told, and another holder of the firm.
    const a = { id: CLIENT_HOLDER }
    const b = (await holders()).find((h) => h.id !== CLIENT_HOLDER)
    if (!b) throw new Error('seed: another VCE 3 holder')
    // Each asked on the units of its origin: prepared by her firm when the firm holds them.
    const originOf = async (holderId: string) => {
      const [h] = await kit.db
        .select({ firmId: t.holder.adviserFirmId })
        .from(t.holder)
        .where(eq(t.holder.id, holderId))
      const { ofOrigin } = await availableUnits(kit.db, holderId, VCE3_A, 'firm')
      return h?.firmId && ofOrigin >= 100_000
        ? { adviserFirmId: h.firmId, requestedBy: PEOPLE.adviser }
        : { adviserFirmId: null, requestedBy: PEOPLE.client }
    }
    const ask = async (
      holderId: string,
      values: Partial<typeof t.redemptionRequest.$inferInsert>,
    ) =>
      kit.db
        .insert(t.redemptionRequest)
        .values({
          holderId,
          shareClassId: VCE3_A,
          kind: 'units',
          status: 'requested',
          requestedAt: MONDAY,
          confirmedAt: MONDAY,
          cutOffDate: DATE,
          ...(await originOf(holderId)),
          ...values,
        })
        .returning()
    const [inUnits] = await ask(a.id, { unitsScaled: 50_000, reference: 'RACH-2026-90001' })
    const [inEuros] = await ask(b.id, {
      kind: 'amount',
      amount: 500_000,
      unitsScaled: 31_543,
      reference: 'RACH-2026-90002',
    })
    // 50 parts at 158,51 € and 5 000,00 €.
    const seen = value(await previewRun(kit.db, middle.rights, VCE3, DATE))
    expect(seen).toMatchObject({
      period: { from: '2026-12-01', to: '2026-12-31' },
      unitsAsked: 81_543,
      estimated: 792_550 + 500_000,
      netAssets: null,
      capAmount: null,
      ratioBp: 10_000,
    })
    // Lines come by confirmation, then id: compared by request.
    const served = (lines: { request: { id: string }; servedScaled: number }[]) =>
      Object.fromEntries(lines.map((l) => [l.request.id, l.servedScaled]))
    expect(served(seen.lines)).toEqual({
      [inUnits?.id as string]: 50_000,
      [inEuros?.id as string]: 31_543,
    })
    // No published net assets: no cap to offer.
    expect(
      refusal(
        await setRunCap(kit.db, middle, { fundId: VCE3, centralisationDate: DATE, reason: 'r' }),
      ),
    ).toMatchObject({ status: 400, fields: { cap: 'unavailable' } })
    // A fixture: net assets of 200 000 € and a cap of 5 %: 10 000,00 € for the quarter.
    await kit.db
      .insert(t.fundNetAssets)
      .values({ fundId: VCE3, asOf: '2026-06-30', amount: 20_000_000, source: 'test' })
    const [fundBefore] = await kit.db
      .select({ capBp: t.fund.redemptionCapBp })
      .from(t.fund)
      .where(eq(t.fund.id, VCE3))
    await kit.db.update(t.fund).set({ redemptionCapBp: 500 }).where(eq(t.fund.id, VCE3))
    try {
      expect(
        refusal(
          await setRunCap(kit.db, middle, { fundId: VCE3, centralisationDate: DATE, reason: ' ' }),
        ),
      ).toMatchObject({ status: 400, fields: { reason: 'required' } })
      for (const [reason, refused] of [
        ['M'.repeat(501), true],
        ['M'.repeat(500), false],
      ] as const) {
        const set = await setRunCap(kit.db, middle, {
          fundId: VCE3,
          centralisationDate: DATE,
          reason,
        })
        if (refused) expect(refusal(set)).toMatchObject({ fields: { reason: 'too_long' } })
        else expect(set.ok).toBe(true)
      }
      // 1 000 000 cents of room over 1 292 550 asked: 77,36 %.
      const capped = value(
        await setRunCap(kit.db, middle, {
          fundId: VCE3,
          centralisationDate: DATE,
          reason: 'Demandes supérieures à 5 % de l’actif net sur le trimestre.',
        }),
      )
      expect(capped).toMatchObject({
        status: 'preparing',
        capRatioBp: 7_736,
        capSetBy: PEOPLE.middle,
      })
      expect(served(value(await previewRun(kit.db, middle.rights, VCE3, DATE)).lines)).toEqual({
        [inUnits?.id as string]: 38_680,
        [inEuros?.id as string]: 24_401,
      })
      // Removed, then set again: the run keeps the last one.
      value(await removeRunCap(kit.db, middle, { fundId: VCE3, centralisationDate: DATE }))
      value(
        await setRunCap(kit.db, middle, {
          fundId: VCE3,
          centralisationDate: DATE,
          reason: 'Motif',
        }),
      )
      // Before 5 pm, nothing is centralised.
      expect(
        refusal(await centraliseRun(kit.db, middle, { fundId: VCE3, centralisationDate: DATE })),
      ).toMatchObject({ status: 400, fields: { centralisationDate: 'not_yet' } })
      const five = await kit.as(PEOPLE.middle, 'backoffice', at('2027-01-29T16:05:00Z'))
      // Not on a day that takes no request.
      expect(
        refusal(
          await centraliseRun(kit.db, five, { fundId: VCE3, centralisationDate: '2027-01-28' }),
        ),
      ).toMatchObject({ status: 400, fields: { centralisationDate: 'invalid' } })
      const run = value(
        await centraliseRun(kit.db, five, { fundId: VCE3, centralisationDate: DATE }),
      )
      expect(run).toMatchObject({
        status: 'centralised',
        capRatioBp: 7_736,
        centralisedBy: PEOPLE.middle,
      })
      const [one, two] = await kit.db
        .select()
        .from(t.redemptionRequest)
        .where(inArray(t.redemptionRequest.id, [inUnits?.id as string, inEuros?.id as string]))
        .orderBy(t.redemptionRequest.reference)
      expect([one?.status, one?.servedScaled, two?.status, two?.servedScaled]).toEqual([
        'centralised',
        38_680,
        'centralised',
        24_401,
      ])
      // Taken: neither withdrawn nor capped again; her N19 opens INV-26.
      expect(
        refusal(await removeRunCap(kit.db, five, { fundId: VCE3, centralisationDate: DATE })),
      ).toMatchObject({ status: 409, current: 'centralised' })
      expect(
        (await notices(one?.id as string, 'N19'))
          .filter((n) => n.to === PEOPLE.client)
          .map((n) => n.target),
      ).toEqual([`/portefeuille/rachats/${one?.id}`])
      // Step 3 (D3 `BO-83-execution`): the NAV of Friday 05/02/2027, « Manquante », payment by
      // 05/03/2027; each line with its names, the units left and how it will end.
      const [setter] = await kit.db
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, PEOPLE.middle))
      const step3 = value(await previewRun(kit.db, five.rights, VCE3, DATE))
      expect(step3).toMatchObject({
        capSetByName: setter?.name,
        execution: {
          navDate: '2027-02-05',
          navMissing: true,
          paymentBy: '2027-03-05',
          navValue: null,
        },
      })
      const lineOf = step3.lines.find((l) => l.request.id === inUnits?.id)
      const heldA = (await heldBy(a.id)).units
      expect(lineOf).toMatchObject({
        holderName: 'Camille Vasseur',
        preparedBy: { name: 'Julien Abadie', firmName: 'Hélianthe Patrimoine' },
        heldScaled: heldA,
        remainingScaled: heldA - 38_680,
        outcome: 'partly_executed',
        amount: null,
      })
      // The NAV that follows: Friday 05/02/2027, not entered yet.
      expect(refusal(await executeRun(kit.db, five, store, run.id))).toMatchObject({
        status: 400,
        fields: { nav: 'missing' },
      })
      // A value entered for the demonstration is a guided journey's run's alone (D3 v206).
      expect(
        refusal(await executeRun(kit.db, five, store, run.id, { demoNav: '160.00' })),
      ).toMatchObject({ status: 400, fields: { demoNav: 'not_allowed' } })
      await kit.db
        .insert(t.nav)
        .values({ shareClassId: VCE3_A, date: '2027-02-05', value: '160.000000', source: 'test' })
      // « Montant » once the NAV is entered, as the execution pays it: by amount, in units then.
      const priced = value(await previewRun(kit.db, five.rights, VCE3, DATE)).lines
      expect(
        [inUnits?.id, inEuros?.id].map((id) => {
          const l = priced.find((p) => p.request.id === id)
          return [l?.servedScaled, l?.amount]
        }),
      ).toEqual([
        [38_680, 618_880],
        [24_175, 386_800],
      ])
      const beforeA = await heldBy(a.id)
      const beforeB = await heldBy(b.id)
      // A store that fails on the second notice, after storing it (a timeout on our side):
      // nothing executes, and both are removed (#841).
      const failing = memoryStorage()
      let writes = 0
      await expect(
        executeRun(
          kit.db,
          five,
          {
            ...failing,
            async write(key, bytes) {
              writes += 1
              await failing.write(key, bytes)
              if (writes > 1) throw new Error('storage: write 500')
            },
          },
          run.id,
        ),
      ).rejects.toThrow('storage: write 500')
      const [still] = await kit.db
        .select({ status: t.redemptionRun.status })
        .from(t.redemptionRun)
        .where(eq(t.redemptionRun.id, run.id))
      expect([writes, failing.objects.size, still?.status]).toEqual([2, 0, 'centralised'])
      const done = value(await executeRun(kit.db, five, store, run.id))
      expect(done).toMatchObject({
        status: 'executed',
        navDate: '2027-02-05',
        executedBy: PEOPLE.middle,
      })
      const [x, y] = await kit.db
        .select()
        .from(t.redemptionRequest)
        .where(inArray(t.redemptionRequest.id, [inUnits?.id as string, inEuros?.id as string]))
        .orderBy(t.redemptionRequest.reference)
      // 38,680 × 160 € = 6 188,80 €; 77,36 % of 5 000 € = 3 868,00 € → 24,175 parts, 3 868,00 €.
      expect([x?.status, x?.servedScaled, x?.paidAmount]).toEqual([
        'partly_executed',
        38_680,
        618_880,
      ])
      expect([y?.status, y?.servedScaled, y?.paidAmount]).toEqual([
        'partly_executed',
        24_175,
        386_800,
      ])
      // Each request executed gets its notice in her documents, once (#841): a PDF in the
      // store, tied to the request, read by her and by the firm that prepared it, and named on
      // the request's read.
      const filed = await kit.db
        .select()
        .from(t.document)
        .where(inArray(t.document.redemptionRequestId, [x?.id as string, y?.id as string]))
        .orderBy(t.document.title)
      expect(filed.map((d) => [d.redemptionRequestId, d.holderId, d.category, d.class])).toEqual(
        expect.arrayContaining([
          [x?.id, x?.holderId, 'contract_note', 'personal'],
          [y?.id, y?.holderId, 'contract_note', 'personal'],
        ]),
      )
      expect(filed.length).toBe(2)
      const note = filed.find((d) => d.redemptionRequestId === x?.id)
      expect(note?.title).toBe('Avis d’opéré, rachat du 29/01/2027')
      expect(
        store.objects
          .get(note?.storageKey ?? '')
          ?.subarray(0, 5)
          .toString(),
      ).toBe('%PDF-')
      const herRights = await kit.rights(PEOPLE.client, 'investor')
      expect(value(await getRedemptionRequest(kit.db, herRights, x?.id as string)).notice).toEqual({
        id: note?.id,
        issuedAt: note?.publishedAt,
      })
      const reads = async (rights: Rights) =>
        (
          await authorize(kit.db, rights, 'document.read', {
            kind: 'document',
            id: note?.id as string,
          })
        ).allowed
      const firm = await kit.rights(PEOPLE.adviser, 'partner')
      expect([await reads(herRights), await reads(firm)]).toEqual([true, x?.adviserFirmId !== null])
      // Never changed by the firm; and one she asked herself stays hers: not the firm's to read.
      expect(
        (
          await authorize(kit.db, firm, 'document.delete', {
            kind: 'document',
            id: note?.id as string,
          })
        ).allowed,
      ).toBe(false)
      await kit.db
        .update(t.redemptionRequest)
        .set({ adviserFirmId: null })
        .where(eq(t.redemptionRequest.id, x?.id as string))
      expect([await reads(herRights), await reads(firm)]).toEqual([true, false])
      await kit.db
        .update(t.redemptionRequest)
        .set({ adviserFirmId: x?.adviserFirmId ?? null })
        .where(eq(t.redemptionRequest.id, x?.id as string))
      // Once she moves to another firm (BO-85), neither firm reads the notice of the request the
      // first one prepared: the firm that prepares it reads it while she is its client.
      const prepared = [x, y].find((r) => r?.adviserFirmId)
      const preparedNotice = filed.find((d) => d.redemptionRequestId === prepared?.id)
      const [was] = await kit.db
        .select({
          firmId: t.holder.adviserFirmId,
          referent: t.holder.referentAdviserId,
          household: t.holder.householdId,
        })
        .from(t.holder)
        .where(eq(t.holder.id, prepared?.holderId as string))
      const readsPrepared = async (rights: Rights) =>
        (
          await authorize(kit.db, rights, 'document.read', {
            kind: 'document',
            id: preparedNotice?.id as string,
          })
        ).allowed
      expect(await readsPrepared(firm)).toBe(true)
      await kit.db
        .update(t.holder)
        .set({
          adviserFirmId: seedId('organisation', 'firm-lormel'),
          referentAdviserId: seedId('user', 'other-adviser'),
          householdId: null,
        })
        .where(eq(t.holder.id, prepared?.holderId as string))
      try {
        const lormel = await kit.rights(seedId('user', 'other-adviser'), 'partner')
        expect([await readsPrepared(lormel), await readsPrepared(firm)]).toEqual([false, false])
        // BO-31 « Vu par »: her firm no longer reads it.
        const staffList = value(
          await listDocuments(kit.db, five.rights, prepared?.holderId as string),
        ) as { id: string; redemption?: { firmReads?: boolean } }[]
        expect(staffList.find((d) => d.id === preparedNotice?.id)?.redemption?.firmReads).toBe(
          false,
        )
      } finally {
        await kit.db
          .update(t.holder)
          .set({
            adviserFirmId: was?.firmId ?? null,
            referentAdviserId: was?.referent ?? null,
            householdId: was?.household ?? null,
          })
          .where(eq(t.holder.id, prepared?.holderId as string))
      }
      // While its balance counts direct units she hides from the firm (#253), the firm neither
      // reads the notice nor finds it named, and BO-31 says so; once she shows them, it does.
      const flag = (hidden: boolean) =>
        kit.db
          .update(t.document)
          .set({ holdsHiddenUnits: hidden })
          .where(eq(t.document.id, preparedNotice?.id as string))
      const show = (shown: boolean) =>
        kit.db
          .update(t.holder)
          .set({ directOrdersShown: shown })
          .where(eq(t.holder.id, prepared?.holderId as string))
      const [before] = await kit.db
        .select({ shown: t.holder.directOrdersShown })
        .from(t.holder)
        .where(eq(t.holder.id, prepared?.holderId as string))
      const firmSide = async () => [
        await readsPrepared(firm),
        value(await getRedemptionRequest(kit.db, firm, prepared?.id as string)).notice?.id ?? null,
        (
          value(await listDocuments(kit.db, five.rights, prepared?.holderId as string)) as {
            id: string
            redemption?: { firmReads?: boolean }
          }[]
        ).find((d) => d.id === preparedNotice?.id)?.redemption?.firmReads,
      ]
      expect(await firmSide()).toEqual([true, preparedNotice?.id, true])
      await flag(true)
      await show(false)
      try {
        expect(await firmSide()).toEqual([false, null, false])
        await show(true)
        expect(await firmSide()).toEqual([true, preparedNotice?.id, true])
      } finally {
        await flag(preparedNotice?.holdsHiddenUnits ?? false)
        await show(before?.shown ?? false)
      }
      // Its addressee at her address, and the fund's management company as the fund's
      // `manages` names it (D1 suite v5 « Destinataire », « Société de gestion du fonds »).
      const facts = await noticeFacts(kit.db as unknown as Tx, five, x as RedemptionRequest, {
        capRatioBp: 7_736,
      })
      expect([typeof facts.address?.line1, typeof facts.address?.city]).toEqual([
        'string',
        'string',
      ])
      expect(facts.manager).toMatch(/^1vest (Asset Management|Funds Management Luxembourg)$/)
      // The back office reads it on the request too; naming it is not reading it (no trace).
      const traced = async () =>
        (
          await kit.db
            .select({ id: t.timelineEvent.id })
            .from(t.timelineEvent)
            .where(
              and(
                eq(t.timelineEvent.action, 'staff.read'),
                eq(t.timelineEvent.subjectId, note?.id as string),
              ),
            )
        ).length
      const tracedBefore = await traced()
      expect(
        value(await getRedemptionRequest(kit.db, five.rights, x?.id as string)).notice?.id,
      ).toBe(note?.id)
      expect(await traced()).toBe(tracedBefore)
      // Listed with the centralisation it names (its title in the reader's language), and, to the
      // back office alone, whether her firm reads it (BO-31 « Vu par »).
      const noticeIn = async (rights: Rights, r: typeof x) =>
        (
          value(await listDocuments(kit.db, rights, r?.holderId as string)) as {
            id: string
            redemption?: unknown
          }[]
        ).find((d) => d.id === filed.find((f) => f.redemptionRequestId === r?.id)?.id)?.redemption
      expect([
        await noticeIn(herRights, x),
        await noticeIn(five.rights, x),
        await noticeIn(five.rights, y),
      ]).toEqual([
        { centralisation: DATE },
        { centralisation: DATE, firmReads: x?.adviserFirmId !== null },
        { centralisation: DATE, firmReads: y?.adviserFirmId !== null },
      ])
      // One notice per request, and only in a holder's documents (migration 0059).
      const { id: _filed, ...copy } = note as typeof t.document.$inferSelect
      await expect(
        kit.db.insert(t.document).values({ ...copy, storageKey: `${copy.storageKey}-2` }),
      ).rejects.toMatchObject({ cause: { constraint: 'document_redemption_request_idx' } })
      const [file] = await kit.db
        .select({ id: t.investorFile.id })
        .from(t.investorFile)
        .where(eq(t.investorFile.holderId, x?.holderId as string))
        .limit(1)
      const [other] = await kit.db
        .select({ id: t.redemptionRequest.id })
        .from(t.redemptionRequest)
        .where(sql`${t.redemptionRequest.id} NOT IN (${x?.id}, ${y?.id})`)
        .limit(1)
      await expect(
        kit.db.insert(t.document).values({
          ...copy,
          class: 'kyc',
          investorFileId: file?.id,
          redemptionRequestId: other?.id,
          storageKey: `${copy.storageKey}-3`,
        }),
      ).rejects.toMatchObject({ cause: { constraint: 'document_redemption_request_personal' } })
      // A request with its notice is never deleted from under it (restrict, migration 0059).
      await expect(
        kit.db.delete(t.redemptionRequest).where(eq(t.redemptionRequest.id, x?.id as string)),
      ).rejects.toMatchObject({
        cause: { constraint: 'document_redemption_request_id_redemption_request_id_fk' },
      })
      // A notice deleted is no longer named on its request (PAR-21's button would lead nowhere).
      await kit.db
        .update(t.document)
        .set({ deletedAt: five.now })
        .where(eq(t.document.id, note?.id as string))
      try {
        expect(
          value(await getRedemptionRequest(kit.db, herRights, x?.id as string)).notice,
        ).toBeNull()
      } finally {
        await kit.db
          .update(t.document)
          .set({ deletedAt: null })
          .where(eq(t.document.id, note?.id as string))
      }
      // Listed with its fund, which INV-80's row names (« VCE 3 · Avis d'opéré · … »).
      const herNotice = (
        value(await listDocuments(kit.db, herRights, x?.holderId as string)) as {
          id: string
          fundId?: string | null
        }[]
      ).find((d) => d.id === note?.id)
      expect([herNotice?.fundId, typeof note?.fundId]).toEqual([note?.fundId, 'string'])
      // A simulated fund's unit value is marked on the request, as on its notice (rule 9).
      await kit.db
        .update(t.nav)
        .set({ source: 'simulated' })
        .where(eq(t.nav.id, x?.navId as string))
      expect(
        value(await getRedemptionRequest(kit.db, herRights, x?.id as string)).execution?.example,
      ).toBe(true)
      expect(
        (
          await noticeFacts(kit.db as unknown as Tx, five, x as RedemptionRequest, {
            capRatioBp: 7_736,
          })
        ).nav.example,
      ).toBe(true)
      await kit.db
        .update(t.nav)
        .set({ source: 'test' })
        .where(eq(t.nav.id, x?.navId as string))
      // Why in part: the cap, its « Motif » the middle office's own.
      expect(
        value(await getRedemptionRequest(kit.db, five.rights, x?.id as string)).outcome,
      ).toEqual({ reason: 'cap', capRatioBp: 7_736, capReason: 'Motif' })
      expect(
        value(
          await getRedemptionRequest(
            kit.db,
            await kit.rights(PEOPLE.client, 'investor'),
            x?.id as string,
          ),
        ).outcome,
      ).toEqual({ reason: 'cap', capRatioBp: 7_736, capReason: null })
      // Her page once ended (D1 v250 `RachatTermineeEtats`): a published unit value, then one
      // entered for the demonstration, « Exemple de démonstration ».
      const executedRead = async () =>
        value(
          await getRedemptionRequest(
            kit.db,
            await kit.rights(PEOPLE.client, 'investor'),
            x?.id as string,
          ),
        ).execution
      expect(await executedRead()).toEqual({
        navDate: '2027-02-05',
        navValue: '160.000000',
        paymentBy: '2027-03-05',
        paidAt: null,
        example: false,
      })
      // BO-80 sends its payment: INV-26 « Sur FR76 … le … », BO-83 « Payé le … ».
      const sentAt = new Date('2027-02-20T09:00:00Z')
      const [executedRow] = await kit.db
        .select({ operationId: t.redemptionRequest.operationId })
        .from(t.redemptionRequest)
        .where(eq(t.redemptionRequest.id, x?.id as string))
      await kit.db
        .update(t.payment)
        .set({ status: 'sent', sentAt })
        .where(eq(t.payment.operationId, executedRow?.operationId as string))
      expect((await executedRead())?.paidAt).toEqual(sentAt)
      const listed = value(await listFundRedemptions(kit.db, five.rights, VCE3, { filter: 'done' }))
      const listedLine = listed.items.find((i) => i.id === x?.id)
      expect(listedLine?.paidAt).toEqual(sentAt)
      // D3 v161 16: the NAV its amount comes from, a published one so far.
      expect([listedLine?.navDate, listedLine?.navExample]).toEqual(['2027-02-05', false])
      await kit.db
        .update(t.payment)
        .set({ status: 'expected', sentAt: null })
        .where(eq(t.payment.operationId, executedRow?.operationId as string))
      // A published NAV: no one entered it.
      expect(value(await previewRun(kit.db, five.rights, VCE3, DATE)).execution?.entered).toBe(null)
      await kit.db
        .update(t.nav)
        .set({ enteredBy: PEOPLE.middle })
        .where(and(eq(t.nav.shareClassId, VCE3_A), eq(t.nav.date, '2027-02-05')))
      expect((await executedRead())?.example).toBe(true)
      const relisted = value(
        await listFundRedemptions(kit.db, five.rights, VCE3, { filter: 'done' }),
      )
      expect(relisted.items.find((i) => i.id === x?.id)?.navExample).toBe(true)
      const after = value(await previewRun(kit.db, five.rights, VCE3, DATE))
      // D3 v161 14 and 18: who entered that NAV for the demonstration, and who executed the run.
      expect(after.execution).toEqual({
        navDate: '2027-02-05',
        navMissing: false,
        paymentBy: '2027-03-05',
        navValue: '160.000000',
        demo: false,
        published: null,
        entered: { by: PEOPLE.middle, byName: setter?.name, at: expect.any(Date) },
      })
      expect(after.executedByName).toBe(setter?.name)
      expect(step3.executedByName).toBe(null)
      expect(after.lines.find((l) => l.request.id === inUnits?.id)?.amount).toBe(618_880)
      expect((await heldBy(a.id)).units).toBe(beforeA.units - 38_680)
      // The cost leaves with the units, in proportion.
      expect((await heldBy(a.id)).cost).toBe(
        beforeA.cost - Math.round((beforeA.cost * 38_680) / beforeA.units),
      )
      expect(beforeA.cost > 0).toBe(true)
      expect((await heldBy(b.id)).units).toBe(beforeB.units - 24_175)
      const [line] = await kit.db
        .select()
        .from(t.operation)
        .where(eq(t.operation.id, x?.operationId as string))
      expect(line).toMatchObject({
        type: 'redemption',
        unitsScaled: 38_680,
        amount: 618_880,
        navValue: '160.000000',
        valueDate: '2027-02-05',
      })
      const [paid] = await kit.db
        .select()
        .from(t.payment)
        .where(eq(t.payment.operationId, x?.operationId as string))
      expect(paid).toMatchObject({
        direction: 'outgoing',
        expectedAmount: 618_880,
        status: 'expected',
        reference: 'DEMO-RACHAT-RACH-2026-90001',
      })
      expect(refusal(await executeRun(kit.db, five, store, run.id))).toMatchObject({
        status: 409,
        current: 'executed',
      })
      // BO-62 keeps the NAV it was executed at as it was (D3 `BO-83-execution`, #563).
      expect(
        refusal(await updateNav(kit.db, five, x?.navId as string, { value: '161.000000' })),
      ).toMatchObject({ status: 409, current: 'nav_used' })
      // The quarter's room counts what was paid.
      expect(
        value(await previewRun(kit.db, middle.rights, VCE3, '2027-02-26')).executedThisQuarter,
      ).toBe(618_880 + 386_800)
    } finally {
      await kit.db
        .update(t.fund)
        .set({ redemptionCapBp: fundBefore?.capBp ?? null })
        .where(eq(t.fund.id, VCE3))
    }
  })

  it('is the middle office’s alone', async () => {
    for (const [who, audience] of [
      [PEOPLE.compliance, 'backoffice'],
      [PEOPLE.adviser, 'partner'],
      [PEOPLE.client, 'investor'],
    ] as const) {
      const w = await kit.as(who, audience, MONDAY)
      expect(await previewRun(kit.db, w.rights, VCE3, '2027-01-29')).toEqual({
        ok: false,
        status: 404,
      })
      expect(
        await centraliseRun(kit.db, w, { fundId: VCE3, centralisationDate: '2027-01-29' }),
      ).toEqual({ ok: false, status: 404 })
    }
  })
})

describe('who is told of an outcome (N19)', () => {
  it('tells the firm that prepared it while she is its client, never another firm', async () => {
    const row = async (adviserFirmId: string | null) =>
      (
        await kit.db
          .insert(t.redemptionRequest)
          .values({
            holderId: CLIENT_HOLDER,
            shareClassId: VCE3_A,
            kind: 'units',
            unitsScaled: 1_000,
            status: 'cancelled',
            adviserFirmId,
            requestedBy: adviserFirmId ? PEOPLE.adviser : PEOPLE.client,
            requestedAt: MONDAY,
            confirmedAt: MONDAY,
            cancelledAt: MONDAY,
            cancelledBy: PEOPLE.client,
          })
          .returning()
      )[0] as typeof t.redemptionRequest.$inferSelect
    const ours = await row(seedId('organisation', 'firm-helianthe'))
    // Prepared by the firm she has since left: neither it nor hers reads it.
    const before = await row(seedId('organisation', 'firm-lormel'))
    // Asked by her, while she hides her direct orders from her firm.
    const own = await row(null)
    const w = await kit.as(PEOPLE.middle, 'backoffice', MONDAY)
    await kit.db.transaction(async (tx) => {
      for (const r of [ours, before, own]) await tellOutcome(tx, w, r)
    })
    const advisers = async (id: string) =>
      (await notices(id, 'N19')).filter((n) => n.to !== PEOPLE.client).map((n) => n.to)
    expect((await advisers(ours.id)).includes(PEOPLE.adviser)).toBe(true)
    expect(await advisers(before.id)).toEqual([])
    expect(await advisers(own.id)).toEqual([])
    // Asked by her while she shows her direct orders: the firm reads only what it prepared, so it
    // is not told either.
    await kit.db
      .update(t.holder)
      .set({ directOrdersShown: true })
      .where(eq(t.holder.id, CLIENT_HOLDER))
    try {
      const shown = await row(null)
      await kit.db.transaction(async (tx) => tellOutcome(tx, w, shown))
      expect(await advisers(shown.id)).toEqual([])
    } finally {
      await kit.db
        .update(t.holder)
        .set({ directOrdersShown: false })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
    // She is told of each.
    for (const r of [ours, before, own]) {
      expect((await notices(r.id, 'N19')).some((n) => n.to === PEOPLE.client)).toBe(true)
    }
  })
})

describe('a redemption’s origin (#562)', () => {
  const HELIANTHE = seedId('organisation', 'firm-helianthe')
  const CLASS_D = shareClassId('onevest-capital-europe-3', 'D')

  it('takes her direct units first when she asks, the firm’s only when her adviser prepared it', async () => {
    const holder = CLIENT_HOLDER
    const [already] = await kit.db
      .select({ id: t.operation.id })
      .from(t.operation)
      .where(and(eq(t.operation.holderId, holder), eq(t.operation.shareClassId, CLASS_D)))
      .limit(1)
    if (already) throw new Error('seed: the client already holds VCE 3 D')
    const [nav] = await kit.db
      .select({ id: t.nav.id })
      .from(t.nav)
      .where(eq(t.nav.shareClassId, VCE3_A))
      .limit(1)
    const order = async (channel: 'direct' | 'advised', reference: string) =>
      (
        await kit.db
          .insert(t.subscription)
          .values({
            reference,
            holderId: holder,
            fundId: VCE3,
            shareClassId: CLASS_D,
            channel,
            adviserFirmId: channel === 'advised' ? HELIANTHE : null,
            amount: 100_000,
            status: 'under_review',
            ownerRole: 'middle_office',
            initiatorUserId: PEOPLE.client,
          })
          .returning({ id: t.subscription.id })
      )[0]?.id as string
    const advised = await order('advised', 'DEMO-ORIGIN-ADVISED')
    const direct = await order('direct', 'DEMO-ORIGIN-DIRECT')
    const line = async (
      type: 'subscription' | 'redemption',
      unitsScaled: number,
      valueDate: string,
      subscriptionId: string | null = null,
    ) =>
      (
        await kit.db
          .insert(t.operation)
          .values({
            holderId: holder,
            shareClassId: CLASS_D,
            type,
            unitsScaled,
            amount: unitsScaled * 10,
            valueDate,
            subscriptionId,
          })
          .returning({ id: t.operation.id })
      )[0]?.id as string
    await line('subscription', 10_000, '2031-01-10', advised)
    await kit.db.insert(t.distributionAttribution).values({
      holderId: holder,
      shareClassId: CLASS_D,
      adviserFirmId: HELIANTHE,
      subscriptionId: advised,
      unitsScaled: 10_000,
      amount: 100_000,
      startsOn: '2031-01-10',
      reason: 'subscription',
    })
    await line('subscription', 4_000, '2031-02-10', direct)
    await kit.db
      .insert(t.position)
      .values({ holderId: holder, shareClassId: CLASS_D, unitsScaled: 14_000, cost: 140_000 })
    const [run] = await kit.db
      .insert(t.redemptionRun)
      .values({
        fundId: VCE3,
        centralisationDate: '2031-03-31',
        status: 'executed',
        centralisedAt: MONDAY,
        centralisedBy: PEOPLE.middle,
        navDate: '2031-04-04',
        executedAt: MONDAY,
        executedBy: PEOPLE.middle,
      })
      .returning({ id: t.redemptionRun.id })
    /** A redemption executed, asked by her (`firm` null) or prepared by her adviser's firm. */
    const redeemed = async (units: number, firm: string | null, valueDate: string, ref: string) => {
      const operationId = await line('redemption', units, valueDate)
      await kit.db.insert(t.redemptionRequest).values({
        reference: ref,
        holderId: holder,
        shareClassId: CLASS_D,
        kind: 'units',
        unitsScaled: units,
        status: 'executed',
        adviserFirmId: firm,
        requestedBy: PEOPLE.client,
        requestedAt: MONDAY,
        confirmedAt: MONDAY,
        cutOffDate: '2031-03-31',
        runId: run?.id,
        servedScaled: units,
        paidAmount: units * 10,
        navId: nav?.id,
        operationId,
        executedAt: MONDAY,
      })
      await kit.db
        .update(t.position)
        .set({ unitsScaled: sql`${t.position.unitsScaled} - ${units}` })
        .where(and(eq(t.position.holderId, holder), eq(t.position.shareClassId, CLASS_D)))
    }
    const unitsOf = async () => {
      const [row] = await kit.db
        .select({
          // Inside a template, as its callers read it: its columns come qualified.
          direct: sql<number>`${directUnits(t.position.holderId, t.position.shareClassId)}`,
          firm: firmUnits,
        })
        .from(t.position)
        .where(and(eq(t.position.holderId, holder), eq(t.position.shareClassId, CLASS_D)))
      return { direct: Number(row?.direct), firm: row?.firm }
    }
    const firmReads = async () => {
      const rights = await kit.rights(PEOPLE.adviser, 'partner')
      const read = value(await listPositions(kit.db, rights, holder, { today: '2031-05-01' }))
      const p = read.positions.find((x) => x.shareClass.id === CLASS_D)
      return {
        units: p?.unitsScaled,
        lines: p?.operations.map((o) => [o.type, o.unitsScaled]),
      }
    }
    expect(await unitsOf()).toEqual({ direct: 4_000, firm: 10_000 })
    // Prepared by the firm: 3 000 of the firm's units, her 4 000 direct ones stay hidden.
    await redeemed(3_000, HELIANTHE, '2031-04-04', 'RACH-2031-90001')
    expect(await unitsOf()).toEqual({ direct: 4_000, firm: 7_000 })
    expect(await firmReads()).toEqual({
      units: 7_000,
      lines: [
        ['subscription', 10_000],
        ['redemption', 3_000],
      ],
    })
    // Asked by her: 1 000 of her direct units, the firm reads no change.
    await redeemed(1_000, null, '2031-04-11', 'RACH-2031-90002')
    expect(await unitsOf()).toEqual({ direct: 3_000, firm: 7_000 })
    expect((await firmReads()).units).toBe(7_000)
    // A ledger line with no request (written before requests, or by an import) still takes her
    // direct units first (#562).
    const loose = await line('redemption', 500, '2031-04-18')
    const lower = (units: number) =>
      kit.db
        .update(t.position)
        .set({ unitsScaled: sql`${t.position.unitsScaled} - ${units}` })
        .where(and(eq(t.position.holderId, holder), eq(t.position.shareClassId, CLASS_D)))
    await lower(500)
    expect(await unitsOf()).toEqual({ direct: 2_500, firm: 7_000 })
    // The retrocession's ledger carries the origin of each redemption.
    const ledger = await ledgerOf(kit.db, {
      start: '2031-04-01',
      end: '2031-06-30',
      classIds: [CLASS_D],
    })
    expect(
      ledger?.movements
        .filter((m) => m.holderId === holder && m.type === 'redemption')
        .map((m) => [m.unitsScaled, m.byFirm])
        .sort(),
    ).toEqual([
      [1_000, false],
      [3_000, true],
      [500, false],
    ])
    // The loose line goes again: the rest reads the requests alone.
    await kit.db.delete(t.operation).where(eq(t.operation.id, loose))
    await lower(-500)

    // What each side reads and may ask now: her 3 000 direct units hidden from the firm (#253).
    await kit.db
      .insert(t.nav)
      .values([{ shareClassId: CLASS_D, date: '2031-04-25', value: '10.000000', source: 'test' }])
    const APRIL = at('2031-04-28T10:00:00Z')
    const firmTerms = value(
      await redemptionTerms(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), holder, CLASS_D, {
        now: APRIL,
      }),
    )
    expect(firmTerms).toMatchObject({
      heldScaled: 7_000,
      availableScaled: 7_000,
      // 7 parts at 10,00 €; never her 10 parts.
      positionValue: 7_000,
      availableValue: 7_000,
      // Her advised order is of 2031-01-10, her direct one of 2031-02-10: both recent here.
      recentUnits: true,
    })
    const ownTerms = value(
      await redemptionTerms(kit.db, await kit.rights(PEOPLE.client, 'investor'), holder, CLASS_D, {
        now: APRIL,
      }),
    )
    expect([ownTerms.heldScaled, ownTerms.availableScaled]).toEqual([10_000, 3_000])

    // Asked by amount by the firm on all its units at 10,00 €, executed at 9,00 €: 70,00 € would
    // buy 7,777 parts, of which the firm holds 7: served in part, her direct units untouched.
    const [late] = await kit.db
      .insert(t.redemptionRun)
      .values({
        fundId: VCE3,
        centralisationDate: '2031-04-30',
        status: 'centralised',
        centralisedAt: APRIL,
        centralisedBy: PEOPLE.middle,
      })
      .returning()
    const [byAmount] = await kit.db
      .insert(t.redemptionRequest)
      .values({
        reference: 'RACH-2031-90003',
        holderId: holder,
        shareClassId: CLASS_D,
        kind: 'amount',
        amount: 7_000,
        unitsScaled: 7_000,
        status: 'centralised',
        adviserFirmId: HELIANTHE,
        requestedBy: PEOPLE.adviser,
        requestedAt: APRIL,
        confirmedAt: APRIL,
        cutOffDate: '2031-04-30',
        runId: late?.id,
        servedScaled: 7_000,
      })
      .returning()
    // The firm reads its units, not hers, beside its request; she reads them all.
    const firmRead = value(
      await getRedemptionRequest(
        kit.db,
        await kit.rights(PEOPLE.adviser, 'partner'),
        byAmount?.id as string,
        { now: APRIL },
      ),
    )
    expect(firmRead.position).toEqual({ heldScaled: 7_000, value: 7_000 })
    const herRead = value(
      await getRedemptionRequest(
        kit.db,
        await kit.rights(PEOPLE.client, 'investor'),
        byAmount?.id as string,
        { now: APRIL },
      ),
    )
    expect(herRead.position).toEqual({ heldScaled: 10_000, value: 10_000 })
    await kit.db
      .insert(t.nav)
      .values({ shareClassId: CLASS_D, date: '2031-05-02', value: '9.000000', source: 'test' })
    // At 9,00 €, 70,00 € would buy 7,777 parts: the estimate stops at the firm's 7.
    expect(
      value(
        await getRedemptionRequest(
          kit.db,
          await kit.rights(PEOPLE.adviser, 'partner'),
          byAmount?.id as string,
          { now: at('2031-05-03T10:00:00Z') },
        ),
      ).estimate,
    ).toEqual({ unitsScaled: 7_000, amount: 7_000 })
    const middle = await kit.as(PEOPLE.middle, 'backoffice', at('2031-05-05T10:00:00Z'))
    // BO-83's step 3 says what the execution will do. Hers by amount, estimated at 8,00 € (2,50
    // parts for 20,00 €), at 9,00 € buys 2,222 of her 3 direct parts: served in full, though
    // fewer units than the estimate. The firm's, clipped by its 7 parts: in part, 63,00 €.
    const [hers] = await kit.db
      .insert(t.redemptionRequest)
      .values({
        reference: 'RACH-2031-90004',
        holderId: holder,
        shareClassId: CLASS_D,
        kind: 'amount',
        amount: 2_000,
        unitsScaled: 2_500,
        status: 'centralised',
        requestedBy: PEOPLE.client,
        requestedAt: APRIL,
        confirmedAt: APRIL,
        cutOffDate: '2031-04-30',
        runId: late?.id,
        servedScaled: 2_500,
      })
      .returning()
    const step3 = value(await previewRun(kit.db, middle.rights, VCE3, '2031-04-30')).lines.map(
      (l) => [l.request.id, l.servedScaled, l.amount, l.outcome],
    )
    expect(step3).toEqual(
      expect.arrayContaining([
        [byAmount?.id, 7_000, 6_300, 'partly_executed'],
        [hers?.id, 2_222, 2_000, 'executed'],
      ]),
    )
    // A second request of the firm on the same units: the two share its 7 parts, never 7 each.
    const [second] = await kit.db
      .insert(t.redemptionRequest)
      .values({
        reference: 'RACH-2031-90005',
        holderId: holder,
        shareClassId: CLASS_D,
        kind: 'units',
        unitsScaled: 3_000,
        status: 'centralised',
        adviserFirmId: HELIANTHE,
        requestedBy: PEOPLE.adviser,
        requestedAt: APRIL,
        confirmedAt: APRIL,
        cutOffDate: '2031-04-30',
        runId: late?.id,
        servedScaled: 3_000,
      })
      .returning()
    const firmLines = value(
      await previewRun(kit.db, middle.rights, VCE3, '2031-04-30'),
    ).lines.filter((l) => l.request.id === byAmount?.id || l.request.id === second?.id)
    expect(firmLines.reduce((sum, l) => sum + l.servedScaled, 0)).toBe(7_000)
    expect(firmLines.some((l) => l.outcome !== 'executed')).toBe(true)
    await kit.db
      .delete(t.redemptionRequest)
      .where(inArray(t.redemptionRequest.id, [hers?.id as string, second?.id as string]))
    // Run while she shows her direct orders to the firm, then hides them again: her notice is
    // filed as counting them all the same, so the firm stops reading it (#253).
    const showing = (shown: boolean) =>
      kit.db.update(t.holder).set({ directOrdersShown: shown }).where(eq(t.holder.id, holder))
    await showing(true)
    try {
      value(await executeRun(kit.db, middle, store, late?.id as string))
    } finally {
      await showing(false)
    }
    const [after] = await kit.db
      .select()
      .from(t.redemptionRequest)
      .where(eq(t.redemptionRequest.id, byAmount?.id as string))
    expect([after?.status, after?.servedScaled, after?.paidAmount]).toEqual([
      'partly_executed',
      7_000,
      6_300,
    ])
    expect(await unitsOf()).toEqual({ direct: 3_000, firm: 0 })
    // Its notice prints her balance, 3 parts, all direct and hidden from the firm (#253): filed
    // as holding hidden units, the firm neither reads it nor finds it named (#841).
    const [lateNotice] = await kit.db
      .select()
      .from(t.document)
      .where(eq(t.document.redemptionRequestId, byAmount?.id as string))
    expect(lateNotice?.holdsHiddenUnits).toBe(true)
    const adviser = await kit.rights(PEOPLE.adviser, 'partner')
    expect([
      (
        await authorize(kit.db, adviser, 'document.read', {
          kind: 'document',
          id: lateNotice?.id as string,
        })
      ).allowed,
      value(await getRedemptionRequest(kit.db, adviser, byAmount?.id as string)).notice,
    ]).toEqual([false, null])
    // In 2036, her advised order (2031-01-10) is over five years old, her direct one (2031-02-10)
    // is not: each side reads the age of the units it asks on.
    const later = { now: at('2036-01-20T10:00:00Z') }
    expect(
      value(
        await redemptionTerms(
          kit.db,
          await kit.rights(PEOPLE.adviser, 'partner'),
          holder,
          CLASS_D,
          later,
        ),
      ).recentUnits,
    ).toBe(false)
    expect(
      value(
        await redemptionTerms(
          kit.db,
          await kit.rights(PEOPLE.client, 'investor'),
          holder,
          CLASS_D,
          later,
        ),
      ).recentUnits,
    ).toBe(true)
    // Why in part: the units of its origin, not a cap.
    const staffRead = value(
      await getRedemptionRequest(kit.db, middle.rights, byAmount?.id as string, { now: APRIL }),
    )
    expect(staffRead.outcome).toEqual({ reason: 'units_held', capRatioBp: null, capReason: null })

    // BO-80 « Paiements à envoyer »: its payment, due a month after its NAV, then sent.
    const toSend = value(
      await listPaymentsToSend(kit.db, middle.rights, { object: 'redemption', limit: 100 }),
    )
    const row = toSend.items.find((i) => i.redemption?.id === byAmount?.id)
    expect(row).toMatchObject({
      object: 'redemption',
      status: 'expected',
      amount: 6_300,
      dueDate: '2031-06-02',
      holder: { id: holder },
      fund: { id: VCE3 },
      shareClass: { id: CLASS_D, code: 'D' },
      redemption: { reference: 'RACH-2031-90003', navDate: '2031-05-02' },
    })
    expect(toSend.items.every((i) => i.object === 'redemption' && i.status === 'expected')).toBe(
      true,
    )
    // Another holder's adviser, or the client, sends nothing.
    expect(
      await sendPayment(kit.db, await kit.as(PEOPLE.adviser, 'partner', MONDAY), row?.id as string),
    ).toMatchObject({ ok: false })
    expect(value(await sendPayment(kit.db, middle, row?.id as string))).toMatchObject({
      status: 'sent',
      sentAt: middle.now,
    })
    expect(refusal(await sendPayment(kit.db, middle, row?.id as string))).toMatchObject({
      status: 409,
      current: 'sent',
    })
    const sent = value(
      await listPaymentsToSend(kit.db, middle.rights, {
        object: 'redemption',
        status: 'sent',
        limit: 100,
      }),
    )
    expect(sent.items.find((i) => i.id === row?.id)).toMatchObject({
      sentBy: { id: PEOPLE.middle },
    })
  })
})

describe('a request by amount on a fund that rounds up', () => {
  it('is executed in full when its last fraction is all that is clipped', async () => {
    const HELIANTHE = seedId('organisation', 'firm-helianthe')
    const middle = await kit.as(PEOPLE.middle, 'backoffice', at('2032-05-10T10:00:00Z'))
    const { ofOrigin } = await availableUnits(kit.db, CLIENT_HOLDER, VCE3_A, 'firm')
    // A NAV at which her firm's units are worth an amount rounded up to the cent: that amount,
    // rounded up into units, asks one fraction more than she holds through the firm.
    const asksMore = (nav: string) =>
      unitsForAmount(amountOf(ofOrigin, 3, nav), 3, nav, 'up', Number.MAX_SAFE_INTEGER) > ofOrigin
    const NAV = Array.from({ length: 1000 }, (_, i) => `158.51${String(i).padStart(4, '0')}`).find(
      asksMore,
    ) as string
    expect(asksMore(NAV)).toBe(true)
    const amount = amountOf(ofOrigin, 3, NAV)
    await kit.db
      .update(t.shareClass)
      .set({ redemptionRounding: 'up' })
      .where(eq(t.shareClass.id, VCE3_A))
    try {
      await kit.db
        .insert(t.nav)
        .values({ shareClassId: VCE3_A, date: '2032-05-07', value: NAV, source: 'test' })
      const [run] = await kit.db
        .insert(t.redemptionRun)
        .values({
          fundId: VCE3,
          centralisationDate: '2032-04-30',
          status: 'centralised',
          centralisedAt: at('2032-04-30T15:00:00Z'),
          centralisedBy: PEOPLE.middle,
        })
        .returning()
      const [r] = await kit.db
        .insert(t.redemptionRequest)
        .values({
          reference: 'RACH-2032-90001',
          holderId: CLIENT_HOLDER,
          shareClassId: VCE3_A,
          kind: 'amount',
          amount,
          unitsScaled: ofOrigin,
          status: 'centralised',
          adviserFirmId: HELIANTHE,
          requestedBy: PEOPLE.adviser,
          requestedAt: at('2032-03-10T10:00:00Z'),
          confirmedAt: at('2032-03-10T10:00:00Z'),
          cutOffDate: '2032-04-30',
          runId: run?.id,
          servedScaled: ofOrigin,
        })
        .returning()
      value(await executeRun(kit.db, middle, store, run?.id as string))
      const [after] = await kit.db
        .select()
        .from(t.redemptionRequest)
        .where(eq(t.redemptionRequest.id, r?.id as string))
      expect([after?.status, after?.servedScaled, after?.paidAmount]).toEqual([
        'executed',
        ofOrigin,
        amount,
      ])
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({ redemptionRounding: 'down' })
        .where(eq(t.shareClass.id, VCE3_A))
    }
  })
})
