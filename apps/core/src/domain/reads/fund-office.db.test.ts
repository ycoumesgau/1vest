import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { resetDemo } from '../demo/service'
import { addNav, updateFund, updateShareClass } from '../funds/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { fundOffice } from './fund-office'

// BO-61 (#572): what the fund page reads beside the fund. The staff read it, each told what it
// may change there; an investor and an adviser are told nothing exists.
let kit: Kit
const VCE3 = seedId('fund', 'onevest-capital-europe-3')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('BO-61, the back office’s read of a fund', () => {
  it('gives the published retrocession rules, by class, and what each staff role may change', async () => {
    const read = async (userId: string) =>
      value(await fundOffice(kit.db, await kit.rights(userId, 'backoffice'), VCE3))
    const middle = await read(PEOPLE.middle)
    expect(middle.retroRules.length > 0).toBe(true)
    expect(middle.retroRules.map((r) => r.code)).toEqual(
      [...middle.retroRules.map((r) => r.code)].sort(),
    )
    expect(middle.retroRules.every((r) => r.source.trim() !== '')).toBe(true)
    // VCE 3's classes' rules, and no other fund's.
    const classes = (
      await kit.db
        .select({ id: t.shareClass.id })
        .from(t.shareClass)
        .where(eq(t.shareClass.fundId, VCE3))
    ).map((c) => c.id)
    expect(middle.retroRules.every((r) => classes.includes(r.shareClassId))).toBe(true)
    expect(middle.may).toEqual({ fund: true, nav: true })
    expect((await read(PEOPLE.admin)).may).toEqual({ fund: true, nav: false })
    expect((await read(PEOPLE.sales)).may).toEqual({ fund: false, nav: false })
    expect((await read(PEOPLE.compliance)).may).toEqual({ fund: false, nav: false })
  })

  it('is nothing to an investor, an adviser, or for an unknown fund', async () => {
    const investor = await kit.rights(PEOPLE.client, 'investor')
    const adviser = await kit.rights(PEOPLE.adviser, 'partner')
    expect(refusal(await fundOffice(kit.db, investor, VCE3))).toMatchObject({ status: 404 })
    expect(refusal(await fundOffice(kit.db, adviser, VCE3))).toMatchObject({ status: 404 })
    const middle = await kit.rights(PEOPLE.middle, 'backoffice')
    expect(refusal(await fundOffice(kit.db, middle, seedId('fund', 'none')))).toMatchObject({
      status: 404,
    })
    // A back-office session whose staff role is no longer in force (BO-90 removed it).
    expect(refusal(await fundOffice(kit.db, { ...middle, staffRoles: [] }, VCE3))).toMatchObject({
      status: 404,
    })
  })

  it('writes the redemption terms, a cap only with a frequency (BO-61, #572)', async () => {
    const middle = await kit.middle()
    const fund = async () => (await kit.db.select().from(t.fund).where(eq(t.fund.id, VCE3)))[0]
    const before = await fund()
    expect(
      refusal(
        await updateFund(kit.db, middle, VCE3, {
          redemptionFrequency: null,
          redemptionCapBp: 500,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { redemptionCapBp: 'no_frequency' } })
    expect(
      refusal(
        await updateFund(kit.db, middle, VCE3, {
          redemptionFrequency: 'daily',
          redemptionCapBp: 0,
          redemptionsFrom: '2026-02-30',
        }),
      ),
    ).toMatchObject({
      status: 400,
      fields: {
        redemptionFrequency: 'invalid',
        redemptionCapBp: 'invalid',
        redemptionsFrom: 'invalid',
      },
    })
    value(
      await updateFund(kit.db, middle, VCE3, {
        redemptionFrequency: 'quarterly',
        redemptionCapBp: 500,
        redemptionsFrom: '2027-01-01',
      }),
    )
    expect(await fund()).toMatchObject({
      redemptionFrequency: 'quarterly',
      redemptionCapBp: 500,
      redemptionsFrom: '2027-01-01',
    })
    // Sales may not change it.
    expect(
      refusal(
        await updateFund(kit.db, await kit.as(PEOPLE.sales, 'backoffice'), VCE3, {
          redemptionsFrom: null,
        }),
      ),
    ).toMatchObject({ status: 404 })
    value(
      await updateFund(kit.db, middle, VCE3, {
        redemptionFrequency: before?.redemptionFrequency ?? null,
        redemptionCapBp: before?.redemptionCapBp ?? null,
        redemptionsFrom: before?.redemptionsFrom ?? null,
      }),
    )
  })

  // #572, done when: a value added in BO-62, and a class changed in BO-61, are gone after BO-94's
  // reset, which gives back the published values (AGENTS.md rule 9). Last: it reseeds.
  it('loses a value and a change entered by the staff at BO-94’s reset', async () => {
    const A = shareClassId('onevest-capital-europe-3', 'A')
    const classRow = async () =>
      (await kit.db.select().from(t.shareClass).where(eq(t.shareClass.id, A)))[0]
    const published = await classRow()
    const middle = await kit.middle()
    const added = value(
      await addNav(kit.db, middle, {
        shareClassId: A,
        date: '2026-11-26',
        value: '159.010000',
        sourceText: 'Entered for the reset test',
      }),
    )
    const changed = (published?.entryFeeCapBp ?? 300) + 50
    value(await updateShareClass(kit.db, middle, A, { entryFeeCapBp: changed }))
    expect((await classRow())?.entryFeeCapBp).toBe(changed)

    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    value(
      await resetDemo(
        kit.db,
        admin,
        { confirm: 'reset', code: 'presenter-code-of-the-test' },
        {
          DEMO_MAILBOX: 'demo.mailbox@example.test',
          DEMO_PRESENTER_CODE: 'presenter-code-of-the-test',
          AUTH_SECRET: TEST_SECRET,
        },
      ),
    )
    const left = await kit.db
      .select()
      .from(t.nav)
      .where(and(eq(t.nav.shareClassId, A), eq(t.nav.date, '2026-11-26')))
    expect(left).toEqual([])
    expect(left.some((n) => n.id === added.id)).toBe(false)
    expect((await classRow())?.entryFeeCapBp).toBe(published?.entryFeeCapBp)
  }, 180_000)
})
