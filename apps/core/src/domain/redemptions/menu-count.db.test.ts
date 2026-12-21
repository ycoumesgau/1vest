import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { menuCounts } from '../reads/counts'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, TEST_SECRET, user, value } from '../test-kit'
import {
  cancelRedemption,
  confirmRedemption,
  prepareRedemption,
  requestRedemptionCode,
  sendRedemptionDraft,
} from './service'

/**
 * The investor's menu (D1 v250 `RachatConfirmer`, v251): a request her adviser sent her counts
 * under « Portefeuille » until she confirms or cancels it; never a draft, never another client's,
 * and only for the sessions that may confirm it (a signatory, of the holder or of its group).
 */
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const KIND = 'redemption.awaiting_confirmation'
// LP_1's family holding, its team administrator and its accountant, a viewer of the holding.
const MONTCLAR_SC = seedId('holder', 'montclar-sc')
const MONTCLAR_GROUP = seedId('organisation', 'montclar-group')
const TEAM_ADMIN = user('montclar-hugues')
const ACCOUNTANT = user('montclar-nadege')
const at = (minute: number) => new Date(`2026-12-14T10:${String(minute).padStart(2, '0')}:00Z`)

describe('a redemption request in the investor’s menu', () => {
  it('counts a sent request under « Portefeuille » until she confirms or cancels it', async () => {
    const adviser = (m: number) => kit.as(PEOPLE.adviser, 'partner', at(m))
    const client = (m: number) => kit.as(PEOPLE.client, 'investor', at(m))
    const units = { shareClassId: VCE3_A, kind: 'units' as const, unitsScaled: 1_000 }
    const portfolio = async (who = PEOPLE.client) => {
      const counts = value(await menuCounts(kit.db, await kit.rights(who, 'investor')))
      const s = counts.sections.portfolio
      return { kind: s?.kinds[KIND] ?? 0, todo: s?.todo ?? 0 }
    }
    // Hugues Montclar also signs for the holding (D1 (suite) v57, lot 7): a signatory confirms, so
    // his grant is set aside here, where he is the administrator who reads without confirming.
    const signs = and(
      eq(t.accessGrant.userId, TEAM_ADMIN),
      eq(t.accessGrant.holderId, MONTCLAR_SC),
      eq(t.accessGrant.role, 'signatory'),
    )
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date('2026-01-01T00:00:00Z') })
      .where(signs)
    const before = await portfolio()
    const viewer = await portfolio(ACCOUNTANT)
    const admin = await portfolio(TEAM_ADMIN)

    // A draft is the firm's own: nothing for her yet.
    const first = value(await prepareRedemption(kit.db, await adviser(1), CLIENT_HOLDER, units))
    expect(await portfolio()).toEqual(before)

    value(await sendRedemptionDraft(kit.db, await adviser(2), first.id))
    expect(await portfolio()).toEqual({ kind: before.kind + 1, todo: before.todo + 1 })

    // Another client's request (LP_1's family holding) waiting: not counted in her menu, nor in
    // the menus of those who read the holding but cannot confirm (a viewer, a team administrator).
    const elsewhere = value(await prepareRedemption(kit.db, await adviser(3), CLIENT_HOLDER, units))
    value(await sendRedemptionDraft(kit.db, await adviser(4), elsewhere.id))
    await kit.db
      .update(t.redemptionRequest)
      .set({ holderId: MONTCLAR_SC })
      .where(eq(t.redemptionRequest.id, elsewhere.id))
    expect(await portfolio(ACCOUNTANT)).toEqual(viewer)
    expect(await portfolio(TEAM_ADMIN)).toEqual(admin)
    // A preparer of the holding (an outside adviser's grant) prepares orders, never confirms.
    await kit.db.insert(t.accessGrant).values({
      userId: TEAM_ADMIN,
      scope: 'holder',
      holderId: MONTCLAR_SC,
      role: 'preparer',
      startsAt: new Date('2025-01-01T00:00:00Z'),
    })
    expect(await portfolio(TEAM_ADMIN)).toEqual(admin)
    // A signatory on the group (the institutional mode): counted, under « Portefeuille ».
    await kit.db.insert(t.accessGrant).values({
      userId: ACCOUNTANT,
      scope: 'client_group',
      clientGroupId: MONTCLAR_GROUP,
      role: 'signatory',
      startsAt: new Date('2025-01-01T00:00:00Z'),
    })
    expect(await portfolio(ACCOUNTANT)).toEqual({ kind: viewer.kind + 1, todo: viewer.todo + 1 })
    const second = value(await prepareRedemption(kit.db, await adviser(5), CLIENT_HOLDER, units))
    value(await sendRedemptionDraft(kit.db, await adviser(6), second.id))
    expect(await portfolio()).toEqual({ kind: before.kind + 2, todo: before.todo + 2 })

    // Confirmed with her code, then the other cancelled: the count drops with each.
    const me = await client(7)
    const { code } = value(
      await requestRedemptionCode(
        kit.db,
        me,
        CLIENT_HOLDER,
        { requestId: first.id } as never,
        TEST_SECRET,
      ),
    )
    value(await confirmRedemption(kit.db, me, first.id, { code }, TEST_SECRET))
    expect(await portfolio()).toEqual({ kind: before.kind + 1, todo: before.todo + 1 })
    value(await cancelRedemption(kit.db, await client(8), second.id))
    expect(await portfolio()).toEqual(before)

    // The firm's menu does not take her action.
    const firm = value(await menuCounts(kit.db, await kit.rights(PEOPLE.adviser, 'partner')))
    const kinds = Object.values(firm.sections).flatMap((s) => Object.keys(s.kinds))
    expect(kinds.includes(KIND)).toBe(false)

    // His signatory's grant back, the holding's request still waiting is his to confirm.
    await kit.db.update(t.accessGrant).set({ revokedAt: null }).where(signs)
    expect(await portfolio(TEAM_ADMIN)).toEqual({ kind: admin.kind + 1, todo: admin.todo + 1 })
  })
})
