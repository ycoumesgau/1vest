import { ne, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, user, value } from '../test-kit'
import { listRedemptionRequests } from './redemptions'

/** INV-23 « Demandes de rachat »: a holder's redemption requests, to her and to staff only. */
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('the redemption requests of a holder', () => {
  it('reads the seed’s request of D1 to the client, to staff and to the firm that prepared it, to no stranger', async () => {
    // Another holder's request, which hers never lists.
    const [other] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(ne(t.holder.id, CLIENT_HOLDER))
      .limit(1)
    const [cls] = await kit.db.select({ id: t.shareClass.id }).from(t.shareClass).limit(1)
    await kit.db.insert(t.redemptionRequest).values({
      holderId: other?.id as string,
      shareClassId: cls?.id as string,
      kind: 'amount',
      amount: 100_000,
      status: 'awaiting_confirmation',
      requestedBy: PEOPLE.adviser,
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
      requestedAt: new Date(),
    })
    // Her adviser's draft, not sent to her yet: never in her list (redemption-run ADR).
    await kit.db.insert(t.redemptionRequest).values({
      holderId: CLIENT_HOLDER,
      shareClassId: cls?.id as string,
      kind: 'units',
      unitsScaled: 1_000,
      status: 'draft',
      requestedBy: PEOPLE.adviser,
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
      requestedAt: new Date(),
    })
    const own = value(
      await listRedemptionRequests(
        kit.db,
        await kit.rights(PEOPLE.client, 'investor'),
        CLIENT_HOLDER,
      ),
    )
    expect(own.items).toEqual([
      expect.objectContaining({
        kind: 'units',
        unitsScaled: 50_000,
        amount: null,
        status: 'requested',
        reference: 'RACH-2026-00007',
        requestedAt: new Date('2026-11-26T10:02:00.000Z'),
        confirmedAt: new Date('2026-11-27T17:42:00.000Z'),
        fund: expect.objectContaining({ shortName: 'VCE 3' }),
        shareClass: expect.objectContaining({ code: 'A', unitDecimals: 3 }),
      }),
    ])
    const staff = value(
      await listRedemptionRequests(
        kit.db,
        await kit.rights(PEOPLE.middle, 'backoffice'),
        CLIENT_HOLDER,
      ),
    )
    expect(staff.items.map((r) => r.id)).toEqual(own.items.map((r) => r.id))
    // Her firm reads those it prepared, its own draft included (PAR-21, #562), not one she asked
    // herself; another firm none.
    await kit.db.insert(t.redemptionRequest).values({
      holderId: CLIENT_HOLDER,
      shareClassId: cls?.id as string,
      kind: 'units',
      unitsScaled: 1_000,
      status: 'cancelled',
      reference: 'RACH-2026-92000',
      requestedBy: PEOPLE.client,
      requestedAt: new Date('2026-11-20T10:00:00Z'),
      cancelledAt: new Date('2026-11-20T11:00:00Z'),
      cancelledBy: PEOPLE.client,
    })
    const firm = value(
      await listRedemptionRequests(
        kit.db,
        await kit.rights(PEOPLE.adviser, 'partner'),
        CLIENT_HOLDER,
      ),
    )
    expect(firm.items.map((r) => [r.status, r.adviserFirmId])).toEqual([
      ['draft', seedId('organisation', 'firm-helianthe')],
      ['requested', seedId('organisation', 'firm-helianthe')],
    ])
    expect(
      await listRedemptionRequests(
        kit.db,
        await kit.rights(user('other-adviser'), 'partner'),
        CLIENT_HOLDER,
      ),
    ).toEqual({ ok: false, status: 404 })
    expect(
      await listRedemptionRequests(
        kit.db,
        await kit.rights(user('lp2-admin'), 'investor'),
        CLIENT_HOLDER,
      ),
    ).toEqual({ ok: false, status: 404 })
  })

  it('lists newest first, by cursor', async () => {
    const [cls] = await kit.db.select({ id: t.shareClass.id }).from(t.shareClass).limit(1)
    const at = (day: string) => new Date(`${day}T10:00:00Z`)
    await kit.db.insert(t.redemptionRequest).values(
      ['2026-11-28', '2026-11-29'].map((day) => ({
        holderId: CLIENT_HOLDER,
        shareClassId: cls?.id as string,
        kind: 'amount',
        amount: 100_000,
        status: 'cancelled' as const,
        // Asked by her, so with a reference (a firm's draft has none until sent).
        reference: `RACH-2026-9${day.slice(-2)}00`,
        requestedBy: PEOPLE.client,
        requestedAt: at(day),
        cancelledAt: at(day),
        cancelledBy: PEOPLE.client,
      })),
    )
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const first = value(await listRedemptionRequests(kit.db, rights, CLIENT_HOLDER, { limit: 2 }))
    expect(first.items.map((r) => r.requestedAt)).toEqual([at('2026-11-29'), at('2026-11-28')])
    expect(first.next === null).toBe(false)
    const second = value(
      await listRedemptionRequests(kit.db, rights, CLIENT_HOLDER, { cursor: first.next, limit: 2 }),
    )
    // The seed's of 26/11, then the one of 20/11 the test above withdrew.
    expect(second.items.map((r) => r.status)).toEqual(['requested', 'cancelled'])
    expect(second.next).toBe(null)
  })
})

describe('the checks of a redemption request', () => {
  // Each row breaks one check; Postgres refuses it (a NULL figure included, which a bare
  // comparison would let through).
  it.each([
    ['units with no figure', 'kind', "'units', NULL, NULL, 'requested', now(), NULL, NULL"],
    ['amount with no figure', 'kind', "'amount', NULL, NULL, 'requested', now(), NULL, NULL"],
    ['units at zero', 'kind', "'units', 0, NULL, 'requested', now(), NULL, NULL"],
    [
      'received but not confirmed',
      'confirmed',
      "'units', 1000, NULL, 'requested', NULL, NULL, NULL",
    ],
    [
      'confirmed while it waits for her',
      'confirmed',
      "'units', 1000, NULL, 'awaiting_confirmation', now(), NULL, NULL",
    ],
    ['cancelled with no time', 'cancelled', "'units', 1000, NULL, 'cancelled', NULL, NULL, NULL"],
    [
      'a cancellation on an open one',
      'cancelled',
      "'units', 1000, NULL, 'requested', now(), now(), NULL",
    ],
  ])('refuses %s (%s)', async (_, check, values) => {
    const [cls] = await kit.db.select({ id: t.shareClass.id }).from(t.shareClass).limit(1)
    const insert = kit.db.execute(
      sql.raw(`INSERT INTO app.redemption_request (holder_id, share_class_id, requested_by,
        requested_at, kind, units_scaled, amount, status, confirmed_at, cancelled_at, cancelled_by)
        VALUES ('${CLIENT_HOLDER}', '${cls?.id}', '${PEOPLE.client}', now(), ${values})`),
    )
    await expect(insert).rejects.toMatchObject({
      cause: { constraint: `redemption_request_${check}` },
    })
  })
})
