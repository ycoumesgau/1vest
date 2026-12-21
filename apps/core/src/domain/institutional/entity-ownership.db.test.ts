import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import {
  acceptLink,
  acceptReportedLink,
  cancelEntityStatus,
  confirmEntityStatus,
  correctLink,
  correctReportedLink,
  getOwnership,
  LINK_CLIENT_CORRECTED,
  notRetainEntityStatus,
  REFUSAL_MAX,
  refuseLink,
  refuseReportedLink,
  removeLink,
  removeReportedLink,
  validateDiscarded,
} from '../files/ownership'
import { acceptPower, cancelPowerDecision, getPowers, refusePower } from '../files/powers'
import { requestFileInfo } from '../files/service'
import type { Outcome } from '../outcome'
import { ENTITY_STATUS_NOT_RETAINED } from '../ownership/entity-status'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { ReadingUnavailable } from '../subscriptions/paper-reading'
import { act, createInstitutional } from '../subscriptions/service'
import { startLinkTo } from '../test-kit'
import { writer } from '../write'
import { getEntityFile } from './entity-file'
import {
  actOnOwnershipLink,
  addOwnershipLink,
  getEntityOwnership,
  markOwnershipSeen,
  reportOwnershipLink,
  SEEN_KEPT_MAX,
} from './entity-ownership'
import {
  OWNERSHIP_PROOF,
  OWNERSHIP_READ,
  type OwnershipRead,
  readEntityOwnership,
  readOwnershipProof,
} from './entity-ownership-reading'
import { OWNERSHIP_LINES, ownershipPending } from './entity-ownership-view'
import { addPerson } from './entity-person-add'
import { entityPersons } from './entity-persons'
import {
  openReports,
  REGISTRY_REPORTED,
  REGISTRY_TASK,
  registryReportsOf,
  retainRegistry,
} from './registry-reports'
import { chooseVehicle } from './vehicle'

/**
 * INV-63 « Détention et contrôle » (D1 v269 `Detention`; (suite) v30 and v50; core granted on
 * #721): the team's graph, its gestures, what they declare to 1vest and what holds the section;
 * and BO-42's side of a declared legal representative (D3 v228).
 */

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const rightsOf = (key: string, audience: Audience) =>
  loadRights(conn.db, { sessionId: 'test', userId: user(key), audience })
const as = async (key: string, audience: Audience = 'investor') =>
  writer(await rightsOf(key, audience))
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const GROUP = seedId('organisation', 'montclar-group')
const SAS_ORG = seedId('organisation', 'montclar-sas')
const SAS = seedId('holder', 'montclar-sas')
const SAS_FILE = seedId('investor_file', 'montclar-sas')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const HUGUES = 'montclar-hugues'
const P = {
  hugues: seedId('person', 'montclar-hugues'),
  aurelie: seedId('person', 'montclar-aurelie'),
}
/** A viewer of the entity: reads it, fills nothing. */
const VIEWER = '00000000-0000-4000-8000-0000000000d1'

let subId = ''

const read = async (key = HUGUES) =>
  value(await getEntityOwnership(conn.db, await rightsOf(key, 'investor'), subId))
const add = async (body: Record<string, unknown>, key = HUGUES) =>
  addOwnershipLink(conn.db, await as(key), subId, body)
const gesture = async (linkId: string, action: string, body: Record<string, unknown> = {}) =>
  actOnOwnershipLink(conn.db, await as(HUGUES), subId, linkId, action, body)
const person = (firstNames: string, lastName: string) => ({
  kind: 'person',
  firstNames,
  lastName,
})
const setStatus = (status: 'draft' | 'in_review' | 'submitted') =>
  conn.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, SAS_FILE))
const lineOf = async (action: string) => {
  const [row] = await conn.db
    .select()
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, SAS_FILE), eq(t.timelineEvent.action, action)))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return row
}
const relation = async (id: string) => {
  const [row] = await conn.db.select().from(t.relationship).where(eq(t.relationship.id, id))
  return row as typeof t.relationship.$inferSelect
}
const nameIs = (o: { nodes: { id: string; name: string }[] }, name: string) =>
  o.nodes.find((n) => n.name === name)?.id as string
const linkFrom = (o: Awaited<ReturnType<typeof read>>, name: string) =>
  o.links.find((l) => l.from === nameIs(o, name)) as Awaited<
    ReturnType<typeof read>
  >['links'][number]

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  const sales = await as('staff-sales', 'backoffice')
  const sub = value(
    await createInstitutional(conn.db, sales, {
      clientGroupId: GROUP,
      fundId: SCALE_UP_IV,
      shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
      amount: 500_000_000,
    }),
  )
  subId = sub.id
  value(await act(conn.db, sales, sub.id, 'invite', startLinkTo('contact-montclar')))
  await conn.db.insert(t.appUser).values({
    id: VIEWER,
    email: 'demo.mailbox+lecteur-detention@example.test',
    displayName: 'Inès Varnier',
    audience: 'investor',
    locale: 'fr',
  })
  await conn.db.insert(t.accessGrant).values({
    userId: VIEWER,
    scope: 'holder',
    holderId: SAS,
    role: 'viewer',
    startsAt: new Date('2026-01-01'),
  })
  value(
    await chooseVehicle(conn.db, await as(HUGUES), subId, { holderId: SAS, entityKind: 'holding' }),
  )
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('INV-63 « Détention et contrôle »', () => {
  it('starts from the register: the officers, the entity incomplete, nobody above 25 %', async () => {
    const o = await read()
    expect(o.canFill).toBe(true)
    expect(o.open).toBe(true)
    const officers = o.links.filter((l) => l.origin === 'register')
    expect(officers.map((l) => l.from).sort()).toEqual([P.aurelie, P.hugues].sort())
    expect(officers.every((l) => l.state === 'register' && l.type === 'legal_representative')).toBe(
      true,
    )
    expect(officers.find((l) => l.from === P.hugues)?.office).toBe('president')
    // « Branche incomplète »: nobody above the SAS yet; its officers stand in (v30 13).
    expect(o.incomplete.map((i) => i.organisationId)).toEqual([SAS_ORG])
    expect(o.candidates.every((c) => c.basis === 'legal_representative')).toBe(true)
    // It holds the section while the file is the team's.
    const [file] = await conn.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    expect(
      (await ownershipPending(conn.db, file as typeof t.investorFile.$inferSelect, new Date()))
        .owed,
    ).toBe(true)
  })

  it('refuses the panel’s faults on submit, all at once, and adds nothing', async () => {
    const before = (await read()).links.length
    expect(await add({ ...person('', 'Montclar'), to: SAS_ORG, type: 'owns_capital' })).toEqual({
      ok: false,
      status: 400,
      error: 'invalid',
      fields: { firstNames: 'required', percentBp: 'required' },
    })
    expect(
      await add({ ...person('Bastien', 'Montclar'), to: SAS_ORG, type: 'legal_representative' }),
    ).toMatchObject({ status: 400, fields: { function: 'required' } })
    expect(
      await add({
        kind: 'organisation',
        legalName: 'Holding Démo',
        to: SAS_ORG,
        type: 'controls',
        means: 'veto',
        detail: 'Pacte',
      }),
    ).toMatchObject({ status: 400, fields: { kind: 'not_a_person' } })
    expect(
      await add({ ...person('Bastien', 'Montclar'), to: SAS_ORG, type: 'controls' }),
    ).toMatchObject({ status: 400, fields: { means: 'required', detail: 'required' } })
    expect(
      await add({
        ...person('Bastien', 'Montclar'),
        to: seedId('organisation', 'montclar-sc'),
        type: 'owns_capital',
        percentBp: 4000,
      }),
    ).toMatchObject({ status: 400, fields: { to: 'not_in_the_graph' } })
    expect((await read()).links.length).toBe(before)
  })

  it('declares a link the team adds: it counts for the team’s candidates, never for compliance’s', async () => {
    const o = value(
      await add({
        ...person('Bastien', 'Montclar'),
        to: SAS_ORG,
        type: 'owns_capital',
        percentBp: 6000,
        startsOn: '2024-03-01',
      }),
    )
    const link = linkFrom(o, 'Bastien Montclar')
    expect(link).toMatchObject({
      origin: 'added',
      state: 'declared',
      percentBp: 6000,
      startsOn: '2024-03-01',
      can: { edit: true, remove: true, validate: false },
    })
    expect(link.declared?.by?.you).toBe(true)
    expect(o.candidates.find((c) => c.personId === link.from)).toMatchObject({
      basis: 'capital',
      shareBp: 6000,
      toValidate: false,
    })
    // The SAS is no longer an incomplete branch: someone holds it.
    expect(o.incomplete).toEqual([])
    const row = await relation(link.id)
    expect(row).toMatchObject({
      status: 'declared',
      proposedBy: 'client',
      declaredBy: user(HUGUES),
    })
    expect((await lineOf(OWNERSHIP_LINES.added))?.after).toMatchObject({ linkId: link.id })
    // Compliance's candidates count validated links only (BO-42 block 2).
    const compliance = await rightsOf('staff-compliance', 'backoffice')
    const bo = value(await getOwnership(conn.db, compliance, SAS_FILE, new Date()))
    expect(bo.beneficialOwners.some((b) => b.personId === link.from)).toBe(false)
    expect(bo.declarations.toDecide).toBeGreaterThan(0)
    // « Personnes » counts the declared owner too (INV-64).
    const persons = await entityPersons(conn.db, SAS, new Date())
    expect(persons.persons.find((p) => p.personId === link.from)?.owner?.shareBp).toBe(6000)
  })

  it('refuses a total above 100 %, a link already there, a loop, the subscriber above itself', async () => {
    expect(
      await add({ ...person('Lucie', 'Démo'), to: SAS_ORG, type: 'owns_capital', percentBp: 5000 }),
    ).toMatchObject({ status: 400, fields: { percentBp: 'over_total' } })
    expect(
      await add({
        ...person('bastien', 'MONTCLAR'),
        to: SAS_ORG,
        type: 'owns_capital',
        percentBp: 100,
      }),
    ).toMatchObject({ status: 400, fields: { link: 'exists' } })
    const withSc = value(
      await add({
        kind: 'organisation',
        legalName: 'SC Démo Holding',
        legalForm: 'Société civile',
        country: 'fr',
        to: SAS_ORG,
        type: 'owns_capital',
        percentBp: 4000,
      }),
    )
    const sc = nameIs(withSc, 'SC Démo Holding')
    // The new entity, with nobody above it: an incomplete branch, 40 % of the capital through it.
    expect(withSc.incomplete).toEqual([
      { organisationId: sc, capitalBp: 4000, name: 'SC Démo Holding' },
    ])
    expect(
      await add({
        kind: 'organisation',
        legalName: 'Corbélie Participations SAS',
        to: sc,
        type: 'owns_capital',
        percentBp: 1000,
      }),
    ).toMatchObject({ status: 400, fields: { to: 'cycle' } })
    // An entity above the SC that the SAS holds would close a loop too.
    const top = value(
      await add({
        kind: 'organisation',
        legalName: 'Démo Cotée SA',
        listed: true,
        to: sc,
        type: 'owns_capital',
        percentBp: 10000,
      }),
    )
    // Listed, it stops the branch: nobody is asked above it (v30 8).
    expect(top.incomplete).toEqual([])
    expect(top.nodes.find((n) => n.name === 'Démo Cotée SA')?.flags).toEqual({
      listed: true,
      regulated: false,
      public: false,
    })
    // The SC above what holds it: a loop through two entities of the graph, never the subject.
    expect(
      await add({
        kind: 'organisation',
        legalName: 'SC Démo Holding',
        to: nameIs(top, 'Démo Cotée SA'),
        type: 'owns_capital',
        percentBp: 1000,
      }),
    ).toMatchObject({ status: 400, fields: { to: 'cycle' } })
  })

  it('validates, corrects and discards a reading’s proposals, and restores one discarded', async () => {
    const [read1, read2] = await conn.db
      .insert(t.relationship)
      .values([
        {
          fromPersonId: P.aurelie,
          toOrganisationId: SAS_ORG,
          type: 'owns_voting_rights',
          percentageBp: 3000,
          proposedBy: 'reading',
        },
        {
          fromPersonId: P.hugues,
          toOrganisationId: SAS_ORG,
          type: 'usufruct',
          percentageBp: 3000,
          proposedBy: 'reading',
        },
      ])
      .returning({ id: t.relationship.id })
    let o = await read()
    expect([...o.proposals].sort()).toEqual([read1?.id, read2?.id].sort())
    expect(o.candidates.find((c) => c.personId === P.aurelie)?.toValidate).toBe(true)
    // A proposal is not the team's: no « Modifier », and 409 if asked.
    expect(await gesture(read1?.id as string, 'edit', {})).toMatchObject({
      status: 409,
      gate: 'not_added_by_team',
    })
    o = value(await gesture(read1?.id as string, 'validate'))
    expect(o.links.find((l) => l.id === read1?.id)).toMatchObject({
      origin: 'read',
      state: 'declared',
    })
    // « Écarter », with a reason 1vest reads: out of the graph, kept.
    o = value(await gesture(read2?.id as string, 'discard', { reason: 'Usufruit éteint en 2025.' }))
    expect(o.links.some((l) => l.id === read2?.id)).toBe(false)
    expect(o.discarded).toMatchObject([
      { id: read2?.id, reason: 'Usufruit éteint en 2025.', can: { restore: true } },
    ])
    expect((await relation(read2?.id as string)).removedAt).not.toBe(null)
    // Compliance no longer sees it in the graph.
    const compliance = await rightsOf('staff-compliance', 'backoffice')
    const bo = value(await getOwnership(conn.db, compliance, SAS_FILE, new Date()))
    expect(bo.links.some((l) => l.id === read2?.id)).toBe(false)
    o = value(await gesture(read2?.id as string, 'restore'))
    expect(o.links.find((l) => l.id === read2?.id)?.state).toBe('proposed')
    // « Corriger »: the panel's version, declared; the reading's kept.
    o = value(
      await gesture(read2?.id as string, 'correct', {
        ...person('Hugues', 'Montclar'),
        to: SAS_ORG,
        // The capital is already 100 % (Bastien, the SC): an usufruct would pass it.
        type: 'owns_voting_rights',
        percentBp: 2000,
        sourcePage: 2,
      }),
    )
    expect(o.links.find((l) => l.id === read2?.id)).toMatchObject({
      state: 'declared',
      percentBp: 2000,
      corrected: { type: 'usufruct', percentBp: 3000 },
    })
    expect(o.proposals).toEqual([])
  })

  it('edits, removes and restores only what the team added', async () => {
    let o = await read()
    const bastien = linkFrom(o, 'Bastien Montclar')
    o = value(
      await gesture(bastien.id, 'edit', {
        ...person('Bastien', 'Montclar'),
        to: SAS_ORG,
        type: 'owns_capital',
        percentBp: 5500,
      }),
    )
    const edited = o.links.find((l) => l.id === bastien.id)
    expect(edited?.percentBp).toBe(5500)
    expect(edited?.declared?.modifiedAt).not.toBe(null)
    const register = o.links.find((l) => l.origin === 'register') as (typeof o.links)[number]
    expect(await gesture(register.id, 'remove')).toMatchObject({
      status: 409,
      gate: 'not_added_by_team',
    })
    o = value(await gesture(bastien.id, 'remove'))
    expect(o.links.some((l) => l.id === bastien.id)).toBe(false)
    expect(o.removed.map((r) => r.id)).toEqual([bastien.id])
    expect(o.candidates.some((c) => c.personId === bastien.from)).toBe(false)
    // Restored, it comes back declared, dated today (v50 11 b).
    const at = new Date()
    o = value(await gesture(bastien.id, 'restore'))
    const back = o.links.find((l) => l.id === bastien.id)
    expect(back?.state).toBe('declared')
    expect(new Date(back?.declared?.at as string).getTime() >= at.getTime() - 1000).toBe(true)
    expect(await gesture(bastien.id, 'restore')).toMatchObject({
      status: 400,
      fields: { linkId: 'not_set_aside' },
    })
  })

  it('lets a reader read, with no gesture, and refuses her gestures', async () => {
    const rights = await loadRights(conn.db, {
      sessionId: 't',
      userId: VIEWER,
      audience: 'investor',
    })
    const seen = value(await getEntityOwnership(conn.db, rights, subId))
    expect(seen.canFill).toBe(false)
    expect(seen.links.every((l) => !Object.values(l.can).some(Boolean))).toBe(true)
    const w = writer(rights)
    expect(
      await addOwnershipLink(conn.db, w, subId, {
        ...person('Zoé', 'Démo'),
        to: SAS_ORG,
        type: 'owns_capital',
        percentBp: 100,
      }),
    ).toMatchObject({ status: 403 })
  })

  it('restarts the section’s review with a change once sent', async () => {
    const pending = async () => {
      const [file] = await conn.db
        .select()
        .from(t.investorFile)
        .where(eq(t.investorFile.id, SAS_FILE))
      return ownershipPending(conn.db, file as typeof t.investorFile.$inferSelect, new Date())
    }
    expect((await pending()).unsent).toBe(true)
    // Sent (as INV-61 records it), then a change: unsent again.
    await conn.db.insert(t.timelineEvent).values({
      subjectType: 'subscription',
      subjectId: subId,
      holderId: SAS,
      actorUserId: user(HUGUES),
      source: 'in_app',
      action: 'entity_file.section_sent',
      after: { section: 'ownership', items: 0, first: false },
      visibleToClient: 'yes',
      occurredAt: new Date(),
    })
    expect((await pending()).unsent).toBe(false)
    const bastien = linkFrom(await read(), 'Bastien Montclar')
    value(
      await gesture(bastien.id, 'edit', {
        ...person('Bastien', 'Montclar'),
        to: SAS_ORG,
        type: 'owns_capital',
        percentBp: 5000,
      }),
    )
    expect((await pending()).unsent).toBe(true)
  })

  it('corrects a link 1vest refused, in review too, and tells its refuser', async () => {
    const bastien = linkFrom(await read(), 'Bastien Montclar')
    await setStatus('in_review')
    // In review, the team's other gestures wait.
    expect(
      await add({ ...person('Zoé', 'Démo'), to: SAS_ORG, type: 'owns_capital', percentBp: 100 }),
    ).toMatchObject({
      status: 409,
      error: 'wrong_status',
    })
    const compliance = await as('staff-compliance', 'backoffice')
    value(
      await refuseLink(conn.db, compliance, SAS_FILE, {
        linkId: bastien.id,
        reason: 'Le pacte dit 45 %.',
      }),
    )
    let o = await read()
    const refused = o.links.find((l) => l.id === bastien.id)
    expect(refused).toMatchObject({
      state: 'to_correct',
      refused: { reason: 'Le pacte dit 45 %.' },
      can: { correctRefused: true, remove: true, edit: false },
    })
    expect(o.toCorrect).toEqual([bastien.id])
    expect(o.candidates.some((c) => c.personId === bastien.from)).toBe(false)
    const [file] = await conn.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    expect(
      (await ownershipPending(conn.db, file as typeof t.investorFile.$inferSelect, new Date()))
        .owed,
    ).toBe(true)
    o = value(
      await gesture(bastien.id, 'correct_refused', {
        ...person('Bastien', 'Montclar'),
        to: SAS_ORG,
        type: 'owns_capital',
        percentBp: 4500,
      }),
    )
    expect(o.links.find((l) => l.id === bastien.id)).toMatchObject({
      state: 'declared',
      percentBp: 4500,
      correctedAfterRefusal: { by: { you: true } },
    })
    const line = await lineOf(LINK_CLIENT_CORRECTED)
    expect(line?.before).toMatchObject({ linkId: bastien.id, percentBp: 5000 })
    expect(typeof ((line?.before ?? {}) as Record<string, unknown>).declaredAt).toBe('string')
    const [notice] = await conn.db
      .select()
      .from(t.notification)
      .where(
        and(
          eq(t.notification.recipientUserId, user('staff-compliance')),
          eq(t.notification.code, 'LINK_CORRECTED'),
        ),
      )
    expect(notice?.target).toBe(`/conformite/entites/${SAS_FILE}`)
    // BO-42 reads it as corrected by the client, with the version refused (D3 v224 4).
    const bo = value(await getOwnership(conn.db, compliance.rights, SAS_FILE, new Date()))
    expect(bo.links.find((l) => l.id === bastien.id)?.correctedByClient).toMatchObject({
      percentBp: 5000,
    })
    await setStatus('draft')
  })

  it('declares a legal representative compliance decides in block 4 (D3 v228)', async () => {
    let o = value(
      await add({
        ...person('Ombeline', 'Castérac'),
        to: SAS_ORG,
        type: 'legal_representative',
        function: 'Directrice générale déléguée',
        sourcePage: 2,
      }),
    )
    const rep = linkFrom(o, 'Ombeline Castérac')
    expect(rep).toMatchObject({
      origin: 'added',
      state: 'declared',
      function: 'Directrice générale déléguée',
    })
    await setStatus('in_review')
    const compliance = await as('staff-compliance', 'backoffice')
    const powers = async () =>
      value(await getPowers(conn.db, compliance.rights, SAS_FILE, new Date()))
    let line = (await powers()).signatories.find((s) => s.linkId === rep.id)
    expect(line).toMatchObject({
      decision: 'to_decide',
      roleTitle: 'Directrice générale déléguée',
      declared: { withClient: false, by: { id: user(HUGUES) } },
    })
    const bo = value(await getOwnership(conn.db, compliance.rights, SAS_FILE, new Date()))
    // Block 1 does not count it: its declared links and statuses only (D3 v232 4).
    expect(bo.declarations.toDecide).toBe(
      bo.links.filter((l) => l.status === 'declared' && l.type !== 'legal_representative').length +
        bo.entityStatuses.filter((e) => e.undecided).length,
    )
    value(
      await refusePower(conn.db, compliance, SAS_FILE, {
        linkId: rep.id,
        reason: 'Joignez la décision du président.',
      }),
    )
    expect(await relation(rep.id)).toMatchObject({
      status: 'to_correct',
      refusedReason: 'Joignez la décision du président.',
    })
    line = (await powers()).signatories.find((s) => s.linkId === rep.id)
    expect(line).toMatchObject({ decision: 'refused', declared: { withClient: true } })
    expect((await powers()).withClient).toBe(1)
    // « Annuler » brings it back declared, to decide.
    value(await cancelPowerDecision(conn.db, compliance, SAS_FILE, { linkId: rep.id }))
    expect((await relation(rep.id)).status).toBe('declared')
    value(
      await refusePower(conn.db, compliance, SAS_FILE, {
        linkId: rep.id,
        reason: 'Joignez la décision.',
      }),
    )
    // The team corrects it: back to decide, the refused version kept (« Avant la correction »).
    o = value(
      await gesture(rep.id, 'correct_refused', {
        ...person('Ombeline', 'Castérac'),
        to: SAS_ORG,
        type: 'legal_representative',
        function: 'Directrice générale déléguée',
        sourcePage: 1,
      }),
    )
    line = (await powers()).signatories.find((s) => s.linkId === rep.id)
    expect(line).toMatchObject({
      decision: 'to_decide',
      declared: {
        withClient: false,
        corrected: {
          before: {
            page: 2,
            reason: 'Joignez la décision.',
            // Who refused it: « Refusée par vous le … » (D3 v228 3).
            refusedBy: { id: compliance.rights.userId },
          },
        },
      },
    })
    // Without a piece, accepting asks one (v216 state 4).
    expect(await acceptPower(conn.db, compliance, SAS_FILE, { linkId: rep.id })).toMatchObject({
      status: 409,
      gate: 'no_document',
    })
    await setStatus('draft')
    // Removed by the team, it leaves block 4 too.
    value(await gesture(rep.id, 'remove'))
    expect((await powers()).signatories.some((s) => s.linkId === rep.id)).toBe(false)
  })

  it('refuses a representative of another entity, a share out of range, before any write', async () => {
    const sc = nameIs(await read(), 'SC Démo Holding')
    expect(
      await add({
        ...person('Paul', 'Démo'),
        to: sc,
        type: 'legal_representative',
        function: 'Gérant',
      }),
    ).toMatchObject({ status: 400, fields: { to: 'not_the_subscriber' } })
    for (const percentBp of [0, 10_001, 12.5])
      expect(
        await add({
          ...person('Paul', 'Démo'),
          to: SAS_ORG,
          type: 'owns_voting_rights',
          percentBp,
        }),
      ).toMatchObject({ status: 400, fields: { percentBp: 'out_of_range' } })
  })

  it('keeps an entity’s flags the team’s word when it added it, never a later link’s', async () => {
    const o = value(
      await add({
        kind: 'organisation',
        legalName: 'Démo Cotée SA',
        regulated: true,
        to: SAS_ORG,
        type: 'owns_voting_rights',
        percentBp: 1000,
      }),
    )
    expect(o.nodes.find((n) => n.name === 'Démo Cotée SA')?.flags).toEqual({
      listed: true,
      regulated: false,
      public: false,
    })
    value(await gesture(linkFrom(o, 'Démo Cotée SA').id, 'remove'))
  })

  it('offers « Valider » only on a proposal core would declare as it stands (#897)', async () => {
    const [bare, over] = await conn.db
      .insert(t.relationship)
      .values([
        {
          fromPersonId: P.aurelie,
          toOrganisationId: SAS_ORG,
          type: 'owns_capital',
          proposedBy: 'reading',
        },
        {
          fromPersonId: P.hugues,
          toOrganisationId: SAS_ORG,
          type: 'owns_capital',
          // Bastien's 45 % and the SC's 40 %: 30 % more passes 100 %.
          percentageBp: 3000,
          proposedBy: 'reading',
        },
      ])
      .returning({ id: t.relationship.id })
    const o = await read()
    for (const id of [bare?.id, over?.id])
      expect(o.links.find((l) => l.id === id)?.can).toMatchObject({
        validate: false,
        correct: true,
        discard: true,
      })
    expect(await gesture(bare?.id as string, 'validate')).toMatchObject({
      status: 400,
      fields: { percentBp: 'required' },
    })
    expect(await gesture(over?.id as string, 'validate')).toMatchObject({
      status: 400,
      fields: { percentBp: 'over_total' },
    })
    // Corrected into a legal representative, the proposal is the team's declaration (block 4).
    const fixed = value(
      await gesture(bare?.id as string, 'correct', {
        ...person('Paul', 'Démo'),
        to: SAS_ORG,
        type: 'legal_representative',
        function: 'Directeur général délégué',
      }),
    )
    expect(fixed.links.find((l) => l.id === bare?.id)).toMatchObject({
      origin: 'added',
      state: 'declared',
      type: 'legal_representative',
    })
    expect((await relation(bare?.id as string)).proposedBy).toBe('client')
    value(await gesture(bare?.id as string, 'remove'))
    value(await gesture(over?.id as string, 'discard'))
    // A proposal that repeats a link drawn, or closes a loop through two entities: no « Valider ».
    const sc = nameIs(await read(), 'SC Démo Holding')
    const top = nameIs(await read(), 'Démo Cotée SA')
    const propose = async (from: string, to: string) => {
      const [row] = await conn.db
        .insert(t.relationship)
        .values({
          fromOrganisationId: from,
          toOrganisationId: to,
          type: 'owns_capital',
          percentageBp: 100,
          proposedBy: 'reading',
        })
        .returning({ id: t.relationship.id })
      return row?.id as string
    }
    const twin = await propose(top, sc)
    expect((await read()).links.find((l) => l.id === twin)?.can.validate).toBe(false)
    expect(await gesture(twin, 'validate')).toMatchObject({
      status: 400,
      fields: { link: 'exists' },
    })
    value(await gesture(twin, 'discard'))
    const loop = await propose(sc, top)
    expect((await read()).links.find((l) => l.id === loop)?.can.validate).toBe(false)
    expect(await gesture(loop, 'validate')).toMatchObject({
      status: 400,
      fields: { to: 'cycle' },
    })
    value(await gesture(loop, 'discard'))
  })

  it('makes the team’s a read link corrected after a refusal into a legal representative', async () => {
    const [read1] = await conn.db
      .insert(t.relationship)
      .values({
        fromPersonId: P.aurelie,
        toOrganisationId: SAS_ORG,
        type: 'bare_ownership',
        percentageBp: 100,
        proposedBy: 'reading',
      })
      .returning({ id: t.relationship.id })
    const id = read1?.id as string
    value(await gesture(id, 'validate'))
    await setStatus('in_review')
    const compliance = await as('staff-compliance', 'backoffice')
    value(await refuseLink(conn.db, compliance, SAS_FILE, { linkId: id, reason: 'Pas de vote.' }))
    const o = value(
      await gesture(id, 'correct_refused', {
        ...person('Rémi', 'Sonde'),
        to: SAS_ORG,
        type: 'legal_representative',
        function: 'Directeur général délégué',
      }),
    )
    expect(o.links.find((l) => l.id === id)).toMatchObject({
      origin: 'added',
      type: 'legal_representative',
    })
    const powers = value(await getPowers(conn.db, compliance.rights, SAS_FILE, new Date()))
    expect(powers.signatories.find((s) => s.linkId === id)?.declared).not.toBe(null)
    await setStatus('draft')
    value(await gesture(id, 'remove'))
  })

  it('brings back refused a link removed while refused, its refusal kept', async () => {
    const zoe = linkFrom(
      value(
        await add({
          ...person('Zoé', 'Démo'),
          to: SAS_ORG,
          type: 'owns_voting_rights',
          percentBp: 500,
        }),
      ),
      'Zoé Démo',
    )
    await setStatus('in_review')
    const compliance = await as('staff-compliance', 'backoffice')
    value(
      await refuseLink(conn.db, compliance, SAS_FILE, { linkId: zoe.id, reason: 'Aucune pièce.' }),
    )
    value(await gesture(zoe.id, 'remove'))
    await setStatus('draft')
    const o = value(await gesture(zoe.id, 'restore'))
    expect(o.links.find((l) => l.id === zoe.id)).toMatchObject({
      state: 'to_correct',
      refused: { reason: 'Aucune pièce.' },
    })
    expect(await relation(zoe.id)).toMatchObject({
      status: 'to_correct',
      refusedReason: 'Aucune pièce.',
    })
    value(await gesture(zoe.id, 'remove'))
  })

  it('lets a person control the entity by other means, a candidate whatever her share', async () => {
    const o = value(
      await add({
        ...person('Lucie', 'Démo'),
        to: SAS_ORG,
        type: 'controls',
        means: 'veto',
        detail: 'Droit de veto par le pacte d’associés, article 6.',
      }),
    )
    const link = linkFrom(o, 'Lucie Démo')
    expect(link).toMatchObject({
      type: 'controls',
      control: { means: 'veto', detail: 'Droit de veto par le pacte d’associés, article 6.' },
    })
    expect(o.candidates.find((c) => c.personId === link.from)?.basis).toBe('other_means')
  })

  it('names the team member among the people with no link (v30 18)', async () => {
    value(
      await addPerson(conn.db, await as(HUGUES), subId, {
        roles: { representative: false, signatory: false, owner: false, contact: true },
        civility: 'Mme',
        lastName: 'Varnier',
        firstNames: 'Inès',
      }),
    )
    const loose = (await read()).unlinked.find((p) => p.name === 'Inès Varnier')
    expect(loose?.userId).toBe(null)
    await conn.db
      .update(t.appUser)
      .set({ personId: loose?.id as string })
      .where(eq(t.appUser.id, VIEWER))
    // A viewer is not of the team (as \`file.team\`): no role to say.
    expect((await read()).unlinked.find((p) => p.id === loose?.id)?.userId).toBe(null)
    const [grant] = await conn.db
      .insert(t.accessGrant)
      .values({
        userId: VIEWER,
        scope: 'holder',
        holderId: SAS,
        role: 'preparer',
        startsAt: new Date('2026-01-01'),
      })
      .returning({ id: t.accessGrant.id })
    expect((await read()).unlinked.find((p) => p.id === loose?.id)?.userId).toBe(VIEWER)
    // A member of another entity tied to the same person is no one here.
    await conn.db
      .update(t.accessGrant)
      .set({ holderId: seedId('holder', 'montclar-sc') })
      .where(eq(t.accessGrant.id, grant?.id as string))
    expect((await read()).unlinked.find((p) => p.id === loose?.id)?.userId).toBe(null)
    await conn.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
  })

  it('reports a read link, and compliance corrects, removes or keeps it in block 1 (D3 v232 2)', async () => {
    await setStatus('draft')
    const [romy, theo] = await conn.db
      .insert(t.person)
      .values([
        { firstNames: 'Romy', lastName: 'Démo' },
        { firstNames: 'Théo', lastName: 'Démo' },
      ])
      .returning({ id: t.person.id })
    const read1 = (
      from: string,
      type: 'owns_voting_rights' | 'usufruct',
      percentageBp: number,
    ) => ({
      fromPersonId: from,
      toOrganisationId: SAS_ORG,
      type,
      percentageBp,
      proposedBy: 'reading' as const,
      status: 'validated' as const,
      validatedAt: new Date(),
    })
    const [kept, fixed, gone, waiting] = await conn.db
      .insert(t.relationship)
      .values([
        read1(romy?.id as string, 'owns_voting_rights', 600),
        read1(theo?.id as string, 'owns_voting_rights', 500),
        read1(romy?.id as string, 'usufruct', 100),
        // A reading the team declared, not decided yet: reportable too (D3 v238), not here.
        {
          ...read1(theo?.id as string, 'usufruct', 50),
          status: 'declared' as const,
          validatedAt: null,
          declaredBy: user(HUGUES),
          declaredAt: new Date(),
        },
      ])
      .returning({ id: t.relationship.id })
    const [doc] = await conn.db
      .insert(t.document)
      .values({
        class: 'kyc',
        category: 'other',
        title: 'Acte de donation',
        storageKey: `test/1217-${Math.random()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        holderId: SAS,
        investorFileId: SAS_FILE,
        visibility: 'holder',
      })
      .returning({ id: t.document.id })
    // Read on the deed, page 2: « Liens retirés » says where once 1vest removes it (v62 21 b).
    await conn.db
      .update(t.relationship)
      .set({ sourceDocumentId: doc?.id, sourcePage: 2 })
      .where(eq(t.relationship.id, gone?.id as string))
    const report = async (linkId: string, body: Record<string, unknown>) =>
      reportOwnershipLink(conn.db, await as(HUGUES), subId, linkId, body)
    let o = await read()
    expect(o.links.find((l) => l.id === kept?.id)).toMatchObject({
      origin: 'read',
      state: 'validated',
      reported: null,
      can: { report: true },
    })
    // A link the team added is modified, never reported; a proposal is validated or discarded.
    expect(o.links.find((l) => l.origin === 'added')?.can.report).toBe(false)
    expect(
      await report(linkFrom(o, 'Lucie Démo').id, { inexact: ['percent'], text: 'x' }),
    ).toMatchObject({ status: 400, fields: { linkId: 'not_reportable' } })
    expect(o.links.find((l) => l.id === waiting?.id)).toMatchObject({
      origin: 'read',
      state: 'declared',
      can: { report: true },
    })
    // Its faults at once, before any write.
    expect(await report(kept?.id as string, { page: 2 })).toMatchObject({
      fields: { inexact: 'required', text: 'required', page: 'without_document' },
    })
    expect(
      await report(kept?.id as string, {
        inexact: ['percent', 'when'],
        text: 'x'.repeat(2001),
        documentId: randomUUID(),
        page: 0,
      }),
    ).toMatchObject({
      fields: {
        inexact: 'unknown_choice',
        text: 'too_long',
        documentId: 'not_the_holders',
        page: 'invalid',
      },
    })
    // A piece of another holder, or one deleted, is refused; so is a page past 9999.
    const piece = (holderId: string, deletedAt: Date | null) => ({
      class: 'personal' as const,
      category: 'other' as const,
      title: 'Pièce',
      storageKey: `test/1217-${Math.random()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      holderId,
      visibility: 'holder' as const,
      deletedAt,
    })
    const [other] = await conn.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(ne(t.holder.id, SAS))
      .limit(1)
    const [theirs, deleted] = await conn.db
      .insert(t.document)
      .values([piece(other?.id as string, null), piece(SAS, new Date())])
      .returning({ id: t.document.id })
    for (const d of [theirs, deleted])
      expect(
        await report(kept?.id as string, { inexact: ['percent'], text: 'x', documentId: d?.id }),
      ).toMatchObject({ fields: { documentId: 'not_the_holders' } })
    expect(
      await report(kept?.id as string, {
        inexact: ['percent'],
        text: 'x',
        documentId: doc?.id,
        page: 10_000,
      }),
    ).toMatchObject({ fields: { page: 'invalid' } })
    expect(await registryReportsOf(conn.db, SAS_FILE)).toEqual([])
    value(
      await report(kept?.id as string, {
        inexact: ['percent'],
        text: 'Les droits de vote sont de 5 %.',
      }),
    )
    value(
      await report(fixed?.id as string, {
        inexact: ['percent'],
        text: 'Les droits de vote sont de 4,5 %, page 3.',
        documentId: doc?.id,
        page: 3,
      }),
    )
    value(await report(gone?.id as string, { inexact: ['missing'], text: 'Aucun usufruit.' }))
    o = await read()
    expect(o.links.find((l) => l.id === kept?.id)).toMatchObject({
      reported: { by: { name: expect.any(String) } },
      can: { report: false },
    })
    // One report open by link; the team's row, read by the team; the task of the file's reports.
    expect(await report(kept?.id as string, { inexact: ['percent'], text: 'x' })).toMatchObject({
      fields: { linkId: 'reported' },
    })
    expect((await lineOf(REGISTRY_REPORTED))?.visibleToClient).toBe('yes')
    const task = () =>
      conn.db
        .select({ status: t.task.status })
        .from(t.task)
        .where(and(eq(t.task.kind, REGISTRY_TASK), eq(t.task.investorFileId, SAS_FILE)))
    expect((await task()).map((x) => x.status)).toEqual(['open'])
    // Block 1's, not block 3's: the approval waits on block 1 for it.
    expect(await openReports(conn.db, SAS_FILE)).toHaveLength(3)
    expect(await openReports(conn.db, SAS_FILE, 'registers')).toEqual([])
    await setStatus('in_review')
    const compliance = await as('staff-compliance', 'backoffice')
    const rights = await rightsOf('staff-compliance', 'backoffice')
    let bo = value(await getOwnership(conn.db, rights, SAS_FILE, new Date()))
    const reportOn = (id: string | undefined) =>
      bo.linkReports.find((r) => r.link?.id === id) as (typeof bo.linkReports)[number]
    expect(reportOn(fixed?.id)).toMatchObject({
      state: 'open',
      link: { inexact: ['percent'], page: 3 },
      document: { id: doc?.id },
      text: 'Les droits de vote sont de 4,5 %, page 3.',
    })
    const before = bo.open.links
    expect(before).toBeGreaterThanOrEqual(3)
    // « Demander une pièce »: the point stays open, the team reads it on its link (v62 21 d).
    value(
      await requestFileInfo(conn.db, compliance, SAS_FILE, {
        subject: 'Procès-verbal de l’assemblée',
        requirementKind: 'dismemberment_deed',
        registryReportId: reportOn(kept?.id).id,
      }),
    )
    expect((await read()).links.find((l) => l.id === kept?.id)).toMatchObject({
      reported: { at: expect.any(String) },
      answer: { kind: 'piece_requested', inexact: ['percent'], given: false },
    })
    // INV-61 tells the same request, with whose link it is; its piece is dropped on the link.
    const fileNow = value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId))
    const answerNow = (await read()).links.find((l) => l.id === kept?.id)?.answer
    const item = fileNow.sections
      .flatMap((x) => x.items)
      .find((i) => i.askedForLink?.linkId === kept?.id)
    expect(item).toMatchObject({
      askedForLink: { linkId: kept?.id, name: 'Romy Démo' },
    })
    expect(answerNow).toMatchObject({ itemId: item?.id })
    await setStatus('in_review')
    // A reported link is answered from its report, never « Modifier » or « Retirer » on its own.
    expect(
      await removeLink(conn.db, compliance, SAS_FILE, { linkId: kept?.id, reason: 'x' }),
    ).toMatchObject({ fields: { linkId: 'reported' } })
    expect(
      await correctLink(conn.db, compliance, SAS_FILE, {
        linkId: kept?.id,
        type: 'owns_voting_rights',
        percentBp: 700,
      }),
    ).toMatchObject({ fields: { linkId: 'reported' } })
    // A report whose link left the graph holds no approval; it counts again with its link.
    await conn.db
      .update(t.relationship)
      .set({ status: 'rejected' })
      .where(eq(t.relationship.id, gone?.id as string))
    expect(value(await getOwnership(conn.db, rights, SAS_FILE, new Date())).open.links).toBe(
      before - 1,
    )
    await conn.db
      .update(t.relationship)
      .set({ status: 'validated' })
      .where(eq(t.relationship.id, gone?.id as string))
    // The middle office decides nothing of block 1.
    expect(
      await correctReportedLink(conn.db, await as('staff-middle-office', 'backoffice'), SAS_FILE, {
        reportId: reportOn(fixed?.id).id,
        percentBp: 450,
        documentId: doc?.id,
      }),
    ).toMatchObject({ status: 403 })
    const correct = (body: Record<string, unknown>) =>
      correctReportedLink(conn.db, compliance, SAS_FILE, body)
    expect(await correct({ reportId: reportOn(fixed?.id).id })).toMatchObject({
      fields: { percentBp: 'required', documentId: 'required' },
    })
    expect(
      await correct({ reportId: reportOn(fixed?.id).id, percentBp: 450, documentId: randomUUID() }),
    ).toMatchObject({ fields: { documentId: 'unknown' } })
    // « Corriger » on a link said not to exist; « Retirer » on one said wrong.
    expect(await correct({ reportId: reportOn(gone?.id).id, percentBp: 50 })).toMatchObject({
      fields: { reportId: 'nothing_to_correct' },
    })
    // The same link again, or a share past 100 %: refused, the report left open.
    expect(
      await correct({ reportId: reportOn(fixed?.id).id, percentBp: 500, documentId: doc?.id }),
    ).toMatchObject({ fields: { link: 'unchanged' } })
    expect(
      await correct({ reportId: reportOn(fixed?.id).id, percentBp: 9_900, documentId: doc?.id }),
    ).toMatchObject({ fields: { percentBp: 'over_total' } })
    expect(
      await removeReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(kept?.id).id,
        reason: 'x',
      }),
    ).toMatchObject({ fields: { reportId: 'not_missing' } })
    bo = value(
      await correct({ reportId: reportOn(fixed?.id).id, percentBp: 450, documentId: doc?.id }),
    )
    expect(await relation(fixed?.id as string)).toMatchObject({
      percentageBp: 450,
      status: 'validated',
      sourceDocumentId: doc?.id,
      sourcePage: 3,
    })
    expect(reportOn(fixed?.id)).toMatchObject({
      state: 'corrected',
      linkOutcome: {
        linkId: fixed?.id,
        removed: false,
        before: { percentBp: 500 },
        after: { percentBp: 450 },
        documentId: doc?.id,
      },
    })
    expect(bo.open.links).toBe(before - 1)
    expect(
      await removeReportedLink(conn.db, compliance, SAS_FILE, { reportId: reportOn(gone?.id).id }),
    ).toMatchObject({ fields: { reason: 'required' } })
    bo = value(
      await removeReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(gone?.id).id,
        reason: 'Aucun usufruit : les statuts lus datent d’avant la donation.',
      }),
    )
    expect((await relation(gone?.id as string)).status).toBe('rejected')
    expect(reportOn(gone?.id)).toMatchObject({
      state: 'corrected',
      linkOutcome: { removed: true, after: null },
    })
    // « Garder le lien », with the answer the team reads: the last one closes the task.
    expect((await task()).map((x) => x.status)).toEqual(['open'])
    value(
      await retainRegistry(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(kept?.id).id,
        answer: 'Le procès-verbal du 02/11 donne 6 %.',
      }),
    )
    expect((await task()).map((x) => x.status)).toEqual(['done'])
    expect(await openReports(conn.db, SAS_FILE)).toEqual([])
    // A report closed takes no other gesture.
    expect(
      await correct({ reportId: reportOn(fixed?.id).id, percentBp: 400, documentId: doc?.id }),
    ).toMatchObject({ fields: { report: 'closed' } })
    await setStatus('draft')
    // The team reads each answer on its link (D1 (suite) v62 3): kept with the answer in full,
    // corrected with the field retained and its piece, removed in « Liens retirés » with the reason.
    o = await read()
    expect(o.links.find((l) => l.id === kept?.id)).toMatchObject({
      reported: null,
      answer: {
        kind: 'kept',
        answer: 'Le procès-verbal du 02/11 donne 6 %.',
        text: 'Les droits de vote sont de 5 %.',
      },
      can: { report: true },
    })
    expect(o.links.find((l) => l.id === fixed?.id)).toMatchObject({
      answer: {
        kind: 'corrected',
        fields: ['percent'],
        after: { percentBp: 450 },
        documentTitle: 'Acte de donation',
      },
    })
    expect(o.links.some((l) => l.id === gone?.id)).toBe(false)
    expect(o.removedByOnevest).toEqual([
      expect.objectContaining({
        linkId: gone?.id,
        fromName: 'Romy Démo',
        toName: expect.any(String),
        type: 'usufruct',
        percentBp: 100,
        source: { documentId: doc?.id, title: 'Acte de donation', page: 2 },
        declaredBy: null,
        reason: 'Aucun usufruit : les statuts lus datent d’avant la donation.',
      }),
    ])
  })

  it('decides a declared link the team reported from its report (D3 v238)', async () => {
    await setStatus('draft')
    const people = await conn.db
      .insert(t.person)
      .values(
        ['Inès', 'Noé', 'Lou', 'Max', 'Eva'].map((n) => ({ firstNames: n, lastName: 'Démo' })),
      )
      .returning({ id: t.person.id })
    const declared = (from: string | undefined, status: 'declared' | 'validated') => ({
      fromPersonId: from as string,
      toOrganisationId: SAS_ORG,
      type: 'owns_voting_rights' as const,
      percentageBp: 100,
      proposedBy: 'reading' as const,
      status,
      ...(status === 'declared'
        ? { declaredBy: user(HUGUES), declaredAt: new Date() }
        : { validatedAt: new Date() }),
    })
    const [acc, cor, rem, ref, val] = await conn.db
      .insert(t.relationship)
      .values([
        declared(people[0]?.id, 'declared'),
        declared(people[1]?.id, 'declared'),
        declared(people[2]?.id, 'declared'),
        declared(people[3]?.id, 'declared'),
        declared(people[4]?.id, 'validated'),
      ])
      .returning({ id: t.relationship.id })
    const ids = [acc, cor, rem, ref, val].map((r) => r?.id as string)
    const [doc] = await conn.db
      .insert(t.document)
      .values({
        class: 'kyc',
        category: 'other',
        title: 'Registre des mouvements',
        storageKey: `test/1239-${Math.random()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        holderId: SAS,
        investorFileId: SAS_FILE,
        visibility: 'holder',
      })
      .returning({ id: t.document.id })
    for (const [id, inexact] of [
      [ids[0], ['percent']],
      [ids[1], ['percent']],
      [ids[2], ['missing']],
      [ids[3], ['percent']],
      [ids[4], ['percent']],
    ] as const) {
      value(
        await reportOwnershipLink(conn.db, await as(HUGUES), subId, id as string, {
          inexact: [...inexact],
          text: 'Le registre donne 2,5 %.',
          documentId: doc?.id,
        }),
      )
    }
    expect((await read()).links.find((l) => l.id === ids[0])).toMatchObject({
      state: 'declared',
      reported: { at: expect.any(String) },
      can: { report: false },
    })
    await setStatus('in_review')
    const compliance = await as('staff-compliance', 'backoffice')
    const rights = await rightsOf('staff-compliance', 'backoffice')
    const bo = value(await getOwnership(conn.db, rights, SAS_FILE, new Date()))
    const reportOn = (id: string | undefined) =>
      bo.linkReports.find(
        (r) => r.link?.id === id && r.state === 'open',
      ) as (typeof bo.linkReports)[number]
    // « Accepter » and « Refuser » no longer decide it alone, nor « Garder le lien ».
    expect(await acceptLink(conn.db, compliance, SAS_FILE, { linkId: ids[0] })).toMatchObject({
      fields: { linkId: 'reported' },
    })
    expect(
      await refuseLink(conn.db, compliance, SAS_FILE, { linkId: ids[0], reason: 'x' }),
    ).toMatchObject({ fields: { linkId: 'reported' } })
    expect(
      await retainRegistry(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[0]).id,
        answer: 'x',
      }),
    ).toMatchObject({ fields: { reportId: 'declared_link' } })
    // The middle office decides nothing; a validated link's report is kept, never accepted.
    expect(
      await acceptReportedLink(conn.db, await as('staff-middle-office', 'backoffice'), SAS_FILE, {
        reportId: reportOn(ids[0]).id,
        answer: 'x',
      }),
    ).toMatchObject({ status: 403 })
    expect(
      await acceptReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[4]).id,
        answer: 'x',
      }),
    ).toMatchObject({ fields: { linkId: 'not_declared' } })
    expect(
      await refuseReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[4]).id,
        reason: 'x',
      }),
    ).toMatchObject({ fields: { linkId: 'not_declared' } })
    // « Accepter tel quel », with its answer: accepted as declared, the report closed.
    expect(
      await acceptReportedLink(conn.db, compliance, SAS_FILE, { reportId: reportOn(ids[0]).id }),
    ).toMatchObject({ fields: { answer: 'required' } })
    expect(
      await acceptReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[0]).id,
        answer: 'x'.repeat(REFUSAL_MAX + 1),
      }),
    ).toMatchObject({ fields: { answer: 'too_long' } })
    // Over 100 % with the validated links of its kind: refused, the link stays declared.
    await conn.db
      .update(t.relationship)
      .set({ percentageBp: 10_000 })
      .where(eq(t.relationship.id, ids[0] as string))
    expect(
      await acceptReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[0]).id,
        answer: 'x',
      }),
    ).toMatchObject({ fields: { percentBp: 'over_total' } })
    expect(await relation(ids[0] as string)).toMatchObject({ status: 'declared' })
    await conn.db
      .update(t.relationship)
      .set({ percentageBp: 100 })
      .where(eq(t.relationship.id, ids[0] as string))
    value(
      await acceptReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[0]).id,
        answer: 'Le procès-verbal donne 1 %.',
      }),
    )
    expect(await relation(ids[0] as string)).toMatchObject({ status: 'validated' })
    // « Corriger et accepter »: the declaration accepted as corrected.
    value(
      await correctReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[1]).id,
        percentBp: 250,
        documentId: doc?.id,
      }),
    )
    expect(await relation(ids[1] as string)).toMatchObject({
      status: 'validated',
      percentageBp: 250,
    })
    // « Retirer le lien »: out of the graph.
    value(
      await removeReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[2]).id,
        reason: 'Aucun droit de vote.',
      }),
    )
    expect(await relation(ids[2] as string)).toMatchObject({ status: 'rejected' })
    // « Refuser », reason required: back with the team to correct, the report closed.
    expect(
      await refuseReportedLink(conn.db, compliance, SAS_FILE, { reportId: reportOn(ids[3]).id }),
    ).toMatchObject({ fields: { reason: 'required' } })
    expect(
      await refuseReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[3]).id,
        reason: 'x'.repeat(REFUSAL_MAX + 1),
      }),
    ).toMatchObject({ fields: { reason: 'too_long' } })
    value(
      await refuseReportedLink(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[3]).id,
        reason: 'Le registre ne le montre pas : corrigez le pourcentage.',
      }),
    )
    expect(await relation(ids[3] as string)).toMatchObject({
      status: 'to_correct',
      refusedReason: 'Le registre ne le montre pas : corrigez le pourcentage.',
    })
    const after = value(await getOwnership(conn.db, rights, SAS_FILE, new Date())).linkReports
    for (const id of ids.slice(0, 4)) {
      expect(after.find((r) => r.link?.id === id)?.state).not.toBe('open')
    }
    expect(after.find((r) => r.link?.id === ids[3])?.linkOutcome).toMatchObject({
      declared: true,
      refused: true,
    })
    // The team reads each decision on its link.
    value(
      await retainRegistry(conn.db, compliance, SAS_FILE, {
        reportId: reportOn(ids[4]).id,
        answer: 'x',
      }),
    )
    await setStatus('draft')
    const o = await read()
    expect(o.links.find((l) => l.id === ids[0])).toMatchObject({
      state: 'validated',
      answer: { kind: 'kept', accepted: true, answer: 'Le procès-verbal donne 1 %.' },
    })
    expect(o.links.find((l) => l.id === ids[1])).toMatchObject({
      state: 'validated',
      answer: { kind: 'corrected', accepted: true, fields: ['percent'] },
    })
    expect(o.links.find((l) => l.id === ids[3])).toMatchObject({
      state: 'to_correct',
      answer: null,
    })
    expect(o.links.find((l) => l.id === ids[4])?.answer).toMatchObject({
      kind: 'kept',
      accepted: false,
    }) // Out of the next tests' graph: nothing left owed by the team.
    await conn.db
      .update(t.relationship)
      .set({ status: 'rejected' })
      .where(inArray(t.relationship.id, ids))
  })

  it('keeps each member’s one-time banners seen, the reader’s too (D1 (suite) v62; #1234)', async () => {
    const link = randomUUID()
    const key = `answer:${link}:2026-12-18T09:00:00.000Z`
    const hugues = await rightsOf(HUGUES, 'investor')
    const viewer = await loadRights(conn.db, {
      sessionId: 't',
      userId: VIEWER,
      audience: 'investor',
    })
    expect((await read()).seen).toEqual([])
    // Its faults: no key, too many, a key of another shape.
    expect(await markOwnershipSeen(conn.db, hugues, subId, {})).toMatchObject({
      fields: { keys: 'required' },
    })
    expect(
      await markOwnershipSeen(conn.db, hugues, subId, { keys: Array(21).fill(key) }),
    ).toMatchObject({ fields: { keys: 'too_many' } })
    expect(
      await markOwnershipSeen(conn.db, hugues, subId, { keys: [`other:${link}:x`] }),
    ).toMatchObject({ fields: { keys: 'invalid' } })
    // Marked twice is marked once; each member keeps their own.
    expect(value(await markOwnershipSeen(conn.db, hugues, subId, { keys: [key, key] }))).toEqual({
      seen: [key],
    })
    value(await markOwnershipSeen(conn.db, hugues, subId, { keys: [key] }))
    expect((await read()).seen).toEqual([key])
    expect(value(await getEntityOwnership(conn.db, viewer, subId)).seen).toEqual([])
    value(await markOwnershipSeen(conn.db, viewer, subId, { keys: [key] }))
    expect(value(await getEntityOwnership(conn.db, viewer, subId)).seen).toEqual([key])
    // A stranger to the entity is told nothing.
    expect(
      await markOwnershipSeen(conn.db, await rightsOf('staff-compliance', 'backoffice'), subId, {
        keys: [key],
      }),
    ).toMatchObject({ status: 404 })

    // A member of another entity is told nothing, and writes nothing.
    const other = `answer:${randomUUID()}:2026-12-18T09:00:00.000Z`
    const grants = await conn.db
      .update(t.accessGrant)
      .set({ holderId: seedId('holder', 'montclar-sc') })
      .where(and(eq(t.accessGrant.userId, VIEWER), eq(t.accessGrant.holderId, SAS)))
      .returning({ id: t.accessGrant.id })
    expect(grants.length > 0).toBe(true)
    const elsewhere = await loadRights(conn.db, {
      sessionId: 't',
      userId: VIEWER,
      audience: 'investor',
    })
    expect(await markOwnershipSeen(conn.db, elsewhere, subId, { keys: [other] })).toMatchObject({
      status: 404,
    })
    await conn.db
      .update(t.accessGrant)
      .set({ holderId: SAS })
      .where(
        inArray(
          t.accessGrant.id,
          grants.map((g) => g.id),
        ),
      )
    const written = await conn.db
      .select({ key: t.ownershipAnswerSeen.answerKey })
      .from(t.ownershipAnswerSeen)
      .where(eq(t.ownershipAnswerSeen.answerKey, other))
    expect(written).toEqual([])
    // A mark kept on another file is never served on this one.
    const [another] = await conn.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(ne(t.investorFile.id, SAS_FILE))
      .limit(1)
    await conn.db
      .insert(t.ownershipAnswerSeen)
      .values({ userId: user(HUGUES), investorFileId: another?.id as string, answerKey: other })
    expect((await read()).seen).toEqual([key])
    // Far more marks than answers on one file: refused, nothing written.
    await conn.db.insert(t.ownershipAnswerSeen).values(
      Array.from({ length: SEEN_KEPT_MAX - 1 }, (_, i) => ({
        userId: user(HUGUES),
        investorFileId: SAS_FILE,
        answerKey: `answer:${randomUUID()}:${i}`,
      })),
    )
    const many = [0, 1].map(() => `answer:${randomUUID()}:2026-12-18T09:00:00.000Z`)
    expect(await markOwnershipSeen(conn.db, hugues, subId, { keys: many })).toMatchObject({
      fields: { keys: 'too_many' },
    })
    await conn.db
      .delete(t.ownershipAnswerSeen)
      .where(eq(t.ownershipAnswerSeen.userId, user(HUGUES)))
  })

  it('reads the chart filed on its item and proposes its links, dashed (v30 2)', async () => {
    await setStatus('draft')
    const storage = memoryStorage()
    const key = `holders/${SAS}/organigramme-lecture.pdf`
    await storage.write?.(key, Buffer.from('%PDF-1.7\n% demonstration\n'))
    const [doc] = await conn.db
      .insert(t.document)
      .values({
        class: 'kyc',
        category: 'ownership_chart',
        title: 'organigramme-lecture.pdf',
        storageKey: key,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        holderId: SAS,
        investorFileId: SAS_FILE,
        visibility: 'holder',
      })
      .returning({ id: t.document.id })
    const [item] = await conn.db
      .select({
        id: t.requirement.id,
        documentId: t.requirement.documentId,
        status: t.requirement.status,
      })
      .from(t.requirement)
      .where(
        and(eq(t.requirement.investorFileId, SAS_FILE), eq(t.requirement.kind, 'ownership_chart')),
      )
    expect(item).toBeDefined()
    await conn.db
      .update(t.requirement)
      .set({ status: 'received', documentId: doc?.id })
      .where(eq(t.requirement.id, item?.id as string))
    const READ: OwnershipRead = {
      links: [
        // The holding's owner first: proposed once the holding is in the graph.
        {
          holder: { kind: 'person', firstNames: 'Mia', lastName: 'Lecture' },
          held: 'Holding Lecture SAS',
          nature: 'owns_capital',
          percent: 100,
          page: 2,
        },
        {
          holder: { kind: 'entity', name: 'Holding Lecture SAS' },
          held: null,
          nature: 'owns_capital',
          percent: 4,
          page: 1,
        },
        {
          holder: { kind: 'person', firstNames: 'Ilan', lastName: 'Lecture' },
          held: null,
          nature: 'owns_voting_rights',
          percent: 3.5,
          page: 1,
        },
        // Left to the team's hand: no share, an entity the graph never reaches, no name.
        {
          holder: { kind: 'person', firstNames: 'Sans', lastName: 'Part' },
          held: null,
          nature: 'owns_capital',
          percent: null,
          page: 1,
        },
        {
          holder: { kind: 'person', firstNames: 'Hors', lastName: 'Graphe' },
          held: 'Inconnue SA',
          nature: 'owns_capital',
          percent: 50,
          page: 1,
        },
        {
          holder: { kind: 'entity', name: null },
          held: null,
          nature: 'owns_capital',
          percent: 1,
          page: 1,
        },
      ],
    }
    const engine = (read: OwnershipRead | Error) => ({
      ownership: async () => {
        if (read instanceof Error) throw read
        return read
      },
    })
    const readIt = async (key2: string, e: ReturnType<typeof engine> | null) =>
      readEntityOwnership(conn.db, await as(key2), storage, e, subId, { requirementId: item?.id })
    // Who may only read is refused; no engine, the route says « reading unavailable ».
    expect(
      await readEntityOwnership(
        conn.db,
        writer(await loadRights(conn.db, { sessionId: 't', userId: VIEWER, audience: 'investor' })),
        storage,
        engine(READ),
        subId,
        { requirementId: item?.id },
      ),
    ).toMatchObject({ status: 403 })
    await expect(readIt(HUGUES, null)).rejects.toBeInstanceOf(ReadingUnavailable)
    expect(await readIt(HUGUES, engine(READ))).toMatchObject({ ok: true })
    let o = await read()
    const proposed = o.links.filter((l) => l.source?.documentId === doc?.id)
    expect(
      proposed.map((l) => [
        o.nodes.find((n) => n.id === l.from)?.name,
        l.type,
        l.percentBp,
        l.state,
        l.origin,
        l.source?.page,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ['Mia Lecture', 'owns_capital', 10_000, 'proposed', 'read', 2],
        ['Holding Lecture SAS', 'owns_capital', 400, 'proposed', 'read', 1],
        ['Ilan Lecture', 'owns_voting_rights', 350, 'proposed', 'read', 1],
      ]),
    )
    expect(proposed).toHaveLength(3)
    expect(o.readings.filter((r) => r.itemId === item?.id)).toEqual([
      expect.objectContaining({
        itemId: item?.id,
        documentId: doc?.id,
        name: 'organigramme-lecture.pdf',
        found: 3,
      }),
    ])
    expect((await lineOf(OWNERSHIP_READ))?.visibleToClient).toBe('yes')
    // Read again (a reload): the piece read once is not read again, a discarded proposal stays
    // discarded and its line keeps what it found.
    const holding = proposed.find(
      (l) => o.nodes.find((n) => n.id === l.from)?.name === 'Holding Lecture SAS',
    )
    value(await gesture(holding?.id as string, 'discard', {}))
    const discarded = (await relation(holding?.id as string)).status
    let calls = 0
    const counting = {
      ownership: async () => {
        calls += 1
        return {
          links: [
            ...READ.links,
            {
              holder: { kind: 'person' as const, firstNames: 'Zoé', lastName: 'Lecture' },
              held: null,
              nature: 'owns_voting_rights' as const,
              percent: 50,
              page: 2,
            },
          ],
        }
      },
    }
    expect(await readIt(HUGUES, counting)).toEqual({ ok: true, value: null })
    expect(calls).toBe(0)
    o = await read()
    const rows = await conn.db
      .select({ id: t.relationship.id, status: t.relationship.status })
      .from(t.relationship)
      .where(eq(t.relationship.sourceDocumentId, doc?.id as string))
    expect(rows).toHaveLength(3)
    expect(rows.find((r) => r.id === holding?.id)?.status).toBe(discarded)
    expect(o.readings.find((r) => r.itemId === item?.id)).toMatchObject({ found: 3 })
    // Another piece on the item, the engine fails on it: the piece is kept, its line says it
    // was not read; read again, it is (a failed reading may be retried).
    const [doc2] = await conn.db
      .insert(t.document)
      .values({
        class: 'kyc',
        category: 'ownership_chart',
        title: 'organigramme-2.pdf',
        storageKey: key,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '1'.repeat(64),
        source: 'test',
        holderId: SAS,
        investorFileId: SAS_FILE,
        visibility: 'holder',
      })
      .returning({ id: t.document.id })
    await conn.db
      .update(t.requirement)
      .set({ documentId: doc2?.id })
      .where(eq(t.requirement.id, item?.id as string))
    expect(await readIt(HUGUES, engine(new ReadingUnavailable()))).toMatchObject({ ok: true })
    const failed = (await read()).readings.find((r) => r.itemId === item?.id)
    expect(failed).toMatchObject({ documentId: doc2?.id, found: null })
    expect(failed?.at).not.toBeNull()
    expect(await readIt(HUGUES, counting)).toMatchObject({ ok: true })
    expect(calls).toBe(1)
    const retried = (await read()).readings.find((r) => r.itemId === item?.id)
    expect(retried?.documentId).toBe(doc2?.id)
    expect(retried?.found).not.toBeNull()
    // The engine takes seconds: a file sent meanwhile, or the piece replaced, takes nothing from
    // what was read, no link and no line.
    const another = async (n: number) => {
      const [d] = await conn.db
        .insert(t.document)
        .values({
          class: 'kyc',
          category: 'ownership_chart',
          title: `organigramme-${n}.pdf`,
          storageKey: key,
          mimeType: 'application/pdf',
          sizeBytes: 1,
          sha256: String(n).repeat(64),
          source: 'test',
          holderId: SAS,
          investorFileId: SAS_FILE,
          visibility: 'holder',
        })
        .returning({ id: t.document.id })
      await conn.db
        .update(t.requirement)
        .set({ documentId: d?.id })
        .where(eq(t.requirement.id, item?.id as string))
      return d?.id as string
    }
    const meanwhile = (change: () => Promise<unknown>) => ({
      ownership: async () => {
        await change()
        return READ
      },
    })
    const sentDoc = await another(3)
    expect(
      await readIt(
        HUGUES,
        meanwhile(() => setStatus('in_review')),
      ),
    ).toMatchObject({
      ok: true,
    })
    await setStatus('draft')
    const replacedDoc = await another(4)
    expect(
      await readIt(
        HUGUES,
        meanwhile(() =>
          conn.db
            .update(t.requirement)
            .set({ documentId: doc2?.id })
            .where(eq(t.requirement.id, item?.id as string)),
        ),
      ),
    ).toMatchObject({ ok: true })
    for (const d of [sentDoc, replacedDoc]) {
      expect(
        await conn.db
          .select({ id: t.relationship.id })
          .from(t.relationship)
          .where(eq(t.relationship.sourceDocumentId, d)),
      ).toHaveLength(0)
      expect(
        (
          await conn.db
            .select({ after: t.timelineEvent.after })
            .from(t.timelineEvent)
            .where(
              and(
                eq(t.timelineEvent.subjectId, SAS_FILE),
                eq(t.timelineEvent.action, OWNERSHIP_READ),
              ),
            )
        ).filter((l) => (l.after as { documentId?: string } | null)?.documentId === d),
      ).toHaveLength(0)
    }
    // Out of the next tests' graph.
    await conn.db
      .update(t.relationship)
      .set({ status: 'rejected' })
      .where(inArray(t.relationship.sourceDocumentId, [doc?.id, doc2?.id] as string[]))
    await conn.db
      .update(t.requirement)
      .set({ status: item?.status, documentId: item?.documentId ?? null })
      .where(eq(t.requirement.id, item?.id as string))
  })

  it('reads a document added from the panel for it to pre-fill, proposing nothing (v30 3)', async () => {
    await setStatus('draft')
    const storage = memoryStorage()
    const key = `holders/${SAS}/pacte-associes.pdf`
    await storage.write?.(key, Buffer.from('%PDF-1.7\n% demonstration\n'))
    const proof = async (category: string) => {
      const [doc] = await conn.db
        .insert(t.document)
        .values({
          class: 'kyc',
          category,
          title: 'pacte-associes.pdf',
          fileName: 'pacte-associes.pdf',
          storageKey: key,
          mimeType: 'application/pdf',
          sizeBytes: 1,
          sha256: '0'.repeat(64),
          source: 'test',
          holderId: SAS,
          investorFileId: SAS_FILE,
          visibility: 'holder',
        })
        .returning({ id: t.document.id })
      return doc?.id as string
    }
    // Filed as the panel files it: the same write as any piece of the file.
    const pactKey = `holders/${SAS}/${randomUUID()}`
    await storage.write?.(pactKey, Buffer.from('%PDF-1.7\n% demonstration\n'))
    const pact = value(
      await registerUpload(conn.db, await as(HUGUES), storage, {
        holderId: SAS,
        investorFileId: SAS_FILE,
        key: pactKey,
        category: OWNERSHIP_PROOF,
        title: 'pacte-associes.pdf',
        mimeType: 'application/pdf',
      }),
    ).id
    const other = await proof('annual_accounts')
    const engine = (read: OwnershipRead | Error) => ({
      ownership: async () => {
        if (read instanceof Error) throw read
        return read
      },
    })
    const READ: OwnershipRead = {
      links: [
        {
          holder: { kind: 'person', firstNames: 'Inès', lastName: 'Pacte' },
          held: null,
          nature: 'usufruct',
          percent: 12.5,
          page: 3,
        },
        {
          holder: { kind: 'person', firstNames: 'Sans', lastName: 'Part' },
          held: null,
          nature: 'owns_capital',
          percent: null,
          page: 1,
        },
      ],
    }
    const proofRead = async (who: string, documentId: string, e = engine(READ)) =>
      readOwnershipProof(conn.db, await as(who), storage, e, subId, { documentId })
    // It joins the section's documents, for « D'abord, le document qui le prouve ».
    let o = await read()
    expect(o.documents.some((d) => d.id === pact)).toBe(true)
    expect(o.documents.some((d) => d.id === other)).toBe(false)
    // A reader is refused; a document of another category is not read here.
    expect(
      await readOwnershipProof(
        conn.db,
        writer(await loadRights(conn.db, { sessionId: 't', userId: VIEWER, audience: 'investor' })),
        storage,
        engine(READ),
        subId,
        { documentId: pact },
      ),
    ).toMatchObject({ status: 403 })
    expect(await proofRead(HUGUES, other)).toMatchObject({ status: 404 })
    const before = o.links.length
    expect(value(await proofRead(HUGUES, pact))).toEqual({
      documentId: pact,
      found: 1,
      links: [
        {
          holder: { kind: 'person', firstNames: 'Inès', lastName: 'Pacte' },
          to: o.subject,
          nature: 'usufruct',
          percentBp: 1250,
          page: 3,
        },
      ],
    })
    o = await read()
    expect(o.links).toHaveLength(before)
    // Not read: the panel says so, nothing pre-filled.
    expect(value(await proofRead(HUGUES, pact, engine(new ReadingUnavailable())))).toEqual({
      documentId: pact,
      found: null,
      links: [],
    })
    await conn.db
      .update(t.document)
      .set({ deletedAt: new Date() })
      .where(inArray(t.document.id, [pact, other]))
  })

  it('reads as read a piece whose links were proposed with it, never read twice (v30 2)', async () => {
    const [item] = await conn.db
      .select({
        id: t.requirement.id,
        documentId: t.requirement.documentId,
        status: t.requirement.status,
      })
      .from(t.requirement)
      .where(
        and(eq(t.requirement.investorFileId, SAS_FILE), eq(t.requirement.kind, 'ownership_chart')),
      )
    const [doc] = await conn.db
      .insert(t.document)
      .values({
        class: 'kyc',
        category: 'ownership_chart',
        title: 'organigramme-ancien.pdf',
        storageKey: `holders/${SAS}/organigramme-ancien.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        holderId: SAS,
        investorFileId: SAS_FILE,
        visibility: 'holder',
      })
      .returning({ id: t.document.id })
    await conn.db
      .update(t.requirement)
      .set({ status: 'received', documentId: doc?.id })
      .where(eq(t.requirement.id, item?.id as string))
    // Received, not read yet: it waits, the page reads it.
    expect((await read()).readings.find((r) => r.itemId === item?.id)).toEqual({
      itemId: item?.id,
      kind: 'ownership_chart',
      documentId: doc?.id,
      name: 'organigramme-ancien.pdf',
      at: null,
      found: null,
    })
    const [person] = await conn.db
      .insert(t.person)
      .values({ firstNames: 'Ancien', lastName: 'Lu' })
      .returning({ id: t.person.id })
    await conn.db.insert(t.relationship).values({
      fromPersonId: person?.id,
      toOrganisationId: SAS_ORG,
      type: 'owns_capital',
      percentageBp: 100,
      proposedBy: 'reading',
      status: 'rejected',
      sourceDocumentId: doc?.id,
    })
    expect((await read()).readings.find((r) => r.itemId === item?.id)).toMatchObject({
      documentId: doc?.id,
      found: 1,
    })
    await conn.db
      .update(t.requirement)
      .set({ status: item?.status, documentId: item?.documentId ?? null })
      .where(eq(t.requirement.id, item?.id as string))
  })

  it('keeps the team’s lines as rows of the file, never a staff-only line', async () => {
    const rows = await conn.db
      .select({ visible: t.timelineEvent.visibleToClient, n: sql<number>`count(*)::int` })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, SAS_FILE),
          sql`${t.timelineEvent.action} like 'file.link_%'`,
        ),
      )
      .groupBy(t.timelineEvent.visibleToClient)
    expect(rows.find((r) => r.visible === 'yes')?.n).toBeGreaterThan(5)
  })

  it('decides a control and a status the team declared, and tells the team (D3 v232 3, 4; D1 v62 2)', async () => {
    await setStatus('draft')
    let o = value(
      await add({
        kind: 'organisation',
        legalName: 'Varnessac SA',
        listed: true,
        to: SAS_ORG,
        type: 'owns_voting_rights',
        percentBp: 1500,
      }),
    )
    const varnessac = nameIs(o, 'Varnessac SA')
    o = value(
      await add({
        ...person('Romane', 'Esquirol'),
        to: SAS_ORG,
        type: 'controls',
        means: 'veto',
        detail: 'Le pacte d’associés de la SC (article 5) lui donne un droit de veto.',
      }),
    )
    const control = linkFrom(o, 'Romane Esquirol')
    const holding = linkFrom(o, 'Varnessac SA')
    // Declared and undecided, the status stops the branch: no one is asked above it.
    expect(o.nodes.find((n) => n.id === varnessac)?.statuses).toEqual([
      { status: 'listed', decision: null },
    ])
    expect(o.incomplete.some((i) => i.organisationId === varnessac)).toBe(false)
    await setStatus('in_review')
    const compliance = await as('staff-compliance', 'backoffice')
    const rights = await rightsOf('staff-compliance', 'backoffice')
    const bo = async () => value(await getOwnership(conn.db, rights, SAS_FILE, new Date()))
    let b = await bo()
    const decide = b.declarations.toDecide
    expect(b.links.find((l) => l.id === control.id)?.control).toEqual({
      means: 'veto',
      detail: 'Le pacte d’associés de la SC (article 5) lui donne un droit de veto.',
    })
    expect(b.entityStatuses.find((e) => e.organisationId === varnessac)).toMatchObject({
      statuses: [{ status: 'listed', decision: null }],
      undecided: true,
      incomplete: false,
      declared: { by: { id: user(HUGUES) } },
    })
    // Not a candidate while the control is declared; accepted, one whatever her share.
    expect(b.beneficialOwners.some((x) => x.personId === control.from)).toBe(false)
    b = value(await acceptLink(conn.db, compliance, SAS_FILE, { linkId: control.id }))
    expect(b.beneficialOwners.find((x) => x.personId === control.from)).toMatchObject({
      basis: 'other_means',
      decision: 'candidate',
      sharePercentBp: null,
      path: [control.id],
    })
    expect(b.declarations.toDecide).toBe(decide - 1)
    // The status holds the approval while undecided, and while its branch waits on the team.
    const open = b.open.links
    // « Confirmer le statut »: on a piece of the file or a public source and its day.
    const confirm = (body: Record<string, unknown>) =>
      confirmEntityStatus(conn.db, compliance, SAS_FILE, { organisationId: varnessac, ...body })
    expect(await confirm({})).toMatchObject({
      status: 400,
      fields: { sourceName: 'required', consultedOn: 'required' },
    })
    expect(await confirm({ sourceName: 'x'.repeat(301), consultedOn: '2999-01-01' })).toMatchObject(
      { fields: { sourceName: 'too_long', consultedOn: 'in_the_future' } },
    )
    expect(await confirm({ documentId: randomUUID() })).toMatchObject({
      fields: { documentId: 'not_the_holders' },
    })
    // A real piece, of another holder: never confirmed on, nor its id told to the team.
    const [mine] = await conn.db
      .select({ holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    const [foreign] = await conn.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(ne(t.document.holderId, mine?.holderId as string))
      .limit(1)
    expect(foreign).toBeDefined()
    expect(await confirm({ documentId: foreign?.id })).toMatchObject({
      fields: { documentId: 'not_the_holders' },
    })
    expect(
      await confirmEntityStatus(conn.db, compliance, SAS_FILE, {
        organisationId: SAS_ORG,
        sourceName: 'x',
        consultedOn: '2026-11-11',
      }),
    ).toMatchObject({ fields: { organisationId: 'no_declared_status' } })
    expect(
      await confirmEntityStatus(conn.db, await as('staff-middle-office', 'backoffice'), SAS_FILE, {
        organisationId: varnessac,
        sourceName: 'x',
        consultedOn: '2026-11-11',
      }),
    ).toMatchObject({ status: 403 })
    b = value(
      await confirm({
        sourceName: 'Liste des valeurs admises sur Euronext Paris',
        consultedOn: '2026-11-11',
      }),
    )
    expect(b.entityStatuses.find((e) => e.organisationId === varnessac)).toMatchObject({
      statuses: [
        {
          status: 'listed',
          decision: {
            kind: 'confirmed',
            by: { id: user('staff-compliance') },
            source: {
              kind: 'public',
              name: 'Liste des valeurs admises sur Euronext Paris',
              consultedOn: '2026-11-11',
            },
          },
        },
      ],
      undecided: false,
    })
    expect(b.declarations.toDecide).toBe(decide - 2)
    expect(b.open.links).toBe(open - 1)
    expect(await confirm({ sourceName: 'x', consultedOn: '2026-11-11' })).toMatchObject({
      fields: { organisationId: 'already_decided' },
    })
    expect((await read()).nodes.find((n) => n.id === varnessac)?.statuses).toEqual([
      {
        status: 'listed',
        decision: {
          kind: 'confirmed',
          at: expect.any(String),
          reason: null,
          source: {
            kind: 'public',
            name: 'Liste des valeurs admises sur Euronext Paris',
            consultedOn: '2026-11-11',
          },
        },
      },
    ])
    // « Annuler », then « Ne pas retenir » with the reason the team reads.
    b = value(
      await cancelEntityStatus(conn.db, compliance, SAS_FILE, { organisationId: varnessac }),
    )
    expect(b.entityStatuses.find((e) => e.organisationId === varnessac)?.undecided).toBe(true)
    expect(
      await cancelEntityStatus(conn.db, compliance, SAS_FILE, { organisationId: varnessac }),
    ).toMatchObject({ fields: { organisationId: 'not_confirmed' } })
    const notRetain = (reason?: string) =>
      notRetainEntityStatus(conn.db, compliance, SAS_FILE, { organisationId: varnessac, reason })
    expect(await notRetain()).toMatchObject({ fields: { reason: 'required' } })
    expect(await notRetain('x'.repeat(2001))).toMatchObject({ fields: { reason: 'too_long' } })
    const reason =
      'Varnessac SA n’est pas sur la liste des valeurs admises. Indiquez qui la détient.'
    b = value(await notRetain(reason))
    expect(b.entityStatuses.find((e) => e.organisationId === varnessac)).toMatchObject({
      statuses: [{ decision: { kind: 'not_retained', reason } }],
      undecided: false,
      incomplete: true,
    })
    expect(b.declarations.withClient).toBeGreaterThanOrEqual(1)
    expect(b.open.links).toBe(open)
    const said = await lineOf(ENTITY_STATUS_NOT_RETAINED)
    expect(said).toMatchObject({
      visibleToClient: 'yes',
      reason,
      after: { organisationId: varnessac, statuses: ['listed'] },
    })
    // The team: the branch incomplete, the reason on the entity; the status not declared again.
    o = await read()
    expect(o.nodes.find((n) => n.id === varnessac)?.statuses).toEqual([
      {
        status: 'listed',
        decision: { kind: 'not_retained', at: expect.any(String), reason, source: null },
      },
    ])
    expect(o.incomplete.some((i) => i.organisationId === varnessac)).toBe(true)
    expect(o.refusedBranches).toEqual([varnessac])
    // In review, the team owes who holds it, as a refused link: the section is held, a holder of
    // the entity is taken, any other addition waits for the file (D1 (suite) v62 20 c, 20 e).
    const pending = async () => {
      const [file] = await conn.db
        .select()
        .from(t.investorFile)
        .where(eq(t.investorFile.id, SAS_FILE))
      return ownershipPending(conn.db, file as typeof t.investorFile.$inferSelect, new Date())
    }
    expect((await pending()).owed).toBe(true)
    // An incomplete branch with no status refused is the team's once the file is open again.
    await setStatus('draft')
    o = value(
      await add({
        kind: 'organisation',
        legalName: 'Autre SA',
        to: SAS_ORG,
        type: 'owns_voting_rights',
        percentBp: 100,
      }),
    )
    const autre = nameIs(o, 'Autre SA')
    await setStatus('in_review')
    const odile = { ...person('Odile', 'Varnessac'), type: 'owns_capital', percentBp: 5500 }
    expect(await add({ ...odile, to: SAS_ORG, percentBp: 500 })).toMatchObject({ status: 409 })
    expect(await add({ ...odile, to: autre })).toMatchObject({ status: 409 })
    // An entity added above it is owed in turn, until a person: the branch goes on.
    o = value(
      await add({
        kind: 'organisation',
        legalName: 'Holding Varnessac',
        to: varnessac,
        type: 'owns_capital',
        percentBp: 5500,
      }),
    )
    const holdingV = nameIs(o, 'Holding Varnessac')
    expect(o.incomplete.some((i) => i.organisationId === varnessac)).toBe(false)
    expect(o.incomplete.some((i) => i.organisationId === holdingV)).toBe(true)
    expect((await pending()).owed).toBe(true)
    // The back office counts the branch with the client as the team owes it: a holding added
    // above it with no one above in turn leaves it « chez le client ».
    b = await bo()
    expect(b.entityStatuses.find((e) => e.organisationId === varnessac)?.incomplete).toBe(true)
    expect(b.declarations.withClient).toBeGreaterThanOrEqual(1)
    expect((await pending()).owed).toBe(true)
    o = value(await add({ ...odile, to: holdingV }))
    expect(o.incomplete.some((i) => i.organisationId === holdingV)).toBe(false)
    expect((await pending()).owed).toBe(false)
    expect(
      (await bo()).entityStatuses.find((e) => e.organisationId === varnessac)?.incomplete,
    ).toBe(false)
    await setStatus('draft')
    value(await gesture(linkFrom(o, 'Odile Varnessac').id, 'remove'))
    value(await gesture(linkFrom(o, 'Holding Varnessac').id, 'remove'))
    value(await gesture(linkFrom(o, 'Autre SA').id, 'remove'))
    const again = {
      kind: 'organisation',
      legalName: 'Varnessac SA',
      to: SAS_ORG,
      type: 'owns_voting_rights',
      percentBp: 1500,
    }
    expect(await gesture(holding.id, 'edit', { ...again, listed: true })).toMatchObject({
      status: 409,
      gate: 'status_not_retained',
    })
    // Another status is a new declaration, decided at review.
    o = value(await gesture(holding.id, 'edit', { ...again, public: true }))
    expect(o.nodes.find((n) => n.id === varnessac)?.statuses).toEqual([
      { status: 'public', decision: null },
    ])
    // A link 1vest validated is no longer the team's to discard.
    expect(await gesture(control.id, 'discard', { reason: 'x' })).toMatchObject({
      status: 409,
      gate: 'validated_by_onevest',
    })
    value(await gesture(holding.id, 'remove'))
    // Removed and added again, the entity comes back as itself: its status not retained holds.
    expect(await add({ ...again, listed: true })).toMatchObject({
      status: 409,
      gate: 'status_not_retained',
    })
    o = value(await add(again))
    expect(nameIs(o, 'Varnessac SA')).toBe(varnessac)
    value(await gesture(linkFrom(o, 'Varnessac SA').id, 'remove'))
    await setStatus('in_review')
    value(await removeLink(conn.db, compliance, SAS_FILE, { linkId: control.id, reason: 'Essai' }))
    await setStatus('draft')
  })

  it('tells the team a proposal it discarded and 1vest validated anyway (D1 (suite) v62 19 a)', async () => {
    await setStatus('draft')
    const [made] = await conn.db
      .insert(t.relationship)
      .values({
        fromPersonId: P.aurelie,
        toOrganisationId: SAS_ORG,
        type: 'bare_ownership',
        percentageBp: 500,
        proposedBy: 'reading',
      })
      .returning({ id: t.relationship.id })
    const id = made?.id as string
    value(await gesture(id, 'discard', { reason: 'Parts cédées en 2025.' }))
    await setStatus('in_review')
    const compliance = await as('staff-compliance', 'backoffice')
    const reason = 'L’acte de cession n’est pas au dossier.'
    value(await validateDiscarded(conn.db, compliance, SAS_FILE, { linkId: id, reason }))
    const o = await read()
    expect(o.discarded.some((d) => d.id === id)).toBe(false)
    expect(o.links.find((l) => l.id === id)).toMatchObject({
      state: 'validated',
      validatedAnyway: {
        reason,
        discardReason: 'Parts cédées en 2025.',
        discardedBy: { you: true },
        discardedAt: expect.any(String),
        at: expect.any(String),
      },
    })
    value(await removeLink(conn.db, compliance, SAS_FILE, { linkId: id, reason: 'Essai' }))
    await setStatus('draft')
  })
})
