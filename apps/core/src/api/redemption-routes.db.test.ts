import { and, desc, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { unseal } from '../domain/auth/secrets'
import * as t from '../domain/db/schema'
import { memoryStorage } from '../domain/documents/storage'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { authConfig } from './context'
import { useStorage } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * Through the routes: PAR-21's draft, sent, read by both sides and withdrawn; INV-26's read and
 * terms; BO-83's list, run, cap and centralisation (#439, step 2). Each route answers its
 * audience, and the services decide the rest (their own tests).
 */
let kit: RouteKit
let client: string
let adviser: string
let lormel: string
let middle: string

const HOLDER = seedId('holder', 'client-1')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const SEEDED = seedId('redemption_request', 'client-1:onevest-capital-europe-3')

beforeAll(async () => {
  kit = await openRoutes()
  // Executing a run files each notice in the store (#841).
  useStorage(memoryStorage())
  client = await kit.signIn('client1', 'investor')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  lormel = await kit.signIn('cgp-lormel', 'partner')
  middle = await kit.signIn('bo-middle', 'backoffice')
}, 180_000)
afterAll(async () => {
  useStorage(undefined)
  await kit?.close()
})

describe('PAR-21 and INV-26 through the routes', () => {
  it('drafts, saves and sends; she reads it once sent, and cancels it', async () => {
    const terms = await kit.call(
      'GET',
      '[audience]/holders/[id]/redemption-terms',
      { audience: 'partner', id: HOLDER },
      { token: adviser, query: { shareClassId: VCE3_A } },
    )
    expect(terms.status).toBe(200)
    expect(terms.body).toMatchObject({ origin: 'firm', heldScaled: 331_000 })
    const drafted = await kit.call(
      'POST',
      '[audience]/holders/[id]/redemption-requests',
      { audience: 'partner', id: HOLDER },
      { token: adviser, body: { shareClassId: VCE3_A, kind: 'amount', amount: 800_000 } },
    )
    expect([drafted.status, drafted.body.status]).toEqual([201, 'draft'])
    const id = drafted.body.id as string
    const saved = await kit.call(
      'PATCH',
      '[audience]/redemption-requests/[id]',
      { audience: 'partner', id },
      { token: adviser, body: { shareClassId: VCE3_A, kind: 'units', unitsScaled: 10_000 } },
    )
    expect([saved.status, saved.body.unitsScaled]).toEqual([200, 10_000])
    // A draft is the firm's: she does not read it; another firm neither.
    const hidden = await kit.call(
      'GET',
      '[audience]/redemption-requests/[id]',
      { audience: 'investor', id },
      { token: client },
    )
    expect(hidden.status).toBe(404)
    const other = await kit.call(
      'GET',
      '[audience]/redemption-requests/[id]',
      { audience: 'partner', id },
      { token: lormel },
    )
    expect(other.status).toBe(404)
    const sent = await kit.call(
      'POST',
      '[audience]/redemption-requests/[id]/send',
      { audience: 'partner', id },
      { token: adviser },
    )
    expect([sent.status, sent.body.status]).toEqual([200, 'awaiting_confirmation'])
    const hers = await kit.call(
      'GET',
      '[audience]/redemption-requests/[id]',
      { audience: 'investor', id },
      { token: client },
    )
    expect(hers.status).toBe(200)
    expect(hers.body).toMatchObject({
      status: 'awaiting_confirmation',
      preparedBy: { name: 'Julien Abadie' },
      cancellable: true,
    })
    // Sent, it is hers to cancel, no longer the firm's to withdraw.
    const kept = await kit.call(
      'POST',
      '[audience]/redemption-requests/[id]/cancel',
      { audience: 'partner', id },
      { token: adviser },
    )
    expect(kept.status).toBe(409)
    const withdrawn = await kit.call(
      'POST',
      '[audience]/redemption-requests/[id]/cancel',
      { audience: 'investor', id },
      { token: client },
    )
    expect([withdrawn.status, withdrawn.body.status]).toEqual([200, 'cancelled'])
  })

  it('asks her own request and confirms the prepared one with the code sent for each (#563)', async () => {
    // The request her adviser prepared, confirmed with the code sent for it.
    const drafted = await kit.call(
      'POST',
      '[audience]/holders/[id]/redemption-requests',
      { audience: 'partner', id: HOLDER },
      { token: adviser, body: { shareClassId: VCE3_A, kind: 'units', unitsScaled: 2_000 } },
    )
    const id = drafted.body.id as string
    await kit.call(
      'POST',
      '[audience]/redemption-requests/[id]/send',
      { audience: 'partner', id },
      { token: adviser },
    )
    const forIt = await kit.call(
      'POST',
      '[audience]/holders/[id]/redemption-code',
      { audience: 'investor', id: HOLDER },
      { token: client, body: { requestId: id } },
    )
    expect(forIt.status).toBe(201)
    const confirmed = await kit.call(
      'POST',
      '[audience]/redemption-requests/[id]/confirm',
      { audience: 'investor', id },
      { token: client, body: { code: await lastCode() } },
    )
    expect([confirmed.status, confirmed.body.status]).toEqual([200, 'requested'])
    await kit.call(
      'POST',
      '[audience]/redemption-requests/[id]/cancel',
      { audience: 'investor', id },
      { token: client },
    )
    // Her own request takes her direct units (#262): her VCE 3 orders, made direct for this.
    const ops = await kit.db
      .select({ id: t.operation.subscriptionId })
      .from(t.operation)
      .where(and(eq(t.operation.holderId, HOLDER), eq(t.operation.shareClassId, VCE3_A)))
    const ids = ops.map((o) => o.id).filter((i): i is string => i !== null)
    await kit.db
      .update(t.subscription)
      .set({ channel: 'direct' })
      .where(inArray(t.subscription.id, ids))
    try {
      // Her own request: the code is sealed for what she asks, and answers where it went only.
      const ask = { shareClassId: VCE3_A, kind: 'units', unitsScaled: 1_000 }
      const sent = await kit.call(
        'POST',
        '[audience]/holders/[id]/redemption-code',
        { audience: 'investor', id: HOLDER },
        { token: client, body: ask },
      )
      expect(sent.status).toBe(201)
      expect(Object.keys(sent.body).sort()).toEqual(['expiresAt', 'to'])
      const wrong = await kit.call(
        'POST',
        '[audience]/holders/[id]/redemption-requests',
        { audience: 'investor', id: HOLDER },
        { token: client, body: { ...ask, code: '000000' } },
      )
      expect([wrong.status, wrong.body.fields]).toEqual([400, { code: 'invalid' }])
      // Not the adviser's to ask: she confirms by her code alone.
      const notHis = await kit.call(
        'POST',
        '[audience]/holders/[id]/redemption-code',
        { audience: 'partner', id: HOLDER },
        { token: adviser, body: ask },
      )
      expect(notHis.status).toBe(403)
      const code = await kit.call(
        'POST',
        '[audience]/holders/[id]/redemption-code',
        { audience: 'investor', id: HOLDER },
        { token: client, body: ask },
      )
      expect(code.status).toBe(201)
      const asked = await kit.call(
        'POST',
        '[audience]/holders/[id]/redemption-requests',
        { audience: 'investor', id: HOLDER },
        { token: client, body: { ...ask, code: await lastCode() } },
      )
      expect([asked.status, asked.body.status, asked.body.unitsScaled]).toEqual([
        201,
        'requested',
        1_000,
      ])
      await kit.call(
        'POST',
        '[audience]/redemption-requests/[id]/cancel',
        { audience: 'investor', id: asked.body.id as string },
        { token: client },
      )
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ channel: 'advised' })
        .where(inArray(t.subscription.id, ids))
    }
  })
})

/** The last code the outbox holds, read as the sender would. */
async function lastCode() {
  const [row] = await kit.db
    .select()
    .from(t.outboxMessage)
    .where(eq(t.outboxMessage.template, 'signature-code'))
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  return unseal(authConfig().secret, row?.params.sealed as string).code
}

describe('PAR-21’s draft taken up, then withdrawn, through the routes (D2 v166 8, 8 bis)', () => {
  it('counts its own draft’s units only, and a withdrawn draft leaves every list', async () => {
    const terms = (token: string, request?: string) =>
      kit.call(
        'GET',
        '[audience]/holders/[id]/redemption-terms',
        { audience: 'partner', id: HOLDER },
        { token, query: { shareClassId: VCE3_A, ...(request ? { request } : {}) } },
      )
    const before = (await terms(adviser)).body.availableScaled as number
    const doneCount = async () =>
      (
        (
          await kit.call(
            'GET',
            '[audience]/funds/[id]/redemptions',
            { audience: 'backoffice', id: VCE3 },
            { token: middle },
          )
        ).body.counts as { done: number }
      ).done
    const doneBefore = await doneCount()
    const drafted = await kit.call(
      'POST',
      '[audience]/holders/[id]/redemption-requests',
      { audience: 'partner', id: HOLDER },
      { token: adviser, body: { shareClassId: VCE3_A, kind: 'units', unitsScaled: 10_000 } },
    )
    const id = drafted.body.id as string
    const held = await terms(adviser)
    expect(held.body.availableScaled).toBe(before - 10_000)
    expect((held.body.inRequests as { id: string }[]).some((r) => r.id === id)).toBe(true)
    // `&request=` takes up the firm's draft as its own, and no other request.
    const takenUp = await terms(adviser, id)
    expect(takenUp.body.availableScaled).toBe(before)
    expect((takenUp.body.inRequests as { id: string }[]).some((r) => r.id === id)).toBe(false)
    expect((await terms(adviser, SEEDED)).body.availableScaled).toBe(before - 10_000)
    expect((await terms(adviser, 'x')).status).toBe(404)
    // Another firm's requests (one she left), its draft too, hold their units, unnamed to this
    // firm; it never takes up that firm's draft as its own.
    const strangers = await kit.db
      .insert(t.redemptionRequest)
      .values([
        {
          holderId: HOLDER,
          shareClassId: VCE3_A,
          kind: 'units',
          unitsScaled: 3_000,
          status: 'awaiting_confirmation',
          reference: 'RACH-2026-93000',
          adviserFirmId: seedId('organisation', 'firm-lormel'),
          requestedBy: seedId('user', 'client-1'),
          requestedAt: new Date('2026-11-25T10:00:00Z'),
        },
        {
          holderId: HOLDER,
          shareClassId: VCE3_A,
          kind: 'units',
          unitsScaled: 2_000,
          status: 'draft',
          adviserFirmId: seedId('organisation', 'firm-lormel'),
          requestedBy: seedId('user', 'client-1'),
          requestedAt: new Date('2026-11-25T10:00:00Z'),
        },
      ])
      .returning({ id: t.redemptionRequest.id })
    const ids = strangers.map((r) => r.id)
    try {
      const withStranger = await terms(adviser, id)
      expect(withStranger.body.availableScaled).toBe(before - 5_000)
      expect(
        (withStranger.body.inRequests as { id: string }[]).some((r) => ids.includes(r.id)),
      ).toBe(false)
      expect((await terms(adviser, ids[1])).body.availableScaled).toBe(before - 15_000)
    } finally {
      await kit.db.delete(t.redemptionRequest).where(inArray(t.redemptionRequest.id, ids))
    }
    // Withdrawn, it is gone from her record, the firm's synthèse and BO-83's list.
    const withdrawn = await kit.call(
      'POST',
      '[audience]/redemption-requests/[id]/cancel',
      { audience: 'partner', id },
      { token: adviser },
    )
    expect([withdrawn.status, withdrawn.body.status]).toEqual([200, 'cancelled'])
    expect((await terms(adviser)).body.availableScaled).toBe(before)
    for (const [audience, token] of [
      ['partner', adviser],
      ['investor', client],
    ] as const) {
      const list = await kit.call(
        'GET',
        '[audience]/holders/[id]/redemption-requests',
        { audience, id: HOLDER },
        { token },
      )
      expect(list.status).toBe(200)
      expect((list.body.items as { id: string }[]).some((r) => r.id === id)).toBe(false)
    }
    // And no read answers it, hers or the firm's own.
    for (const [audience, token] of [
      ['partner', adviser],
      ['investor', client],
    ] as const) {
      const read = await kit.call(
        'GET',
        '[audience]/redemption-requests/[id]',
        { audience, id },
        { token },
      )
      expect(read.status).toBe(404)
    }
    const done = await kit.call(
      'GET',
      '[audience]/funds/[id]/redemptions',
      { audience: 'backoffice', id: VCE3 },
      { token: middle, query: { filter: 'done' } },
    )
    expect((done.body.items as { id: string }[]).some((r) => r.id === id)).toBe(false)
    expect(await doneCount()).toBe(doneBefore)
  })
})

describe('BO-83’s pages through the route (D3 v161 17)', () => {
  it('reads `?page=`, the last one past the end, the first for anything else', async () => {
    const old = await kit.db
      .insert(t.redemptionRequest)
      .values(
        Array.from({ length: 51 }, (_, i) => ({
          holderId: HOLDER,
          shareClassId: VCE3_A,
          kind: 'units' as const,
          unitsScaled: 1_000,
          status: 'cancelled' as const,
          reference: `RACH-2019-${String(i).padStart(5, '0')}`,
          requestedBy: seedId('user', 'client-1'),
          requestedAt: new Date(Date.UTC(2019, 0, 1, 0, i)),
          confirmedAt: new Date(Date.UTC(2019, 0, 1, 0, i)),
          cancelledAt: new Date(Date.UTC(2019, 0, 2)),
          cancelledBy: seedId('user', 'client-1'),
          cutOffDate: '2019-01-31',
        })),
      )
      .returning({ id: t.redemptionRequest.id })
    const at = (page: string) =>
      kit.call(
        'GET',
        '[audience]/funds/[id]/redemptions',
        { audience: 'backoffice', id: VCE3 },
        { token: middle, query: { filter: 'done', page } },
      )
    try {
      const second = await at('2')
      expect(second.status).toBe(200)
      expect((second.body.page as { current: number }).current).toBe(2)
      expect((await at('abc')).body.page).toMatchObject({ current: 1 })
      expect((await at('1.5')).body.page).toMatchObject({ current: 1 })
      expect((await at('99')).body.page).toMatchObject({
        current: (second.body.page as { pages: number }).pages,
      })
    } finally {
      await kit.db.delete(t.redemptionRequest).where(
        inArray(
          t.redemptionRequest.id,
          old.map((o) => o.id),
        ),
      )
    }
  })
})

describe('BO-83 through the routes', () => {
  it('lists the fund’s requests, previews the run, refuses a cap with no net assets', async () => {
    const list = await kit.call(
      'GET',
      '[audience]/funds/[id]/redemptions',
      { audience: 'backoffice', id: VCE3 },
      { token: middle, query: { filter: 'to_centralise' } },
    )
    expect(list.status).toBe(200)
    const items = list.body.items as { id: string }[]
    expect(items.some((i) => i.id === SEEDED)).toBe(true)
    const next = (list.body.next as { centralisationDate: string }).centralisationDate
    const run = await kit.call(
      'GET',
      '[audience]/redemption-runs',
      { audience: 'backoffice' },
      { token: middle, query: { fundId: VCE3, centralisationDate: next } },
    )
    expect([run.status, run.body.centralisationDate]).toEqual([200, next])
    const cap = await kit.call(
      'PUT',
      '[audience]/redemption-runs/cap',
      { audience: 'backoffice' },
      { token: middle, body: { fundId: VCE3, centralisationDate: next, reason: 'Motif' } },
    )
    expect([cap.status, cap.body.fields]).toEqual([400, { cap: 'unavailable' }])
    const early = await kit.call(
      'POST',
      '[audience]/redemption-runs/centralise',
      { audience: 'backoffice' },
      { token: middle, body: { fundId: VCE3, centralisationDate: next } },
    )
    expect([early.status, early.body.fields]).toEqual([400, { centralisationDate: 'not_yet' }])
    const none = await kit.call(
      'POST',
      '[audience]/redemption-runs/[id]/execute',
      { audience: 'backoffice', id: SEEDED },
      { token: middle, body: {} },
    )
    expect(none.status).toBe(404)
    // Without the document store, nothing is executed: each request's notice needs it (#841).
    useStorage(undefined)
    try {
      const unstored = await kit.call(
        'POST',
        '[audience]/redemption-runs/[id]/execute',
        { audience: 'backoffice', id: SEEDED },
        { token: middle, body: {} },
      )
      expect([unstored.status, unstored.body.error]).toEqual([503, 'storage_unavailable'])
    } finally {
      useStorage(memoryStorage())
    }
  })

  it('is the back office’s alone', async () => {
    const list = await kit.call(
      'GET',
      '[audience]/funds/[id]/redemptions',
      { audience: 'partner', id: VCE3 },
      { token: adviser },
    )
    expect(list.status).toBe(404)
  })
})
