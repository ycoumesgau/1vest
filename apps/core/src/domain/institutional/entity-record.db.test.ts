import { and, count, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import type { Ownership } from '../files/ownership'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE } from '../test-kit'
import { drawnOf, getEntityRecord, withRecords } from './entity-record'

/**
 * BO-33 « Fiche entité » (D3 v92 `BO-33-entite`, v226 `BO-33-entite-etats`): an LP entity as every
 * staff role reads it; the screening's count to compliance alone; the graph drawn once validated.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SAS = seedId('holder', 'montclar-sas')
const SC = seedId('holder', 'montclar-sc')
const HUGUES = seedId('user', 'montclar-hugues')

const read = async (userId: string, holderId: string, audience = 'backoffice' as const) =>
  getEntityRecord(kit.db, (await kit.as(userId, audience)).rights, holderId)
const record = async (userId: string, holderId: string) => {
  const r = await read(userId, holderId)
  if (!r.ok) throw new Error(`refused: ${r.status}`)
  return r.value
}
const holderNamed = async (name: string) => {
  const [row] = await kit.db
    .select({ id: t.holder.id })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.organisation.legalName, name))
  return row?.id as string
}

describe('BO-33 « Fiche entité »', () => {
  it('is every staff role’s, an entity’s only, and never another audience’s', async () => {
    for (const who of [PEOPLE.sales, PEOPLE.middle, PEOPLE.compliance, PEOPLE.admin])
      expect((await read(who, SC)).ok).toBe(true)
    const person = await read(PEOPLE.middle, CLIENT_HOLDER)
    expect(person.ok ? 200 : person.status).toBe(404)
    const lp = await getEntityRecord(kit.db, (await kit.as(HUGUES, 'investor')).rights, SC)
    expect(lp.ok ? 200 : lp.status).toBe(404)
    // A staff member with no role left reads nothing.
    const none = { ...(await kit.as(PEOPLE.middle, 'backoffice')).rights, staffRoles: [] }
    const roleless = await getEntityRecord(kit.db, none, SC)
    expect(roleless.ok ? 200 : roleless.status).toBe(404)
  })

  it('a draft: the declaration, no graph, the group, its contact and the team', async () => {
    const r = await record(PEOPLE.middle, SAS)
    expect(r.holder.group?.name).toBe('Groupe Montclar')
    expect(r.holder.contact).not.toBeNull()
    expect([r.file?.status, r.identity.source, r.ownership.state, r.screening?.state]).toEqual([
      'draft',
      'declared',
      'empty',
      'never',
    ])
    const hugues = r.people.find((p) => p.name === 'Hugues Montclar')
    expect(hugues?.access.some((a) => a.scope === 'client_group' && a.role === 'team_admin')).toBe(
      true,
    )
  })

  it('an approved file: who validated it, the graph validated, its owners', async () => {
    const r = await record(PEOPLE.middle, await holderNamed('Ormelune Investissements'))
    expect(r.file?.status).toBe('approved')
    expect(r.ownership.state).toBe('validated')
    if (r.ownership.state !== 'validated') return
    expect(r.ownership.view.links.every((l) => l.status === 'validated')).toBe(true)
    // BO-42's read is compliance's: no source, no decider, no reason reaches the other roles.
    const said = JSON.stringify(r.ownership.view)
    expect(
      ['documentId', 'decidedBy', 'reason', 'validatedBy":{'].filter((k) => said.includes(k)),
    ).toEqual([])
    expect(r.ownership.view.beneficialOwners.length > 0).toBe(true)
    expect([r.file?.by, r.screening?.state]).toEqual(['Isabelle Kerjean', 'clear'])
    const owner = r.people.find((p) => p.owner)
    expect([owner?.name, owner?.owner?.shareBp, owner?.powers !== null]).toEqual([
      'Delphine Arnaud-Sarrazin',
      6000,
      true,
    ])
    expect(owner?.access.map((a) => a.scope)).toEqual(['client_group', 'holder'])
  })

  it('to sales and admin, who do not read the file: its status and the declaration alone', async () => {
    for (const who of [PEOPLE.sales, PEOPLE.admin]) {
      const r = await record(who, await holderNamed('Ormelune Investissements'))
      expect([
        r.file?.status,
        r.file?.since,
        r.file?.by,
        r.screening,
        r.identity.source,
        r.ownership.state,
        r.holder.regulated,
        r.holder.category,
        r.people.some((p) => p.owner !== null || p.powers !== null),
      ]).toEqual(['approved', null, null, null, 'declared', 'hidden', null, null, false])
    }
  })

  it('only the retained owners and the drawn nodes leave for the drawing', () => {
    const o = {
      subject: 'e',
      nodes: ['e', 'a', 'b', 'c', 'd', 'r'].map((id) => ({ id, kind: 'person', name: id })),
      links: [
        { id: 'l1', from: 'a', to: 'e', type: 'owns_capital', status: 'validated' },
        { id: 'l2', from: 'b', to: 'e', type: 'owns_capital', status: 'validated' },
        { id: 'l3', from: 'r', to: 'e', type: 'legal_representative', status: 'proposed' },
      ],
      beneficialOwners: [
        { personId: 'a', path: ['l1'], decision: 'confirmed', reopened: null },
        { personId: 'b', path: ['l2'], decision: 'set_aside', reopened: null },
        { personId: 'c', path: [], decision: 'other_means', reopened: null },
        { personId: 'd', path: [], decision: 'confirmed', reopened: { decision: 'confirmed' } },
      ],
    } as unknown as Ownership
    const view = drawnOf(o)
    expect(view.beneficialOwners.map((b) => b.personId)).toEqual(['a', 'c'])
    expect(view.nodes.map((n) => n.id).sort()).toEqual(['a', 'b', 'c', 'e'])
    expect(view.links.map((l) => l.id)).toEqual(['l1', 'l2'])
  })

  it('a right reaches the entity by its group, by itself or by one of its subscriptions', async () => {
    // Nadège Fournel's right is on SC Montclar Patrimoine alone; Hugues signs for it alone too.
    const sas = await record(PEOPLE.middle, SAS)
    expect(sas.people.some((p) => p.name === 'Nadège Fournel')).toBe(false)
    const hugues = sas.people.find((p) => p.name === 'Hugues Montclar')
    expect(hugues?.access.some((a) => a.scope === 'holder')).toBe(false)
    const sc = await record(PEOPLE.middle, SC)
    expect(sc.people.some((p) => p.name === 'Nadège Fournel')).toBe(true)
  })

  it('at the enhanced level, the second look approves, as the history says', async () => {
    const ORM = await holderNamed('Ormelune Investissements')
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, ORM), eq(t.investorFile.isCurrent, 'yes')))
    const [admin] = await kit.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.admin))
    const at = new Date('2026-11-07T09:00:00.000Z')
    await kit.db
      .update(t.investorFile)
      .set({ secondLookBy: PEOPLE.admin, secondLookAt: at })
      .where(eq(t.investorFile.id, file?.id as string))
    try {
      const r = await record(PEOPLE.middle, ORM)
      expect([r.file?.by, r.file?.since]).toEqual([admin?.name, at.toISOString()])
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ secondLookBy: null, secondLookAt: null })
        .where(eq(t.investorFile.id, file?.id as string))
    }
  })

  it('a link still proposed: counted, never drawn', async () => {
    const ORM = await holderNamed('Ormelune Investissements')
    const [link] = await kit.db
      .select({ id: t.relationship.id })
      .from(t.relationship)
      .innerJoin(t.holder, eq(t.holder.organisationId, t.relationship.toOrganisationId))
      .where(and(eq(t.holder.id, ORM), ne(t.relationship.type, 'legal_representative')))
      .limit(1)
    await kit.db
      .update(t.relationship)
      .set({ status: 'proposed', proposedBy: 'reading' })
      .where(eq(t.relationship.id, link?.id as string))
    try {
      const r = await record(PEOPLE.middle, ORM)
      expect(r.ownership).toEqual({ state: 'pending', proposed: 1, declared: 0 })
      expect(r.people.every((p) => p.owner === null)).toBe(true)
    } finally {
      await kit.db
        .update(t.relationship)
        .set({ status: 'validated' })
        .where(eq(t.relationship.id, link?.id as string))
    }
  })

  it('a match to review: its count to compliance, the review alone to the others', async () => {
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, SC), eq(t.investorFile.isCurrent, 'yes')))
    const [run] = await kit.db
      .select({ id: t.screeningRun.id })
      .from(t.screeningRun)
      .where(eq(t.screeningRun.investorFileId, file?.id as string))
      .orderBy(desc(t.screeningRun.ranAt))
      .limit(1)
    const [hit] = await kit.db
      .insert(t.screeningHit)
      .values({
        runId: run?.id as string,
        providerEntityId: 'demo-entity',
        name: 'Montclar',
        scoreBp: 8000,
      })
      .returning({ id: t.screeningHit.id })
    expect((await record(PEOPLE.compliance, SC)).screening).toMatchObject({
      state: 'review',
      hits: 1,
      first: hit?.id,
    })
    expect((await record(PEOPLE.middle, SC)).screening).toMatchObject({
      state: 'review',
      hits: null,
      first: null,
    })
  })

  it('a company of a household: its household and firm, no group', async () => {
    const r = await record(PEOPLE.middle, await holderNamed('Santerre Participations'))
    expect(r.holder.group).toBeNull()
    expect(r.holder.household?.firm).toBeTruthy()
    expect(r.holder.household?.companies).toContain('Santerre Participations')
  })

  it('a status declared: still to confirm, as BO-42 has it', async () => {
    const r = await record(PEOPLE.middle, await holderNamed('FPCI Brisenac Sélection'))
    expect(r.holder.regulated).toMatchObject({ value: 'aif', decision: 'to_confirm' })
  })

  it('to sales and admin: no decision of block 5, no power accepted', async () => {
    const brisenac = await holderNamed('FPCI Brisenac Sélection')
    expect((await record(PEOPLE.compliance, SC)).people.some((p) => p.representative)).toBe(true)
    for (const who of [PEOPLE.sales, PEOPLE.admin]) {
      const r = await record(who, brisenac)
      expect([r.holder.regulated, r.holder.category]).toEqual([null, null])
      expect((await record(who, SC)).people.some((p) => p.representative)).toBe(false)
    }
  })

  it('a read by a role that reads the file is traced on it; a status-only read is not', async () => {
    const fileId = (await record(PEOPLE.compliance, SC)).file?.id as string
    const traced = async (userId: string) => {
      const [row] = await kit.db
        .select({ n: count() })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, fileId),
            eq(t.timelineEvent.action, 'staff.read'),
            eq(t.timelineEvent.actorUserId, userId),
          ),
        )
      return row?.n ?? 0
    }
    const [middle, sales] = [await traced(PEOPLE.middle), await traced(PEOPLE.sales)]
    await record(PEOPLE.middle, SC)
    await record(PEOPLE.sales, SC)
    expect([await traced(PEOPLE.middle), await traced(PEOPLE.sales)]).toEqual([middle + 1, sales])
  })

  it('a node of the drawing opens the holder it is, an entity or a person', async () => {
    const [sc] = await kit.db
      .select({ org: t.holder.organisationId })
      .from(t.holder)
      .where(eq(t.holder.id, SC))
    const [client] = await kit.db
      .select({ person: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const node = (id: string) => ({ id, kind: 'person' as const, name: id })
    const nobody = '00000000-0000-4000-8000-000000000033'
    const view = {
      ...drawnOf({
        subject: SAS,
        nodes: [],
        links: [],
        beneficialOwners: [],
        pending: [],
        linkReports: [],
        entityStatuses: [],
        open: { links: 0, owners: 0 },
      } as unknown as Ownership),
      nodes: [node(sc?.org as string), node(client?.person as string), node(nobody)],
    } as unknown as ReturnType<typeof drawnOf>
    const drawn = await withRecords(kit.db, view)
    expect(drawn.nodes.map((n) => n.holderId)).toEqual([SC, CLIENT_HOLDER, null])
  })

  it('a delegation names the one signatory the rule names, whose power compliance accepted; sales reads no signature', async () => {
    const [row] = await kit.db
      .select({ id: t.holder.id, org: t.relationship.toOrganisationId })
      .from(t.relationship)
      .innerJoin(t.holder, eq(t.holder.organisationId, t.relationship.toOrganisationId))
      .where(
        and(
          eq(t.relationship.type, 'authorised_signatory'),
          eq(t.relationship.status, 'validated'),
        ),
      )
      .limit(1)
    const id = row?.id as string
    const powers = await kit.db
      .select({
        id: t.relationship.id,
        person: t.relationship.fromPersonId,
        first: t.person.firstNames,
        last: t.person.lastName,
        endsOn: t.relationship.endsOn,
        validatedBy: t.relationship.validatedBy,
      })
      .from(t.relationship)
      .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
      .where(
        and(
          eq(t.relationship.type, 'authorised_signatory'),
          eq(t.relationship.status, 'validated'),
          eq(t.relationship.toOrganisationId, row?.org as string),
        ),
      )
    const chosen = powers[0]
    const name = `${chosen?.first ?? ''} ${chosen?.last ?? ''}`.trim()
    const delegate = async () => (await record(PEOPLE.middle, id)).holder.signature?.delegate
    const setPower = (set: Partial<typeof t.relationship.$inferInsert>) =>
      kit.db
        .update(t.relationship)
        .set(set)
        .where(eq(t.relationship.id, chosen?.id as string))
    await kit.db
      .update(t.holder)
      .set({
        signatureRule: 'delegation',
        signatureLimit: 100_000_000,
        signatureRulePeople: [chosen?.person as string],
      })
      .where(eq(t.holder.id, id))
    try {
      const middle = await record(PEOPLE.middle, id)
      expect(middle.holder.signature?.rule).toBe('delegation')
      expect(middle.holder.signature?.delegate).toBe(name)
      expect((await record(PEOPLE.sales, id)).holder.signature).toBeNull()
      // A power not accepted, not decided by compliance, or ended, names no one.
      await setPower({ status: 'proposed' })
      expect(await delegate()).toBeNull()
      await setPower({ status: 'validated', validatedBy: null })
      expect(await delegate()).toBeNull()
      await setPower({ validatedBy: chosen?.validatedBy, endsOn: '2020-01-01' })
      expect(await delegate()).toBeNull()
      await setPower({ endsOn: chosen?.endsOn ?? null })
      // Two people named: no single delegate.
      if (powers.length > 1) {
        await kit.db
          .update(t.holder)
          .set({ signatureRulePeople: powers.map((p) => p.person as string) })
          .where(eq(t.holder.id, id))
        expect(await delegate()).toBeNull()
      }
    } finally {
      await setPower({
        status: 'validated',
        validatedBy: chosen?.validatedBy,
        endsOn: chosen?.endsOn ?? null,
      })
      await kit.db
        .update(t.holder)
        .set({ signatureRule: 'two_of_n', signatureLimit: null, signatureRulePeople: null })
        .where(eq(t.holder.id, id))
    }
  })

  it('a household’s members open their own records', async () => {
    const r = await record(PEOPLE.middle, await holderNamed('Santerre Participations'))
    expect(r.holder.household?.members.length).toBeGreaterThan(0)
    expect(r.holder.household?.members.every((m) => m.holderId.length === 36)).toBe(true)
    // One who left the household is no longer listed.
    const first = r.holder.household?.members[0]
    const [left] = await kit.db
      .update(t.householdMember)
      .set({ endedOn: sql`started_on` })
      .where(
        and(
          eq(t.householdMember.householdId, r.holder.household?.id as string),
          eq(
            t.householdMember.personId,
            sql`(select person_id from app.holder where id = ${first?.holderId})`,
          ),
        ),
      )
      .returning({ id: t.householdMember.id })
    try {
      const after = await record(PEOPLE.middle, await holderNamed('Santerre Participations'))
      expect(after.holder.household?.members.some((m) => m.holderId === first?.holderId)).toBe(
        false,
      )
    } finally {
      await kit.db
        .update(t.householdMember)
        .set({ endedOn: null })
        .where(eq(t.householdMember.id, left?.id as string))
    }
  })

  it('with no file yet, the role decides: sales read no screening and no ownership', async () => {
    const [current] = await kit.db
      .update(t.investorFile)
      .set({ isCurrent: null })
      .where(and(eq(t.investorFile.holderId, SC), eq(t.investorFile.isCurrent, 'yes')))
      .returning({ id: t.investorFile.id })
    try {
      const sales = await record(PEOPLE.sales, SC)
      const middle = await record(PEOPLE.middle, SC)
      expect([sales.file, sales.screening, sales.ownership.state]).toEqual([null, null, 'hidden'])
      const admin = await record(PEOPLE.admin, SC)
      expect([admin.screening, admin.ownership.state, admin.holder.signature]).toEqual([
        null,
        'hidden',
        null,
      ])
      expect([middle.screening?.state, middle.ownership.state === 'hidden']).toEqual([
        'never',
        false,
      ])
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ isCurrent: 'yes' })
        .where(eq(t.investorFile.id, current?.id as string))
    }
  })
})
