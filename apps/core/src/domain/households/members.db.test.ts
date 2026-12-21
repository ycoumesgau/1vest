import { randomUUID } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { holderHistory } from '../reads/history'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { attachToHousehold, leaveHousehold, searchHouseholds, setMainContact } from './members'

/**
 * A household's people (D2 v150 states 3 to 9): « Nommer contact principal », « Sortir du
 * foyer », « Rattacher à un foyer », and the search of « Foyer à rejoindre ».
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const SANTERRE = seedId('household', `${FIRM}:santerre`)
const OLIVIER = seedId('person', 'client-olivier-santerre')
const ANNE = seedId('person', 'client-anne-santerre')
const ALCYON = seedId('holder', 'company-alcyon-invest')
const SP = seedId('holder', 'company-santerre-participations')
const LESCURE = seedId('household', seedId('holder', 'client-lescure'))
const DELORME = seedId('person', 'client-delorme')
const NOW = new Date('2026-12-01T09:00:00.000Z')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const members = async (householdId: string) =>
  (
    await kit.db
      .select({ personId: t.householdMember.personId })
      .from(t.householdMember)
      .where(and(eq(t.householdMember.householdId, householdId), isNull(t.householdMember.endedOn)))
  ).map((m) => m.personId)
const holderOf = async (id: string) =>
  (await kit.db.select().from(t.holder).where(eq(t.holder.id, id)))[0]
const household = async (id: string) =>
  (await kit.db.select().from(t.household).where(eq(t.household.id, id)))[0]

describe('a household’s people', () => {
  it('get a main contact among its members only', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    expect(value(await setMainContact(kit.db, julien, SANTERRE, { personId: ANNE }))).toEqual({
      personId: ANNE,
    })
    expect((await household(SANTERRE))?.mainContactPersonId).toBe(ANNE)
    expect(
      refusal(await setMainContact(kit.db, julien, SANTERRE, { personId: DELORME })),
    ).toMatchObject({ status: 400 })
    value(await setMainContact(kit.db, julien, SANTERRE, { personId: OLIVIER }))
  })

  it('see one leave with the companies only they sign for, their review going with them', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    // The main contact leaving names the next one first.
    expect(
      refusal(await leaveHousehold(kit.db, julien, SANTERRE, { personId: OLIVIER })),
    ).toMatchObject({ status: 400, fields: { mainContactPersonId: 'required' } })
    const before = await holderOf(ALCYON)
    // Olivier once signed for Alcyon Invest; it ended, so it no longer keeps the company here.
    await kit.db.insert(t.relationship).values({
      fromPersonId: OLIVIER,
      toOrganisationId: seedId('organisation', 'company-alcyon-invest'),
      type: 'legal_representative',
      status: 'validated',
      validatedBy: PEOPLE.middle,
      startsOn: '2020-01-01',
      endsOn: '2025-12-31',
    })
    // Her 2025 review stays with the household it was recorded for.
    const [past] = await kit.db
      .insert(t.clientReview)
      .values({
        adviserFirmId: FIRM,
        householdId: SANTERRE,
        personId: ANNE,
        year: 2025,
        reviewedOn: '2025-06-10',
        outcome: 'done',
        channel: 'meeting',
        recordedBy: PEOPLE.adviser,
        recordedAt: new Date('2025-06-10T10:00:00.000Z'),
      })
      .returning({ id: t.clientReview.id })
    const own = value(
      await leaveHousehold(kit.db, julien, SANTERRE, { personId: ANNE }),
    ).householdId
    expect(await members(SANTERRE)).toEqual([OLIVIER])
    expect(await members(own)).toEqual([ANNE])
    // Alcyon Invest, which only she signs for, goes with her; Santerre Participations, which
    // Olivier signs for, stays, though she owns 40 % of it.
    expect((await holderOf(ALCYON))?.householdId).toBe(own)
    expect((await holderOf(SP))?.householdId).toBe(SANTERRE)
    expect((await holderOf(ALCYON))?.referentAdviserId).toBe(before?.referentAdviserId)
    expect((await household(own))?.mainContactPersonId).toBe(ANNE)
    const [review] = await kit.db
      .select({ householdId: t.clientReview.householdId })
      .from(t.clientReview)
      .where(and(eq(t.clientReview.personId, ANNE), eq(t.clientReview.year, 2026)))
    expect(review?.householdId).toBe(own)
    const [kept] = await kit.db
      .select({ householdId: t.clientReview.householdId })
      .from(t.clientReview)
      .where(eq(t.clientReview.id, past?.id ?? ''))
    expect(kept?.householdId).toBe(SANTERRE)
    // A household of one has nobody to leave.
    expect(
      refusal(
        await leaveHousehold(kit.db, julien, SANTERRE, {
          personId: OLIVIER,
          mainContactPersonId: ANNE,
        }),
      ),
    ).toMatchObject({ status: 409 })
    expect(refusal(await leaveHousehold(kit.db, julien, own, { personId: ANNE }))).toMatchObject({
      status: 409,
    })
    // She comes back, Alcyon Invest with her.
    value(await attachToHousehold(kit.db, julien, SANTERRE, { personId: ANNE }))
    expect((await members(SANTERRE)).sort()).toEqual([ANNE, OLIVIER].sort())
    expect((await holderOf(ALCYON))?.householdId).toBe(SANTERRE)
    expect(await members(own)).toEqual([])
    expect((await household(SANTERRE))?.mainContactPersonId).toBe(OLIVIER)
  })

  it('attach a client, who takes the household’s referent, and names a household of one', async () => {
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    // Her household of one also holds a company nobody of it signs for: the last member takes it.
    const holder = seedId('holder', 'client-delorme')
    const [org] = await kit.db
      .insert(t.organisation)
      .values({ kind: 'legal_entity', legalName: 'Delorme Patrimoine' })
      .returning({ id: t.organisation.id })
    const [company] = await kit.db
      .insert(t.holder)
      .values({
        type: 'legal_entity',
        organisationId: org?.id,
        adviserFirmId: FIRM,
        householdId: (await holderOf(holder))?.householdId,
        referentAdviserId: (await holderOf(holder))?.referentAdviserId,
        channelOfOrigin: 'advised',
      })
      .returning({ id: t.holder.id })
    value(
      await attachToHousehold(kit.db, julien, LESCURE, {
        personId: DELORME,
        name: 'Foyer Lescure',
      }),
    )
    expect((await household(LESCURE))?.name).toBe('Foyer Lescure')
    expect((await holderOf(company?.id ?? ''))?.householdId).toBe(LESCURE)
    // Her file says it, for the firm only (D2 v150 state 6).
    const said = value(await holderHistory(kit.db, julien.rights, holder)).items
    expect(
      said.some(
        (l) =>
          l.action === 'holder.household_joined' &&
          (l.after as { name?: string }).name === 'Foyer Lescure',
      ),
    ).toBe(true)
    const staff = await kit.as(PEOPLE.middle, 'backoffice', NOW)
    expect(
      value(await holderHistory(kit.db, staff.rights, holder)).items.some((l) =>
        l.action.startsWith('holder.household_'),
      ),
    ).toBe(false)
    expect((await members(LESCURE)).includes(DELORME)).toBe(true)
    const referentBefore = (await holderOf(holder))?.referentAdviserId as string
    // Her open order follows her new referent, as when the head of the firm reassigns.
    const order = randomUUID()
    await kit.db.insert(t.subscription).values({
      id: order,
      reference: `SOUS-${order.slice(0, 8)}`,
      holderId: holder,
      fundId: seedId('fund', 'onevest-capital-europe-3'),
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      channel: 'advised',
      amount: 2_000_000,
      status: 'awaiting_adviser',
      ownerRole: 'adviser',
      ownerUserId: referentBefore,
      initiatorUserId: referentBefore,
      adviserFirmId: FIRM,
      adviserUserId: referentBefore,
    })
    value(
      await attachToHousehold(kit.db, julien, SANTERRE, {
        personId: DELORME,
        mainContactPersonId: OLIVIER,
      }),
    )
    // A referent that changes leaves its line, as when the head of the firm reassigns.
    const changed = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, holder),
          eq(t.timelineEvent.action, 'holder.referent_changed'),
        ),
      )
    expect(referentBefore === (await household(SANTERRE))?.referentAdviserId).toBe(false)
    expect(changed.length).toBe(1)
    const [moved] = await kit.db
      .select({ adviser: t.subscription.adviserUserId })
      .from(t.subscription)
      .where(eq(t.subscription.id, order))
    expect(moved?.adviser).toBe((await household(SANTERRE))?.referentAdviserId)
    // Olivier's file says who joined (D2 v150 state 6, « sur les deux fiches »).
    const olivier = value(
      await holderHistory(kit.db, julien.rights, seedId('holder', 'client-olivier-santerre')),
    ).items
    expect(
      olivier.some(
        (l) =>
          l.action === 'holder.household_joined' &&
          (l.after as { personName?: string }).personName === 'Margaux Delorme',
      ),
    ).toBe(true)
    const delorme = await holderOf(seedId('holder', 'client-delorme'))
    expect(delorme?.householdId).toBe(SANTERRE)
    expect(delorme?.referentAdviserId).toBe((await household(SANTERRE))?.referentAdviserId)
    expect((await members(LESCURE)).includes(DELORME)).toBe(false)
    expect(
      refusal(await attachToHousehold(kit.db, julien, SANTERRE, { personId: DELORME })),
    ).toMatchObject({ status: 409 })
  })

  it('are a firm’s own: another firm’s adviser, the client and staff are refused', async () => {
    const lormel = await kit.as(seedId('user', 'other-adviser'), 'partner', NOW)
    const client = await kit.as(PEOPLE.client, 'investor', NOW)
    const staff = await kit.as(PEOPLE.middle, 'backoffice', NOW)
    for (const w of [lormel, client, staff]) {
      expect(refusal(await setMainContact(kit.db, w, SANTERRE, { personId: ANNE }))).toMatchObject({
        status: 404,
      })
      expect(refusal(await leaveHousehold(kit.db, w, SANTERRE, { personId: ANNE }))).toMatchObject({
        status: 404,
      })
      expect(
        refusal(await attachToHousehold(kit.db, w, SANTERRE, { personId: ANNE })),
      ).toMatchObject({ status: 404 })
    }
    // Someone who is not a client of the firm is never attached.
    const julien = await kit.as(PEOPLE.adviser, 'partner', NOW)
    const [outsider] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Hors', lastName: 'Cabinet' })
      .returning({ id: t.person.id })
    expect(
      refusal(await attachToHousehold(kit.db, julien, SANTERRE, { personId: outsider?.id ?? '' })),
    ).toMatchObject({ status: 400, fields: { personId: 'not_a_client' } })
    // A client of another firm is never taken out of their household (rights of 4.6).
    const LORMEL = seedId('organisation', 'firm-lormel')
    const [them] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Client', lastName: 'Lormel' })
      .returning({ id: t.person.id })
    const [home] = await kit.db
      .insert(t.household)
      .values({ adviserFirmId: LORMEL })
      .returning({ id: t.household.id })
    const [theirs] = await kit.db
      .insert(t.householdMember)
      .values({
        householdId: home?.id ?? '',
        adviserFirmId: LORMEL,
        personId: them?.id ?? '',
        startedOn: '2026-01-05',
      })
      .returning({ id: t.householdMember.id, personId: t.householdMember.personId })
    expect(
      refusal(await attachToHousehold(kit.db, julien, SANTERRE, { personId: theirs?.personId })),
    ).toMatchObject({ status: 400, fields: { personId: 'not_a_client' } })
    const [still] = await kit.db
      .select({ endedOn: t.householdMember.endedOn })
      .from(t.householdMember)
      .where(eq(t.householdMember.id, theirs?.id ?? ''))
    expect(still?.endedOn).toBeNull()
    // The main contact named is a member, never anyone else.
    const [thibault] = await members(LESCURE)
    expect(
      refusal(
        await attachToHousehold(kit.db, julien, SANTERRE, {
          personId: thibault,
          mainContactPersonId: outsider?.id,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { mainContactPersonId: 'not_a_member' } })
    // The search is the firm's.
    const found = value(await searchHouseholds(kit.db, julien, { q: 'les' }))
    expect(found.some((h) => h.id === LESCURE)).toBe(true)
    expect(value(await searchHouseholds(kit.db, lormel, { q: 'santerre' }))).toEqual([])
  })
})
