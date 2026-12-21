import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MINIMUM_APP_VERSION_PARAMETER, minimumAppVersion } from '../account/app-version'
import { APP_SESSION_IDLE_DEFAULT_DAYS, APP_SESSION_IDLE_PARAMETER } from '../auth/signIn'
import * as t from '../db/schema'
import { CAPS } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { limitOf } from '../demo/limit-value'
import { DEMO_LIMIT_KEYS, DEMO_LIMITS } from '../demo/limits'
import { DEFAULT_RULES, RULES_PARAMETER } from '../files/requirements'
import { decideRequirement } from '../files/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import { type Kit, openKit, PEOPLE, refusal, startLinkTo, value } from '../test-kit'
import { listParameters, parameterHistory, updateParameter } from './service'

/**
 * The parameters of BO-94: the requirement rules are data compliance edits (investor PRD 10.2),
 * each change logged with its author; the rest of the house's parameters are the admin's.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('the parameters', () => {
  it('are seeded with the rules, and closed to the middle office', async () => {
    const rules = value(await listParameters(kit.db, await kit.compliance())).find(
      (p) => p.key === RULES_PARAMETER,
    )
    expect(rules?.value).toEqual(DEFAULT_RULES)
    expect(refusal(await listParameters(kit.db, await kit.middle()))).toMatchObject({ status: 404 })
    expect(
      refusal(await updateParameter(kit.db, await kit.middle(), RULES_PARAMETER, DEFAULT_RULES)),
    ).toMatchObject({ status: 404 })
  })

  it('accept as the app’s lowest version only a version major.minor.patch', async () => {
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    expect(
      refusal(await updateParameter(kit.db, admin, MINIMUM_APP_VERSION_PARAMETER, '1.0')),
    ).toMatchObject({ fields: { value: 'semver' } })
    expect(await minimumAppVersion(kit.db)).toBe('0.1.0')
    value(await updateParameter(kit.db, admin, MINIMUM_APP_VERSION_PARAMETER, '0.2.0'))
    expect(await minimumAppVersion(kit.db)).toBe('0.2.0')
    // A row the check would refuse, written outside it, lets every shell in rather than none.
    await kit.db
      .update(t.parameter)
      .set({ value: 'latest' })
      .where(eq(t.parameter.key, MINIMUM_APP_VERSION_PARAMETER))
    expect(await minimumAppVersion(kit.db)).toBe('0.0.0')
    value(await updateParameter(kit.db, admin, MINIMUM_APP_VERSION_PARAMETER, '0.1.0'))
  })

  it('keep compliance to its family, and accept only a value their check accepts', async () => {
    const c = await kit.compliance()
    expect(
      refusal(await updateParameter(kit.db, c, 'auth.session_idle_minutes', 30)),
    ).toMatchObject({ error: 'forbidden' })
    expect(refusal(await updateParameter(kit.db, c, 'compliance.typo', 1))).toMatchObject({
      fields: { key: 'unknown' },
    })
    expect(
      refusal(
        await updateParameter(kit.db, c, RULES_PARAMETER, [
          { code: 'x', kind: 'y', holderType: 'robot' },
        ]),
      ),
    ).toMatchObject({ fields: { '0.holderType': 'invalid' } })
    expect(
      refusal(
        await updateParameter(kit.db, c, 'compliance.escalation_days', {
          remind: 30,
          adviser: 15,
          restrict: 60,
          review: 90,
        }),
      ),
    ).toMatchObject({ fields: { value: 'increasing_days' } })
    value(
      await updateParameter(
        kit.db,
        await kit.as(PEOPLE.admin, 'backoffice'),
        'auth.session_idle_minutes',
        45,
      ),
    )
  })

  it('keep the app session’s days under their default (#441)', async () => {
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const max = APP_SESSION_IDLE_DEFAULT_DAYS
    expect(
      refusal(await updateParameter(kit.db, admin, APP_SESSION_IDLE_PARAMETER, max + 1)),
    ).toMatchObject({ fields: { value: `positive_integer_up_to_${max}` } })
    value(await updateParameter(kit.db, admin, APP_SESSION_IDLE_PARAMETER, max - 1))
    await kit.db.delete(t.parameter).where(eq(t.parameter.key, APP_SESSION_IDLE_PARAMETER))
  })

  it('hold no cap of the demo: the back office neither reads nor changes one, the CMS sets them (the owner, 8 December 2026)', async () => {
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    expect(DEMO_LIMITS.length).toBeGreaterThan(20)
    for (const { parameter, fallback } of DEMO_LIMITS) {
      for (const tried of [0, fallback - 1, fallback + 1]) {
        expect(refusal(await updateParameter(kit.db, admin, parameter, tried))).toMatchObject({
          error: 'invalid',
          fields: { key: 'unknown' },
        })
      }
      expect(refusal(await parameterHistory(kit.db, admin, parameter))).toMatchObject({
        fields: { key: 'unknown' },
      })
      expect(await limitOf(kit.db, { parameter, fallback })).toBe(fallback)
    }
    // A row left in the house parameters, as one written before the move, is neither listed nor
    // read: the cap in force is the CMS's.
    await kit.db
      .insert(t.parameter)
      .values({ key: CAPS.uploads.parameter, value: 1, updatedAt: new Date() })
    const listed = value(await listParameters(kit.db, admin)).map((p) => p.key)
    expect(listed.some((key) => DEMO_LIMIT_KEYS.has(key))).toBe(false)
    expect(listed.includes(RULES_PARAMETER)).toBe(true)
    expect(await limitOf(kit.db, CAPS.uploads)).toBe(CAPS.uploads.fallback)
    await setLimit(kit.db, CAPS.uploads.parameter, 3)
    expect(await limitOf(kit.db, CAPS.uploads)).toBe(3)
    await setLimit(kit.db, CAPS.uploads.parameter, null)
    await kit.db.delete(t.parameter).where(eq(t.parameter.key, CAPS.uploads.parameter))
  })

  it('ask what a rule compliance adds for one fund names, on the orders in it (PRD 10.2)', async () => {
    const [cls] = await kit.db
      .select({ fundId: t.shareClass.fundId })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, VCE3_A))
    const rule = {
      code: 'fund.side_letter',
      kind: 'side_letter_acknowledgement',
      holderType: 'person',
      funds: [cls?.fundId],
    }
    const changed = value(
      await updateParameter(kit.db, await kit.compliance(), RULES_PARAMETER, [
        ...DEFAULT_RULES,
        rule,
      ]),
    )
    expect(changed.updatedBy).toBe(PEOPLE.compliance)
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, seedId('parameter', RULES_PARAMETER)))
    expect([line?.action, line?.actorUserId, line?.visibleToClient]).toEqual([
      'parameter.changed',
      PEOPLE.compliance,
      'no',
    ])
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    const items = await kit.db
      .select({ kind: t.requirement.kind, rule: t.requirement.ruleCode })
      .from(t.requirement)
      .where(eq(t.requirement.subscriptionId, signed.id))
    expect(items).toEqual([{ kind: 'side_letter_acknowledgement', rule: 'fund.side_letter' }])
    expect(refusal(await kit.check(await kit.middle(), signed.id))).toMatchObject({
      fields: { requirements: 'open' },
    })
  })

  it('hold an institutional order in KYB until the item of its fund is accepted', async () => {
    const growth = seedId('fund', 'onevest-scale-up-fund-iv')
    value(
      await updateParameter(kit.db, await kit.compliance(), RULES_PARAMETER, [
        ...DEFAULT_RULES,
        {
          code: 'fund.lp_letter',
          kind: 'lp_side_letter',
          holderType: 'legal_entity',
          funds: [growth],
        },
      ]),
    )
    await kit.db.insert(t.accessGrant).values({
      userId: seedId('user', 'lp2-admin'),
      scope: 'client_group',
      clientGroupId: seedId('organisation', 'lp2-group'),
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const lp = () => kit.as(seedId('user', 'lp2-admin'), 'investor')
    const sub = value(
      await createInstitutional(kit.db, sales, {
        clientGroupId: seedId('organisation', 'lp2-group'),
        fundId: growth,
        amount: 1_000_000_000,
      }),
    )
    value(await act(kit.db, sales, sub.id, 'invite', startLinkTo('contact-parametres')))
    value(
      await act(kit.db, await lp(), sub.id, 'select_vehicle', {
        holderId: seedId('holder', 'lp2-vie'),
        shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
      }),
    )
    // Vie's file is approved: without the fund's item, the order would pass the gate at once.
    expect(value(await act(kit.db, await lp(), sub.id, 'start_kyb')).status).toBe('kyb_in_progress')
    const [item] = await kit.db
      .select()
      .from(t.requirement)
      .where(eq(t.requirement.subscriptionId, sub.id))
    expect([item?.kind, item?.addresseeRole]).toEqual(['lp_side_letter', 'lp_preparer'])
    value(
      await decideRequirement(
        kit.db,
        await kit.compliance(),
        item?.id as string,
        'waive',
        'Reçu par courrier',
      ),
    )
    const [after] = await kit.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, sub.id))
    expect(after?.status).toBe('compliance_approved')
  })
})
