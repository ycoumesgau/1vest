import { readFileSync } from 'node:fs'
import { desc, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authorize } from '../access/authorize'
import * as t from '../db/schema'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { listStaffAccounts } from './accounts'
import { changeStaffRoles, REASON_MAX } from './roles'

/**
 * BO-90 « Modifier » (D3 v167 `BO-90-modifier`, #675): the administrator changes an account's
 * roles and its second approval, with a reason; never the last administrator's role, never
 * one's own administration; the change holds from the account's next request.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SARAH = PEOPLE.middle
const CAMILLE = PEOPLE.admin
const admin = () => kit.as(CAMILLE, 'backoffice')
const why = 'Reprend les souscriptions institutionnelles pendant une absence.'

const rowsOf = (userId: string) =>
  kit.db.select().from(t.staffRole).where(eq(t.staffRole.userId, userId))
const lines = () =>
  kit.db
    .select()
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.action, 'access.staff_roles_changed'))
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))

/** Back to the seed's rows for an account: its one role, no second approval. */
async function restore(userId: string, role: (typeof t.staffRoleName.enumValues)[number]) {
  await kit.db.delete(t.staffRole).where(eq(t.staffRole.userId, userId))
  await kit.db.insert(t.staffRole).values({ userId, role })
}

describe('changeStaffRoles', () => {
  it('refuses a body it cannot read, field by field', async () => {
    const w = await admin()
    for (const [body, fields] of [
      [{}, { roles: 'invalid', secondApproval: 'invalid', reason: 'required' }],
      [{ roles: [], secondApproval: false, reason: why }, { roles: 'required' }],
      [
        { roles: ['middle_office', 'owner'], secondApproval: false, reason: why },
        { roles: 'invalid' },
      ],
      [{ roles: 'sales', secondApproval: false, reason: why }, { roles: 'invalid' }],
      [
        { roles: ['sales'], secondApproval: true, reason: why },
        { secondApproval: 'middle_office_only' },
      ],
      [{ roles: ['sales'], secondApproval: 'yes', reason: why }, { secondApproval: 'invalid' }],
      [{ roles: ['sales'], secondApproval: false, reason: '   ' }, { reason: 'required' }],
      [
        { roles: ['sales'], secondApproval: false, reason: 'x'.repeat(REASON_MAX + 1) },
        { reason: 'too_long' },
      ],
    ] as const) {
      expect(refusal(await changeStaffRoles(kit.db, w, SARAH, body))).toEqual({
        ok: false,
        status: 400,
        error: 'invalid',
        fields,
      })
    }
    expect(await lines()).toEqual([])
    // At the cap exactly, the reason is taken, as the panel lets it be typed.
    const sales = seedId('user', 'staff-sales')
    const atCap = value(
      await changeStaffRoles(kit.db, w, sales, {
        roles: ['sales', 'compliance'],
        secondApproval: false,
        reason: 'x'.repeat(REASON_MAX),
      }),
    )
    expect([...atCap.roles].sort()).toEqual(['compliance', 'sales'])
    await restore(sales, 'sales')
  })

  it('is the administrator’s only', async () => {
    const body = { roles: ['admin'], secondApproval: false, reason: why }
    for (const [key, audience] of [
      ['staff-middle-office', 'backoffice'],
      ['staff-compliance', 'backoffice'],
      ['staff-sales', 'backoffice'],
      ['adviser', 'partner'],
      ['client-1', 'investor'],
    ] as const) {
      const w = await kit.as(seedId('user', key), audience)
      const out = refusal(await changeStaffRoles(kit.db, w, seedId('user', key), body))
      expect([key, out === 'ok' ? 200 : out.status]).toEqual([key, 404])
    }
    expect((await rowsOf(SARAH)).map((r) => r.role)).toEqual(['middle_office'])
  })

  it('answers 404 for an account that is not a staff account signing in now', async () => {
    const w = await admin()
    const body = { roles: ['sales'], secondApproval: false, reason: why }
    const theo = seedId('user', 'staff-middle-office-second')
    await kit.db.update(t.appUser).set({ disabledAt: new Date() }).where(eq(t.appUser.id, theo))
    const out = [
      refusal(await changeStaffRoles(kit.db, w, '00000000-0000-4000-8000-000000000000', body)),
      refusal(await changeStaffRoles(kit.db, w, PEOPLE.adviser, body)),
      refusal(await changeStaffRoles(kit.db, w, theo, body)),
    ]
    await kit.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, theo))
    expect(out.map((o) => (typeof o === 'string' ? 200 : o.status))).toEqual([404, 404, 404])
    expect(
      await kit.db.select().from(t.staffRole).where(eq(t.staffRole.userId, PEOPLE.adviser)),
    ).toEqual([])
  })

  it('gives and takes back roles, logs each change, and holds from the next request', async () => {
    const before = await kit.as(SARAH, 'backoffice')
    const w = await admin()
    const given = value(
      await changeStaffRoles(kit.db, w, SARAH, {
        roles: ['sales', 'middle_office'],
        secondApproval: false,
        reason: ` ${why} `,
      }),
    )
    expect(given).toMatchObject({
      id: SARAH,
      roles: ['middle_office', 'sales'],
      secondApproval: false,
      since: w.now.toISOString(),
      you: false,
    })
    const [line] = await lines()
    expect(line).toMatchObject({
      subjectType: 'user',
      subjectId: SARAH,
      actorUserId: CAMILLE,
      before: { roles: ['middle_office'], secondApproval: false },
      after: { roles: ['middle_office', 'sales'], secondApproval: false },
      reason: why,
      visibleToClient: 'no',
    })
    // Her next request, the same session: sales' rights, no sign-out (rule 6).
    const next = await kit.as(SARAH, 'backoffice')
    expect([before.rights.staffRoles, next.rights.staffRoles]).toEqual([
      ['middle_office'],
      ['middle_office', 'sales'],
    ])
    // Taken back: the row stays, revoked; given again: the same row, from the time it is given.
    value(
      await changeStaffRoles(kit.db, w, SARAH, {
        roles: ['middle_office'],
        secondApproval: false,
        reason: why,
      }),
    )
    const sales = () => rowsOf(SARAH).then((rows) => rows.filter((r) => r.role === 'sales'))
    const [revoked] = await sales()
    expect(revoked?.revokedAt).toBeInstanceOf(Date)
    expect((await kit.as(SARAH, 'backoffice')).rights.staffRoles).toEqual(['middle_office'])
    const later = await kit.as(CAMILLE, 'backoffice', new Date(Date.now() + 60_000))
    value(
      await changeStaffRoles(kit.db, later, SARAH, {
        roles: ['middle_office', 'sales'],
        secondApproval: false,
        reason: why,
      }),
    )
    const again = await sales()
    expect([again.length, again[0]?.id, again[0]?.revokedAt, again[0]?.createdAt]).toEqual([
      1,
      revoked?.id,
      null,
      later.now,
    ])
    expect((await lines()).filter((l) => l.subjectId === SARAH).length).toBe(3)
    await restore(SARAH, 'middle_office')
  })

  it('writes nothing when nothing changes', async () => {
    const logged = (await lines()).length
    const out = value(
      await changeStaffRoles(kit.db, await admin(), SARAH, {
        roles: ['middle_office'],
        secondApproval: false,
        reason: why,
      }),
    )
    expect(out.roles).toEqual(['middle_office'])
    expect((await lines()).length).toBe(logged)
  })

  it('holds the second approval on the middle office role, and logs it', async () => {
    const w = await admin()
    const out = value(
      await changeStaffRoles(kit.db, w, SARAH, {
        roles: ['middle_office'],
        secondApproval: true,
        reason: why,
      }),
    )
    expect(out.secondApproval).toBe(true)
    const given = (await lines()).filter(
      (l) => (l.after as { secondApproval?: boolean } | null)?.secondApproval === true,
    )
    expect(given).toHaveLength(1)
    expect(given[0]).toMatchObject({
      before: { roles: ['middle_office'], secondApproval: false },
      after: { roles: ['middle_office'], secondApproval: true },
    })
    // The middle office role taken back takes its second approval with it.
    value(
      await changeStaffRoles(kit.db, w, SARAH, {
        roles: ['compliance'],
        secondApproval: false,
        reason: why,
      }),
    )
    const middle = (await rowsOf(SARAH)).find((r) => r.role === 'middle_office')
    expect([middle?.revokedAt instanceof Date, middle?.secondApproval]).toEqual([true, false])
    const listed = value(await listStaffAccounts(kit.db, w.rights)).items
    expect(listed.find((a) => a.id === SARAH)).toMatchObject({
      roles: ['compliance'],
      secondApproval: false,
    })
    // The seed's Théo M. holds it (D3 v167): the demo's BO-84 above the threshold, after a reset.
    expect(listed.find((a) => a.id === seedId('user', 'staff-middle-office-second'))).toMatchObject(
      { roles: ['middle_office'], secondApproval: true },
    )
    await restore(SARAH, 'middle_office')
  })

  it('keeps the second approval on a middle office row only, in the schema itself', async () => {
    // The check constraint of migration 0047, beneath the service's `middle_office_only`.
    const sales = seedId('user', 'staff-sales')
    await expect(
      kit.db.update(t.staffRole).set({ secondApproval: true }).where(eq(t.staffRole.userId, sales)),
    ).rejects.toThrow()
    await expect(
      kit.db.insert(t.staffRole).values({ userId: CAMILLE, role: 'admin', secondApproval: true }),
    ).rejects.toThrow()
    expect((await rowsOf(sales)).map((r) => r.secondApproval)).toEqual([false])
    // Its data line, run on a database seeded before it: Théo M.'s held row gets the right; his
    // row taken back, or another account's, is left as it is.
    const file = readFileSync(
      new URL('../db/migrations/0047_staff_role_second_approval.sql', import.meta.url),
      'utf8',
    )
    const line = (file.split('--> statement-breakpoint').at(-1) ?? '')
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
    const theoRole = seedId('staff_role', 'staff-middle-office-second')
    const theoRow = async () =>
      (await kit.db.select().from(t.staffRole).where(eq(t.staffRole.id, theoRole)))[0]
    const set = (values: Partial<typeof t.staffRole.$inferInsert>) =>
      kit.db.update(t.staffRole).set(values).where(eq(t.staffRole.id, theoRole))
    await set({ secondApproval: false, revokedAt: new Date() })
    await kit.db.execute(sql.raw(line))
    expect((await theoRow())?.secondApproval).toBe(false)
    await set({ revokedAt: null })
    await kit.db.execute(sql.raw(line))
    expect((await theoRow())?.secondApproval).toBe(true)
    expect((await rowsOf(SARAH)).map((r) => r.secondApproval)).toEqual([false])
  })

  it('never takes the last administrator’s role, nor one’s own administration', async () => {
    const w = await admin()
    const drop = { roles: ['compliance'], secondApproval: false, reason: why }
    // The only administrator, her own account.
    expect(refusal(await changeStaffRoles(kit.db, w, CAMILLE, drop))).toMatchObject({
      status: 409,
      gate: 'last_admin',
    })
    // With another administrator, still not her own; her other roles, yes.
    value(
      await changeStaffRoles(kit.db, w, SARAH, {
        roles: ['admin', 'middle_office'],
        secondApproval: false,
        reason: why,
      }),
    )
    expect(refusal(await changeStaffRoles(kit.db, w, CAMILLE, drop))).toMatchObject({
      status: 409,
      gate: 'own_admin',
    })
    const own = value(
      await changeStaffRoles(kit.db, w, CAMILLE, {
        roles: ['admin', 'compliance'],
        secondApproval: false,
        reason: why,
      }),
    )
    expect([own.roles, own.you]).toEqual([['admin', 'compliance'], true])
    // Two administrators, each in a request begun before the other's change: the second is no
    // longer one, read again under the lock, and is refused, whatever she asks.
    const sarah = await kit.as(SARAH, 'backoffice')
    value(
      await changeStaffRoles(kit.db, w, SARAH, {
        roles: ['middle_office'],
        secondApproval: false,
        reason: why,
      }),
    )
    expect(
      refusal(
        await changeStaffRoles(kit.db, sarah, CAMILLE, {
          roles: ['compliance'],
          secondApproval: false,
          reason: why,
        }),
      ),
    ).toMatchObject({ status: 403 })
    const theo = seedId('user', 'staff-middle-office-second')
    expect(
      refusal(
        await changeStaffRoles(kit.db, sarah, theo, {
          roles: ['sales'],
          secondApproval: false,
          reason: why,
        }),
      ),
    ).toMatchObject({ status: 403 })
    expect((await rowsOf(theo)).map((r) => [r.role, r.revokedAt, r.secondApproval])).toEqual([
      ['middle_office', null, true],
    ])
    const camille = (await rowsOf(CAMILLE)).filter((r) => !r.revokedAt).map((r) => r.role)
    expect(camille.sort()).toEqual(['admin', 'compliance'])
    const allowed = await authorize(kit.db, (await admin()).rights, 'staff.manage', {
      kind: 'house',
    })
    expect(allowed.allowed).toBe(true)
    await restore(SARAH, 'middle_office')
    await restore(CAMILLE, 'admin')
  })
})
