import { and, eq, isNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getEntityRegister } from '../institutional/entity-register'
import type { RegisterSource } from '../registry/recherche-entreprises'
import type { RegistryCompany } from '../registry/types'
import { seedId } from '../seed/ids'
import { createDraft } from '../subscriptions/service'
import { startOptions } from '../subscriptions/start-options'
import { type Kit, openKit, refusal, value } from '../test-kit'
import { addFirmCompany, searchFirmCompanies } from './firm-companies'

/**
 * PAR-22 « Ajouter une société » in `core` (#1245 points a and c): an adviser finds and adds a
 * company of a client the firm follows, then starts its subscription as a person's.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const holder = (key: string) => seedId('holder', key)
const user = (key: string) => seedId('user', key)
const LESCURE = holder('client-lescure')
const SANTERRE_SAS = holder('company-santerre-participations')
const LESCURE_SAS = '900000074'
const LESTRADE_SAS = '900000082'

const julien = () => kit.as(user('adviser'), 'partner')
const nadia = () => kit.as(user('adviser-admin'), 'partner')
const outsider = () => kit.as(user('other-adviser'), 'partner')

/** The register, faked: what it was asked, and what it answers. */
function register(answers: RegistryCompany[]) {
  const asked: string[] = []
  const source: RegisterSource = {
    async search(q) {
      asked.push(q)
      return answers
    },
    async lookup(siren) {
      asked.push(siren)
      return answers.find((c) => c.registrationNumber === siren) ?? null
    },
  }
  return { source, asked }
}

const realOne: RegistryCompany = {
  registrationNumber: '552032534',
  legalName: 'LESCURE',
  legalForm: null,
  legalFormCode: '5710',
  registeredOn: '1990-01-01',
  activityCode: '70.10Z',
  address: { line1: '', postalCode: '75001', city: 'Paris', country: 'FR' },
  officers: [],
  shareCapital: null,
  active: true,
}

const searchesBy = async (userId: string) =>
  (
    await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.actorUserId, userId),
          eq(t.timelineEvent.action, 'vehicle.company_searched'),
        ),
      )
  )[0]?.n

describe("PAR-22 « Ajouter une société »: the search for a client's company", () => {
  it("lists the firm's demo companies with no query, the register not asked", async () => {
    const { source, asked } = register([realOne])
    const found = value(await searchFirmCompanies(kit.db, await julien(), LESCURE, '', source))
    expect(asked).toEqual([])
    expect(found.registerUnavailable).toBe(false)
    const lescure = found.companies.find((c) => c.registration === LESCURE_SAS)
    expect(lescure).toMatchObject({
      origin: 'demo',
      name: 'Lescure Participations SAS',
      president: { name: 'Thibault Lescure', personId: seedId('person', 'client-lescure') },
      proposed: { kind: 'holding' },
      selectable: true,
      reason: null,
    })
    // The register names another legal representative: shown, not added for this client.
    const lestrade = found.companies.find((c) => c.registration === LESTRADE_SAS)
    expect(lestrade).toMatchObject({ selectable: false, reason: 'not_client_officer' })
    // Another client's person is named, never identified.
    expect(lestrade?.president).toEqual({ name: 'Capucine Lestrade', personId: null })
  })

  it('never shows a company whose president another firm follows', async () => {
    const LESTRADE = holder('client-lestrade')
    const [before] = await kit.db
      .select({ firm: t.holder.adviserFirmId, household: t.holder.householdId })
      .from(t.holder)
      .where(eq(t.holder.id, LESTRADE))
    await kit.db
      .update(t.holder)
      .set({ adviserFirmId: seedId('organisation', 'firm-lormel'), householdId: null })
      .where(eq(t.holder.id, LESTRADE))
    const { source } = register([])
    const found = value(await searchFirmCompanies(kit.db, await julien(), LESCURE, '', source))
    expect(found.companies.map((c) => c.registration)).toEqual([LESCURE_SAS])
    await kit.db
      .update(t.holder)
      .set({ adviserFirmId: before?.firm as string, householdId: before?.household ?? null })
      .where(eq(t.holder.id, LESTRADE))
  })

  it('asks the register for a name, lists its real companies never added, and counts it', async () => {
    const before = await searchesBy(user('adviser'))
    const { source, asked } = register([realOne])
    const found = value(
      await searchFirmCompanies(kit.db, await julien(), LESCURE, 'lescure', source),
    )
    expect(asked).toEqual(['lescure'])
    expect(found.companies.map((c) => [c.origin, c.registration, c.reason])).toEqual([
      ['demo', LESCURE_SAS, null],
      ['register', '552032534', 'real_company'],
    ])
    expect(await searchesBy(user('adviser'))).toBe((before ?? 0) + 1)
  })

  it('refuses another firm, the investor side and a client that is not a person (404)', async () => {
    const { source, asked } = register([realOne])
    for (const [w, id] of [
      [await outsider(), LESCURE],
      [await kit.client(), LESCURE],
      [await kit.middle(), LESCURE],
      [await julien(), SANTERRE_SAS],
      [await julien(), seedId('holder', 'nobody')],
    ] as const) {
      expect(refusal(await searchFirmCompanies(kit.db, w, id, 'lescure', source))).toMatchObject({
        status: 404,
      })
    }
    expect(asked).toEqual([])
  })
})

describe("PAR-22 « Ajouter une société »: the company added for the firm's client", () => {
  let added: { holderId: string; fileId: string }

  it('refuses what cannot be added, writing nothing', async () => {
    const w = await julien()
    const count = async () =>
      (await kit.db.select({ n: sql<number>`count(*)::int` }).from(t.organisation))[0]?.n
    const before = await count()
    expect(refusal(await addFirmCompany(kit.db, w, LESCURE, {}))).toMatchObject({
      status: 400,
      fields: { 'company.registration': 'required', entityKind: 'required' },
    })
    expect(
      refusal(
        await addFirmCompany(kit.db, w, LESCURE, {
          company: { registration: '552 032 534' },
          entityKind: 'holding',
        }),
      ),
    ).toMatchObject({ status: 409, fields: { company: 'real_company' } })
    expect(
      refusal(
        await addFirmCompany(kit.db, w, LESCURE, {
          company: { registration: LESTRADE_SAS },
          entityKind: 'holding',
        }),
      ),
    ).toMatchObject({ status: 409, fields: { company: 'not_client_officer' } })
    expect(
      refusal(
        await addFirmCompany(kit.db, w, LESCURE, {
          company: { registration: '900000033' },
          entityKind: 'holding',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { 'company.registration': 'not_found' } })
    // Another firm's adviser learns nothing of the client: the same 404 as an unknown holder.
    expect(
      refusal(
        await addFirmCompany(kit.db, await outsider(), LESCURE, {
          company: { registration: LESCURE_SAS },
          entityKind: 'holding',
        }),
      ),
    ).toMatchObject({ status: 404 })
    expect(await count()).toBe(before)
  })

  it("creates the company followed by the client's firm and referent, its file a draft", async () => {
    const outboxBefore = (
      await kit.db.select({ n: sql<number>`count(*)::int` }).from(t.outboxMessage)
    )[0]?.n
    // Lescure's referent is Julien; Nadia, of the same firm, adds it: the referent stays his.
    added = value(
      await addFirmCompany(kit.db, await nadia(), LESCURE, {
        company: { registration: '900 000 074' },
        entityKind: 'holding',
      }),
    )
    const [row] = await kit.db
      .select({ h: t.holder, o: t.organisation })
      .from(t.holder)
      .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
      .where(eq(t.holder.id, added.holderId))
    expect(row?.h).toMatchObject({
      type: 'legal_entity',
      channelOfOrigin: 'advised',
      mifidCategory: 'retail',
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
      referentAdviserId: user('adviser'),
      clientGroupId: null,
    })
    expect(row?.o).toMatchObject({
      legalName: 'Lescure Participations SAS',
      registrationNumber: LESCURE_SAS,
      jurisdiction: 'FR',
      parentGroupId: null,
    })
    const [file] = await kit.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, added.fileId))
    expect(file).toMatchObject({ holderId: added.holderId, status: 'draft', isCurrent: 'yes' })
    const blocks = await kit.db
      .select()
      .from(t.fileBlock)
      .where(eq(t.fileBlock.investorFileId, added.fileId))
      .orderBy(t.fileBlock.version)
    expect(blocks.map((b) => [b.version, b.source, b.supersededAt === null])).toEqual([
      [1, 'registry', false],
      [2, 'adviser_on_behalf', true],
    ])
    expect(blocks[1]?.data).toMatchObject({
      entityKind: 'holding',
      officers: [{ personId: seedId('person', 'client-lescure'), role: 'president' }],
    })
    expect(blocks[1]?.confirmedByHolderAt).toBeNull()
    const links = await kit.db
      .select()
      .from(t.relationship)
      .where(eq(t.relationship.toOrganisationId, row?.o.id as string))
    expect(links.map((l) => [l.fromPersonId, l.type, l.status, l.proposedBy])).toEqual([
      [seedId('person', 'client-lescure'), 'legal_representative', 'proposed', null],
    ])
    const lines = await kit.db
      .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.holderId, added.holderId))
    expect(lines.map((l) => l.action).sort()).toEqual(['file.block_saved', 'holder.created'])
    // Nothing leaves (rule 9): no e-mail, and nobody of the company is given access.
    const outboxAfter = (
      await kit.db.select({ n: sql<number>`count(*)::int` }).from(t.outboxMessage)
    )[0]?.n
    expect(outboxAfter).toBe(outboxBefore)
    const grants = await kit.db
      .select()
      .from(t.accessGrant)
      .where(and(eq(t.accessGrant.holderId, added.holderId), isNull(t.accessGrant.revokedAt)))
    expect(grants).toEqual([])
  })

  it('is added once per firm: the next search and add name the firm’s holder', async () => {
    const again = refusal(
      await addFirmCompany(kit.db, await julien(), LESCURE, {
        company: { registration: LESCURE_SAS },
        entityKind: 'operating',
      }),
    )
    expect(again).toMatchObject({
      status: 409,
      fields: { company: 'in_firm', holderId: added.holderId },
    })
    const found = value(await searchFirmCompanies(kit.db, await julien(), LESCURE, LESCURE_SAS))
    expect(found.companies).toEqual([
      expect.objectContaining({ reason: 'in_firm', holderId: added.holderId, selectable: false }),
    ])
  })

  it('is read by its firm alone (404 to another firm and to the investor side)', async () => {
    const read = async (w: Awaited<ReturnType<typeof julien>>) =>
      (
        await import('../access/authorize').then((a) =>
          a.authorize(kit.db, w.rights, 'holder.read', { kind: 'holder', id: added.holderId }),
        )
      ).allowed
    expect(await read(await julien())).toBe(true)
    expect(await read(await outsider())).toBe(false)
    expect(await read(await kit.client())).toBe(false)
  })

  it('is in the simulated register of beneficial owners, read by its firm alone (step 2)', async () => {
    // D2 v198 `PAR-22-societe-etats` 1: « Conforme au registre … y figure seul, avec 100 % ».
    const read = async (w: Awaited<ReturnType<typeof julien>>) =>
      getEntityRegister(kit.db, w.rights, { holder: added.holderId })
    expect(value(await read(await julien()))).toEqual({
      owners: [
        {
          personId: seedId('person', 'client-lescure'),
          name: 'Thibault Lescure',
          percentBp: 10_000,
          registeredOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        },
      ],
    })
    // Another firm, the investor side (its representative too) and the back office: not found.
    for (const w of [await outsider(), await kit.client(), await kit.middle()]) {
      expect(refusal(await read(w))).toMatchObject({ status: 404 })
    }
    // A company the register holds nothing for: no owners, never an error.
    expect(
      value(await getEntityRegister(kit.db, (await nadia()).rights, { holder: SANTERRE_SAS })),
    ).toEqual({ owners: null })
  })

  it('takes a subscription as a person does, on the classes open to a legal entity (#1245 c)', async () => {
    const w = await julien()
    const mine = value(await startOptions(kit.db, w.rights, added.holderId))
    const santerre = value(await startOptions(kit.db, (await nadia()).rights, SANTERRE_SAS))
    // The same classes open, and refused for the same reasons, as the firm's other company.
    const open = (o: typeof mine) =>
      o.classes
        .map((c) => [c.shareClassId, c.refused])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    expect(open(mine)).toEqual(open(santerre))
    expect(mine.fileRestricted).toBe(false)
    const first = mine.classes.find((c) => c.refused === null)
    expect(first).toBeDefined()
    const draft = value(
      await createDraft(kit.db, w, {
        holderId: added.holderId,
        shareClassId: first?.shareClassId as string,
      }),
    )
    expect(draft).toMatchObject({
      holderId: added.holderId,
      channel: 'advised',
      status: 'draft',
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
      adviserUserId: user('adviser'),
    })
    // Another firm's adviser starts nothing for it.
    expect(
      refusal(
        await createDraft(kit.db, await outsider(), {
          holderId: added.holderId,
          shareClassId: first?.shareClassId as string,
        }),
      ),
    ).toMatchObject({ status: 404 })
  })
})
