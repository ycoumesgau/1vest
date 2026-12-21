import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { CAPS } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import type { RegisterSource } from '../registry/recherche-entreprises'
import type { RegistryCompany } from '../registry/types'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import { refusal, startLinkTo, value } from '../test-kit'
import { writer } from '../write'
import { getVehicle } from './vehicle'
import { addVehicle, asksRegister, searchVehicle } from './vehicle-companies'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const rightsOf = (key: string, audience: Audience) =>
  loadRights(conn.db, { sessionId: 'test', userId: user(key), audience })
const as = async (key: string, audience: Audience) => writer(await rightsOf(key, audience))
const QUERCINE = seedId('organisation', 'lp2-group')
const MONTCLAR = seedId('organisation', 'montclar-group')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const CLASS_I = shareClassId('onevest-scale-up-fund-iv', 'I')

/** A real company as the open API gives it: shown, never chosen. */
const real = (over: Partial<RegistryCompany> = {}): RegistryCompany => ({
  registrationNumber: '384566352',
  legalName: 'MONTCLAR',
  legalForm: null,
  legalFormCode: '5710',
  registeredOn: '1992-01-30',
  activityCode: '70.10Z',
  address: { line1: '', postalCode: '13001', city: 'Marseille', country: 'FR' },
  officers: [],
  shareCapital: null,
  active: true,
  ...over,
})

/** The register, faked: what it was asked, and what it answers. */
function register(answers: RegistryCompany[] | 'down') {
  const asked: string[] = []
  const source: RegisterSource = {
    async search(q) {
      asked.push(q)
      if (answers === 'down') throw new Error('down')
      return answers
    },
    async lookup(siren) {
      asked.push(siren)
      if (answers === 'down') throw new Error('down')
      return answers.find((c) => c.registrationNumber === siren) ?? null
    },
  }
  return { source, asked }
}

/** BO-23 with the class Salesforce gives, then the start link (E3): `invited`. */
async function invited(group = QUERCINE, withClass = true) {
  const sales = await as('staff-sales', 'backoffice')
  const sub = value(
    await createInstitutional(conn.db, sales, {
      clientGroupId: group,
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
  value(
    await act(
      conn.db,
      sales,
      sub.id,
      'invite',
      startLinkTo(group === QUERCINE ? 'contact-institutionnel' : 'lp-montclar-hugues'),
    ),
  )
  return sub.id
}

const holdersOf = (group: string) =>
  conn.db
    .select({ id: t.holder.id, name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.clientGroupId, group))

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  // INV-03, « Je m'en occupe »: the LP contact prepares the group's file itself.
  await conn.db.insert(t.accessGrant).values({
    userId: user('lp2-admin'),
    scope: 'client_group',
    clientGroupId: QUERCINE,
    role: 'preparer',
    startsAt: new Date('2026-01-01'),
  })
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('INV-60 « Une autre société » (#573 step 3b, #721 point 27)', () => {
  it('asks the register for a real SIREN or a name, never for a fictitious number', () => {
    expect(asksRegister('552 032 534')).toBe(true)
    expect(asksRegister('Danone')).toBe(true)
    expect(asksRegister('900 000 033')).toBe(false)
    expect(asksRegister('Montclar 900000033')).toBe(false)
    expect(asksRegister('ab')).toBe(false)
  })

  it("lists the group's own, then the demo's free companies, then the real ones, unselectable", async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    // « Voir les sociétés de la démonstration »: the free companies, the register not asked.
    const all = register([])
    const listed = value(await searchVehicle(conn.db, lp, id, '', all.source))
    expect(listed.companies.map((c) => [c.name, c.selectable])).toEqual([
      ['Montclar Aubrelle SAS', true],
      ['Montclar Immobilier', true],
      ['Montclar Participations SARL', true],
    ])
    expect(all.asked).toEqual([])
    const { source, asked } = register([
      real(),
      // Ceased: « Les sociétés radiées ne sont pas proposées ».
      real({ registrationNumber: '542051180', legalName: 'MONTCLAR ANCIENNE', active: false }),
      // A fictitious number in the register's answer is the demo's, never listed as real.
      real({ registrationNumber: '900000033', legalName: 'MONTCLAR AUBRELLE' }),
    ])
    const found = value(await searchVehicle(conn.db, lp, id, 'montclar', source))
    expect(asked).toEqual(['montclar'])
    expect(
      found.companies.map((c) => [c.origin, c.name, c.selectable, c.reason, c.registration]),
    ).toEqual([
      ['demo', 'Montclar Aubrelle SAS', true, null, '900000033'],
      ['demo', 'Montclar Immobilier', true, null, '900000041'],
      ['demo', 'Montclar Participations SARL', true, null, '900000058'],
      ['register', 'MONTCLAR', false, 'real_company', '384566352'],
    ])
    expect(found.companies[2]?.proposed).toEqual({ kind: 'holding', from: 'holding_activity' })
    expect(found.companies[0]?.registeredOn).toBe('2019-02-03')
    // Another tenant's company is never listed: « Montclar » holds the Montclar group's entities,
    // which the Quercine team does not reach.
    expect(found.companies.some((c) => c.name === 'SC Montclar Patrimoine')).toBe(false)
    // The register down: the demo's companies alone, said.
    const down = value(await searchVehicle(conn.db, lp, id, 'montclar', register('down').source))
    expect([down.registerUnavailable, down.companies.length]).toEqual([true, 3])
  })

  it('counts a search the register is asked for against the day’s cap', async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    await setLimit(conn.db, CAPS.company_searches.parameter, 0)
    try {
      const { source, asked } = register([real()])
      expect(refusal(await searchVehicle(conn.db, lp, id, 'Danone', source))).toEqual({
        ok: false,
        status: 429,
        error: 'daily_cap',
        feature: 'company_searches',
      })
      expect(asked).toEqual([])
      // A fictitious number and the demo's list cost nothing: still served.
      const one = value(await searchVehicle(conn.db, lp, id, '900 000 041', source))
      expect(one.companies.map((c) => c.name)).toEqual(['Montclar Immobilier'])
      expect(value(await searchVehicle(conn.db, lp, id, '', source)).companies).toHaveLength(3)
    } finally {
      await setLimit(conn.db, CAPS.company_searches.parameter, null)
    }
    const before = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'vehicle.company_searched'))
    value(await searchVehicle(conn.db, lp, id, 'Danone', register([real()]).source))
    const after = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'vehicle.company_searched'))
    expect(after.length - before.length).toBe(1)
    // The name typed is not kept.
    expect(JSON.stringify(after.at(-1)?.after)).not.toContain('Danone')
    // Per visitor of a shared demo profile (the owner, 8 December 2026): one visitor's searches
    // leave another's whole.
    await setLimit(conn.db, CAPS.company_searches.parameter, 1)
    try {
      const [first, second] = [crypto.randomUUID(), crypto.randomUUID()]
      const search = (visitor: string) =>
        withVisitor({ visitor, run: null, others: false }, async () =>
          searchVehicle(conn.db, lp, id, 'Danone', register([real()]).source),
        )
      value(await search(first))
      expect(refusal(await search(first))).toEqual(expect.objectContaining({ status: 429 }))
      expect(value(await search(second)).companies.length).toBeGreaterThan(0)
    } finally {
      await setLimit(conn.db, CAPS.company_searches.parameter, null)
    }
  })

  it('refuses the search and the adding to a reader without a grant on the group', async () => {
    const id = await invited(MONTCLAR)
    // Nadège Fournel reads the SC alone (a holder grant): she adds nothing to the group.
    const nadege = await as('montclar-nadege', 'investor')
    expect(refusal(await searchVehicle(conn.db, nadege, id, '', register([]).source))).toEqual(
      expect.objectContaining({ status: 404 }),
    )
    const hugues = await as('montclar-hugues', 'investor')
    expect(value(await getVehicle(conn.db, hugues.rights, id)).adding).toBe(true)
    // A team member who fills nothing (`viewer` on the group) neither.
    const viewer = await as('montclar-hugues', 'investor')
    viewer.rights.grants = viewer.rights.grants.map((g) => ({ ...g, role: 'viewer' as const }))
    expect(refusal(await searchVehicle(conn.db, viewer, id, '', register([]).source))).toEqual(
      expect.objectContaining({ status: 403 }),
    )
    expect(
      refusal(
        await addVehicle(conn.db, viewer, id, {
          company: { registration: '900000033' },
          entityKind: 'operating',
        }),
      ),
    ).toEqual(expect.objectContaining({ status: 403 }))
    // An outside adviser prepares one order: it fills it, but adds nothing to the group, whose
    // entities it would not reach (PRD 10.1).
    const quercine = await invited()
    await conn.db.insert(t.accessGrant).values({
      userId: user('lp3-contact'),
      scope: 'subscription',
      subscriptionId: quercine,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    const outside = await as('lp3-contact', 'investor')
    expect(
      refusal(await searchVehicle(conn.db, outside, quercine, '', register([]).source)),
    ).toEqual(expect.objectContaining({ status: 403 }))
    expect(
      refusal(
        await addVehicle(conn.db, outside, quercine, {
          company: { registration: '900000033' },
          entityKind: 'operating',
        }),
      ),
    ).toEqual(expect.objectContaining({ status: 403 }))
    const read = value(await getVehicle(conn.db, outside.rights, quercine))
    expect([read.adding, read.choosing]).toEqual([false, false])
    // A preparer of another group who prepares one order of this one adds nothing here.
    await conn.db.insert(t.accessGrant).values({
      userId: user('montclar-hugues'),
      scope: 'subscription',
      subscriptionId: quercine,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    const elsewhere = await as('montclar-hugues', 'investor')
    expect(
      refusal(await searchVehicle(conn.db, elsewhere, quercine, '', register([]).source)),
    ).toEqual(expect.objectContaining({ status: 403 }))
    expect(
      refusal(
        await addVehicle(conn.db, elsewhere, quercine, {
          company: { registration: '900000033' },
          entityKind: 'operating',
        }),
      ),
    ).toEqual(expect.objectContaining({ status: 403 }))
    expect(value(await getVehicle(conn.db, elsewhere.rights, quercine)).adding).toBe(false)
    // Rights from two grants do not add up: a viewer of the group who prepares one order.
    await conn.db.insert(t.accessGrant).values({
      userId: user('lp3-contact'),
      scope: 'client_group',
      clientGroupId: QUERCINE,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    })
    const mixed = await as('lp3-contact', 'investor')
    expect(refusal(await searchVehicle(conn.db, mixed, quercine, '', register([]).source))).toEqual(
      expect.objectContaining({ status: 403 }),
    )
    expect(
      refusal(
        await addVehicle(conn.db, mixed, quercine, {
          foreign: { country: 'LU', registration: 'B 9', name: 'X Lux', legalForm: 'SA' },
          entityKind: 'operating',
        }),
      ),
    ).toEqual(expect.objectContaining({ status: 403 }))
    // An order no longer waiting for its vehicle is not searched for (nor the cap spent).
    const lp = await as('lp2-admin', 'investor')
    const chosen = await invited()
    await conn.db
      .update(t.subscription)
      .set({ status: 'cancelled' })
      .where(eq(t.subscription.id, chosen))
    expect(
      refusal(await searchVehicle(conn.db, lp, chosen, 'Montclar', register([]).source)),
    ).toEqual(expect.objectContaining({ status: 403 }))
    // A query over 100 characters asks nothing.
    expect(
      refusal(await searchVehicle(conn.db, lp, quercine, 'a'.repeat(101), register([]).source)),
    ).toEqual(expect.objectContaining({ status: 400, fields: { q: 'too_long' } }))
  })

  it('copies a demo company into the group and chooses it, in one transaction', async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    const before = await holdersOf(QUERCINE)
    const added = value(
      await addVehicle(conn.db, lp, id, {
        company: { registration: '900 000 058' },
        entityKind: 'holding',
      }),
    )
    const [sub] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
    expect([sub?.status, sub?.holderId]).toEqual(['vehicle_selected', added.holderId])
    const after = await holdersOf(QUERCINE)
    expect(after.length - before.length).toBe(1)
    const [holder] = await conn.db.select().from(t.holder).where(eq(t.holder.id, added.holderId))
    expect([holder?.type, holder?.mifidCategory, holder?.channelOfOrigin]).toEqual([
      'legal_entity',
      'retail',
      'institutional',
    ])
    const [org] = await conn.db
      .select()
      .from(t.organisation)
      .where(eq(t.organisation.id, holder?.organisationId as string))
    expect([org?.legalName, org?.registrationNumber, org?.parentGroupId]).toEqual([
      'Montclar Participations SARL',
      '900000058',
      QUERCINE,
    ])
    // The seat the demo's register gives, which « Vehicule » shows once chosen.
    expect(org?.address).toEqual({
      line1: '3 avenue de Chevêne',
      postalCode: '74000',
      city: 'Annecy',
      country: 'FR',
    })
    const [file] = await conn.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, added.holderId))
    expect(file?.status).toBe('draft')
    const blocks = await conn.db
      .select()
      .from(t.fileBlock)
      .where(eq(t.fileBlock.investorFileId, file?.id as string))
      .orderBy(t.fileBlock.version)
    // The register's block, then the kind the reader confirmed on top of it.
    expect(blocks.map((b) => [b.source, b.version, b.supersededAt !== null])).toEqual([
      ['registry', 1, true],
      ['holder', 2, false],
    ])
    expect(blocks[1]?.data).toMatchObject({
      registeredOn: '2016-06-08',
      activityCode: '64.20Z',
      entityKind: 'holding',
    })
    const lines = await conn.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectType, 'holder'),
          eq(t.timelineEvent.subjectId, added.holderId),
        ),
      )
    expect(lines.map((l) => l.action)).toEqual(['holder.created'])
    // The step now lists it, chosen.
    const read = value(await getVehicle(conn.db, lp.rights, id))
    expect(read.chosen).toBe(added.holderId)
    expect(read.entities.some((e) => e.holderId === added.holderId)).toBe(true)

    // The same company, in the same group, is the group's: the step selects it instead.
    const second = await invited()
    expect(
      refusal(
        await addVehicle(conn.db, lp, second, {
          company: { registration: '900000058' },
          entityKind: 'holding',
        }),
      ),
    ).toEqual({
      ok: false,
      status: 409,
      error: 'taken',
      fields: { company: 'in_group', holderId: added.holderId },
    })
    const found = value(
      await searchVehicle(conn.db, lp, second, 'participations', register([]).source),
    )
    expect(found.companies.map((c) => [c.name, c.reason, c.holderId])).toEqual([
      ['Montclar Participations SARL', 'in_group', added.holderId],
    ])
    // Known by its number, whatever the words or their order, and in the full list.
    const reworded = value(
      await searchVehicle(conn.db, lp, second, 'sarl montclar', register([]).source),
    )
    expect(reworded.companies.map((c) => [c.name, c.selectable, c.reason])).toEqual([
      ['Montclar Participations SARL', false, 'in_group'],
    ])
    const all = value(await searchVehicle(conn.db, lp, second, '', register([]).source))
    expect(all.companies.map((c) => [c.registration, c.reason, c.holderId])).toEqual([
      ['900000033', null, null],
      ['900000041', null, null],
      ['900000058', 'in_group', added.holderId],
    ])

    // It stays free for another group: the Montclar team copies it too.
    const theirs = await invited(MONTCLAR)
    const hugues = await as('montclar-hugues', 'investor')
    const copied = value(
      await addVehicle(conn.db, hugues, theirs, {
        company: { registration: '900000058' },
        entityKind: 'holding',
      }),
    )
    expect(copied.holderId).not.toBe(added.holderId)
    expect((await holdersOf(MONTCLAR)).map((h) => h.id)).toContain(copied.holderId)
  })

  it('refuses a real SIREN, a number the demo does not hold, and a refused choice, writing nothing', async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    const count = async () => (await holdersOf(QUERCINE)).length
    const n = await count()
    expect(
      refusal(
        await addVehicle(conn.db, lp, id, {
          company: { registration: '552 032 534' },
          entityKind: 'operating',
        }),
      ),
    ).toEqual({ ok: false, status: 409, error: 'taken', fields: { company: 'real_company' } })
    expect(
      refusal(
        await addVehicle(conn.db, lp, id, {
          company: { registration: '900000066' },
          entityKind: 'operating',
        }),
      ),
    ).toEqual(
      expect.objectContaining({ status: 400, fields: { 'company.registration': 'not_found' } }),
    )
    expect(
      refusal(
        await addVehicle(conn.db, lp, id, {
          company: { registration: '900000033' },
          entityKind: 'nonsense',
        }),
      ),
    ).toEqual(expect.objectContaining({ status: 400, fields: { entityKind: 'invalid' } }))
    // The act refuses (no class indicated): the entity created before it is rolled back.
    const noClass = await invited(QUERCINE, false)
    expect(
      refusal(
        await addVehicle(conn.db, lp, noClass, {
          company: { registration: '900000033' },
          entityKind: 'operating',
        }),
      ),
    ).toEqual(expect.objectContaining({ status: 400 }))
    expect(await count()).toBe(n)
    const [sub] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
    expect([sub?.status, sub?.holderId]).toEqual(['invited', null])
  })

  it('adds a foreign entity typed by hand, never a French one', async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    expect(
      refusal(
        await addVehicle(conn.db, lp, id, {
          foreign: { country: 'FR', registration: 'B 1', name: 'X', legalForm: 'SARL' },
          entityKind: 'operating',
        }),
      ),
    ).toEqual(
      expect.objectContaining({ status: 400, fields: { 'foreign.country': 'french_register' } }),
    )
    // A fictitious SIREN is a French company of the demo: searched, never typed under a country.
    expect(
      refusal(
        await addVehicle(conn.db, lp, id, {
          foreign: { country: 'LU', registration: '900 000 025', name: 'X', legalForm: 'SA' },
          entityKind: 'operating',
        }),
      ),
    ).toEqual(
      expect.objectContaining({
        status: 400,
        fields: { 'foreign.registration': 'french_register' },
      }),
    )
    expect(
      refusal(
        await addVehicle(conn.db, lp, id, {
          foreign: { country: 'LU', registration: ' ', name: 'Quercine Lux SARL' },
          entityKind: 'operating',
        }),
      ),
    ).toEqual(
      expect.objectContaining({
        status: 400,
        fields: { 'foreign.registration': 'required', 'foreign.legalForm': 'required' },
      }),
    )
    const added = value(
      await addVehicle(conn.db, lp, id, {
        foreign: {
          country: 'lu',
          registration: 'B 000017 (fictif)',
          name: 'Quercine Lux SARL',
          legalForm: 'Société à responsabilité limitée',
        },
        entityKind: 'holding',
      }),
    )
    const [org] = await conn.db
      .select({ jurisdiction: t.organisation.jurisdiction, name: t.organisation.legalName })
      .from(t.organisation)
      .innerJoin(t.holder, eq(t.holder.organisationId, t.organisation.id))
      .where(eq(t.holder.id, added.holderId))
    expect(org).toEqual({ jurisdiction: 'LU', name: 'Quercine Lux SARL' })
    const [block] = await conn.db
      .select({ source: t.fileBlock.source, data: t.fileBlock.data })
      .from(t.fileBlock)
      .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
      .where(eq(t.investorFile.holderId, added.holderId))
    expect(block).toMatchObject({
      source: 'holder',
      data: { country: 'LU', entityKind: 'holding' },
    })
    const [line] = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'file.block_saved'),
          eq(t.timelineEvent.holderId, added.holderId),
        ),
      )
    expect(line?.after).toEqual({
      kind: 'identity',
      version: 1,
      source: 'holder',
      entityKind: 'holding',
    })
    // The same number in the same country is the group's entity.
    const again = await invited()
    expect(
      refusal(
        await addVehicle(conn.db, lp, again, {
          foreign: {
            country: 'LU',
            registration: 'b000017 (FICTIF)',
            name: 'Autre',
            legalForm: 'SA',
          },
          entityKind: 'holding',
        }),
      ),
    ).toEqual(
      expect.objectContaining({ fields: { company: 'in_group', holderId: added.holderId } }),
    )
  })

  it('asks a foreign fund its type, and records an AIF declared (#790 point 5)', async () => {
    const lp = await as('lp2-admin', 'investor')
    const foreign = {
      country: 'LU',
      registration: 'B 000031 (fictif)',
      name: 'Brisenac Lux SCSp',
      legalForm: 'Société en commandite spéciale',
    }
    expect(
      refusal(
        await addVehicle(conn.db, lp, await invited(), { foreign, entityKind: 'investment_fund' }),
      ),
    ).toEqual(expect.objectContaining({ status: 400, fields: { fundType: 'required' } }))
    const added = value(
      await addVehicle(conn.db, lp, await invited(), {
        foreign,
        entityKind: 'investment_fund',
        fundType: 'aif',
      }),
    )
    const [row] = await conn.db
      .select({ declared: t.organisation.declaredRegulatedStatus, data: t.fileBlock.data })
      .from(t.holder)
      .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .innerJoin(t.investorFile, eq(t.investorFile.holderId, t.holder.id))
      .innerJoin(t.fileBlock, eq(t.fileBlock.investorFileId, t.investorFile.id))
      .where(eq(t.holder.id, added.holderId))
    expect(row).toMatchObject({
      declared: 'aif',
      data: { entityKind: 'investment_fund', fundType: 'aif' },
    })
  })
})
