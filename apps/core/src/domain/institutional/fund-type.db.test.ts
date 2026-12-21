import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import { refusal, startLinkTo, value } from '../test-kit'
import { writer } from '../write'
import { getEntityIdentity } from './entity-identity'
import { restoreSnapshot, snapshotOf } from './entity-update-edit'
import { changeFundType } from './fund-type'
import { chooseVehicle } from './vehicle'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const rightsOf = (key: string, audience: Audience) =>
  loadRights(conn.db, { sessionId: 'test', userId: user(key), audience })
const as = async (key: string, audience: Audience) => writer(await rightsOf(key, audience))
const GROUP = seedId('organisation', 'lp2-group')
const VIE = seedId('holder', 'lp2-vie')
const RETRAITE = seedId('holder', 'lp2-retraite')
const SC = seedId('holder', 'montclar-sc')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const CLASS_I = shareClassId('onevest-scale-up-fund-iv', 'I')
// A third entity of the group, its file still to constitute: the register's identity only.
const NEW_ORG = '7a1c0de0-0000-4000-8000-000000000101'
const NEW = '7a1c0de0-0000-4000-8000-000000000102'
const NEW_FILE = '7a1c0de0-0000-4000-8000-000000000103'
const OFFICER = '7a1c0de0-0000-4000-8000-000000000104'

/** BO-23 with the class Salesforce gives, then the start link (E3): `invited`. */
async function invited(withClass = true) {
  const sales = await as('staff-sales', 'backoffice')
  const sub = value(
    await createInstitutional(conn.db, sales, {
      clientGroupId: GROUP,
      fundId: SCALE_UP_IV,
      amount: 1_000_000_000,
    }),
  )
  if (withClass) {
    await conn.db
      .update(t.subscription)
      .set({ shareClassId: CLASS_I })
      .where(eq(t.subscription.id, sub.id))
  }
  value(await act(conn.db, sales, sub.id, 'invite', startLinkTo('contact-institutionnel')))
  return sub.id
}

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  // INV-03, « Je m'en occupe »: the LP contact prepares the file itself.
  await conn.db.insert(t.accessGrant).values({
    userId: user('lp2-admin'),
    scope: 'client_group',
    clientGroupId: GROUP,
    role: 'preparer',
    startsAt: new Date('2026-01-01'),
  })
  // A viewer of the group: reads the file, never fills it.
  await conn.db.insert(t.accessGrant).values({
    userId: user('lp2-signatory-2'),
    scope: 'client_group',
    clientGroupId: GROUP,
    role: 'viewer',
    startsAt: new Date('2026-01-01'),
  })
  await conn.db.insert(t.organisation).values({
    id: NEW_ORG,
    kind: 'legal_entity',
    legalName: 'Quercine Participations',
    legalForm: 'SAS',
    registrationNumber: '900000099',
    jurisdiction: 'FR',
    address: {
      line1: '1 rue de la Démonstration',
      postalCode: '75008',
      city: 'Paris',
      country: 'FR',
    },
    parentGroupId: GROUP,
  })
  await conn.db.insert(t.holder).values({
    id: NEW,
    type: 'legal_entity',
    organisationId: NEW_ORG,
    channelOfOrigin: 'institutional',
    clientGroupId: GROUP,
  })
  await conn.db.insert(t.person).values({
    id: OFFICER,
    civility: 'Mme',
    firstNames: 'Élise',
    lastName: 'Quercine',
  })
  await conn.db.insert(t.investorFile).values({
    id: NEW_FILE,
    holderId: NEW,
    version: 1,
    isCurrent: 'yes',
    status: 'draft',
  })
  await conn.db.insert(t.fileBlock).values({
    investorFileId: NEW_FILE,
    kind: 'identity',
    version: 1,
    data: {
      legalName: 'Quercine Participations',
      registeredOn: '2019-03-04',
      activityCode: '64.20Z',
      officers: [{ personId: OFFICER, role: 'president' }],
    },
    source: 'registry',
  })
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

/**
 * #1298, D1 (suite) v68 `IdentiteTypeFonds`: the fund type changed in INV-62's block « Nature de
 * l'entité », while the file is open and compliance has not decided; the orders in progress whose
 * class waived its minimum for the AIF the entity no longer declares, named at once (1 b).
 */
// The signatory does not prepare the file: the section is not his to read (404, as `reach` says).
const SIGNATORY = 404

describe('INV-62, the fund type in the entity file (#1298)', () => {
  it('changes while open and undecided, names the orders no longer waived, then holds once decided', async () => {
    const lp = await as('lp2-admin', 'investor')
    const sub = await invited()
    value(
      await chooseVehicle(conn.db, lp, sub, {
        holderId: NEW,
        entityKind: 'investment_fund',
        fundType: 'aif',
      }),
    )
    const nature = async (key = 'lp2-admin') =>
      value(await getEntityIdentity(conn.db, await rightsOf(key, 'investor'), sub)).nature
    // 1 a: the nature read only, chosen by the reader; the type open to change.
    const first = await nature()
    expect(first.kind).toBe('investment_fund')
    expect(first.chosen?.by?.you).toBe(true)
    expect(first.fund).toEqual({ type: 'aif', decision: null, request: null, open: true })
    // A viewer reads the type closed, and is refused the write.
    expect((await nature('lp2-signatory-2')).fund?.open).toBe(false)
    expect(
      refusal(
        await changeFundType(conn.db, await as('lp2-signatory-2', 'investor'), sub, {
          fundType: 'ucits',
        }),
      ),
    ).toMatchObject({ status: 403 })
    // A signatory who does not prepare the file does not reach it.
    expect(
      refusal(
        await changeFundType(conn.db, await as('lp2-signatory-1', 'investor'), sub, {
          fundType: 'ucits',
        }),
      ),
    ).toMatchObject({ ok: false, status: SIGNATORY })
    // Someone outside the group does not reach the file.
    expect(
      refusal(
        await changeFundType(conn.db, await as('client-1', 'investor'), sub, { fundType: 'ucits' }),
      ),
    ).toMatchObject({ status: 404 })
    expect(refusal(await changeFundType(conn.db, lp, sub, {}))).toMatchObject({
      status: 400,
      fields: { fundType: 'required' },
    })
    expect(refusal(await changeFundType(conn.db, lp, sub, { fundType: 'sicav' }))).toMatchObject({
      status: 400,
      fields: { fundType: 'invalid' },
    })
    // 1 b: the order in progress used a class that waived its minimum for an AIF.
    await conn.db
      .update(t.shareClass)
      .set({ minimumAmount: 1_000_000_001, conditionsWaivedFor: ['aif'] })
      .where(eq(t.shareClass.id, CLASS_I))
    const declared = async () => {
      const [org] = await conn.db
        .select({ declared: t.organisation.declaredRegulatedStatus })
        .from(t.organisation)
        .where(eq(t.organisation.id, NEW_ORG))
      return org?.declared ?? null
    }
    try {
      const ucits = value(await changeFundType(conn.db, lp, sub, { fundType: 'ucits' }))
      expect(ucits.noLongerWaived).toEqual([
        { subscriptionId: sub, fund: expect.any(String), classCode: 'I' },
      ])
      expect(ucits.identity.nature.fund?.type).toBe('ucits')
      expect(await declared()).toBeNull()
      // Becoming an AIF again says nothing here: INV-67 says it at « Engagement ».
      const aif = value(await changeFundType(conn.db, lp, sub, { fundType: 'aif' }))
      expect(aif.noLongerWaived).toEqual([])
      expect(await declared()).toBe('aif')
      // An amount at the minimum itself is not under it: nothing to say.
      await conn.db
        .update(t.shareClass)
        .set({ minimumAmount: 1_000_000_000 })
        .where(eq(t.shareClass.id, CLASS_I))
      expect(
        value(await changeFundType(conn.db, lp, sub, { fundType: 'ucits' })).noLongerWaived,
      ).toEqual([])
    } finally {
      await conn.db
        .update(t.shareClass)
        .set({ minimumAmount: null, conditionsWaivedFor: [] })
        .where(eq(t.shareClass.id, CLASS_I))
    }
    // The holder's own path (INV-71) writes the same file.
    expect(
      value(await changeFundType(conn.db, lp, { holder: NEW }, { fundType: 'other' })).identity
        .nature.fund?.type,
    ).toBe('other')
    // INV-71's « Annuler la modification » takes the type back, and the declaration with it.
    const ref = { id: NEW_FILE, holderId: NEW }
    const snap = await snapshotOf(conn.db, ref, 'identity', new Date())
    value(await changeFundType(conn.db, lp, sub, { fundType: 'aif' }))
    expect(await declared()).toBe('aif')
    await conn.db.transaction(async (tx) =>
      restoreSnapshot(tx, lp, ref, 'identity', snap, new Date()),
    )
    expect(await declared()).toBeNull()
    expect(
      value(await getEntityIdentity(conn.db, await rightsOf('lp2-admin', 'investor'), sub)).nature
        .fund?.type,
    ).toBe('other')
    // Outside the file open to the team: refused with the file's status.
    await conn.db
      .update(t.investorFile)
      .set({ status: 'submitted' })
      .where(eq(t.investorFile.id, NEW_FILE))
    try {
      expect(refusal(await changeFundType(conn.db, lp, sub, { fundType: 'aif' }))).toMatchObject({
        status: 409,
        current: 'submitted',
      })
    } finally {
      await conn.db
        .update(t.investorFile)
        .set({ status: 'draft' })
        .where(eq(t.investorFile.id, NEW_FILE))
    }
    // A seeded confirmation (no decision on the timeline) closes it as well.
    await conn.db
      .update(t.organisation)
      .set({ regulatedStatus: 'aif' })
      .where(eq(t.organisation.id, NEW_ORG))
    try {
      expect((await nature()).fund?.decision).toEqual({
        value: 'confirmed',
        at: null,
        reason: null,
      })
      expect(refusal(await changeFundType(conn.db, lp, sub, { fundType: 'aif' }))).toMatchObject({
        status: 409,
        current: 'fund_type_decided',
      })
    } finally {
      await conn.db
        .update(t.organisation)
        .set({ regulatedStatus: null })
        .where(eq(t.organisation.id, NEW_ORG))
    }
    value(await changeFundType(conn.db, lp, sub, { fundType: 'aif' }))
    // 3 b: set aside with a reason: closed, the reason read by the team.
    await conn.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: NEW_FILE,
      holderId: NEW,
      actorUserId: user('staff-compliance'),
      action: 'file.regulated_status_set_aside',
      source: 'in_app',
      after: {},
      reason: 'L’attestation ne porte pas sur ce fonds.',
      visibleToClient: 'no',
    })
    const aside = await nature()
    expect(aside.fund?.decision).toMatchObject({
      value: 'not_retained',
      reason: 'L’attestation ne porte pas sur ce fonds.',
    })
    expect(aside.fund?.open).toBe(false)
    expect(refusal(await changeFundType(conn.db, lp, sub, { fundType: 'other' }))).toMatchObject({
      status: 409,
      current: 'fund_type_decided',
    })
    // 1 c: 1vest refuses the fund's rules since: the choice reopens, its message read.
    await conn.db.insert(t.requirement).values({
      investorFileId: NEW_FILE,
      kind: 'fund_rules',
      status: 'rejected',
      rejectionReason: 'Le règlement du fonds déposé décrit un OPCVM, pas un FIA.',
      decidedBy: user('staff-compliance'),
      decidedAt: new Date(Date.now() + 1000),
    })
    const asked = await nature()
    expect(asked.fund).toMatchObject({
      open: true,
      decision: null,
      request: 'Le règlement du fonds déposé décrit un OPCVM, pas un FIA.',
    })
    value(await changeFundType(conn.db, lp, sub, { fundType: 'ucits' }))
    await new Promise((r) => setTimeout(r, 1100))
    // 3 a: compliance confirmed it (BO-42's block 5): read only, and refused here.
    await conn.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: NEW_FILE,
      holderId: NEW,
      actorUserId: user('staff-compliance'),
      action: 'file.regulated_status_confirmed',
      source: 'in_app',
      after: {},
      visibleToClient: 'no',
    })
    const decided = await nature()
    expect(decided.fund?.open).toBe(false)
    expect(decided.fund?.decision?.value).toBe('confirmed')
    expect(refusal(await changeFundType(conn.db, lp, sub, { fundType: 'other' }))).toMatchObject({
      status: 409,
      current: 'fund_type_decided',
    })
    // An entity that is not a fund has no type to change: its nature never changes here.
    value(
      await chooseVehicle(conn.db, lp, await invited(), { holderId: NEW, entityKind: 'holding' }),
    )
    expect((await nature()).fund).toBeNull()
    expect(refusal(await changeFundType(conn.db, lp, sub, { fundType: 'aif' }))).toMatchObject({
      status: 400,
      fields: { fundType: 'not_a_fund' },
    })
  })
})
