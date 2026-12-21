import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { atomically, ok } from '../outcome'
import { getFile } from '../reads'
import { searchScreeningSubjects } from '../reads/screening'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import {
  askedOutside,
  owedScreening,
  type ScreeningProvider,
  screen,
  screenFile,
} from './screening'
import { relaunchScreening } from './screening-monitor'

/**
 * An entity's screening covers the entity and its beneficial owners, one run each (8.2): those
 * compliance confirmed and whose link runs, and those its current file declares when the graph
 * ties them to it. Seeded LP 3 (Ormelune): its contact owns 60 % and is the confirmed owner.
 */
let kit: Kit
const FILE = seedId('investor_file', 'lp3-entity')
const ENTITY = seedId('organisation', 'lp3-entity')
const CONTACT = seedId('person', 'lp3-contact')
const CLIENT_1 = seedId('person', 'client-1')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const hitFor = (kind: 'person' | 'organisation', entity = 'TEST-1'): ScreeningProvider => ({
  name: 'opensanctions',
  match: async (subject) =>
    subject.kind === kind
      ? [{ providerEntityId: entity, name: subject.name, scoreBp: 8000, topics: ['role.pep'] }]
      : [],
})

async function run(provider: ScreeningProvider, trigger: string) {
  const w = await kit.as(PEOPLE.compliance, 'backoffice')
  return kit.db.transaction(async (tx) => {
    const [file] = await tx.select().from(t.investorFile).where(eq(t.investorFile.id, FILE))
    return screen(tx, w, file as typeof t.investorFile.$inferSelect, trigger, provider)
  })
}
const runs = (trigger: string) =>
  kit.db
    .select({
      person: t.screeningRun.personId,
      organisation: t.screeningRun.organisationId,
      hits: t.screeningRun.hitCount,
    })
    .from(t.screeningRun)
    .where(and(eq(t.screeningRun.investorFileId, FILE), eq(t.screeningRun.trigger, trigger)))
const hitTasks = async () =>
  (
    await kit.db
      .select({ id: t.task.id })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, FILE), eq(t.task.kind, 'screening_hit')))
  ).length

const newPerson = async (lastName: string) => {
  const [p] = await kit.db
    .insert(t.person)
    .values({ firstNames: 'Test', lastName })
    .returning({ id: t.person.id })
  return p?.id as string
}

describe('a screening owed (D3 v187 `BO-44-direct-etats` state 3)', () => {
  it('is owed by no file of the seed', async () => {
    const files = await kit.db.select().from(t.investorFile)
    const owed = []
    for (const f of files) {
      const o = await owedScreening(kit.db, f)
      if (o) owed.push({ id: f.id, holder: f.holderId, status: f.status, o })
    }
    expect(owed).toEqual([])
  })
})

describe('an entity’s screening', () => {
  it('counts a hit on the entity alone, and one on an owner alone', async () => {
    expect([await run(hitFor('organisation'), 'test-entity'), await hitTasks()]).toEqual([1, 1])
    expect(await runs('test-entity')).toEqual(
      expect.arrayContaining([
        { person: null, organisation: ENTITY, hits: 1 },
        { person: CONTACT, organisation: null, hits: 0 },
      ]),
    )
    expect(await run(hitFor('person'), 'test-owner')).toBe(1)
    expect((await runs('test-owner')).map((r) => [r.person ?? r.organisation, r.hits])).toEqual(
      expect.arrayContaining([
        [ENTITY, 0],
        [CONTACT, 1],
      ]),
    )
  })

  it('screens only the owners who are confirmed and current, or declared and tied to it', async () => {
    // Tied but only proposed as owner, and not declared: not screened.
    const proposed = await newPerson('Proposé')
    // Confirmed once, the link ended: not screened.
    const ended = await newPerson('Ancien')
    // Tied, declared only in a superseded version of the block: not screened.
    const superseded = await newPerson('Remplacé')
    await kit.db.insert(t.relationship).values([
      { fromPersonId: proposed, toOrganisationId: ENTITY, type: 'beneficial_owner' },
      {
        fromPersonId: ended,
        toOrganisationId: ENTITY,
        type: 'beneficial_owner',
        status: 'validated',
        endsOn: '2020-01-01',
      },
      { fromPersonId: superseded, toOrganisationId: ENTITY, type: 'owns_capital' },
    ])
    const block = seedId('file_block', 'lp3-entity:beneficial_owners')
    await kit.db
      .update(t.fileBlock)
      .set({ data: { owners: [{ personId: superseded }] }, supersededAt: new Date() })
      .where(eq(t.fileBlock.id, block))
    // The current declaration names a malformed id and someone else's person (client 1, with no
    // tie to the entity): neither is screened, and the run does not fail.
    await kit.db.insert(t.fileBlock).values({
      investorFileId: FILE,
      kind: 'beneficial_owners',
      version: 2,
      data: {
        owners: [{ personId: CONTACT }, { personId: 'not-a-uuid' }, { personId: CLIENT_1 }],
      },
      source: 'holder',
    })
    expect(await run(hitFor('person', 'TEST-2'), 'test-filters')).toBe(1)
    expect((await runs('test-filters')).map((r) => r.person ?? r.organisation).sort()).toEqual(
      [ENTITY, CONTACT].sort(),
    )
  })

  it('does not raise again an entity already raised on the same subject, waiting or decided', async () => {
    const tasks = await hitTasks()
    expect(await run(hitFor('organisation', 'TEST-3'), 'test-again-1')).toBe(1)
    await kit.db
      .update(t.screeningHit)
      .set({ decision: 'cleared', reason: 'Homonyme.' })
      .where(eq(t.screeningHit.providerEntityId, 'TEST-3'))
    expect(await run(hitFor('organisation', 'TEST-3'), 'test-again-2')).toBe(0)
    expect((await runs('test-again-2')).map((r) => r.hits)).toEqual([0, 0])
    // Another entity on the same subject is a new hit.
    expect(await run(hitFor('organisation', 'TEST-4'), 'test-again-3')).toBe(1)
    expect(await hitTasks()).toBeGreaterThan(tasks)
  })
})

describe('an entity’s people (BO-44 state 2)', () => {
  it('screens its validated directors and signatories with their roles, as its card names them', async () => {
    // Validated and current: screened, each in its capacity.
    const director = await newPerson('Dirigeant')
    const signatory = await newPerson('Signataire')
    // Proposed only, or ended: not screened.
    const proposed = await newPerson('Mandataire proposé')
    const former = await newPerson('Ancien dirigeant')
    await kit.db.insert(t.relationship).values([
      {
        fromPersonId: director,
        toOrganisationId: ENTITY,
        type: 'legal_representative',
        status: 'validated',
      },
      {
        fromPersonId: signatory,
        toOrganisationId: ENTITY,
        type: 'authorised_signatory',
        status: 'validated',
      },
      { fromPersonId: proposed, toOrganisationId: ENTITY, type: 'authorised_signatory' },
      {
        fromPersonId: former,
        toOrganisationId: ENTITY,
        type: 'legal_representative',
        status: 'validated',
        endsOn: '2020-01-01',
      },
    ])
    const w = await kit.as(PEOPLE.compliance, 'backoffice')
    const done = await kit.db.transaction(async (tx) => {
      const [file] = await tx.select().from(t.investorFile).where(eq(t.investorFile.id, FILE))
      return screenFile(tx, w, file as typeof t.investorFile.$inferSelect, 'test-roles', {
        name: 'opensanctions',
        match: async () => [],
      })
    })
    const roles = Object.fromEntries(done.subjects.map((s) => [s.id, s.roles]))
    expect([roles[director], roles[signatory]]).toEqual([
      ['legal_representative'],
      ['authorised_signatory'],
    ])
    expect([proposed in roles, former in roles]).toEqual([false, false])
    // « Relancer un criblage »'s card names the same people (« Périmètre »).
    const holder = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(eq(t.holder.organisationId, ENTITY))
    const found = value(await searchScreeningSubjects(kit.db, w.rights, ''))
    const card = found.entities.find((e) => e.holderId === holder[0]?.id)
    expect(card?.people.map((p) => p.name).sort()).toEqual(
      done.subjects
        .filter((s) => s.kind === 'person')
        .map((s) => s.name)
        .sort(),
    )
  })
})

describe('« Relancer un criblage » on an entity whose people change meanwhile', () => {
  it('asks again outside any transaction, and screens the people the file has now', async () => {
    const [holder] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(eq(t.holder.organisationId, ENTITY))
    const arrived = await newPerson('Arrivé pendant')
    let asked = 0
    let held = 0
    const provider: ScreeningProvider = {
      name: 'opensanctions',
      match: async () => {
        asked++
        // Validated while the provider is first asked: the subjects asked are no longer the file's.
        if (asked === 1) {
          await kit.db.insert(t.relationship).values({
            fromPersonId: arrived,
            toOrganisationId: ENTITY,
            type: 'legal_representative',
            status: 'validated',
          })
        }
        const got = await kit.db.transaction(async (tx) =>
          tx.execute(
            sql`SELECT pg_try_advisory_xact_lock(hashtext('app.timeline_event.register')) AS got`,
          ),
        )
        if (!(got as unknown as { rows: { got: boolean }[] }).rows[0]?.got) held++
        return []
      },
    }
    const w = await kit.as(PEOPLE.compliance, 'backoffice')
    const done = value(await relaunchScreening(kit.db, w, holder?.id as string, provider))
    expect(done.subjects.some((s) => s.id === arrived)).toBe(true)
    expect(held).toBe(0)
  })
})

describe('a person who joins an entity after its last screening', () => {
  it('is owed once a person joins the entity after its last screening, until it is screened', async () => {
    const [file] = await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, FILE))
    if (!file) throw new Error('no file')
    await run(hitFor('organisation', 'TEST-ADDED-0'), 'test-added-0')
    expect(await owedScreening(kit.db, file)).toBe(null)
    const [last] = await kit.db
      .select({ at: sql<Date>`max(${t.screeningRun.ranAt})` })
      .from(t.screeningRun)
      .where(eq(t.screeningRun.investorFileId, FILE))
    const joined = await newPerson('Ajoutée')
    // Proposed only: not one of the entity's people yet, so nothing is owed.
    const [link] = await kit.db
      .insert(t.relationship)
      .values({ fromPersonId: joined, toOrganisationId: ENTITY, type: 'beneficial_owner' })
      .returning({ id: t.relationship.id })
    expect(await owedScreening(kit.db, file)).toBe(null)
    const validatedAt = new Date(Date.now() + 60_000)
    await kit.db
      .update(t.relationship)
      .set({ status: 'validated', validatedAt })
      .where(eq(t.relationship.id, link?.id as string))
    expect(await owedScreening(kit.db, file)).toEqual({
      at: validatedAt,
      reason: 'added',
      since: new Date(last?.at as Date),
      people: [{ personId: joined, name: 'Test Ajoutée', roles: ['beneficial_owner'] }],
    })
    // Screened again, the file owes nothing.
    await run(hitFor('organisation', 'TEST-ADDED-1'), 'test-added-1')
    expect(await owedScreening(kit.db, file)).toBe(null)
    // BO-41 names who each line screened: the entity, and its person (« sur Bastien Montclar »).
    const read = await getFile(kit.db, (await kit.as(PEOPLE.compliance, 'backoffice')).rights, FILE)
    const named = new Set(read.ok ? read.value.screening?.map((l) => l.subjectName) : [])
    expect([named.has('Test Ajoutée'), named.has('Ormelune Investissements')]).toEqual([true, true])
    // A new version of the declaration names an owner the graph ties to the entity.
    const declared = await newPerson('Déclarée')
    await kit.db
      .insert(t.relationship)
      .values({ fromPersonId: declared, toOrganisationId: ENTITY, type: 'owns_capital' })
    const [latest] = await kit.db
      .select({ version: sql<number>`max(${t.fileBlock.version})::int` })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, FILE), eq(t.fileBlock.kind, 'beneficial_owners')))
    const blockAt = new Date(Date.now() + 120_000)
    await kit.db.insert(t.fileBlock).values({
      investorFileId: FILE,
      kind: 'beneficial_owners',
      version: (latest?.version ?? 1) + 1,
      data: { owners: [{ personId: CONTACT }, { personId: declared }] },
      source: 'holder',
      createdAt: blockAt,
    })
    expect(await owedScreening(kit.db, file)).toMatchObject({
      at: blockAt,
      reason: 'added',
      people: [{ personId: declared, roles: ['beneficial_owner'] }],
    })
  })
})

describe('an entity screened within an act, its provider asked outside (#807)', () => {
  /** The act: the file screened in a transaction, as a submission or a signature does. */
  const act = async (provider: ScreeningProvider, trigger: string) => {
    const w = await kit.as(PEOPLE.compliance, 'backoffice')
    return askedOutside(provider, (asked) =>
      atomically(kit.db, async (tx) => {
        const [file] = await tx.select().from(t.investorFile).where(eq(t.investorFile.id, FILE))
        return ok(await screen(tx, w, file as typeof t.investorFile.$inferSelect, trigger, asked))
      }),
    )
  }

  it('asks no further once the provider fails, keeps the failure, and the act goes on', async () => {
    let asked = 0
    const down: ScreeningProvider = {
      name: 'opensanctions',
      match: async () => {
        asked++
        throw new Error('connection refused')
      },
      listsAsOf: async () => new Date(),
    }
    const failures = async () =>
      (await kit.db.select({ id: t.screeningFailure.id }).from(t.screeningFailure)).length
    const before = await failures()
    expect(value(await act(down, 'test-outside-down'))).toBe(0)
    // The entity was asked first and failed: none of its people was asked after it.
    expect(asked).toBe(1)
    expect(await failures()).toBe(before + 1)
    expect(await runs('test-outside-down')).toEqual([])
  })

  it('asks again, for the person only, when one joins the entity between the two runs', async () => {
    const arrived = await newPerson('Arrivée entre-temps')
    const asked: string[] = []
    let lists = 0
    const provider: ScreeningProvider = {
      name: 'opensanctions',
      listsAsOf: async () => {
        lists++
        return null
      },
      match: async (subject) => {
        asked.push(subject.id)
        // Validated while the provider is first asked: the second run meets a new subject.
        if (asked.length === 1) {
          await kit.db.insert(t.relationship).values({
            fromPersonId: arrived,
            toOrganisationId: ENTITY,
            type: 'legal_representative',
            status: 'validated',
          })
        }
        return []
      },
    }
    value(await act(provider, 'test-outside-joined'))
    const first = asked.slice(0, asked.indexOf(arrived))
    // Each subject asked once: the newcomer alone in the second round.
    expect([asked.at(-1), new Set(asked).size === asked.length, first.includes(arrived)]).toEqual([
      arrived,
      true,
      false,
    ])
    const screened = await runs('test-outside-joined')
    expect(screened.some((r) => r.person === arrived)).toBe(true)
    // The catalogue read once for the act, even when it gave no date (#808).
    expect(lists).toBe(1)
  })

  it('asks again a person whose name changed while the provider was asked', async () => {
    const renamed = await newPerson('Avant')
    await kit.db.insert(t.relationship).values({
      fromPersonId: renamed,
      toOrganisationId: ENTITY,
      type: 'legal_representative',
      status: 'validated',
    })
    const asked: string[] = []
    const provider: ScreeningProvider = {
      name: 'opensanctions',
      match: async (subject) => {
        if (subject.id === renamed) asked.push(subject.name)
        if (asked.length === 1 && subject.id === renamed) {
          await kit.db.update(t.person).set({ lastName: 'Après' }).where(eq(t.person.id, renamed))
        }
        return []
      },
    }
    value(await act(provider, 'test-outside-renamed'))
    // The run is written for the name the provider was asked about.
    expect(asked.map((n) => n.includes('Après'))).toEqual([false, true])
  })

  it('goes on when people keep joining: three more runs, then the last asks within itself', async () => {
    const asked: string[] = []
    const joined: string[] = []
    const provider: ScreeningProvider = {
      name: 'opensanctions',
      match: async (subject) => {
        asked.push(subject.id)
        // Someone joins at the first question, and at each question about the last to join.
        if (joined.length < 6 && (asked.length === 1 || subject.id === joined.at(-1))) {
          const person = await newPerson(`Arrivée ${joined.length + 1}`)
          await kit.db.insert(t.relationship).values({
            fromPersonId: person,
            toOrganisationId: ENTITY,
            type: 'legal_representative',
            status: 'validated',
          })
          joined.push(person)
        }
        return []
      },
    }
    value(await act(provider, 'test-outside-changing'))
    // Asked outside for the first two to join (runs 2 and 3); run 4 meets the third and, the
    // three more runs spent, the last run asks it within itself. It lists its people before it
    // asks, so the fourth is left to the next screening.
    expect(joined.length).toBe(4)
    const screened = (await runs('test-outside-changing')).map((r) => r.person)
    expect(joined.map((p) => screened.includes(p))).toEqual([true, true, true, false])
    expect(new Set(asked).size === asked.length).toBe(true)
  })
})
