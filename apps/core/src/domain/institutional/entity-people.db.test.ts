import { and, desc, eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { createCaptureLink, prepareCapture, sendCapture } from '../documents/capture'
import { prepareUpload, registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import type { IdentityEngine, IdentityRead } from '../files/identity-reading'
import { decideRequirement } from '../files/service'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import { startLinkTo } from '../test-kit'
import { writer } from '../write'
import { getEntityFile, sendSection } from './entity-file'
import {
  getEntityPeople,
  PERSON_CARD_SAVED,
  PERSON_IDENTITY_SAVED,
  readPersonIdentity,
  savePersonCard,
  savePersonIdentity,
  withdrawPersonPiece,
} from './entity-people'
import { missingOf } from './entity-persons'
import { SIGNATURE_RULE_SAVED, saveSignatureRule } from './entity-rule'
import { chooseVehicle } from './vehicle'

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
const SC_ORG = seedId('organisation', 'montclar-sc')
const SAS = seedId('holder', 'montclar-sas')
const SAS_FILE = seedId('investor_file', 'montclar-sas')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const HUGUES = 'montclar-hugues'
const P = {
  hugues: seedId('person', 'montclar-hugues'),
  aurelie: seedId('person', 'montclar-aurelie'),
  bastien: seedId('person', 'montclar-bastien'),
  /** Paul Estève, the group's contact: no person of the entity. */
  paul: seedId('person', 'lp1-contact'),
}
/** A viewer of the entity: reads it, fills nothing. */
const VIEWER = '00000000-0000-4000-8000-0000000000be'

let subId = ''
const storage = memoryStorage()

const people = async (key = HUGUES) =>
  value(await getEntityPeople(conn.db, await rightsOf(key, 'investor'), subId))
const card = async (personId: string, key = HUGUES) =>
  (await people(key)).persons.find((p) => p.id === personId)
const viewer = async () =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' }))
const itemId = async () => (await people()).itemId as string

/** A person's piece as the card files it: prepared, its bytes put, filed on the item. */
async function deposit(personId: string | undefined, over: Record<string, unknown> = {}) {
  const w = await as(HUGUES)
  const ready = value(
    await prepareUpload(conn.db, w, storage, {
      holderId: SAS,
      investorFileId: SAS_FILE,
      requirementId: await itemId(),
      mimeType: 'image/png',
      sizeBytes: 8,
    }),
  )
  await storage.write?.(ready.key, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  return registerUpload(conn.db, w, storage, {
    holderId: SAS,
    investorFileId: SAS_FILE,
    requirementId: await itemId(),
    key: ready.key,
    category: 'identity_document',
    title: 'cni-recto.png',
    mimeType: 'image/png',
    ...(personId === undefined ? {} : { personId }),
    ...over,
  })
}

const READ: IdentityRead = {
  type: 'identity_card',
  number: 'DEMO00103',
  issuedOn: '2023-03-03',
  expiresOn: '2033-03-02',
  issuingCountry: 'FR',
  civility: 'M.',
  lastName: 'MONTCLAR',
  firstNames: 'Bastien',
  birthDate: '1998-06-17',
  birthPlace: 'Lyon 6e (69)',
  birthCountry: 'FR',
  nationality: 'FR',
}
const engine: IdentityEngine = { identity: async () => READ }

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
    email: 'demo.mailbox+lecteur-personnes@example.test',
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

describe('INV-64 « Personnes »: the cards', () => {
  it('lists the register’s officers, their facts with their source, the rule and its signatories', async () => {
    const read = await people()
    expect(read.canFill).toBe(true)
    expect(read.canAdd).toBe(true)
    expect(read.itemId).toMatch(/^[0-9a-f-]{36}$/)
    expect(read.persons.map((p) => [p.firstNames, p.office])).toEqual([
      ['Hugues', 'president'],
      ['Aurélie', 'chief_executive'],
    ])
    const hugues = read.persons[0]
    expect(hugues).toMatchObject({
      representative: true,
      // No link of his powers yet: 1vest has them to check.
      signatory: { pending: true },
      owner: null,
      identity: {
        birthDate: '1958-03-12',
        birthPlace: 'Lyon (69)',
        nationalities: ['FR'],
        source: 'register',
      },
      residence: { address: { city: 'Lyon' }, source: 'team' },
      idDocument: null,
      piece: { status: 'requested', files: [] },
      publicFunction: { isPep: false, closeToPep: false, source: 'team' },
      missing: ['id_document'],
      can: { provide: true, withdraw: false },
    })
    expect(read.rule).toMatchObject({
      kind: 'two_of_n',
      signatories: ['Hugues Montclar', 'Aurélie Montclar'],
      status: 'requested',
    })
    // A reader of the entity reads the cards and may give nothing.
    const seen = value(await getEntityPeople(conn.db, (await viewer()).rights, subId))
    expect(seen.canFill).toBe(false)
    expect(seen.canAdd).toBe(false)
    expect(seen.persons.every((p) => !p.can.provide)).toBe(true)
    // Another group's member reads nothing of it.
    expect(
      await getEntityPeople(conn.db, await rightsOf('lp2-admin', 'investor'), subId),
    ).toMatchObject({ ok: false, status: 404 })
  })

  it('adds the beneficial owners the graph gives, a proposed one marked, and puts incomplete cards first', async () => {
    const link = (row: Partial<typeof t.relationship.$inferInsert>) => ({
      toOrganisationId: SAS_ORG,
      type: 'owns_capital' as const,
      status: 'validated' as const,
      ...row,
    })
    await conn.db.insert(t.relationship).values([
      link({ fromOrganisationId: SC_ORG, percentageBp: 8000 }),
      link({ fromPersonId: P.hugues, percentageBp: 2000 }),
      link({ fromPersonId: P.hugues, type: 'legal_representative' }),
      link({
        fromPersonId: P.hugues,
        toOrganisationId: SC_ORG,
        type: 'usufruct',
        percentageBp: 6000,
      }),
      link({
        fromPersonId: P.aurelie,
        toOrganisationId: SC_ORG,
        type: 'bare_ownership',
        percentageBp: 6000,
      }),
      link({
        fromPersonId: P.bastien,
        toOrganisationId: SC_ORG,
        percentageBp: 4000,
        status: 'proposed',
      }),
    ])
    const read = await people()
    const by = (id: string) => read.persons.find((p) => p.id === id)
    expect(by(P.hugues)).toMatchObject({
      signatory: { pending: false },
      owner: { shareBp: 6800, basis: 'capital', proposed: false },
    })
    expect(by(P.hugues)?.owner?.links).toEqual(
      expect.arrayContaining([
        { type: 'owns_capital', percentBp: 2000, into: null },
        { type: 'usufruct', percentBp: 6000, into: 'SC Montclar Patrimoine' },
      ]),
    )
    expect(by(P.aurelie)?.owner).toMatchObject({ shareBp: 4800, proposed: false })
    expect(by(P.aurelie)?.signatory).toEqual({ pending: true })
    // Bastien Montclar's share rests on a proposed link: listed, marked, and all still owed.
    expect(by(P.bastien)).toMatchObject({
      representative: false,
      signatory: null,
      owner: { shareBp: 3200, proposed: true },
    })
    expect(by(P.bastien)?.missing).toEqual([
      'id_document',
      'identity',
      'residence',
      'public_function',
    ])
    expect(read.persons.map((p) => p.id)).toEqual([P.hugues, P.aurelie, P.bastien])
    // INV-61's item counts the three of them.
    const file = value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId))
    const item = file.sections.flatMap((s) => s.items).find((i) => i.id === read.itemId)
    expect(item?.partial).toEqual({
      received: 0,
      expected: 3,
      missing: ['Hugues Montclar', 'Aurélie Montclar', 'Bastien Montclar'],
    })
  })
})

describe('INV-64: a person’s piece, its reading and what is accepted', () => {
  it('files a piece for one of the entity’s people only, the item received with the last one', async () => {
    expect(await deposit(P.paul)).toMatchObject({
      ok: false,
      status: 400,
      fields: { personId: 'not_in_the_graph' },
    })
    expect(await deposit('not-a-uuid')).toMatchObject({ fields: { personId: 'not_in_the_graph' } })
    expect(await deposit(P.hugues, { requirementId: null })).toMatchObject({
      fields: { personId: 'needs_its_item' },
    })
    expect(await deposit(P.hugues, { category: 'signatory_powers' })).toMatchObject({
      fields: { category: 'not_for_a_person' },
    })
    const [powers] = await conn.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(
        and(eq(t.requirement.investorFileId, SAS_FILE), eq(t.requirement.kind, 'signatory_powers')),
      )
    expect(await deposit(P.hugues, { requirementId: powers?.id })).toMatchObject({
      fields: { personId: 'not_for_this_item' },
    })
    // The people's item takes a piece person by person, never for no one.
    expect(await deposit(undefined)).toMatchObject({
      ok: false,
      status: 400,
      fields: { personId: 'required' },
    })
    const first = value(await deposit(P.hugues))
    const [doc] = await conn.db
      .select({ personId: t.document.personId })
      .from(t.document)
      .where(eq(t.document.id, first.id))
    expect(doc?.personId).toBe(P.hugues)
    const [item] = await conn.db
      .select({ status: t.requirement.status, documentId: t.requirement.documentId })
      .from(t.requirement)
      .where(eq(t.requirement.id, await itemId()))
    // One of three: the item stays asked, its latest piece named.
    expect(item).toEqual({ status: 'requested', documentId: first.id })
    expect((await card(P.hugues))?.piece).toMatchObject({
      status: 'received',
      files: [{ id: first.id, name: 'cni-recto.png' }],
    })
  })

  it('reads the person’s own piece, proposes six fields, and writes what is accepted', async () => {
    const mine = value(await deposit(P.bastien))
    const theirs = (await card(P.hugues))?.piece.files[0]?.id as string
    const w = await as(HUGUES)
    // Another person's piece, a person of no entity, a reader: refused.
    expect(
      await readPersonIdentity(conn.db, w, storage, engine, subId, P.bastien, {
        documentId: theirs,
      }),
    ).toMatchObject({ ok: false, status: 400, fields: { documentId: 'unknown_document' } })
    expect(
      await readPersonIdentity(conn.db, w, storage, engine, subId, P.paul, { documentId: mine.id }),
    ).toMatchObject({ ok: false, status: 404 })
    expect(
      await readPersonIdentity(conn.db, await viewer(), storage, engine, subId, P.bastien, {
        documentId: mine.id,
      }),
    ).toMatchObject({ ok: false, status: 403 })
    const read = value(
      await readPersonIdentity(conn.db, w, storage, engine, subId, P.bastien, {
        documentId: mine.id,
      }),
    )
    expect(read).toEqual({
      documentId: mine.id,
      type: 'identity_card',
      number: 'DEMO00103',
      expiresOn: '2033-03-02',
      birthDate: '1998-06-17',
      birthPlace: 'Lyon 6e (69)',
      nationality: 'FR',
      read: 6,
    })
    const accepted = {
      documentId: mine.id,
      type: 'identity_card',
      number: 'DEMO00103',
      expiresOn: '2033-03-02',
      birthDate: '1998-06-17',
      birthPlace: 'Lyon 6e (69)',
      nationality: 'FR',
    }
    expect(
      await savePersonIdentity(conn.db, w, subId, P.bastien, {
        ...accepted,
        type: 'driving_licence',
        number: '',
        expiresOn: '2033-02-30',
        birthDate: '2999-01-01',
        nationality: 'XX',
      }),
    ).toMatchObject({
      ok: false,
      status: 400,
      fields: {
        type: 'required',
        number: 'required',
        expiresOn: 'invalid',
        birthDate: 'invalid',
        nationality: 'required',
      },
    })
    expect(
      await savePersonIdentity(conn.db, w, subId, P.bastien, { ...accepted, documentId: theirs }),
    ).toMatchObject({ fields: { documentId: 'unknown_document' } })
    expect(
      await savePersonIdentity(conn.db, await viewer(), subId, P.bastien, accepted),
    ).toMatchObject({ ok: false, status: 403 })
    // A birth the team typed meanwhile gives way to the piece: its mark « Saisi par vous » goes.
    value(await savePersonCard(conn.db, w, subId, P.bastien, { birthPlace: 'Villeurbanne (69)' }))
    expect((await card(P.bastien))?.identity.birthSource).toBe('team')
    value(await savePersonIdentity(conn.db, w, subId, P.bastien, accepted))
    const bastien = await card(P.bastien)
    expect(bastien?.identity.birthSource).toBe(null)
    expect(bastien).toMatchObject({
      identity: { birthDate: '1998-06-17', birthPlace: 'Lyon 6e (69)', source: 'document' },
      idDocument: {
        type: 'identity_card',
        number: 'DEMO00103',
        expiresOn: '2033-03-02',
        source: 'document',
      },
      // Written on the card, the piece is no longer to read; the residence and the public
      // function are still owed (« 2 réponses à donner »).
      piece: { status: 'received', files: [] },
      missing: ['residence', 'public_function'],
      can: { provide: false, withdraw: false },
    })
    // The line names the piece, never a value read.
    const [line] = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, PERSON_IDENTITY_SAVED))
    expect(line?.after).toEqual({ personId: P.bastien, documentId: mine.id, backDocumentId: null })
    expect(JSON.stringify(line?.after)).not.toContain('DEMO00103')
    // Kept on this file only: the shared person row, which another entity's file may name too,
    // is untouched, so nothing given here shows there.
    const [row] = await conn.db.select().from(t.person).where(eq(t.person.id, P.bastien))
    expect([row?.birthDate, row?.birthPlace]).toEqual([null, null])
    // Accepted by 1vest, the item takes no new reading in place.
    const id = await itemId()
    const [was] = await conn.db
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(eq(t.requirement.id, id))
    await conn.db.update(t.requirement).set({ status: 'accepted' }).where(eq(t.requirement.id, id))
    expect(
      await savePersonIdentity(conn.db, w, subId, P.bastien, { ...accepted, number: 'DEMO00104' }),
    ).toMatchObject({ ok: false, status: 409 })
    expect((await card(P.bastien))?.idDocument?.number).toBe('DEMO00103')
    await conn.db
      .update(t.requirement)
      .set({ status: was?.status ?? 'requested' })
      .where(eq(t.requirement.id, id))
  })

  it('withdraws a piece not yet written on the card, and asks the item again when it was complete', async () => {
    const w = await as(HUGUES)
    const aurelie = value(await deposit(P.aurelie))
    const [item] = await conn.db
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(eq(t.requirement.id, await itemId()))
    // Hugues, Bastien and now Aurélie: each has given one, the item is received.
    expect(item?.status).toBe('received')
    // Bastien's piece is written on his card: not taken back.
    const written = (
      await conn.db
        .select()
        .from(t.filePerson)
        .where(and(eq(t.filePerson.investorFileId, SAS_FILE), eq(t.filePerson.personId, P.bastien)))
    )[0]
    expect(
      await withdrawPersonPiece(conn.db, w, subId, P.bastien, {
        documentId: written?.idDocument?.documentId,
      }),
    ).toMatchObject({ ok: false, status: 400 })
    // In review, the piece is 1vest's to judge: « Retirer » is not offered, and refused.
    const ids = await itemId()
    await conn.db
      .update(t.requirement)
      .set({ status: 'in_review' })
      .where(eq(t.requirement.id, ids))
    expect((await card(P.aurelie))?.can.withdraw).toBe(false)
    expect(
      await withdrawPersonPiece(conn.db, w, subId, P.aurelie, { documentId: aurelie.id }),
    ).toMatchObject({ ok: false, status: 409 })
    await conn.db.update(t.requirement).set({ status: 'received' }).where(eq(t.requirement.id, ids))
    expect((await card(P.aurelie))?.can.withdraw).toBe(true)
    expect(
      await withdrawPersonPiece(conn.db, await viewer(), subId, P.aurelie, {
        documentId: aurelie.id,
      }),
    ).toMatchObject({ ok: false, status: 403 })
    value(await withdrawPersonPiece(conn.db, w, subId, P.aurelie, { documentId: aurelie.id }))
    const [after] = await conn.db
      .select({ status: t.requirement.status, documentId: t.requirement.documentId })
      .from(t.requirement)
      .where(eq(t.requirement.id, await itemId()))
    expect(after?.status).toBe('requested')
    expect(after?.documentId).not.toBe(aurelie.id)
    expect((await card(P.aurelie))?.piece).toEqual({
      status: 'requested',
      files: [],
      depositedAt: null,
      replaces: null,
    })
  })

  it('takes a person’s piece from the phone on their item only, filed as theirs', async () => {
    const rights = await rightsOf(HUGUES, 'investor')
    const link = (over: Record<string, unknown>) =>
      createCaptureLink(conn.db, rights, {
        fileId: SAS_FILE,
        category: 'identity_document',
        ...over,
      })
    const item = await itemId()
    expect(await link({ personId: P.bastien })).toMatchObject({
      ok: false,
      fields: { personId: 'not_for_this_item' },
    })
    expect(await link({ requirementId: item, personId: P.paul })).toMatchObject({
      ok: false,
      fields: { personId: 'not_in_the_graph' },
    })
    expect(
      await link({ requirementId: item, personId: P.bastien, category: 'proof' }),
    ).toMatchObject({ ok: false, fields: { category: 'not_for_a_person' } })
    // Nor a link for no one on the people's item: its photos would end refused.
    expect(await link({ requirementId: item })).toMatchObject({
      ok: false,
      fields: { personId: 'required' },
    })
    const made = value(await link({ requirementId: item, personId: P.bastien }))
    const token = made.path.replace('/capture/', '')
    const prepared = value(
      await prepareCapture(conn.db, storage, token, { mimeType: 'image/png', sizeBytes: 8 }),
    )
    await storage.write?.(
      prepared.url.replace('memory://upload/', ''),
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    )
    const sent = value(await sendCapture(conn.db, storage, token))
    const [doc] = await conn.db
      .select({ personId: t.document.personId, category: t.document.category })
      .from(t.document)
      .where(eq(t.document.id, sent.documentId))
    expect(doc).toEqual({ personId: P.bastien, category: 'identity_document' })
    expect((await card(P.bastien))?.piece.files.map((f) => f.id)).toContain(sent.documentId)
    value(
      await withdrawPersonPiece(conn.db, await as(HUGUES), subId, P.bastien, {
        documentId: sent.documentId,
      }),
    )
  })

  it('holds the people section while a card owes a part, then lets it go', async () => {
    const w = await as(HUGUES)
    // Every piece given, and the section's other items received.
    value(await deposit(P.aurelie))
    await conn.db
      .update(t.requirement)
      .set({ status: 'received' })
      .where(
        and(eq(t.requirement.investorFileId, SAS_FILE), eq(t.requirement.kind, 'signatory_powers')),
      )
    await conn.db
      .update(t.requirement)
      .set({ status: 'received' })
      .where(
        and(
          eq(t.requirement.investorFileId, SAS_FILE),
          eq(t.requirement.kind, 'manager_signatory_list'),
        ),
      )
    const section = async () =>
      value(await getEntityFile(conn.db, w.rights, subId)).sections.find((s) => s.key === 'people')
    // Hugues's, Aurélie's and Bastien's cards still owe parts.
    expect((await section())?.sendRefusal).toBe('answers_missing')
    expect(await sendSection(conn.db, w, subId, 'people')).toMatchObject({
      ok: false,
      status: 409,
    })
    // Every card complete (as the forms #1090 asks will write them).
    for (const id of [P.hugues, P.aurelie, P.bastien]) {
      const [doc] = await conn.db
        .select({ id: t.document.id })
        .from(t.document)
        .where(eq(t.document.personId, id))
      await conn.db
        .update(t.person)
        .set({
          address: {
            line1: '1 rue de la Démonstration',
            postalCode: '69001',
            city: 'Lyon',
            country: 'FR',
          },
        })
        .where(eq(t.person.id, id))
      const onFile = {
        identity: { birthDate: '1990-01-01', birthPlace: 'Lyon (69)', nationalities: ['FR'] },
        publicFunction: { isPep: false, closeToPep: false },
        idDocument: {
          type: 'passport',
          number: 'DEMO00199',
          expiresOn: '2031-01-01',
          documentId: doc?.id as string,
        },
      }
      await conn.db
        .insert(t.filePerson)
        .values({ investorFileId: SAS_FILE, personId: id, ...onFile })
        .onConflictDoUpdate({
          target: [t.filePerson.investorFileId, t.filePerson.personId],
          set: onFile,
        })
    }
    expect((await section())?.sendRefusal).toBe(null)
    // A rule naming a person the team took off the file is to review first ((suite) v31 13 c).
    const [gone] = await conn.db
      .insert(t.person)
      .values({ firstNames: 'Nora', lastName: 'Vidal' })
      .returning({ id: t.person.id })
    const goneId = gone?.id as string
    await conn.db.insert(t.filePerson).values({
      investorFileId: SAS_FILE,
      personId: goneId,
      addedAt: new Date(),
      removedAt: new Date(),
      roles: ['signatory'],
    })
    await conn.db
      .update(t.holder)
      .set({ signatureRulePeople: [P.hugues, goneId] })
      .where(eq(t.holder.id, SAS))
    expect((await section())?.sendRefusal).not.toBe(null)
    expect(await sendSection(conn.db, w, subId, 'people')).toMatchObject({
      ok: false,
      status: 409,
    })
    await conn.db.update(t.holder).set({ signatureRulePeople: null }).where(eq(t.holder.id, SAS))
    expect((await section())?.sendRefusal).toBe(null)
    value(await sendSection(conn.db, w, subId, 'people'))
  })
})

describe('INV-64: the card’s form, « Modifier » and « Compléter la fiche » ((suite) v31)', () => {
  const save = async (personId: string, input: Record<string, unknown>, key = HUGUES) =>
    savePersonCard(conn.db, await as(key), subId, personId, input)
  /** The section sent above is back with the team: the form is open again. */
  const reopen = (status: typeof t.requirement.$inferSelect.status) =>
    conn.db
      .update(t.requirement)
      .set({ status })
      .where(
        and(
          eq(t.requirement.investorFileId, SAS_FILE),
          eq(t.requirement.kind, 'people_identity_documents'),
        ),
      )
  beforeAll(() => reopen('requested'))
  /** Bastien as the cap table gives him: no piece written, nothing of his birth. */
  const fromCapTable = () =>
    conn.db
      .update(t.filePerson)
      .set({ identity: null, idDocument: null, sources: { identity: 'cap_table' } })
      .where(and(eq(t.filePerson.investorFileId, SAS_FILE), eq(t.filePerson.personId, P.bastien)))

  it('types the birth no piece gave on this file only, the contact and the function', async () => {
    await fromCapTable()
    const [row] = await conn.db.select().from(t.person).where(eq(t.person.id, P.bastien))
    value(
      await save(P.bastien, {
        birthDate: '1998-06-17',
        birthPlace: 'Lyon 6e (69)',
        birthCountry: 'FR',
        nationalities: ['fr'],
        contact: true,
        entityFunction: 'Associé',
      }),
    )
    const c = await card(P.bastien)
    expect(c?.identity).toMatchObject({
      birthDate: '1998-06-17',
      birthPlace: 'Lyon 6e (69)',
      birthCountry: 'FR',
      nationalities: ['FR'],
      source: 'cap_table',
      birthSource: 'team',
      readOnly: false,
    })
    expect(c?.contact).toBe(true)
    expect(c?.entityFunction).toBe('Associé')
    expect(c?.can.edit).toBe(true)
    // The birth given, the card still owes its piece only (its residence and answer are given).
    expect(c?.missing.includes('identity')).toBe(false)
    expect(c?.missing.includes('id_document')).toBe(true)
    // The shared person row is never written.
    const [after] = await conn.db.select().from(t.person).where(eq(t.person.id, P.bastien))
    expect(after).toEqual(row)
    // A value cleared is cleared, not the row's shown in its place.
    await conn.db
      .update(t.person)
      .set({ birthPlace: 'Villeurbanne (69)' })
      .where(eq(t.person.id, P.bastien))
    value(await save(P.bastien, { birthPlace: null }))
    expect((await card(P.bastien))?.identity.birthPlace).toBe(null)
    await conn.db
      .update(t.person)
      .set({ birthPlace: row?.birthPlace ?? null })
      .where(eq(t.person.id, P.bastien))
    expect((await card(P.bastien))?.missing.includes('identity')).toBe(true)
    // The line says which parts, never what was typed.
    const [line] = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, PERSON_CARD_SAVED))
      .orderBy(desc(t.timelineEvent.occurredAt))
      .limit(1)
    expect(line?.after).toEqual({ personId: P.bastien, fields: ['birthPlace'] })
    const [first] = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, PERSON_CARD_SAVED))
      .orderBy(t.timelineEvent.occurredAt)
      .limit(1)
    expect(JSON.stringify(first?.after).includes('Associé')).toBe(false)
  })

  it('refuses to type over what a piece or the register gave (D1 decision, point 10)', async () => {
    // Hugues's birth is read on his piece; his office is the register's.
    expect(await save(P.hugues, { birthDate: '1958-03-12' })).toMatchObject({
      ok: false,
      status: 400,
      fields: { birthDate: 'read_only' },
    })
    expect(await save(P.hugues, { entityFunction: 'Gérance' })).toMatchObject({
      ok: false,
      fields: { entityFunction: 'read_only' },
    })
    expect((await card(P.hugues))?.identity.readOnly).toBe(true)
    // A residence the register gave is read only too; one the team typed is not.
    await conn.db
      .update(t.filePerson)
      .set({ sources: { identity: 'document', residence: 'register' } })
      .where(and(eq(t.filePerson.investorFileId, SAS_FILE), eq(t.filePerson.personId, P.hugues)))
    const home = {
      line1: '3 montée des Carmélites',
      postalCode: '69001',
      city: 'Lyon',
      country: 'FR',
    }
    expect(await save(P.hugues, { address: home })).toMatchObject({
      ok: false,
      fields: { address: 'read_only' },
    })
    // Without a piece, a birth the register or a document gave is read only all the same.
    const sourced = (identity: 'register' | 'document') =>
      conn.db
        .update(t.filePerson)
        .set({ idDocument: null, sources: { identity } })
        .where(and(eq(t.filePerson.investorFileId, SAS_FILE), eq(t.filePerson.personId, P.aurelie)))
    const [aurelie] = await conn.db
      .select()
      .from(t.filePerson)
      .where(and(eq(t.filePerson.investorFileId, SAS_FILE), eq(t.filePerson.personId, P.aurelie)))
    for (const identity of ['register', 'document'] as const) {
      await sourced(identity)
      expect((await card(P.aurelie))?.identity.readOnly).toBe(true)
      expect(await save(P.aurelie, { birthDate: '1960-01-01' })).toMatchObject({
        ok: false,
        fields: { birthDate: 'read_only' },
      })
    }
    await conn.db
      .update(t.filePerson)
      .set({ idDocument: aurelie?.idDocument ?? null, sources: aurelie?.sources ?? {} })
      .where(and(eq(t.filePerson.investorFileId, SAS_FILE), eq(t.filePerson.personId, P.aurelie)))
    expect(await save(P.bastien, { birthDate: '2999-01-01' })).toMatchObject({
      ok: false,
      fields: { birthDate: 'invalid' },
    })
    // What is typed is checked: four nationalities, a « Contact » not a yes or no, nothing known.
    expect(await save(P.bastien, { nationalities: ['FR', 'BE', 'IT', 'ES'] })).toMatchObject({
      ok: false,
      fields: { nationalities: 'invalid' },
    })
    expect(await save(P.bastien, { contact: 'yes' })).toMatchObject({
      ok: false,
      fields: { contact: 'invalid' },
    })
    expect(await save(P.bastien, { other: true })).toMatchObject({
      ok: false,
      fields: { body: 'required' },
    })
  })

  it('saves a residence whole only, marked « Saisi par vous »', async () => {
    expect(
      await save(P.bastien, { address: { line1: '12 rue de la Démonstration', country: 'FR' } }),
    ).toMatchObject({
      ok: false,
      fields: { 'address.postalCode': 'required', 'address.city': 'required' },
    })
    const home = {
      line1: '12 rue de la Démonstration',
      postalCode: '69006',
      city: 'Lyon',
      country: 'fr',
    }
    value(await save(P.bastien, { address: home }))
    expect((await card(P.bastien))?.residence).toEqual({
      address: { ...home, country: 'FR' },
      source: 'team',
    })
    // Cleared, it is cleared; unless the person's row holds one, which would show in its place.
    const [row] = await conn.db.select().from(t.person).where(eq(t.person.id, P.bastien))
    const rowAddress = (address: typeof home | null) =>
      conn.db.update(t.person).set({ address }).where(eq(t.person.id, P.bastien))
    await rowAddress({ ...home, line1: '1 rue du Registre' })
    expect(await save(P.bastien, { address: null })).toMatchObject({
      ok: false,
      fields: { address: 'required' },
    })
    await rowAddress(null)
    value(await save(P.bastien, { address: null }))
    expect((await card(P.bastien))?.residence.address).toBe(null)
    expect((await card(P.bastien))?.missing.includes('residence')).toBe(true)
    await rowAddress((row?.address as typeof home | null) ?? null)
  })

  it('owes « Fonction dans l’entité » of a representative or a signatory the register gives no office', () => {
    const p = {
      birthDate: '1970-01-01',
      birthPlace: 'Lyon (69)',
      nationalities: ['FR'],
      address: null,
      entityFunction: null,
      publicFunction: { isPep: false, closeToPep: false },
      idDocument: { type: 'identity_card' } as never,
    }
    const roles = { owner: null, representative: true, signatory: null, office: null }
    expect(missingOf(p, roles)).toEqual(['function'])
    expect(missingOf(p, { ...roles, representative: false, signatory: { pending: true } })).toEqual(
      ['function'],
    )
    expect(missingOf(p, { ...roles, office: 'president' })).toEqual([])
    expect(missingOf({ ...p, entityFunction: 'Direction financière' }, roles)).toEqual([])
    expect(missingOf(p, { ...roles, representative: false })).toEqual([])
  })

  it('counts « Fonction publique importante » as given once each « Oui » has its details (12)', async () => {
    expect(await save(P.aurelie, { publicFunction: { isPep: true } })).toMatchObject({
      ok: false,
      fields: { publicFunction: 'required' },
    })
    value(await save(P.aurelie, { publicFunction: { isPep: true, closeToPep: false } }))
    let c = await card(P.aurelie)
    expect(c?.publicFunction).toMatchObject({ isPep: true, source: 'team' })
    expect(c?.missing.includes('public_function')).toBe(true)
    const own = { function: 'Mandat de maire', country: 'FR', startsOn: '2020-07-03', endsOn: null }
    // The function without its country or its start is still owed.
    for (const part of [{ country: null }, { startsOn: null }]) {
      value(
        await save(P.aurelie, {
          publicFunction: { isPep: true, closeToPep: false, own: { ...own, ...part } },
        }),
      )
      expect((await card(P.aurelie))?.missing.includes('public_function')).toBe(true)
    }
    value(await save(P.aurelie, { publicFunction: { isPep: true, closeToPep: false, own } }))
    expect((await card(P.aurelie))?.missing.includes('public_function')).toBe(false)
    // Five relatives at most.
    expect(
      await save(P.aurelie, {
        publicFunction: { isPep: false, closeToPep: true, relatives: Array(6).fill({}) },
      }),
    ).toMatchObject({ ok: false, fields: { 'publicFunction.relatives': 'invalid' } })
    // A relative: named, with the link and the function, else still owed.
    const relative = { name: 'Claire Montclar', link: 'sibling', ...own }
    expect(
      await save(P.aurelie, {
        publicFunction: {
          isPep: false,
          closeToPep: true,
          relatives: [{ ...relative, link: 'cousin' }],
        },
      }),
    ).toMatchObject({ ok: false, fields: { 'publicFunction.relatives.0.link': 'invalid' } })
    // Dates: a start to come, an end before the start.
    expect(
      await save(P.aurelie, {
        publicFunction: { isPep: true, closeToPep: false, own: { ...own, startsOn: '2999-01-01' } },
      }),
    ).toMatchObject({ ok: false, fields: { 'publicFunction.own.startsOn': 'invalid' } })
    expect(
      await save(P.aurelie, {
        publicFunction: { isPep: true, closeToPep: false, own: { ...own, endsOn: '2019-01-01' } },
      }),
    ).toMatchObject({ ok: false, fields: { 'publicFunction.own.endsOn': 'invalid' } })
    // A relative with no link is still owed.
    value(
      await save(P.aurelie, {
        publicFunction: {
          isPep: false,
          closeToPep: true,
          relatives: [{ ...relative, link: null }],
        },
      }),
    )
    expect((await card(P.aurelie))?.missing.includes('public_function')).toBe(true)
    value(
      await save(P.aurelie, {
        publicFunction: { isPep: false, closeToPep: true, relatives: [{ ...relative, name: '' }] },
      }),
    )
    expect((await card(P.aurelie))?.missing.includes('public_function')).toBe(true)
    value(
      await save(P.aurelie, {
        publicFunction: { isPep: false, closeToPep: true, relatives: [relative] },
      }),
    )
    c = await card(P.aurelie)
    expect(c?.missing.includes('public_function')).toBe(false)
    expect(c?.publicFunction?.relatives?.[0]).toMatchObject({
      name: 'Claire Montclar',
      link: 'sibling',
    })
    // The line names the part; a public function is compliance's to read, never on the timeline.
    const [line] = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, PERSON_CARD_SAVED))
      .orderBy(desc(t.timelineEvent.occurredAt))
      .limit(1)
    expect(line?.after).toEqual({ personId: P.aurelie, fields: ['publicFunction'] })
  })

  it('is the team’s only: a reader, a stranger and an accepted item are told no', async () => {
    expect(
      await savePersonCard(conn.db, await viewer(), subId, P.bastien, { contact: false }),
    ).toMatchObject({ ok: false, status: 403 })
    expect(await save(P.paul, { contact: true })).toMatchObject({ ok: false, status: 404 })
    expect((await card(P.bastien, HUGUES))?.can.edit).toBe(true)
    await conn.db
      .update(t.requirement)
      .set({ status: 'accepted' })
      .where(
        and(
          eq(t.requirement.investorFileId, SAS_FILE),
          eq(t.requirement.kind, 'people_identity_documents'),
        ),
      )
    expect(await save(P.bastien, { contact: false })).toMatchObject({ ok: false, status: 409 })
    expect((await card(P.bastien))?.can.edit).toBe(false)
  })

  it('is closed while the section is with compliance (sent for review, v32 3 b)', async () => {
    await conn.db
      .update(t.requirement)
      .set({ status: 'in_review' })
      .where(
        and(
          eq(t.requirement.investorFileId, SAS_FILE),
          eq(t.requirement.kind, 'people_identity_documents'),
        ),
      )
    expect(await save(P.aurelie, { publicFunction: null })).toMatchObject({
      ok: false,
      status: 409,
    })
    expect((await card(P.aurelie))?.can.edit).toBe(false)
    // The item asked again, but the file with compliance: closed all the same.
    await reopen('requested')
    const [before] = await conn.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    await conn.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, SAS_FILE))
    expect(await save(P.aurelie, { contact: true })).toMatchObject({ ok: false, status: 409 })
    expect((await card(P.aurelie))?.can.edit).toBe(false)
    await conn.db
      .update(t.investorFile)
      .set({ status: before?.status ?? 'draft' })
      .where(eq(t.investorFile.id, SAS_FILE))
  })
})

describe('INV-64: the people’s pieces refused, a new one on one card ((suite) v32, #1092)', () => {
  const REASON =
    'Copie illisible. Le verso de la carte d’identité de Bastien Montclar est flou : déposez une photo nette des deux faces.'
  const section = async () =>
    value(await getEntityFile(conn.db, (await as(HUGUES)).rights, subId)).sections.find(
      (s) => s.key === 'people',
    )
  const item = () =>
    and(
      eq(t.requirement.investorFileId, SAS_FILE),
      eq(t.requirement.kind, 'people_identity_documents'),
    )

  it('refuses every card, takes a new piece on one, and lets the section go once it is read', async () => {
    const w = await as(HUGUES)
    // Each card with its piece given and written on it.
    for (const [id, number] of [
      [P.hugues, 'DEMO00101'],
      [P.aurelie, 'DEMO00102'],
      [P.bastien, 'DEMO00103'],
    ] as const) {
      const given = value(await deposit(id))
      value(
        await savePersonIdentity(conn.db, w, subId, id, {
          documentId: given.id,
          type: 'identity_card',
          number,
          expiresOn: '2031-09-08',
          birthDate: '1970-01-01',
          birthPlace: 'Lyon (69)',
          nationality: 'FR',
        }),
      )
    }
    const before = await people()
    expect(before.persons.every((c) => c.piece.depositedAt !== null)).toBe(true)
    expect(before.refusal).toBe(null)
    const refusedAt = new Date()
    await conn.db
      .update(t.requirement)
      .set({ status: 'rejected', rejectionReason: REASON, decidedAt: refusedAt })
      .where(item())
    await new Promise((r) => setTimeout(r, 20))
    let read = await people()
    expect(read.refusal).toEqual({ at: refusedAt, code: null, message: REASON })
    for (const c of read.persons) {
      expect(c.piece).toMatchObject({ status: 'refused', replaces: null })
      // « Remplacer » on each card: core does not know which piece the reason names.
      expect(c.can.provide).toBe(true)
    }
    // A new file given for Hugues: the item received again, still refused until it is read.
    const mine = value(await deposit(P.hugues))
    read = await people()
    expect(read.refusal?.message).toBe(REASON)
    expect(read.persons.find((c) => c.id === P.hugues)?.piece.status).toBe('refused')
    expect((await section())?.sendRefusal).toBe('answers_missing')
    // Read and written on the card: it replaces the refused one; the others stay refused.
    value(
      await savePersonIdentity(conn.db, w, subId, P.hugues, {
        documentId: mine.id,
        type: 'identity_card',
        number: 'DEMO00111',
        expiresOn: '2034-01-01',
        birthDate: '1958-03-12',
        birthPlace: 'Lyon (69)',
        nationality: 'FR',
      }),
    )
    read = await people()
    const hugues = read.persons.find((c) => c.id === P.hugues)
    expect(hugues?.piece).toMatchObject({ status: 'received', replaces: refusedAt })
    expect(hugues?.can.provide).toBe(false)
    for (const c of read.persons.filter((p) => p.id !== P.hugues))
      expect(c.piece.status).toBe('refused')
    expect((await section())?.sendRefusal).toBe(null)
    // Sent again: compliance judges the whole item; the refusal is answered. A writer of this
    // request, as each request has its own (`w` dates from before the refusal).
    value(await sendSection(conn.db, await as(HUGUES), subId, 'people'))
    read = await people()
    expect(read.refusal).toBe(null)
    expect(read.persons.map((c) => c.piece.status)).toEqual(['in_review', 'in_review', 'in_review'])
    expect(read.persons.find((c) => c.id === P.hugues)?.piece.replaces).toEqual(refusedAt)
    // Given back and received again (#1089 state 3): that refusal was answered by the send.
    await conn.db.update(t.requirement).set({ status: 'received' }).where(item())
    expect((await people()).refusal).toBe(null)
    expect(read.persons.find((c) => c.id === P.hugues)?.piece.replaces).toEqual(refusedAt)
    // Accepted: the new piece no longer says what it replaced.
    await conn.db.update(t.requirement).set({ status: 'accepted' }).where(item())
    expect((await people()).persons.find((c) => c.id === P.hugues)?.piece.replaces).toBe(null)
  })

  it('reads a refusal by its code alone, answered only by this holder’s send of the people', async () => {
    // An outside adviser's message stays in his request: the item keeps the code alone.
    const refusedAt = new Date()
    await conn.db
      .update(t.requirement)
      .set({
        status: 'rejected',
        rejectionReason: null,
        rejectionCode: 'illegible',
        decidedAt: refusedAt,
      })
      .where(item())
    let read = await people()
    expect(read.refusal).toEqual({ at: refusedAt, code: 'illegible', message: null })
    expect(read.persons.every((c) => c.piece.status === 'refused' && c.can.provide)).toBe(true)
    // A file given meanwhile (received again): still refused until the people are sent again.
    await conn.db.update(t.requirement).set({ status: 'received' }).where(item())
    const sent = async (holderId: string, section: string) => {
      await new Promise((r) => setTimeout(r, 5))
      await conn.db.insert(t.timelineEvent).values({
        subjectType: 'investor_file',
        subjectId: SAS_FILE,
        holderId,
        actorUserId: (await as(HUGUES)).rights.userId,
        source: 'in_app',
        action: 'entity_file.section_sent',
        after: { section },
        occurredAt: new Date(),
      })
    }
    // Another holder's send of its people, this holder's send of another section: not an answer.
    const [other] = await conn.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(ne(t.holder.id, SAS))
      .limit(1)
    await sent(other?.id as string, 'people')
    await sent(SAS, 'identity')
    read = await people()
    expect(read.refusal?.code).toBe('illegible')
    expect((await section())?.sendRefusal).toBe('answers_missing')
    await sent(SAS, 'people')
    expect((await people()).refusal).toBe(null)
  })
})

describe('INV-64 « Règle de signature », « Modifier » ((suite) v31 point 14)', () => {
  const powers = () =>
    and(eq(t.requirement.investorFileId, SAS_FILE), eq(t.requirement.kind, 'signatory_powers'))
  /** A piece of this entity's file, of a category: the articles, a delegation. */
  const piece = async (category: string, title: string, holderId = SAS) => {
    const [d] = await conn.db
      .insert(t.document)
      .values({
        class: 'kyc',
        holderId,
        // Another entity's piece filed on this file still is not this entity's.
        investorFileId: SAS_FILE,
        category,
        title,
        storageKey: `test/${title}`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        visibility: 'holder',
        source: 'demo',
        uploadedBy: user(HUGUES),
      })
      .returning({ id: t.document.id })
    return d?.id as string
  }
  const save = async (input: Record<string, unknown>, key = HUGUES) =>
    saveSignatureRule(conn.db, key === 'viewer' ? await viewer() : await as(key), subId, input)
  const reset = () =>
    conn.db.update(t.requirement).set({ status: 'requested', documentId: null }).where(powers())

  it('refuses what the card refuses: the boxes per kind, a limit under the commitment, a proof', async () => {
    await reset()
    const articles = await piece('articles_of_association', 'statuts-sas.pdf')
    const clause = { kind: 'clause', documentId: articles, article: '14' }
    const refused = async (input: Record<string, unknown>) => {
      const out = await save(input)
      expect(out.ok).toBe(false)
      return out.ok ? null : out
    }
    expect(await refused({ kind: 'all', people: [P.hugues], proof: clause })).toMatchObject({
      error: 'invalid',
      fields: { kind: 'invalid' },
    })
    expect(
      await refused({ kind: 'one_of_n', people: [P.hugues, P.aurelie], proof: clause }),
    ).toMatchObject({ fields: { people: 'one' } })
    expect(await refused({ kind: 'two_of_n', people: [P.hugues], proof: clause })).toMatchObject({
      fields: { people: 'two_or_more' },
    })
    // The same person twice is one box.
    expect(
      await refused({
        kind: 'two_of_n',
        people: [P.hugues, P.hugues.toUpperCase()],
        proof: clause,
      }),
    ).toMatchObject({ fields: { people: 'two_or_more' } })
    expect(
      await refused({ kind: 'delegation', people: [P.hugues], limit: 499_999_999, proof: clause }),
    ).toMatchObject({ fields: { limit: 'below_commitment' } })
    expect(await refused({ kind: 'delegation', people: [P.hugues], proof: clause })).toMatchObject({
      fields: { limit: 'required' },
    })
    expect(
      await refused({ kind: 'one_of_n', people: [P.hugues], limit: 600_000_000, proof: clause }),
    ).toMatchObject({ fields: { limit: 'invalid' } })
    expect(await refused({ kind: 'one_of_n', people: [P.hugues] })).toMatchObject({
      fields: { proof: 'required' },
    })
    expect(
      await refused({ kind: 'one_of_n', people: [P.hugues], proof: { ...clause, article: ' ' } }),
    ).toMatchObject({ fields: { 'proof.article': 'required' } })
    expect(
      await refused({
        kind: 'one_of_n',
        people: [P.hugues],
        proof: { ...clause, article: '1'.repeat(21) },
      }),
    ).toMatchObject({ fields: { 'proof.article': 'too_long' } })
    // Paul Estève is no person of the entity: no signatory to choose.
    expect(await refused({ kind: 'one_of_n', people: [P.paul], proof: clause })).toMatchObject({
      fields: { people: 'not_signatory' },
    })
    // Bastien is one of its people (an owner), not a signatory.
    expect(await refused({ kind: 'one_of_n', people: [P.bastien], proof: clause })).toMatchObject({
      fields: { people: 'not_signatory' },
    })
    // A piece of another category, of another entity: no proof.
    const minutes = await piece('signatory_powers', 'pv.pdf')
    expect(
      await refused({
        kind: 'one_of_n',
        people: [P.hugues],
        proof: { ...clause, documentId: minutes },
      }),
    ).toMatchObject({ fields: { 'proof.documentId': 'unknown_document' } })
    const [other] = await conn.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(ne(t.holder.id, SAS))
      .limit(1)
    const theirs = await piece('articles_of_association', 'statuts-autres.pdf', other?.id)
    expect(
      await refused({
        kind: 'one_of_n',
        people: [P.hugues],
        proof: { ...clause, documentId: theirs },
      }),
    ).toMatchObject({ fields: { 'proof.documentId': 'unknown_document' } })
    // A reader of the entity fills nothing.
    expect(
      await save({ kind: 'one_of_n', people: [P.hugues], proof: clause }, 'viewer'),
    ).toMatchObject({
      ok: false,
      error: 'forbidden',
    })
    const [holder] = await conn.db
      .select({ people: t.holder.signatureRulePeople })
      .from(t.holder)
      .where(eq(t.holder.id, SAS))
    expect(holder?.people).toBe(null)
    const read = (await people()).rule
    expect(read).toMatchObject({ source: null, people: null, canEdit: true })
    // « Les statuts » lists this entity's articles only, not another's filed on the same file.
    expect(read.articles.map((a) => a.title).includes('statuts-autres.pdf')).toBe(false)
    expect(read.articles.map((a) => a.title).includes('statuts-sas.pdf')).toBe(true)
  })

  it('saves two signatories under a clause of the articles: the entity, the item, the timeline', async () => {
    await reset()
    const articles = await piece('articles_of_association', 'statuts-sas-2026.pdf')
    expect(
      value(
        await save({
          kind: 'two_of_n',
          people: [P.hugues, P.aurelie],
          proof: { kind: 'clause', documentId: articles, article: ' 14.2 ' },
        }),
      ),
    ).toEqual({ kind: 'two_of_n' })
    const read = (await people()).rule
    expect(read).toMatchObject({
      kind: 'two_of_n',
      limit: null,
      people: [P.hugues, P.aurelie],
      source: 'team',
      reference: 'article 14.2',
      document: { title: 'statuts-sas-2026.pdf' },
      status: 'received',
      canEdit: true,
      commitment: 500_000_000,
    })
    expect(read.articles[0]).toEqual({ id: articles, title: 'statuts-sas-2026.pdf' })
    expect(read.signatories).toEqual(['Hugues Montclar', 'Aurélie Montclar'])
    const [item] = await conn.db
      .select({ id: t.requirement.id, documentId: t.requirement.documentId })
      .from(t.requirement)
      .where(powers())
    expect(item?.documentId).toBe(articles)
    expect(read.itemId).toBe(item?.id)
    const [line] = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, SIGNATURE_RULE_SAVED))
      .orderBy(desc(t.timelineEvent.occurredAt))
      .limit(1)
    // Its kind and its proof's, how many people: never a name nor a limit.
    expect(line?.after).toEqual({ kind: 'two_of_n', proof: 'clause', people: 2 })
  })

  it('saves one signatory under a delegation deposited on the item, up to its limit', async () => {
    await reset()
    const w = await as(HUGUES)
    const powersItem = (await people()).rule.itemId as string
    const ready = value(
      await prepareUpload(conn.db, w, storage, {
        holderId: SAS,
        investorFileId: SAS_FILE,
        requirementId: powersItem,
        mimeType: 'application/pdf',
        sizeBytes: 8,
      }),
    )
    await storage.write?.(ready.key, Buffer.from('%PDF-1.7'))
    const deposited = value(
      await registerUpload(conn.db, w, storage, {
        holderId: SAS,
        investorFileId: SAS_FILE,
        requirementId: powersItem,
        key: ready.key,
        category: 'signatory_powers',
        title: 'delegation-pouvoirs-montclar.pdf',
        mimeType: 'application/pdf',
      }),
    )
    // A limit equal to the commitment signs it alone (the gate: amount ≤ limit).
    value(
      await save({
        kind: 'delegation',
        people: [P.aurelie],
        limit: 500_000_000,
        proof: { kind: 'delegation', documentId: deposited.id },
      }),
    )
    value(
      await save({
        kind: 'delegation',
        people: [P.aurelie],
        limit: 1_000_000_000,
        proof: { kind: 'delegation', documentId: deposited.id },
      }),
    )
    expect((await people()).rule).toMatchObject({
      kind: 'delegation',
      limit: 1_000_000_000,
      people: [P.aurelie],
      signatories: ['Aurélie Montclar'],
      reference: null,
      document: { title: 'delegation-pouvoirs-montclar.pdf' },
      status: 'received',
    })
  })

  it('is 1vest’s once the powers are sent for review or decided', async () => {
    const articles = await piece('articles_of_association', 'statuts-revue.pdf')
    const input = {
      kind: 'one_of_n',
      people: [P.hugues],
      proof: { kind: 'clause', documentId: articles, article: '14' },
    }
    for (const status of ['in_review', 'accepted', 'waived', 'waiver_requested'] as const) {
      await conn.db
        .update(t.requirement)
        .set({
          status,
          waivedReason: status === 'waived' ? 'Dispense de démonstration' : null,
          waiverRequestReason: status === 'waiver_requested' ? 'Non applicable' : null,
        })
        .where(powers())
      expect(await save(input)).toMatchObject({ ok: false, error: 'wrong_status' })
      expect((await people()).rule.canEdit).toBe(false)
    }
    await conn.db
      .update(t.requirement)
      .set({
        status: 'rejected',
        waivedReason: null,
        waiverRequestReason: null,
        rejectionCode: 'illegible',
      })
      .where(powers())
    expect((await people()).rule.canEdit).toBe(true)
    value(await save(input))
    // A reader sees the rule, never « Modifier ».
    const read = value(
      await getEntityPeople(
        conn.db,
        await loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' }),
        subId,
      ),
    )
    expect(read.rule.canEdit).toBe(false)
  })

  it('answers the request a refusal of the powers opened, as a new piece does', async () => {
    await reset()
    const articles = await piece('articles_of_association', 'statuts-apres-refus.pdf')
    const proof = { kind: 'clause', documentId: articles, article: '14' }
    value(await save({ kind: 'one_of_n', people: [P.hugues], proof }))
    const [item] = await conn.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(powers())
    value(
      await decideRequirement(
        conn.db,
        await as('staff-compliance', 'backoffice'),
        item?.id as string,
        'reject',
        'illegible',
      ),
    )
    const open = () =>
      conn.db
        .select({ id: t.request.id })
        .from(t.request)
        .where(and(eq(t.request.requirementId, item?.id as string), eq(t.request.status, 'open')))
    expect((await open()).length).toBe(1)
    value(await save({ kind: 'two_of_n', people: [P.hugues, P.aurelie], proof }))
    expect(await open()).toEqual([])
  })

  it('is no longer the team’s once its file has gone to 1vest', async () => {
    await reset()
    const articles = await piece('articles_of_association', 'statuts-envoyes.pdf')
    const [before] = await conn.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    await conn.db
      .update(t.investorFile)
      .set({ status: 'submitted' })
      .where(eq(t.investorFile.id, SAS_FILE))
    try {
      expect(
        await save({
          kind: 'one_of_n',
          people: [P.hugues],
          proof: { kind: 'clause', documentId: articles, article: '14' },
        }),
      ).toMatchObject({ ok: false, error: 'wrong_status' })
      expect((await people()).rule.canEdit).toBe(false)
    } finally {
      await conn.db
        .update(t.investorFile)
        .set({ status: before?.status })
        .where(eq(t.investorFile.id, SAS_FILE))
    }
  })

  it('opens compliance’s task once, and saves no rule without the powers item', async () => {
    await reset()
    const articles = await piece('articles_of_association', 'statuts-tache.pdf')
    const input = {
      kind: 'one_of_n',
      people: [P.hugues],
      proof: { kind: 'clause', documentId: articles, article: '14' },
    }
    const open = async () =>
      (
        await conn.db
          .select({ id: t.task.id })
          .from(t.task)
          .where(
            and(
              eq(t.task.investorFileId, SAS_FILE),
              eq(t.task.kind, 'requirement_received'),
              eq(t.task.status, 'open'),
            ),
          )
      ).length
    const before = await open()
    value(await save(input))
    expect(await open()).toBe(before + 1)
    // The item gone (a parameter that no longer asks it): nothing to review the proof on.
    const [item] = await conn.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(powers())
    const id = item?.id as string
    await conn.db.update(t.requirement).set({ kind: 'other' }).where(eq(t.requirement.id, id))
    try {
      expect(await save(input)).toMatchObject({ ok: false, status: 404 })
      expect((await people()).rule.canEdit).toBe(false)
    } finally {
      await conn.db
        .update(t.requirement)
        .set({ kind: 'signatory_powers' })
        .where(eq(t.requirement.id, id))
    }
  })

  it('takes no person’s piece on a file given back to the team, unless 1vest asked it (#1095)', async () => {
    const [file] = await conn.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    const item = await itemId()
    const [was] = await conn.db
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(eq(t.requirement.id, item))
    await conn.db
      .update(t.investorFile)
      .set({ status: 'info_requested' })
      .where(eq(t.investorFile.id, SAS_FILE))
    await conn.db
      .update(t.requirement)
      .set({ status: 'requested' })
      .where(eq(t.requirement.id, item))
    try {
      expect(await deposit(P.aurelie)).toMatchObject({ ok: false, status: 409 })
    } finally {
      await conn.db
        .update(t.investorFile)
        .set({ status: file?.status ?? 'draft' })
        .where(eq(t.investorFile.id, SAS_FILE))
      await conn.db
        .update(t.requirement)
        .set({ status: was?.status ?? 'requested' })
        .where(eq(t.requirement.id, item))
    }
  })
})
