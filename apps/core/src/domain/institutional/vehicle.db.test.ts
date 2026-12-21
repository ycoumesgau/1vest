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
import { aifStandingOf } from '../subscriptions/held'
import { act, createInstitutional } from '../subscriptions/service'
import { refusal, startLinkTo, value } from '../test-kit'
import { writer } from '../write'
import { chooseVehicle, getVehicle, proposedKind } from './vehicle'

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
const NEW_ORG = '7a1c0de0-0000-4000-8000-000000000001'
const NEW = '7a1c0de0-0000-4000-8000-000000000002'
const NEW_FILE = '7a1c0de0-0000-4000-8000-000000000003'
const OFFICER = '7a1c0de0-0000-4000-8000-000000000004'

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

describe('INV-60, the entity that subscribes (#573, step 3a)', () => {
  it('proposes a kind from the register: regulated, a holding activity, else operating', () => {
    expect(proposedKind(null, 'insurer')).toEqual({ kind: 'regulated', from: 'regulated' })
    expect(proposedKind('64.20Z', 'insurer')).toEqual({ kind: 'regulated', from: 'regulated' })
    expect(proposedKind('6420Z', null)).toEqual({ kind: 'holding', from: 'holding_activity' })
    expect(proposedKind('64.20Z', null)).toEqual({ kind: 'holding', from: 'holding_activity' })
    expect(proposedKind('70.10Z', null)).toEqual({ kind: 'operating', from: null })
    expect(proposedKind(null, null)).toEqual({ kind: 'operating', from: null })
  })

  it("lists the group's entities the reader reaches, with the register's facts and the file", async () => {
    const id = await invited()
    const read = value(await getVehicle(conn.db, await rightsOf('lp2-admin', 'investor'), id))
    expect(read.chosen).toBe(null)
    expect(read.choosing).toBe(true)
    expect(read.entities.map((e) => e.name)).toEqual([
      'Quercine Participations',
      'Quercine Retraite',
      'Quercine Vie',
    ])
    const [fresh, , vie] = read.entities
    expect(fresh).toEqual({
      holderId: NEW,
      name: 'Quercine Participations',
      legalForm: 'SAS',
      registration: { number: '900000099', siren: true },
      registeredOn: '2019-03-04',
      address: {
        line1: '1 rue de la Démonstration',
        postalCode: '75008',
        city: 'Paris',
        country: 'FR',
      },
      officers: [{ name: 'Élise Quercine', civility: 'Mme', role: 'president' }],
      file: {
        status: 'draft',
        approvedAt: null,
        nextReviewAt: null,
        sentAt: null,
        rejectedAt: null,
      },
      withheld: false,
      kind: null,
      fundType: null,
      fundConfirmed: false,
      proposed: { kind: 'holding', from: 'holding_activity' },
      open: true,
    })
    expect(vie?.file?.status).toBe('approved')
    expect(vie?.file?.nextReviewAt).toBe('2030-06-10')
    expect(vie?.proposed).toEqual({ kind: 'regulated', from: 'regulated' })
    expect(vie?.open).toBe(false)
    // Another group's entity is never listed.
    expect(read.entities.some((e) => e.holderId === SC)).toBe(false)
  })

  it('reads Corbélie Participations SAS as D1 v269 `Vehicule` draws it', async () => {
    const sales = await as('staff-sales', 'backoffice')
    const sub = value(
      await createInstitutional(conn.db, sales, {
        clientGroupId: seedId('organisation', 'montclar-group'),
        fundId: SCALE_UP_IV,
        amount: 500_000_000,
      }),
    )
    const read = value(
      await getVehicle(conn.db, await rightsOf('montclar-hugues', 'investor'), sub.id),
    )
    // « SIREN (fictif) 900 000 017 · immatriculée le 14/05/2014 », « Hugues Montclar, président »,
    // « Proposé à partir du registre : activité de holding », « Dossier à constituer ».
    expect(read.entities.map((e) => e.name)).toEqual([
      'Corbélie Participations SAS',
      'SC Montclar Patrimoine',
    ])
    expect(read.entities[0]).toMatchObject({
      registration: { number: '900000017', siren: true },
      registeredOn: '2014-05-14',
      officers: [
        { name: 'Hugues Montclar', civility: 'M.', role: 'president' },
        { name: 'Aurélie Montclar', civility: 'Mme', role: 'chief_executive' },
      ],
      file: { status: 'draft', approvedAt: null },
      kind: null,
      proposed: { kind: 'holding', from: 'holding_activity' },
      // Hugues administers the team and prepares (the owner, 7 December 2026): he fills the file.
      open: true,
    })
  })

  it('answers 404 to another audience, a reader of none, a retail order', async () => {
    const id = await invited()
    expect(
      refusal(await getVehicle(conn.db, await rightsOf('staff-sales', 'backoffice'), id)),
    ).toEqual(expect.objectContaining({ status: 404 }))
    expect(
      refusal(await getVehicle(conn.db, await rightsOf('lp-montclar-hugues', 'investor'), id)),
    ).toEqual(expect.objectContaining({ status: 404 }))
    const [retail] = await conn.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.channel, 'advised'))
      .limit(1)
    expect(
      refusal(
        await getVehicle(conn.db, await rightsOf('lp2-admin', 'investor'), retail?.id as string),
      ),
    ).toEqual(expect.objectContaining({ status: 404 }))
  })

  it('a reader whose grant covers one order lists no entity and cannot choose', async () => {
    const id = await invited()
    // Another group's contact: nothing of Groupe Quercine but this order (a signatory of its
    // entities reaches them by its holder grants, and lists them).
    await conn.db.insert(t.accessGrant).values({
      userId: user('lp3-contact'),
      scope: 'subscription',
      subscriptionId: id,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    })
    const read = value(await getVehicle(conn.db, await rightsOf('lp3-contact', 'investor'), id))
    expect(read.entities).toEqual([])
    expect(read.choosing).toBe(false)
  })

  it('refuses an entity of the group to a preparer of one order, who reaches none of them', async () => {
    const id = await invited()
    // An outside adviser's grant: one order, preparer; no grant on the group or its entities.
    await conn.db.insert(t.accessGrant).values({
      userId: user('lp3-contact'),
      scope: 'subscription',
      subscriptionId: id,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    const one = await as('lp3-contact', 'investor')
    expect(
      refusal(await chooseVehicle(conn.db, one, id, { holderId: NEW, entityKind: 'holding' })),
    ).toEqual(expect.objectContaining({ status: 400, fields: { holderId: 'not_in_the_group' } }))
    const [sub] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
    expect([sub?.status, sub?.holderId]).toEqual(['invited', null])
    // Nor is the step theirs: with no entity to choose, it could never be completed.
    const read = value(await getVehicle(conn.db, one.rights, id))
    expect([read.entities, read.choosing]).toEqual([[], false])
  })

  it("writes no kind for a reader who may not fill the entity's file, nor shows a draft's", async () => {
    const before = await conn.db
      .select({ id: t.fileBlock.id, data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, NEW_FILE), isNull(t.fileBlock.supersededAt)))
    // A viewer of the group who prepares this order: the vehicle is theirs to choose, the
    // entity's file is not theirs to fill (`file.fill`), nor to read (`file.read`); its state is
    // (`file.status`, #721 point 10 b).
    await conn.db.insert(t.accessGrant).values([
      {
        userId: user('lp2-signatory-1'),
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'viewer',
        startsAt: new Date('2026-01-01'),
      },
    ])
    const other = await invited()
    await conn.db.insert(t.accessGrant).values({
      userId: user('lp2-signatory-1'),
      scope: 'subscription',
      subscriptionId: other,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    })
    const reader = await as('lp2-signatory-1', 'investor')
    const read = value(await getVehicle(conn.db, reader.rights, other))
    const fresh = read.entities.find((e) => e.holderId === NEW)
    // The register's facts are public; the kind a draft declares is its content, not shown.
    expect([fresh?.registeredOn, fresh?.kind]).toEqual(['2019-03-04', null])
    // Its state, not open to them: the kind they would choose is not written (`file.fill`).
    expect([fresh?.file?.status, fresh?.withheld, fresh?.open]).toEqual(['draft', false, false])
    // Its preparer, who fills it, finds it open.
    const preparer = value(
      await getVehicle(conn.db, await rightsOf('lp2-admin', 'investor'), other),
    )
    expect(preparer.entities.find((e) => e.holderId === NEW)?.open).toBe(true)
    value(await chooseVehicle(conn.db, reader, other, { holderId: NEW, entityKind: 'association' }))
    const after = await conn.db
      .select({ id: t.fileBlock.id, data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, NEW_FILE), isNull(t.fileBlock.supersededAt)))
    expect(after).toEqual(before)
  })

  it('refuses a choice with no kind, an unknown kind, an entity out of reach', async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    expect(refusal(await chooseVehicle(conn.db, lp, id, { holderId: VIE }))).toEqual(
      expect.objectContaining({ status: 400, fields: { entityKind: 'required' } }),
    )
    expect(
      refusal(await chooseVehicle(conn.db, lp, id, { holderId: VIE, entityKind: 'trust' })),
    ).toEqual(expect.objectContaining({ status: 400, fields: { entityKind: 'invalid' } }))
    expect(refusal(await chooseVehicle(conn.db, lp, id, { entityKind: 'holding' }))).toEqual(
      expect.objectContaining({ status: 400, fields: { holderId: 'required' } }),
    )
    expect(
      refusal(await chooseVehicle(conn.db, lp, id, { holderId: SC, entityKind: 'holding' })),
    ).toEqual(expect.objectContaining({ status: 400, fields: { holderId: 'not_in_the_group' } }))
    expect(
      refusal(
        await chooseVehicle(conn.db, lp, id, { holderId: 'not-an-id', entityKind: 'holding' }),
      ),
    ).toEqual(expect.objectContaining({ status: 400, fields: { holderId: 'invalid' } }))
    // A person of the group is no entity: the list never shows one, nor does the choice take it.
    const someone = '7a1c0de0-0000-4000-8000-000000000005'
    await conn.db.insert(t.holder).values({
      id: someone,
      type: 'person',
      personId: OFFICER,
      channelOfOrigin: 'institutional',
      clientGroupId: GROUP,
    })
    try {
      expect(
        refusal(await chooseVehicle(conn.db, lp, id, { holderId: someone, entityKind: 'other' })),
      ).toEqual(expect.objectContaining({ status: 400, fields: { holderId: 'not_in_the_group' } }))
    } finally {
      await conn.db.delete(t.holder).where(eq(t.holder.id, someone))
    }
    const [sub] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
    expect(sub?.status).toBe('invited')
    expect(sub?.holderId).toBe(null)
  })

  it('chooses the entity with the class 1vest indicated, and writes its kind to an open file', async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    expect(
      value(await chooseVehicle(conn.db, lp, id, { holderId: NEW, entityKind: 'holding' })),
    ).toEqual({
      holderId: NEW,
    })
    const [sub] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
    expect(sub?.status).toBe('vehicle_selected')
    expect(sub?.holderId).toBe(NEW)
    expect(sub?.shareClassId).toBe(CLASS_I)
    const identity = await conn.db
      .select()
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, NEW_FILE), eq(t.fileBlock.kind, 'identity')))
    const current = identity.filter((b) => b.supersededAt === null)
    expect(current).toHaveLength(1)
    expect(current[0]?.version).toBe(2)
    expect(current[0]?.data).toEqual(
      expect.objectContaining({ entityKind: 'holding', registeredOn: '2019-03-04' }),
    )
    expect(current[0]?.enteredBy).toBe(user('lp2-admin'))
    const [line] = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, NEW_FILE),
          eq(t.timelineEvent.action, 'file.block_saved'),
        ),
      )
    expect(line?.after).toEqual({
      kind: 'identity',
      version: 2,
      source: 'holder',
      entityKind: 'holding',
    })
    // Read again: the kind is declared; the choice is made.
    const read = value(await getVehicle(conn.db, await rightsOf('lp2-admin', 'investor'), id))
    expect(read.chosen).toBe(NEW)
    expect(read.choosing).toBe(false)
    expect(read.entities.find((e) => e.holderId === NEW)?.kind).toBe('holding')
    // A viewer of the group reads the vehicle, never the kind the file declares (`file.read`).
    await conn.db.insert(t.accessGrant).values({
      userId: user('lp2-signatory-2'),
      scope: 'client_group',
      clientGroupId: GROUP,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    })
    const viewed = value(
      await getVehicle(conn.db, await rightsOf('lp2-signatory-2', 'investor'), id),
    )
    expect(viewed.entities.find((e) => e.holderId === NEW)?.kind).toBe(null)
    // The same kind again on another order writes no new version.
    const again = await invited()
    value(await chooseVehicle(conn.db, lp, again, { holderId: NEW, entityKind: 'holding' }))
    const versions = await conn.db
      .select({ v: t.fileBlock.version })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, NEW_FILE),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    expect(versions).toEqual([{ v: 2 }])
  })

  it('asks an investment fund its type, and records an AIF declared for compliance (#790 point 5)', async () => {
    const lp = await as('lp2-admin', 'investor')
    const choose = async (fundType?: string, entityKind = 'investment_fund') =>
      chooseVehicle(conn.db, lp, await invited(), { holderId: NEW, entityKind, fundType })
    expect(refusal(await choose())).toEqual(
      expect.objectContaining({ status: 400, fields: { fundType: 'required' } }),
    )
    expect(refusal(await choose('sicav'))).toEqual(
      expect.objectContaining({ status: 400, fields: { fundType: 'invalid' } }),
    )
    const now = async () => {
      const [block] = await conn.db
        .select({ data: t.fileBlock.data })
        .from(t.fileBlock)
        .where(
          and(
            eq(t.fileBlock.investorFileId, NEW_FILE),
            eq(t.fileBlock.kind, 'identity'),
            isNull(t.fileBlock.supersededAt),
          ),
        )
      const [org] = await conn.db
        .select({ declared: t.organisation.declaredRegulatedStatus })
        .from(t.organisation)
        .where(eq(t.organisation.id, NEW_ORG))
      return { fundType: block?.data.fundType ?? null, declared: org?.declared ?? null }
    }
    // An AIF: the file says it, and the entity declares the status compliance confirms (BO-42).
    value(await choose('aif'))
    expect(await now()).toEqual({ fundType: 'aif', declared: 'aif' })
    const read = value(
      await getVehicle(conn.db, await rightsOf('lp2-admin', 'investor'), await invited()),
    )
    expect(read.entities.find((e) => e.holderId === NEW)?.fundType).toBe('aif')
    // A UCITS: its type, no status declared.
    value(await choose('ucits'))
    expect(await now()).toEqual({ fundType: 'ucits', declared: null })
    // Another kind: the type goes, whatever was sent with it.
    value(await choose('aif'))
    value(await choose('ucits', 'holding'))
    expect(await now()).toEqual({ fundType: null, declared: null })
    // A declaration compliance set aside stays as it read it (the column is never erased).
    value(await choose('aif'))
    // Until compliance's review, the journey takes the declaration (INV-67, #790 point 5).
    expect(await aifStandingOf(conn.db, NEW)).toBe('declared')
    const [file] = await conn.db
      .select({ holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, NEW_FILE))
    await conn.db.insert(t.timelineEvent).values({
      subjectType: 'holder',
      subjectId: NEW,
      holderId: file?.holderId as string,
      actorUserId: user('staff-compliance'),
      action: 'file.regulated_status_set_aside',
      source: 'in_app',
      after: {},
      visibleToClient: 'no',
    })
    // Set aside: the class's minimum applies again.
    expect(await aifStandingOf(conn.db, NEW)).toBeNull()
    value(await choose('ucits'))
    expect(await now()).toEqual({ fundType: 'ucits', declared: 'aif' })
    const after = value(
      await getVehicle(conn.db, await rightsOf('lp2-admin', 'investor'), await invited()),
    )
    expect(after.entities.find((e) => e.holderId === NEW)?.fundConfirmed).toBe(false)
    // A status compliance confirmed stays as it is.
    await conn.db
      .update(t.organisation)
      .set({ regulatedStatus: 'aif', declaredRegulatedStatus: 'aif' })
      .where(eq(t.organisation.id, NEW_ORG))
    try {
      value(await choose('other'))
      expect(await now()).toEqual({ fundType: 'other', declared: 'aif' })
      expect(await aifStandingOf(conn.db, NEW)).toBe('confirmed')
    } finally {
      await conn.db
        .update(t.organisation)
        .set({ regulatedStatus: null, declaredRegulatedStatus: null })
        .where(eq(t.organisation.id, NEW_ORG))
      value(await choose(undefined, 'holding'))
    }
  })

  it("leaves an approved file's identity as it is", async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    const [file] = await conn.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, RETRAITE), eq(t.investorFile.isCurrent, 'yes')))
    const before = await conn.db
      .select({ id: t.fileBlock.id })
      .from(t.fileBlock)
      .where(eq(t.fileBlock.investorFileId, file?.id as string))
    value(await chooseVehicle(conn.db, lp, id, { holderId: RETRAITE, entityKind: 'holding' }))
    const after = await conn.db
      .select({ id: t.fileBlock.id })
      .from(t.fileBlock)
      .where(eq(t.fileBlock.investorFileId, file?.id as string))
    expect(after).toEqual(before)
    const [sub] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
    expect(sub?.holderId).toBe(RETRAITE)
  })

  it('refuses a choice to a viewer, and once the vehicle is chosen', async () => {
    const id = await invited()
    await conn.db.insert(t.accessGrant).values({
      userId: user('lp2-signatory-2'),
      scope: 'client_group',
      clientGroupId: GROUP,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    })
    const viewer = await as('lp2-signatory-2', 'investor')
    const read = value(await getVehicle(conn.db, viewer.rights, id))
    expect(read.choosing).toBe(false)
    expect(
      refusal(await chooseVehicle(conn.db, viewer, id, { holderId: VIE, entityKind: 'regulated' })),
    ).toEqual(expect.objectContaining({ status: 403 }))
    const lp = await as('lp2-admin', 'investor')
    value(await chooseVehicle(conn.db, lp, id, { holderId: VIE, entityKind: 'regulated' }))
    expect(
      refusal(
        await chooseVehicle(conn.db, lp, id, { holderId: RETRAITE, entityKind: 'regulated' }),
      ),
    ).toEqual(expect.objectContaining({ status: 409 }))
  })

  it("shows a viewer of the group each file's state, and a kind once validated or in review", async () => {
    const id = await invited()
    // A viewer of the group (who handed over keeps one, #611): `holder.read` and `file.status`
    // (#721 point 10 b), not `file.read`.
    const [grant] = await conn.db
      .insert(t.accessGrant)
      .values({
        userId: user('lp3-contact'),
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'viewer',
        startsAt: new Date('2026-01-01'),
      })
      .returning({ id: t.accessGrant.id })
    const kinds = async (key: string) =>
      Object.fromEntries(
        value(await getVehicle(conn.db, await rightsOf(key, 'investor'), id)).entities.map((e) => [
          e.holderId,
          e.kind,
        ]),
      )
    // Quercine Participations' draft declares « holding », by its preparer's choice on another
    // order (the test stands alone: the kind is written here, again if already).
    value(
      await chooseVehicle(conn.db, await as('lp2-admin', 'investor'), await invited(), {
        holderId: NEW,
        entityKind: 'holding',
      }),
    )
    try {
      const read = value(await getVehicle(conn.db, await rightsOf('lp3-contact', 'investor'), id))
      const full = value(await getVehicle(conn.db, await rightsOf('lp2-admin', 'investor'), id))
      expect(read.entities.length).toBeGreaterThan(0)
      // Each file's state as the preparer reads it, nothing withheld.
      expect(read.entities.map((e) => [e.holderId, e.file, e.withheld])).toEqual(
        full.entities.map((e) => [e.holderId, e.file, false]),
      )
      // A draft's kind is its content: its preparer reads it, the viewer none.
      const preparer = await kinds('lp2-admin')
      expect(preparer[NEW]).toBe('holding')
      expect((await kinds('lp3-contact'))[NEW]).toBe(null)
      // Validated or in review, the kind shows in line, as to a reader of the file
      // (`VehiculeEtats`); a draft, information requested or a review due, not.
      for (const [status, shown] of [
        ['approved', true],
        ['in_review', true],
        ['submitted', true],
        ['info_requested', false],
        ['update_due', false],
        ['restricted', false],
      ] as const) {
        await conn.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, NEW_FILE))
        expect([status, (await kinds('lp3-contact'))[NEW]]).toEqual([
          status,
          shown ? 'holding' : null,
        ])
      }
    } finally {
      await conn.db
        .update(t.investorFile)
        .set({ status: 'draft' })
        .where(eq(t.investorFile.id, NEW_FILE))
      await conn.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
    }
  })

  it('tells an entity without a file from one whose state is withheld', async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    const org = '7a1c0de0-0000-4000-8000-000000000011'
    const none = '7a1c0de0-0000-4000-8000-000000000012'
    await conn.db.insert(t.organisation).values({
      id: org,
      kind: 'legal_entity',
      legalName: 'Quercine Holding',
      jurisdiction: 'FR',
      parentGroupId: GROUP,
    })
    await conn.db.insert(t.holder).values({
      id: none,
      type: 'legal_entity',
      organisationId: org,
      channelOfOrigin: 'institutional',
      clientGroupId: GROUP,
    })
    try {
      const read = value(await getVehicle(conn.db, lp.rights, id))
      const entity = read.entities.find((e) => e.holderId === none)
      expect([entity?.file, entity?.withheld, entity?.open]).toEqual([null, false, true])
    } finally {
      await conn.db.delete(t.holder).where(eq(t.holder.id, none))
      await conn.db.delete(t.organisation).where(eq(t.organisation.id, org))
    }
  })

  it('answers a reader whose grant was revoked as for an order not found', async () => {
    const id = await invited()
    const [grant] = await conn.db
      .insert(t.accessGrant)
      .values({
        userId: user('lp3-contact'),
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'preparer',
        startsAt: new Date('2026-01-01'),
      })
      .returning({ id: t.accessGrant.id })
    try {
      expect(
        value(await getVehicle(conn.db, await rightsOf('lp3-contact', 'investor'), id)).choosing,
      ).toBe(true)
      await conn.db
        .update(t.accessGrant)
        .set({ revokedAt: new Date() })
        .where(eq(t.accessGrant.id, grant?.id as string))
      const gone = await as('lp3-contact', 'investor')
      expect(
        refusal(await chooseVehicle(conn.db, gone, id, { holderId: VIE, entityKind: 'regulated' })),
      ).toEqual(expect.objectContaining({ status: 404 }))
    } finally {
      await conn.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
    }
  })

  it('refuses a restricted entity to an outside adviser, who reads its state (#721 point 10)', async () => {
    const id = await invited()
    // An outside adviser's grants: the group read, its files' state; the order prepared.
    const grants = await conn.db
      .insert(t.accessGrant)
      .values([
        {
          userId: user('lp3-contact'),
          scope: 'client_group' as const,
          clientGroupId: GROUP,
          role: 'viewer' as const,
          startsAt: new Date('2026-01-01'),
        },
        {
          userId: user('lp3-contact'),
          scope: 'subscription' as const,
          subscriptionId: id,
          role: 'preparer' as const,
          startsAt: new Date('2026-01-01'),
        },
      ])
      .returning({ id: t.accessGrant.id })
    const [retraite] = await conn.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, RETRAITE), eq(t.investorFile.isCurrent, 'yes')))
    try {
      await conn.db
        .update(t.investorFile)
        .set({ status: 'restricted' })
        .where(eq(t.investorFile.id, retraite?.id as string))
      const adviser = await as('lp3-contact', 'investor')
      const read = value(await getVehicle(conn.db, adviser.rights, id))
      const seen = read.entities.find((e) => e.holderId === RETRAITE)
      expect([read.choosing, seen?.file?.status, seen?.withheld]).toEqual([
        true,
        'restricted',
        false,
      ])
      // The act refuses it, as the list shows it: nothing chosen.
      const answer = await chooseVehicle(conn.db, adviser, id, {
        holderId: RETRAITE,
        entityKind: 'regulated',
      })
      expect(refusal(answer)).toEqual(
        expect.objectContaining({ status: 409, error: 'wrong_status', current: 'file_restricted' }),
      )
      const [still] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
      expect([still?.status, still?.holderId]).toEqual(['invited', null])
    } finally {
      await conn.db
        .update(t.investorFile)
        .set({ status: retraite?.status })
        .where(eq(t.investorFile.id, retraite?.id as string))
      for (const g of grants) await conn.db.delete(t.accessGrant).where(eq(t.accessGrant.id, g.id))
    }
  })

  it('says when and by whom the vehicle was chosen, when a file went to review, and refuses a restricted entity (D1 v271)', async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    const before = value(await getVehicle(conn.db, lp.rights, id))
    expect([before.chosenAt, before.chosenBy]).toEqual([null, null])
    // A file in review: the day of its last submission, an update's after a first one.
    const [vie] = await conn.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, VIE), eq(t.investorFile.isCurrent, 'yes')))
    const [retraite] = await conn.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, RETRAITE), eq(t.investorFile.isCurrent, 'yes')))
    const [fresh] = await conn.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, NEW), eq(t.investorFile.isCurrent, 'yes')))
    const line = (subjectId: string, action: string, occurredAt: Date) => ({
      subjectType: 'investor_file',
      subjectId,
      actorUserId: user('lp2-admin'),
      source: 'in_app' as const,
      action,
      occurredAt,
    })
    try {
      await conn.db
        .update(t.investorFile)
        .set({ status: 'in_review' })
        .where(eq(t.investorFile.id, vie?.id as string))
      await conn.db
        .insert(t.timelineEvent)
        .values([
          line(vie?.id as string, 'file.submitted', new Date('2026-10-02T08:00:00Z')),
          line(vie?.id as string, 'file.update_submitted', new Date('2026-11-24T08:00:00Z')),
          line(vie?.id as string, 'file.block_saved', new Date('2026-11-25T08:00:00Z')),
          line(retraite?.id as string, 'file.submitted', new Date('2026-11-26T08:00:00Z')),
          line(fresh?.id as string, 'file.submitted', new Date('2026-11-20T08:00:00Z')),
        ])
      await conn.db
        .update(t.investorFile)
        .set({ status: 'submitted' })
        .where(eq(t.investorFile.id, fresh?.id as string))
      await conn.db
        .update(t.investorFile)
        .set({ status: 'restricted' })
        .where(eq(t.investorFile.id, retraite?.id as string))
      const read = value(await getVehicle(conn.db, lp.rights, id))
      const fileOf = (h: string) => read.entities.find((e) => e.holderId === h)?.file
      expect(fileOf(VIE)?.sentAt).toEqual(new Date('2026-11-24T08:00:00Z'))
      // Restricted, or never submitted: no day of review.
      expect(fileOf(RETRAITE)?.status).toBe('restricted')
      expect(fileOf(RETRAITE)?.sentAt).toBe(null)
      // Submitted, not yet taken into review: sent all the same.
      expect(fileOf(NEW)?.sentAt).toEqual(new Date('2026-11-20T08:00:00Z'))
      // A review 1vest reopened itself is no sending: no day, nothing of its line.
      await conn.db
        .insert(t.timelineEvent)
        .values(line(vie?.id as string, 'file.review_reopened', new Date('2026-12-01T08:00:00Z')))
      const reopened = value(await getVehicle(conn.db, lp.rights, id))
      expect(reopened.entities.find((e) => e.holderId === VIE)?.file?.sentAt).toBe(null)
      // The answers to 1vest's requests send it back: that day.
      await conn.db
        .insert(t.timelineEvent)
        .values(line(vie?.id as string, 'file.info_received', new Date('2026-12-03T08:00:00Z')))
      const answered = value(await getVehicle(conn.db, lp.rights, id))
      expect(answered.entities.find((e) => e.holderId === VIE)?.file?.sentAt).toEqual(
        new Date('2026-12-03T08:00:00Z'),
      )
      // A reader who may not choose learns nothing of the file's state from a refusal.
      const [peek] = await conn.db
        .insert(t.accessGrant)
        .values({
          userId: user('lp3-contact'),
          scope: 'client_group',
          clientGroupId: GROUP,
          role: 'viewer',
          startsAt: new Date('2026-01-01'),
        })
        .returning({ id: t.accessGrant.id })
      try {
        const viewer = await as('lp3-contact', 'investor')
        const refused = refusal(
          await chooseVehicle(conn.db, viewer, id, { holderId: RETRAITE, entityKind: 'regulated' }),
        )
        expect(refused).toEqual(expect.objectContaining({ status: 403 }))
        expect(typeof refused === 'object' && 'current' in refused).toBe(false)
      } finally {
        await conn.db.delete(t.accessGrant).where(eq(t.accessGrant.id, peek?.id as string))
      }
      // « Restreinte »: its entity is not chosen, nothing written.
      expect(
        refusal(
          await chooseVehicle(conn.db, lp, id, { holderId: RETRAITE, entityKind: 'regulated' }),
        ),
      ).toEqual(expect.objectContaining({ status: 409, current: 'file_restricted' }))
      const [still] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
      expect([still?.status, still?.holderId]).toEqual(['invited', null])
    } finally {
      await conn.db
        .update(t.investorFile)
        .set({ status: vie?.status })
        .where(eq(t.investorFile.id, vie?.id as string))
      await conn.db
        .update(t.investorFile)
        .set({ status: retraite?.status })
        .where(eq(t.investorFile.id, retraite?.id as string))
      await conn.db
        .update(t.investorFile)
        .set({ status: fresh?.status })
        .where(eq(t.investorFile.id, fresh?.id as string))
    }
    // Chosen: when, and the name other members see of who chose, for any reader of the order.
    value(await chooseVehicle(conn.db, lp, id, { holderId: VIE, entityKind: 'regulated' }))
    const [admin] = await conn.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, user('lp2-admin')))
    await conn.db.insert(t.accessGrant).values({
      userId: user('lp2-signatory-2'),
      scope: 'client_group',
      clientGroupId: GROUP,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    })
    const after = value(
      await getVehicle(conn.db, await rightsOf('lp2-signatory-2', 'investor'), id),
    )
    const [chosen] = await conn.db
      .select({ at: t.timelineEvent.occurredAt })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, id),
          eq(t.timelineEvent.action, 'subscription.vehicle_selected'),
        ),
      )
    expect(after.chosen).toBe(VIE)
    expect(after.chosenBy).toBe(admin?.name)
    expect(after.chosenAt).toEqual(chosen?.at)
    // Who chose reads it as theirs; anyone else does not.
    expect(after.chosenByYou).toBe(false)
    expect(value(await getVehicle(conn.db, lp.rights, id)).chosenByYou).toBe(true)
  })

  it('shows a refused file with its day, never chosen (D1 v276, #723 point 14)', async () => {
    const id = await invited()
    const lp = await as('lp2-admin', 'investor')
    const [retraite] = await conn.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, RETRAITE), eq(t.investorFile.isCurrent, 'yes')))
    const refused = (occurredAt: Date) => ({
      subjectType: 'investor_file',
      subjectId: retraite?.id as string,
      actorUserId: user('staff-compliance'),
      source: 'in_app' as const,
      action: 'file.rejected',
      occurredAt,
    })
    // The timeline is append-only: these lines stay, on a file restored after.
    await conn.db
      .insert(t.timelineEvent)
      .values([
        refused(new Date('2026-10-02T08:00:00Z')),
        refused(new Date('2026-11-18T09:30:00Z')),
      ])
    try {
      await conn.db
        .update(t.investorFile)
        .set({ status: 'rejected' })
        .where(eq(t.investorFile.id, retraite?.id as string))
      const read = value(await getVehicle(conn.db, lp.rights, id))
      const seen = read.entities.find((e) => e.holderId === RETRAITE)
      // The latest decision's day, never its reason; closed to its preparer.
      expect(seen?.file?.status).toBe('rejected')
      expect(seen?.file?.rejectedAt).toEqual(new Date('2026-11-18T09:30:00Z'))
      expect(seen?.open).toBe(false)
      // Any other status carries no day of refusal.
      expect(
        read.entities.filter((e) => e.holderId !== RETRAITE).map((e) => e.file?.rejectedAt ?? null),
      ).toEqual(read.entities.filter((e) => e.holderId !== RETRAITE).map(() => null))
      // Never chosen: the act refuses it, nothing written.
      expect(
        refusal(
          await chooseVehicle(conn.db, lp, id, { holderId: RETRAITE, entityKind: 'regulated' }),
        ),
      ).toEqual(
        expect.objectContaining({ status: 409, error: 'wrong_status', current: 'file_rejected' }),
      )
      const [still] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
      expect([still?.status, still?.holderId]).toEqual(['invited', null])
    } finally {
      await conn.db
        .update(t.investorFile)
        .set({ status: retraite?.status })
        .where(eq(t.investorFile.id, retraite?.id as string))
    }
    // Its refusal lines stay in the timeline: restored, the file carries no day of refusal.
    const restored = value(await getVehicle(conn.db, lp.rights, id))
    expect(restored.entities.find((e) => e.holderId === RETRAITE)?.file?.rejectedAt).toBe(null)
  })

  it('uses no class when 1vest indicated none: the choice is refused, nothing written', async () => {
    const id = await invited(false)
    const lp = await as('lp2-admin', 'investor')
    expect(
      refusal(await chooseVehicle(conn.db, lp, id, { holderId: NEW, entityKind: 'operating' })),
    ).toEqual(expect.objectContaining({ status: 400 }))
    const [current] = await conn.db
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, NEW_FILE),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    expect((current?.data as { entityKind?: string } | undefined)?.entityKind).toBe('holding')
  })
})
