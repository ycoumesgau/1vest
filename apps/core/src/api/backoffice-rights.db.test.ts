import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../domain/access/authorize'
import * as t from '../domain/db/schema'
import { memoryStorage } from '../domain/documents/storage'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { readAndSign } from '../domain/signing/complete'
import { seeAll } from '../domain/subscriptions/checks'
import {
  acceptDeclarations,
  act,
  createDraft,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from '../domain/subscriptions/service'
import { TEST_SECRET } from '../domain/test-kit'
import { writer } from '../domain/write'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * What a back-office role does alone, through the routes. BO-80: a payment from a payer other
 * than the holder is never matched by the middle office alone; compliance accepts it with a
 * reason and a personal document of the holder, named in the body of `POST payments/{id}/match`.
 * And who opens an order with `POST subscriptions` (foundations 5.2, and 7.4 rule 1): the middle
 * office a retail draft for a holder, sales an institutional subscription for a client group.
 */
const HOLDER = seedId('holder', 'client-1')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const people = {
  client: [seedId('user', 'client-1'), 'investor'],
  adviser: [seedId('user', 'adviser'), 'partner'],
  middle: [seedId('user', 'staff-middle-office'), 'backoffice'],
} as const

let kit: RouteKit
let middle: string
let compliance: string
let sales: string
let client: string
let adviser: string

const as = async (who: keyof typeof people) => {
  const [userId, audience] = people[who]
  return writer(await loadRights(kit.db, { sessionId: 'test', userId, audience }))
}
async function document(category: string) {
  const [doc] = await kit.db
    .insert(t.document)
    .values({
      class: 'personal',
      category,
      title: 'Document de démonstration',
      storageKey: `test/${category}-${Math.random()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      holderId: HOLDER,
      visibility: 'holder',
    })
    .returning({ id: t.document.id })
  return doc?.id as string
}
const ok = <T>(outcome: { ok: true; value: T } | { ok: false }) => {
  if (!outcome.ok) throw new Error(JSON.stringify(outcome))
  return outcome.value
}
/** An advised order of client 1, completed and attested by the services: it awaits its signature. */
async function attestedOrder(paymentMethod: 'transfer' | 'direct_debit') {
  const draft = ok(
    await createDraft(kit.db, await as('adviser'), {
      holderId: HOLDER,
      shareClassId: VCE3_A,
      amount: 2_500_000,
      entryFeeBp: 0,
    }),
  )
  ok(await act(kit.db, await as('adviser'), draft.id, 'send_to_client'))
  ok(await fill(kit.db, await as('client'), draft.id, { answers: { paymentMethod } }))
  ok(await act(kit.db, await as('client'), draft.id, 'complete'))
  ok(
    await act(kit.db, await as('adviser'), draft.id, 'attest', {
      reportDocumentId: await document('suitability_report'),
    }),
  )
  return draft
}
/** An advised order of client 1, approved by the services: its payment is expected. */
async function approvedOrder(paymentMethod: 'transfer' | 'direct_debit' = 'transfer') {
  const draft = await attestedOrder(paymentMethod)
  ok(await openKid(kit.db, await as('client'), draft.id, '2026-02'))
  ok(await acceptDeclarations(kit.db, await as('client'), draft.id, DECLARATION_GROUPS))
  ok(
    await readAndSign(kit.db, await as('client'), draft.id, {
      secret: TEST_SECRET,
      storage: memoryStorage(),
    }),
  )
  ok(await seeAll(kit.db, await as('middle'), draft.id))
  const approved = ok(await act(kit.db, await as('middle'), draft.id, 'check'))
  expect(approved.status).toBe('approved')
  return approved
}

beforeAll(async () => {
  kit = await openRoutes()
  middle = await kit.signIn('bo-middle', 'backoffice')
  compliance = await kit.signIn('bo-compliance', 'backoffice')
  sales = await kit.signIn('bo-sales', 'backoffice')
  client = await kit.signIn('client1', 'investor')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
}, 240_000)
afterAll(async () => kit?.close())

describe('the tasks of the work queue through the routes (BO-10)', () => {
  it('lists a team, takes a task and gives it on with its reason', async () => {
    const compliance2 = await kit.signIn('bo-compliance2', 'backoffice')
    const second = seedId('user', 'staff-compliance-second')
    const team = await kit.call(
      'GET',
      '[audience]/staff',
      { audience: 'backoffice' },
      { token: compliance, query: { role: 'compliance' } },
    )
    expect(team.status).toBe(200)
    expect((team.body as unknown as { id: string }[]).some((m) => m.id === second)).toBe(true)
    const other = await kit.call(
      'GET',
      '[audience]/staff',
      { audience: 'backoffice' },
      { token: compliance, query: { role: 'middle_office' } },
    )
    expect([other.status, other.body]).toEqual([200, []])
    const [task] = await kit.db
      .insert(t.task)
      .values({
        kind: 'review_file',
        role: 'compliance',
        investorFileId: seedId('investor_file', 'client-1'),
      })
      .returning({ id: t.task.id })
    const id = task?.id as string
    const taken = await kit.call(
      'POST',
      '[audience]/tasks/[id]/take',
      { audience: 'backoffice', id },
      { token: compliance },
    )
    expect([taken.status, taken.body.assigneeUserId]).toEqual([
      200,
      seedId('user', 'staff-compliance'),
    ])
    const byColleague = await kit.call(
      'POST',
      '[audience]/tasks/[id]/take',
      { audience: 'backoffice', id },
      { token: compliance2 },
    )
    expect([byColleague.status, byColleague.body]).toEqual([
      409,
      { error: 'wrong_status', status: 'assigned' },
    ])
    const given = await kit.call(
      'POST',
      '[audience]/tasks/[id]/assign',
      { audience: 'backoffice', id },
      { token: compliance, body: { userId: second, reason: 'Second regard demandé' } },
    )
    expect([given.status, given.body.assigneeUserId]).toEqual([200, second])
    const [line] = await kit.db
      .select({ reason: t.timelineEvent.reason })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'task.assigned'))
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect(line?.reason).toBe('Second regard demandé')
  })
})

describe('POST payments/{id}/match on a payment from another payer', () => {
  it('refuses the middle office, and asks compliance for the evidence', async () => {
    const order = await approvedOrder()
    const received = await kit.call(
      'POST',
      '[audience]/subscriptions/[id]/payment/simulate',
      { audience: 'backoffice', id: order.id },
      { token: middle, body: { scenario: 'other_payer' } },
    )
    expect([received.status, received.body.status]).toEqual([201, 'mismatch'])
    const match = (token: string, body: Record<string, unknown>) =>
      kit.call(
        'POST',
        '[audience]/payments/[id]/match',
        { audience: 'backoffice', id: received.body.id as string },
        { token, body },
      )
    const evidence = await document('payer_declaration')
    const byMiddle = await match(middle, { reason: 'Vu', documentId: evidence })
    expect(byMiddle.status).toBe(403)
    const bare = await match(compliance, { reason: 'Entité du groupe déclarée' })
    expect([bare.status, bare.body.fields]).toEqual([400, { documentId: 'required' }])
    const accepted = await match(compliance, {
      reason: 'Entité du groupe déclarée',
      documentId: evidence,
    })
    expect([accepted.status, accepted.body.status]).toEqual([200, 'matched'])
    const [after] = await kit.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, order.id))
    expect(after?.status).toBe('funded')
  })
})

describe('an order paid by several payments, through the routes', () => {
  it('takes a transfer of any amount, and the refund of a surplus from the middle office alone', async () => {
    const order = await approvedOrder()
    const at = { audience: 'backoffice', id: order.id }
    const simulate = (body: Record<string, unknown>) =>
      kit.call('POST', '[audience]/subscriptions/[id]/payment/simulate', at, {
        token: middle,
        body,
      })
    const refund = (token: string, body: Record<string, unknown>) =>
      kit.call('POST', '[audience]/subscriptions/[id]/payments/refund', at, { token, body })
    // An amount that is not a number is refused, not read as no amount.
    const text = await simulate({ scenario: 'exact', amount: '3000000' })
    expect([text.status, text.body.fields]).toEqual([400, { amount: 'invalid' }])
    const over = await simulate({ scenario: 'exact', amount: 3_000_000 })
    expect([over.status, over.body.status, over.body.receivedAmount]).toEqual([
      201,
      'mismatch',
      3_000_000,
    ])
    const kept = await kit.call(
      'POST',
      '[audience]/payments/[id]/match',
      { audience: 'backoffice', id: over.body.id as string },
      { token: middle, body: { reason: 'Virement conservé' } },
    )
    expect([kept.status, kept.body.status]).toEqual([200, 'matched'])
    const read = await kit.call('GET', '[audience]/subscriptions/[id]', at, { token: middle })
    expect([read.body.status, read.body.funds]).toEqual([
      'approved',
      {
        asked: 2_500_000,
        matched: 3_000_000,
        toCheck: 0,
        clearing: 0,
        refunded: 0,
        remainder: 0,
        surplus: 500_000,
      },
    ])
    expect((await refund(compliance, { reason: 'Trop-perçu' })).status).toBe(403)
    expect((await refund(sales, { reason: 'Trop-perçu' })).status).toBe(403)
    const bare = await refund(middle, {})
    expect([bare.status, bare.body.fields]).toEqual([400, { reason: 'required' }])
    const sent = await refund(middle, { reason: 'Trop-perçu' })
    expect([sent.status, sent.body.direction, sent.body.status, sent.body.expectedAmount]).toEqual([
      201,
      'outgoing',
      'refunded',
      500_000,
    ])
    const after = await kit.call('GET', '[audience]/subscriptions/[id]', at, { token: middle })
    expect([after.body.status, (after.body.funds as Record<string, number>).refunded]).toEqual([
      'funded',
      500_000,
    ])
    const lines = await kit.call('GET', '[audience]/subscriptions/[id]/payments', at, {
      token: middle,
    })
    expect(
      (lines.body as unknown as Record<string, unknown>[]).map((p) => [p.direction, p.status]),
    ).toEqual([
      ['outgoing', 'refunded'],
      ['incoming', 'matched'],
    ])
  })
})

describe('POST subscriptions in the back office', () => {
  const open = (token: string, body: Record<string, unknown>) =>
    kit.call('POST', '[audience]/subscriptions', { audience: 'backoffice' }, { token, body })
  const retail = { holderId: HOLDER, shareClassId: VCE3_A, amount: 2_500_000 }
  const institutional = {
    clientGroupId: seedId('organisation', 'lp2-group'),
    fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
    amount: 1_000_000_000,
  }

  it('opens a retail draft for the middle office, and no institutional subscription', async () => {
    const opened = await open(middle, retail)
    expect([opened.status, opened.body.status]).toEqual([201, 'draft'])
    expect((await open(middle, institutional)).status).toBe(403)
  })

  it('starts an institutional subscription for sales, and no retail draft', async () => {
    expect((await open(sales, retail)).status).toBe(403)
    const started = await open(sales, institutional)
    expect([started.status, started.body.status]).toEqual([201, 'initiated'])
  })
})

describe('a direct debit above the threshold, through the routes', () => {
  const at = (id: string) => ({ audience: 'backoffice', id })
  const ask = (token: string, id: string, body: Record<string, unknown>) =>
    kit.call('POST', '[audience]/subscriptions/[id]/debit-exception', at(id), { token, body })
  const decide = (token: string, id: string, body: Record<string, unknown>) =>
    kit.call('POST', '[audience]/subscriptions/[id]/debit-exception/decision', at(id), {
      token,
      body,
    })

  it('is asked by the middle office with the alert, and decided by compliance', async () => {
    const draft = await kit.call(
      'POST',
      '[audience]/subscriptions',
      { audience: 'backoffice' },
      { token: middle, body: { holderId: HOLDER, shareClassId: VCE3_A, amount: 6_000_000 } },
    )
    const id = draft.body.id as string
    expect((await ask(compliance, id, { reason: 'Accord' })).status).toBe(403)
    const asked = await ask(middle, id, { reason: 'Accord du client par téléphone' })
    expect([asked.status, asked.body.total, asked.body.threshold, asked.body.gap]).toEqual([
      201, 6_000_000, 5_000_000, 1_000_000,
    ])
    expect((await decide(middle, id, { decision: 'approve' })).status).toBe(403)
    expect((await decide(compliance, id, { decision: 'maybe' })).body.fields).toEqual({
      decision: 'approve|refuse',
    })
    // A refusal through the route is a refusal, with its reason.
    const other = await kit.call(
      'POST',
      '[audience]/subscriptions',
      { audience: 'backoffice' },
      { token: middle, body: { holderId: HOLDER, shareClassId: VCE3_A, amount: 6_000_000 } },
    )
    const otherId = other.body.id as string
    expect((await ask(middle, otherId, { reason: 'Accord du client' })).status).toBe(201)
    const refused = await decide(compliance, otherId, { decision: 'refuse', reason: 'Risque' })
    expect([refused.status, refused.body.status, refused.body.decisionReason]).toEqual([
      200,
      'refused',
      'Risque',
    ])
    const approved = await decide(compliance, id, { decision: 'approve' })
    expect([approved.status, approved.body.status]).toEqual([200, 'approved'])
    // An answer shows the exception as the read does: never who asked or decided.
    expect('askedBy' in approved.body || 'decidedBy' in approved.body).toBe(false)
    const read = await kit.call('GET', '[audience]/subscriptions/[id]', at(id), { token: middle })
    expect((read.body as { paymentMethod: Record<string, unknown> }).paymentMethod).toMatchObject({
      directDebitOffered: true,
      exception: { status: 'approved', total: 6_000_000 },
    })
  })

  it('is never asked on an institutional subscription', async () => {
    const started = await kit.call(
      'POST',
      '[audience]/subscriptions',
      { audience: 'backoffice' },
      {
        token: sales,
        body: {
          clientGroupId: seedId('organisation', 'lp2-group'),
          fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
          amount: 1_000_000_000,
        },
      },
    )
    const refused = await ask(middle, started.body.id as string, { reason: 'Accord' })
    expect([refused.status, refused.body.fields]).toEqual([400, { paymentMethod: 'transfer_only' }])
  })
})

describe('a direct debit, through the routes', () => {
  const simulate = (id: string, scenario: string) =>
    kit.call(
      'POST',
      '[audience]/subscriptions/[id]/payment/simulate',
      { audience: 'backoffice', id },
      { token: middle, body: { scenario } },
    )
  const method = (audience: string, token: string, id: string, body: Record<string, unknown>) =>
    kit.call(
      'POST',
      '[audience]/subscriptions/[id]/payment-method',
      { audience, id },
      { token, body },
    )

  it('is collected, read inside its delay, and sent back by the bank: the order reads as a transfer', async () => {
    const order = await approvedOrder('direct_debit')
    const at = { audience: 'backoffice', id: order.id }
    const collected = await simulate(order.id, 'debit_collected')
    expect([collected.status, collected.body.status, typeof collected.body.clearsOn]).toEqual([
      201,
      'received',
      'string',
    ])
    const read = await kit.call('GET', '[audience]/subscriptions/[id]', at, { token: middle })
    const view = read.body as unknown as {
      status: string
      funds: Record<string, number>
      payment: Record<string, unknown>
      paymentMethod: Record<string, unknown>
    }
    expect([view.status, view.funds.clearing, view.funds.remainder]).toEqual([
      'approved',
      2_500_000,
      0,
    ])
    expect([view.payment.clearsOn, view.paymentMethod.method]).toEqual([
      collected.body.clearsOn,
      'direct_debit',
    ])
    // Collected: the holder no longer turns it to the transfer.
    const late = await method('investor', client, order.id, { method: 'transfer' })
    expect([late.status, late.body.fields]).toEqual([400, { paymentMethod: 'debit_collected' }])
    const rejected = await simulate(order.id, 'debit_rejected')
    expect([rejected.status, rejected.body.status, rejected.body.rejectedAs]).toEqual([
      201,
      'rejected',
      'debit_rejected',
    ])
    const after = await kit.call('GET', '[audience]/subscriptions/[id]', at, { token: middle })
    const then = after.body as unknown as typeof view
    expect([then.paymentMethod.method, then.payment.method, then.payment.status]).toEqual([
      'transfer',
      'transfer',
      'expected',
    ])
    // The investor reads which rejection it was in the lines of the order (INV-57).
    const listed = await kit.call(
      'GET',
      '[audience]/subscriptions/[id]/payments',
      { audience: 'investor', id: order.id },
      { token: client },
    )
    expect(
      (listed.body as unknown as Record<string, unknown>[]).map((p) => [
        p.method,
        p.status,
        p.rejectedAs,
        typeof p.plannedOn,
      ]),
    ).toEqual([
      ['transfer', 'expected', null, 'object'],
      ['direct_debit', 'rejected', 'debit_rejected', 'string'],
    ])
  })

  it('is left for the transfer by its holder, or by the middle office, and by nobody else', async () => {
    const order = await approvedOrder('direct_debit')
    // The route knows the two methods, and a mandate is signed by a code or by Face ID.
    const cheque = await method('investor', client, order.id, { method: 'cheque' })
    expect([cheque.status, cheque.body.fields]).toEqual([400, { method: 'transfer|direct_debit' }])
    for (const body of [
      { method: 'direct_debit' },
      { method: 'direct_debit', signedWith: 'pen' },
    ]) {
      const unsigned = await method('investor', client, order.id, body)
      expect([unsigned.status, unsigned.body.fields]).toEqual([
        400,
        { signedWith: 'email_code|face_id' },
      ])
    }
    const switched = { method: 'transfer', reason: 'Demande du client' }
    for (const token of [sales, compliance]) {
      expect((await method('backoffice', token, order.id, switched)).status).toBe(403)
    }
    const turned = await method('investor', client, order.id, { method: 'transfer' })
    expect([turned.status, (turned.body.answers as Record<string, unknown>).paymentMethod]).toEqual(
      [200, 'transfer'],
    )
    // The answer is the order as its reader reads it: nothing the investor's read hides.
    expect(['salesforceId', 'rejectionReasonInternal'].filter((key) => key in turned.body)).toEqual(
      [],
    )
    const other = await approvedOrder('direct_debit')
    // « Passer au virement » asks the middle office for its reason.
    const bare = await method('backoffice', middle, other.id, { method: 'transfer' })
    expect([bare.status, bare.body.fields]).toEqual([400, { reason: 'required' }])
    const byMiddle = await method('backoffice', middle, other.id, switched)
    expect([
      byMiddle.status,
      (byMiddle.body.answers as Record<string, unknown>).paymentMethod,
      'rejectionReasonInternal' in byMiddle.body,
    ]).toEqual([200, 'transfer', true])
  })

  it('takes the paper mandate uploaded with a paper form, and refuses one that is no document of the holder', async () => {
    const paper = (id: string, mandateDocumentId: string) =>
      kit.call(
        'POST',
        '[audience]/subscriptions/[id]/actions/[action]',
        { audience: 'backoffice', id, action: 'record_offline_signature' },
        {
          token: middle,
          body: {
            documentId: id === 'none' ? '' : formOf.get(id),
            reason: 'Bulletin reçu par courrier',
            mandateDocumentId,
          },
        },
      )
    const formOf = new Map<string, string>()
    const order = await attestedOrder('direct_debit')
    formOf.set(order.id, await document('subscription_form'))
    const unknown = await paper(order.id, '00000000-0000-4000-8000-000000000000')
    expect([unknown.status, unknown.body.fields]).toEqual([400, { mandateDocumentId: 'unknown' }])
    const signed = await paper(order.id, await document('direct_debit_mandate'))
    const [mandate] = await kit.db
      .select({ reference: t.mandate.reference })
      .from(t.mandate)
      .where(eq(t.mandate.subscriptionId, order.id))
    expect([
      signed.status,
      (signed.body.answers as Record<string, unknown>).paymentMethod,
      mandate?.reference.startsWith('DEMO-MANDAT-'),
    ]).toEqual([200, 'direct_debit', true])
  })

  it('takes the day the holder signed a paper form (D3 BO-21-papier)', async () => {
    const order = await attestedOrder('transfer')
    const form = await document('subscription_form')
    const record = (signedOn: string) =>
      kit.call(
        'POST',
        '[audience]/subscriptions/[id]/actions/[action]',
        { audience: 'backoffice', id: order.id, action: 'record_offline_signature' },
        {
          token: middle,
          body: { documentId: form, reason: 'Bulletin reçu par courrier', signedOn },
        },
      )
    const future = await record('2999-01-01')
    expect([future.status, future.body.fields]).toEqual([400, { signedOn: 'future' }])
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
    expect((await record(today)).status).toBe(200)
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, order.id),
          eq(t.timelineEvent.action, 'subscription.signed_offline'),
        ),
      )
    expect((line?.after as { signedOn?: unknown } | undefined)?.signedOn).toEqual({
      day: today,
      as: 'entered',
    })
  })

  it('comes back by its holder, who signs a mandate, and never by the staff or the adviser', async () => {
    const order = await approvedOrder('transfer')
    const body = { method: 'direct_debit', signedWith: 'email_code' }
    for (const token of [middle, sales, compliance]) {
      expect((await method('backoffice', token, order.id, body)).status).toBe(403)
    }
    expect((await method('partner', adviser, order.id, body)).status).toBe(403)
    // The mandate is signed with its own code (INV-57).
    const noCode = await method('investor', client, order.id, body)
    expect([noCode.status, noCode.body.fields]).toEqual([400, { code: 'invalid' }])
    const code = await kit.signatureCode(client, order.id, 'mandate')
    const turned = await method('investor', client, order.id, { ...body, code })
    expect([turned.status, (turned.body.answers as Record<string, unknown>).paymentMethod]).toEqual(
      [200, 'direct_debit'],
    )
    expect(['salesforceId', 'rejectionReasonInternal'].filter((key) => key in turned.body)).toEqual(
      [],
    )
    // The read names the mandate in force: its account by its last four characters, never whole.
    const read = await kit.call(
      'GET',
      '[audience]/subscriptions/[id]',
      { audience: 'investor', id: order.id },
      { token: client },
    )
    const shown = (read.body as unknown as { paymentMethod: Record<string, unknown> }).paymentMethod
    const mandate = shown.mandate as Record<string, unknown>
    expect([shown.method, shown.mandateToSign, Object.keys(mandate).sort()]).toEqual([
      'direct_debit',
      false,
      ['accountHolder', 'creditorId', 'ibanLast4', 'reference', 'signedAt'],
    ])
    expect(String(mandate.ibanLast4).length).toBe(4)
    // Once only, and the code used is used up.
    const reused = await method('investor', client, order.id, { ...body, code })
    expect([reused.status, reused.body.fields]).toEqual([400, { code: 'invalid' }])
    const again = await method('investor', client, order.id, {
      ...body,
      code: await kit.signatureCode(client, order.id, 'mandate'),
    })
    expect([again.status, again.body.fields]).toEqual([
      400,
      { paymentMethod: 'already_direct_debit' },
    ])
  })
})

describe('BO-94 « Rétablir ce point » without the bucket', () => {
  it('answers 503 and restores nothing: the checkpoint signs, and the signed form is filed', async () => {
    const admin = await kit.signIn('bo-admin', 'backoffice')
    const announced = await kit.call(
      'POST',
      '[audience]/demo/resets',
      { audience: 'backoffice' },
      { token: admin, body: { gesture: 'retail_to_check' } },
    )
    expect(announced.status).toBe(201)
    const { id, token } = announced.body as unknown as { id: string; token: string }
    // Its ten seconds are not waited for: its time is moved to now.
    await kit.db.update(t.demoReset).set({ runAt: new Date() }).where(eq(t.demoReset.id, id))
    const run = await kit.call(
      'POST',
      '[audience]/demo/resets/[id]',
      { audience: 'backoffice', id },
      { token: admin, body: { action: 'run', token } },
    )
    expect([run.status, run.body]).toEqual([503, { error: 'storage_unavailable' }])
    const [row] = await kit.db.select().from(t.demoReset).where(eq(t.demoReset.id, id))
    expect(row?.failedAt instanceof Date).toBe(true)
  })
})
