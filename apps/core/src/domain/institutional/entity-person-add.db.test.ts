import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { prepareUpload, registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import type { IdentityEngine, IdentityRead } from '../files/identity-reading'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { holderPlace, signingRule } from '../subscriptions/people'
import { act, createInstitutional } from '../subscriptions/service'
import { startLinkTo } from '../test-kit'
import { writer } from '../write'
import { getEntityFile, sendSection } from './entity-file'
import { getEntityPeople, savePersonCard } from './entity-people'
import {
  addPerson,
  NEW_PIECE_WITHDRAWN,
  PERSON_ADDED,
  PERSON_REMOVED,
  PERSON_RESTORED,
  readNewPersonPiece,
  removePerson,
  restorePerson,
  withdrawNewPersonPiece,
} from './entity-person-add'
import { peoplePending, personsWithoutPiece } from './entity-persons'
import { chooseVehicle } from './vehicle'

/**
 * INV-64 « Ajouter une personne » ((suite) v31 `PersonnesFiche` 9 a and 9 b): the new card's
 * piece read before the person exists, the card saved with its roles, and the card the team added
 * changed afterwards (its name and roles stay the team's).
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
const VIEWER = '00000000-0000-4000-8000-0000000000bf'
/** Another member who fills the entity's file. */
const OTHER = '00000000-0000-4000-8000-0000000000c0'

let subId = ''
const storage = memoryStorage()

const people = async (key = HUGUES) =>
  value(await getEntityPeople(conn.db, await rightsOf(key, 'investor'), subId))
const itemOf = async () => {
  const [item] = await conn.db
    .select()
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, SAS_FILE),
        eq(t.requirement.kind, 'people_identity_documents'),
      ),
    )
    .orderBy(desc(t.requirement.createdAt))
    .limit(1)
  return item as typeof t.requirement.$inferSelect
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** A piece filed as the new card files it: on the file, for nobody, on no item. */
async function dropNew(key = HUGUES) {
  const w = await as(key)
  const ready = value(
    await prepareUpload(conn.db, w, storage, {
      holderId: SAS,
      investorFileId: SAS_FILE,
      mimeType: 'image/png',
      sizeBytes: 8,
    }),
  )
  await storage.write?.(ready.key, PNG)
  return value(
    await registerUpload(conn.db, w, storage, {
      holderId: SAS,
      investorFileId: SAS_FILE,
      key: ready.key,
      category: 'identity_document',
      title: 'passeport-jordan-ferrandi.png',
      mimeType: 'image/png',
    }),
  ).id
}

/** A known person's piece, filed on the people's item. */
async function deposit(personId: string) {
  const w = await as(HUGUES)
  const requirementId = (await itemOf()).id
  const ready = value(
    await prepareUpload(conn.db, w, storage, {
      holderId: SAS,
      investorFileId: SAS_FILE,
      requirementId,
      mimeType: 'image/png',
      sizeBytes: 8,
    }),
  )
  await storage.write?.(ready.key, PNG)
  return value(
    await registerUpload(conn.db, w, storage, {
      holderId: SAS,
      investorFileId: SAS_FILE,
      requirementId,
      key: ready.key,
      category: 'identity_document',
      title: 'cni.png',
      mimeType: 'image/png',
      personId,
    }),
  ).id
}

const READ: IdentityRead = {
  type: 'passport',
  number: 'DEMO00777',
  issuedOn: '2022-01-10',
  expiresOn: '2032-01-09',
  issuingCountry: 'FR',
  civility: 'M.',
  lastName: 'FERRANDI',
  firstNames: 'Jordan, Paul',
  birthDate: '1984-11-04',
  birthPlace: 'Bastia (2B)',
  birthCountry: 'FR',
  nationality: 'FR',
}
const engine: IdentityEngine = { identity: async () => READ }

const JORDAN = {
  roles: { representative: false, signatory: true, owner: false, contact: true },
  civility: 'M.',
  lastName: 'Ferrandi',
  firstNames: 'Jordan',
}

const linksOf = (personId: string) =>
  conn.db
    .select({ type: t.relationship.type, status: t.relationship.status })
    .from(t.relationship)
    .where(
      and(eq(t.relationship.fromPersonId, personId), eq(t.relationship.toOrganisationId, SAS_ORG)),
    )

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
    email: 'demo.mailbox+lecteur-ajout@example.test',
    displayName: 'Inès Varnier',
    audience: 'investor',
    locale: 'fr',
  })
  await conn.db.insert(t.appUser).values({
    id: OTHER,
    email: 'demo.mailbox+preparateur-ajout@example.test',
    displayName: 'Rémi Sauvat',
    audience: 'investor',
    locale: 'fr',
  })
  await conn.db.insert(t.accessGrant).values([
    {
      userId: VIEWER,
      scope: 'holder',
      holderId: SAS,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    },
    {
      userId: OTHER,
      scope: 'holder',
      holderId: SAS,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
    },
  ])
  value(
    await chooseVehicle(conn.db, await as(HUGUES), subId, { holderId: SAS, entityKind: 'holding' }),
  )
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('INV-64 « Ajouter une personne »', () => {
  it('asks for a role and a name, and lets only who fills the file add', async () => {
    const w = await as(HUGUES)
    expect(
      await addPerson(conn.db, w, subId, {
        roles: { representative: false, signatory: false, owner: false, contact: false },
        civility: 'Monsieur',
        lastName: ' ',
      }),
    ).toMatchObject({
      ok: false,
      status: 400,
      fields: {
        roles: 'required',
        civility: 'invalid',
        lastName: 'invalid',
        firstNames: 'required',
      },
    })
    // A residence begun is given whole; a birth in the future is no birth.
    expect(
      await addPerson(conn.db, w, subId, {
        ...JORDAN,
        address: { line1: '3 rue Neuve' },
        birthDate: '2099-01-01',
      }),
    ).toMatchObject({
      ok: false,
      fields: { 'address.city': 'required', birthDate: 'invalid' },
    })
    const viewer = writer(
      await loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' }),
    )
    expect(await addPerson(conn.db, viewer, subId, JORDAN)).toMatchObject({
      ok: false,
      status: 403,
    })
    expect(await addPerson(conn.db, await as('lp2-admin'), subId, JORDAN)).toMatchObject({
      ok: false,
      status: 404,
    })
    // Nothing was written by a refusal.
    expect((await people()).persons).toHaveLength(2)
  })

  it('reads the piece dropped first, for its dropper only, and takes it back on « Annuler »', async () => {
    const documentId = await dropNew()
    const w = await as(HUGUES)
    const read = value(await readNewPersonPiece(conn.db, w, storage, engine, subId, { documentId }))
    expect(read).toMatchObject({
      documentId,
      civility: 'M.',
      lastName: 'FERRANDI',
      firstNames: 'Jordan, Paul',
      birthPlace: 'Bastia (2B)',
      nationality: 'FR',
      type: 'passport',
      number: 'DEMO00777',
      expiresOn: '2032-01-09',
      read: 10,
    })
    // Another member's card in progress is theirs: not read, not taken back by another.
    const other = writer(
      await loadRights(conn.db, { sessionId: 'test', userId: OTHER, audience: 'investor' }),
    )
    expect(
      await readNewPersonPiece(conn.db, other, storage, engine, subId, { documentId }),
    ).toMatchObject({ ok: false, fields: { documentId: 'unknown_document' } })
    expect(await withdrawNewPersonPiece(conn.db, other, subId, { documentId })).toMatchObject({
      ok: false,
      fields: { documentId: 'unknown_document' },
    })
    // A known person's piece is not the new card's.
    const own = await deposit(P.hugues)
    expect(
      await readNewPersonPiece(conn.db, w, storage, engine, subId, { documentId: own }),
    ).toMatchObject({ ok: false, fields: { documentId: 'unknown_document' } })

    value(await withdrawNewPersonPiece(conn.db, w, subId, { documentId }))
    const [doc] = await conn.db.select().from(t.document).where(eq(t.document.id, documentId))
    expect(doc?.deletedAt).not.toBeNull()
    const [line] = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, NEW_PIECE_WITHDRAWN))
    expect(line?.after).toEqual({ documentId })
    // Taken back, it is given to nobody.
    expect(
      await addPerson(conn.db, w, subId, {
        ...JORDAN,
        piece: { documentId, type: 'passport', number: 'X1', expiresOn: '2032-01-09' },
      }),
    ).toMatchObject({ ok: false, fields: { 'piece.documentId': 'unknown_document' } })
  })

  it('gives the new card no piece of another file, nor a piece of another kind', async () => {
    const w = await as(HUGUES)
    const [elsewhere] = await conn.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(sql`${t.investorFile.id} <> ${SAS_FILE}`)
      .limit(1)
    const away = await dropNew()
    await conn.db
      .update(t.document)
      .set({ investorFileId: elsewhere?.id })
      .where(eq(t.document.id, away))
    const statutes = await dropNew()
    await conn.db
      .update(t.document)
      .set({ category: 'articles_of_association' })
      .where(eq(t.document.id, statutes))
    for (const documentId of [away, statutes]) {
      expect(
        await addPerson(conn.db, w, subId, { ...JORDAN, piece: { documentId } }),
      ).toMatchObject({ ok: false, fields: { 'piece.documentId': 'unknown_document' } })
      expect(await withdrawNewPersonPiece(conn.db, w, subId, { documentId })).toMatchObject({
        ok: false,
        fields: { documentId: 'unknown_document' },
      })
    }
    // Nor a piece an item already holds, filed against another line by hand.
    const held = await dropNew()
    const [line] = await conn.db
      .select({ id: t.requirement.id, documentId: t.requirement.documentId })
      .from(t.requirement)
      .where(
        and(
          eq(t.requirement.investorFileId, SAS_FILE),
          sql`${t.requirement.kind} <> 'people_identity_documents'`,
        ),
      )
      .limit(1)
    await conn.db
      .update(t.requirement)
      .set({ documentId: held })
      .where(eq(t.requirement.id, line?.id as string))
    expect(
      await addPerson(conn.db, w, subId, { ...JORDAN, piece: { documentId: held } }),
    ).toMatchObject({ ok: false, fields: { 'piece.documentId': 'unknown_document' } })
    expect(await withdrawNewPersonPiece(conn.db, w, subId, { documentId: held })).toMatchObject({
      ok: false,
      fields: { documentId: 'unknown_document' },
    })
    await conn.db
      .update(t.requirement)
      .set({ documentId: line?.documentId ?? null })
      .where(eq(t.requirement.id, line?.id as string))
    // Their pieces are left as they were.
    const docs = await conn.db
      .select({ deletedAt: t.document.deletedAt, personId: t.document.personId })
      .from(t.document)
      .where(inArray(t.document.id, [away, statutes, held]))
    expect(docs).toEqual([
      { deletedAt: null, personId: null },
      { deletedAt: null, personId: null },
      { deletedAt: null, personId: null },
    ])
  })

  it('saves a card without its piece: the person, the roles, the powers to check, the item asked again', async () => {
    // Every known person has given a piece: the item is received.
    await deposit(P.aurelie)
    expect((await itemOf()).status).toBe('received')
    const w = await as(HUGUES)
    const { personId } = value(
      await addPerson(conn.db, w, subId, {
        ...JORDAN,
        birthDate: '1984-11-04',
        birthPlace: 'Bastia (2B)',
        birthCountry: 'FR',
        nationalities: ['fr'],
        entityFunction: 'Direction financière',
        publicFunction: { isPep: false, closeToPep: false },
      }),
    )
    const added = (await people()).persons.find((p) => p.id === personId)
    expect(added).toMatchObject({
      firstNames: 'Jordan',
      lastName: 'Ferrandi',
      civility: 'M.',
      representative: false,
      signatory: { pending: true },
      owner: null,
      declaredOwner: false,
      contact: true,
      entityFunction: 'Direction financière',
      identity: { birthDate: '1984-11-04', nationalities: ['FR'], birthSource: 'team' },
      publicFunction: { source: 'team' },
      missing: ['id_document'],
      can: { provide: true, edit: true },
    })
    expect(added?.added?.at).toBeInstanceOf(Date)
    // The new signatory's powers stand as the entity's own link, for 1vest to check.
    expect(await linksOf(personId)).toEqual([{ type: 'authorised_signatory', status: 'proposed' }])
    // The new card owes its piece: the item is asked again.
    expect((await itemOf()).status).toBe('requested')
    const [line] = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, PERSON_ADDED))
    // Which person and roles, never a name.
    expect(line?.after).toEqual({
      personId,
      roles: ['signatory'],
      contact: true,
      piece: null,
      back: null,
    })
    expect(JSON.stringify(line)).not.toContain('Ferrandi')
    // Written on this file: no other entity's file names them.
    const rows = await conn.db
      .select({ file: t.filePerson.investorFileId, by: t.filePerson.addedBy })
      .from(t.filePerson)
      .where(eq(t.filePerson.personId, personId))
    expect(rows).toEqual([{ file: SAS_FILE, by: user(HUGUES) }])
  })

  it('saves a card with its piece read and accepted: the piece is the person’s and answers the item', async () => {
    const before = await itemOf()
    const documentId = await dropNew()
    const backDocumentId = await dropNew()
    const w = await as(HUGUES)
    // The back face must be another piece dropped for nobody by the caller, whatever the case.
    for (const [front, back] of [
      [documentId, documentId],
      [documentId.toUpperCase(), documentId],
    ])
      expect(
        await addPerson(conn.db, w, subId, {
          ...JORDAN,
          piece: { documentId: front, backDocumentId: back },
        }),
      ).toMatchObject({ ok: false, fields: { 'piece.backDocumentId': 'unknown_document' } })
    const { personId } = value(
      await addPerson(conn.db, w, subId, {
        roles: { representative: false, signatory: false, owner: true, contact: false },
        civility: 'Mme',
        lastName: 'Ferrandi',
        firstNames: 'Lucie',
        birthDate: '1987-05-02',
        birthPlace: 'Ajaccio (2A)',
        birthCountry: 'FR',
        nationalities: ['FR'],
        piece: {
          documentId,
          backDocumentId,
          type: 'identity_card',
          number: 'DEMO00778',
          expiresOn: '2031-04-30',
          read: ['birthDate', 'birthPlace', 'nationality'],
        },
      }),
    )
    const lucie = (await people()).persons.find((p) => p.id === personId)
    expect(lucie).toMatchObject({
      declaredOwner: true,
      signatory: null,
      idDocument: { type: 'identity_card', number: 'DEMO00778', source: 'document' },
      identity: { source: 'document', readOnly: true },
      // A beneficial owner owes a residence.
      missing: ['residence', 'public_function'],
    })
    const docs = await conn.db
      .select({ id: t.document.id, personId: t.document.personId })
      .from(t.document)
      .where(inArray(t.document.id, [documentId, backDocumentId]))
    expect(docs.map((d) => d.personId)).toEqual([personId, personId])
    // A birth part typed over what was read is the team's (« Saisi par vous »), not the piece's;
    // with a piece written, the identity is read only, as on every card (point 10 a).
    const typedOver = await dropNew()
    const { personId: other } = value(
      await addPerson(conn.db, w, subId, {
        ...JORDAN,
        firstNames: 'Paul',
        birthDate: '1987-05-02',
        birthPlace: 'Bastia (2B)',
        birthCountry: 'FR',
        nationalities: ['FR'],
        piece: {
          documentId: typedOver,
          type: 'passport',
          number: 'DEMO00779',
          expiresOn: '2031-04-30',
          read: ['birthDate'],
        },
      }),
    )
    expect((await people()).persons.find((p) => p.id === other)).toMatchObject({
      idDocument: { source: 'document' },
      identity: { source: null, birthSource: 'team', readOnly: true },
    })
    // The piece's own fields read but not the whole birth: the piece waits on the card, the
    // birth stays the team's to give.
    const partial = await dropNew()
    const { personId: third } = value(
      await addPerson(conn.db, w, subId, {
        ...JORDAN,
        firstNames: 'Léa',
        piece: {
          documentId: partial,
          type: 'passport',
          number: 'DEMO00780',
          expiresOn: '2031-04-30',
        },
      }),
    )
    const lea = (await people()).persons.find((p) => p.id === third)
    expect(lea).toMatchObject({ idDocument: null, identity: { readOnly: false } })
    expect(lea?.piece.files.map((f) => f.id)).toEqual([partial])
    value(
      await savePersonCard(conn.db, w, subId, third, {
        birthDate: '1990-01-01',
        birthPlace: 'Lyon (69)',
        birthCountry: 'FR',
        nationalities: ['FR'],
      }),
    )
    // No power given: no link.
    expect(await linksOf(personId)).toEqual([])
    // Jordan still owes his piece: the item names the latest, unchanged in status.
    const item = await itemOf()
    expect(item.status).toBe(before.status)
    expect(item.documentId).toBe(partial)
  })

  it('keeps the item received when a card comes with its piece, compliance told once', async () => {
    // Jordan's piece filed on his card: nobody owes one now.
    const jordan = (await people()).persons.find((p) => p.firstNames === 'Jordan')
    await deposit(jordan?.id as string)
    expect((await itemOf()).status).toBe('received')
    const open = async () =>
      (
        await conn.db
          .select()
          .from(t.task)
          .where(and(eq(t.task.investorFileId, SAS_FILE), eq(t.task.kind, 'requirement_received')))
      ).filter((x) => x.status === 'open').length
    const told = await open()
    // A new person comes with their piece: the item stays received, compliance is not told again.
    const documentId = await dropNew()
    value(
      await addPerson(conn.db, await as(HUGUES), subId, {
        ...JORDAN,
        firstNames: 'Marc',
        piece: { documentId },
      }),
    )
    const item = await itemOf()
    expect(item.status).toBe('received')
    expect(item.documentId).toBe(documentId)
    expect(await open()).toBe(told)
    // Refused meanwhile, the item is received again by a card that comes with its piece, and
    // compliance is told.
    await conn.db
      .update(t.requirement)
      .set({ status: 'rejected', rejectionCode: 'illegible', decidedAt: new Date() })
      .where(eq(t.requirement.id, item.id))
    const again = await dropNew()
    value(
      await addPerson(conn.db, await as(HUGUES), subId, {
        ...JORDAN,
        firstNames: 'Nina',
        piece: { documentId: again },
      }),
    )
    expect(await itemOf()).toMatchObject({ status: 'received', documentId: again })
    expect(await open()).toBe(told + 1)
    // Its reading not accepted (no type, number, expiry given): the piece waits on the card.
    const marc = (await people()).persons.find((p) => p.firstNames === 'Marc')
    expect(marc?.idDocument).toBeNull()
    expect(marc?.piece.files.map((f) => f.id)).toEqual([documentId])
  })

  it('lets the team change the name and roles of a card it added, never of another', async () => {
    const w = await as(HUGUES)
    const jordan = (await people()).persons.find((p) => p.firstNames === 'Jordan')
    const id = jordan?.id as string
    value(
      await savePersonCard(conn.db, w, subId, id, {
        firstNames: 'Jordan Paul',
        roles: { representative: true, signatory: true, owner: false },
      }),
    )
    const after = (await people()).persons.find((p) => p.id === id)
    expect(after).toMatchObject({ firstNames: 'Jordan Paul', representative: true })
    // A representative's power replaces the signatory's link.
    expect(await linksOf(id)).toEqual([{ type: 'legal_representative', status: 'proposed' }])
    // No role left and no contact: refused.
    expect(
      await savePersonCard(conn.db, w, subId, id, {
        contact: false,
        roles: { representative: false, signatory: false, owner: false },
      }),
    ).toMatchObject({ ok: false, fields: { roles: 'required' } })
    // Contact alone is a role: the link goes.
    value(
      await savePersonCard(conn.db, w, subId, id, {
        roles: { representative: false, signatory: false, owner: false },
      }),
    )
    expect(await linksOf(id)).toEqual([])
    // « Contact » taken off alone is checked against the roles kept: none, refused.
    expect(await savePersonCard(conn.db, w, subId, id, { contact: false })).toMatchObject({
      ok: false,
      fields: { roles: 'required' },
    })
    // A power 1vest validated is not undone by unticking its role.
    value(
      await savePersonCard(conn.db, w, subId, id, {
        roles: { representative: false, signatory: true, owner: false },
      }),
    )
    await conn.db
      .update(t.relationship)
      .set({ status: 'validated' })
      .where(eq(t.relationship.fromPersonId, id))
    expect(
      await savePersonCard(conn.db, w, subId, id, {
        roles: { representative: false, signatory: false, owner: true },
      }),
    ).toMatchObject({ ok: false, fields: { roles: 'read_only' } })
    expect(await linksOf(id)).toEqual([{ type: 'authorised_signatory', status: 'validated' }])
    // Adding a power to it takes nothing away: the validated link stays, the new one is proposed.
    value(
      await savePersonCard(conn.db, w, subId, id, {
        roles: { representative: true, signatory: true, owner: false },
      }),
    )
    expect(await linksOf(id)).toEqual(
      expect.arrayContaining([
        { type: 'authorised_signatory', status: 'validated' },
        { type: 'legal_representative', status: 'proposed' },
      ]),
    )
    value(
      await savePersonCard(conn.db, w, subId, id, {
        roles: { representative: false, signatory: true, owner: false },
      }),
    )
    expect(await linksOf(id)).toEqual([{ type: 'authorised_signatory', status: 'validated' }])
    // A power 1vest refused stays refused: another role adds its own link beside it.
    await conn.db
      .update(t.relationship)
      .set({ status: 'rejected' })
      .where(eq(t.relationship.fromPersonId, id))
    value(
      await savePersonCard(conn.db, w, subId, id, {
        roles: { representative: true, signatory: false, owner: false },
      }),
    )
    expect(await linksOf(id)).toEqual(
      expect.arrayContaining([
        { type: 'authorised_signatory', status: 'rejected' },
        { type: 'legal_representative', status: 'proposed' },
      ]),
    )
    expect(await linksOf(id)).toHaveLength(2)
    // A link the staff proposed is theirs to settle: unticking the role leaves it; validated,
    // the role is not unticked either.
    await conn.db.delete(t.relationship).where(eq(t.relationship.fromPersonId, id))
    await conn.db.insert(t.relationship).values({
      fromPersonId: id,
      toOrganisationId: SAS_ORG,
      type: 'authorised_signatory',
      status: 'proposed',
      proposedBy: 'staff',
    })
    value(
      await savePersonCard(conn.db, w, subId, id, {
        roles: { representative: false, signatory: false, owner: true },
      }),
    )
    expect(await linksOf(id)).toEqual([{ type: 'authorised_signatory', status: 'proposed' }])
    await conn.db
      .update(t.relationship)
      .set({ status: 'validated' })
      .where(eq(t.relationship.fromPersonId, id))
    value(
      await savePersonCard(conn.db, w, subId, id, {
        roles: { representative: false, signatory: true, owner: false },
      }),
    )
    // Said by the staff's link already: not said twice.
    expect(await linksOf(id)).toEqual([{ type: 'authorised_signatory', status: 'validated' }])
    expect(
      await savePersonCard(conn.db, w, subId, id, {
        roles: { representative: false, signatory: false, owner: true },
      }),
    ).toMatchObject({ ok: false, fields: { roles: 'read_only' } })
    // A register's person: name and roles are reported, not typed over.
    expect(
      await savePersonCard(conn.db, w, subId, P.hugues, {
        lastName: 'Autre',
        roles: { representative: false, signatory: true, owner: false },
      }),
    ).toMatchObject({ ok: false, fields: { lastName: 'read_only', roles: 'read_only' } })
    // A name read on the person's piece follows the piece.
    const lucie = (await people()).persons.find((p) => p.firstNames === 'Lucie')
    expect(await savePersonCard(conn.db, w, subId, lucie?.id, { lastName: 'Autre' })).toMatchObject(
      { ok: false, fields: { lastName: 'read_only' } },
    )
  })

  it('adds nobody once the people are sent for review', async () => {
    const item = await itemOf()
    await conn.db
      .update(t.requirement)
      .set({ status: 'in_review' })
      .where(eq(t.requirement.id, item.id))
    expect(
      value(await getEntityPeople(conn.db, await rightsOf(HUGUES, 'investor'), subId)).canAdd,
    ).toBe(false)
    expect(await addPerson(conn.db, await as(HUGUES), subId, JORDAN)).toMatchObject({
      ok: false,
      status: 409,
    })
    // A piece dropped before is not taken back either: the people are compliance's to read.
    const documentId = await dropNew()
    expect(
      await withdrawNewPersonPiece(conn.db, await as(HUGUES), subId, { documentId }),
    ).toMatchObject({ ok: false, status: 409 })
    const [doc] = await conn.db.select().from(t.document).where(eq(t.document.id, documentId))
    expect(doc?.deletedAt).toBeNull()
    await conn.db
      .update(t.requirement)
      .set({ status: item.status })
      .where(eq(t.requirement.id, item.id))
  })
})

describe('INV-64 « Retirer cette personne » ((suite) v31 point 13, v34 state 3)', () => {
  const NORA = {
    roles: { representative: false, signatory: true, owner: false, contact: false },
    civility: 'Mme',
    lastName: 'Vidal',
    firstNames: 'Nora',
  }
  /** Nora's account, a signatory of the entity: the rule counts her signature while named. */
  const NORA_USER = '00000000-0000-4000-8000-0000000000c1'

  it('takes off a card the team added, its powers, and the rule’s name with it; « Annuler » puts all back', async () => {
    const w = await as(HUGUES)
    const { personId } = value(await addPerson(conn.db, w, subId, NORA))
    const card = async (key = HUGUES) => (await people(key)).persons.find((p) => p.id === personId)
    expect((await card())?.added).toMatchObject({ byMe: true })
    expect((await card())?.can.remove).toBe(true)
    // « Fiche ajoutée par vous » to the member who added it only.
    expect((await card('montclar-hugues'))?.added?.byMe).toBe(true)
    const other = writer(
      await loadRights(conn.db, { sessionId: 'test', userId: OTHER, audience: 'investor' }),
    )
    // Another member reads who added it, by name (v43 1).
    const seenByOther = value(await getEntityPeople(conn.db, other.rights, subId)).persons.find(
      (p) => p.id === personId,
    )
    expect(seenByOther?.added?.byMe).toBe(false)
    expect(seenByOther?.added?.by).toBe('Hugues Montclar')
    expect(seenByOther?.kept).toBeNull()
    // Any member who fills the file removes it, whoever added it (v43 1).
    expect(seenByOther?.can.remove).toBe(true)
    value(await removePerson(conn.db, other, subId, personId))
    value(await restorePerson(conn.db, other, subId, personId))
    // A register's person has no removal; a viewer removes nobody.
    expect((await people()).persons.find((p) => p.id === P.hugues)?.can.remove).toBe(false)
    expect(await removePerson(conn.db, w, subId, P.hugues)).toMatchObject({
      ok: false,
      status: 404,
    })
    const viewer = writer(
      await loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' }),
    )
    expect(await removePerson(conn.db, viewer, subId, personId)).toMatchObject({
      ok: false,
      status: 403,
    })
    // The rule names her, two jointly: her signature counts.
    await conn.db.insert(t.appUser).values({
      id: NORA_USER,
      email: 'demo.mailbox+nora@example.test',
      displayName: 'Nora Vidal',
      audience: 'investor',
      locale: 'fr',
      personId,
    })
    await conn.db.insert(t.accessGrant).values({
      userId: NORA_USER,
      scope: 'holder',
      holderId: SAS,
      role: 'signatory',
      startsAt: new Date('2026-01-01'),
    })
    await conn.db
      .update(t.holder)
      .set({ signatureRule: 'two_of_n', signatureRulePeople: [P.hugues, personId] })
      .where(eq(t.holder.id, SAS))
    const place = { ...(await holderPlace(conn.db, SAS, subId)), amount: 500_000_000 }
    expect((await signingRule(conn.db, place)).counting.includes(NORA_USER)).toBe(true)
    expect(await linksOf(personId)).toEqual([{ type: 'authorised_signatory', status: 'proposed' }])

    value(await removePerson(conn.db, w, subId, personId))
    expect(await card()).toBeUndefined()
    expect(await linksOf(personId)).toEqual([])
    const read = value(await getEntityPeople(conn.db, w.rights, subId))
    // The rule is not changed: it reads without her and is to review.
    expect(read.rule.review).toEqual(['Nora Vidal'])
    expect(read.rule.people).toEqual([P.hugues])
    const [holder] = await conn.db
      .select({ people: t.holder.signatureRulePeople })
      .from(t.holder)
      .where(eq(t.holder.id, SAS))
    expect(holder?.people).toEqual([P.hugues, personId])
    expect((await signingRule(conn.db, place)).counting.includes(NORA_USER)).toBe(false)
    const [file] = await conn.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    expect(
      await peoplePending(conn.db, file as typeof t.investorFile.$inferSelect, new Date()),
    ).toBe(true)
    const [removed] = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, PERSON_REMOVED))
    expect(removed?.after).toEqual({ personId })
    // Taken off once: not again.
    expect(await removePerson(conn.db, w, subId, personId)).toMatchObject({
      ok: false,
      status: 404,
    })

    // « Annuler »: the card, its power, the rule's name, as they were.
    value(await restorePerson(conn.db, w, subId, personId))
    expect((await card())?.lastName).toBe('Vidal')
    expect(await linksOf(personId)).toEqual([{ type: 'authorised_signatory', status: 'proposed' }])
    expect(value(await getEntityPeople(conn.db, w.rights, subId)).rule.review).toEqual([])
    expect((await signingRule(conn.db, place)).counting.includes(NORA_USER)).toBe(true)
    const [restored] = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, PERSON_RESTORED))
    expect(restored?.after).toEqual({ personId })
    expect(await restorePerson(conn.db, w, subId, personId)).toMatchObject({
      ok: false,
      status: 404,
    })
    await conn.db
      .update(t.holder)
      .set({ signatureRule: 'one_of_n', signatureRulePeople: null })
      .where(eq(t.holder.id, SAS))
  })

  it('asks the people’s item again, or settles it, as the card leaves or comes back', async () => {
    const w = await as(HUGUES)
    const nora = (await people()).persons.find((p) => p.firstNames === 'Nora')
    const id = nora?.id as string
    // She owes her piece: the item is asked; without her, nobody owes one.
    expect((await itemOf()).status).toBe('requested')
    // Compliance has nothing open on the file before: the task below is this move's.
    await conn.db
      .update(t.task)
      .set({ status: 'done', doneAt: new Date() })
      .where(
        and(
          eq(t.task.investorFileId, SAS_FILE),
          eq(t.task.kind, 'requirement_received'),
          eq(t.task.status, 'open'),
        ),
      )
    value(await removePerson(conn.db, w, subId, id))
    expect(await personsWithoutPiece(conn.db, SAS, new Date())).toEqual([])
    const item = await itemOf()
    expect(item.status).toBe('received')
    expect(item.documentId).not.toBeNull()
    const received = () =>
      conn.db
        .select({ status: t.task.status })
        .from(t.task)
        .where(and(eq(t.task.investorFileId, SAS_FILE), eq(t.task.kind, 'requirement_received')))
    const opened = (await received()).filter((k) => k.status === 'open')
    expect(opened.length).toBe(1)
    const total = (await received()).length
    value(await restorePerson(conn.db, w, subId, id))
    expect((await itemOf()).status).toBe('requested')
    value(await removePerson(conn.db, w, subId, id))
    // Received again while compliance's task is still open: told once, not twice.
    expect((await received()).length).toBe(total)
    value(await restorePerson(conn.db, w, subId, id))
  })

  it('keeps a card whose power 1vest validated, and any card once the people are in review', async () => {
    const w = await as(HUGUES)
    const nora = (await people()).persons.find((p) => p.firstNames === 'Nora')
    const id = nora?.id as string
    await conn.db
      .update(t.relationship)
      .set({ status: 'validated', validatedAt: new Date('2026-12-14T09:00:00Z') })
      .where(eq(t.relationship.fromPersonId, id))
    expect((await people()).persons.find((p) => p.id === id)?.can.remove).toBe(false)
    // « · pouvoirs validés » and the date of the grey line (v43 2).
    expect((await people()).persons.find((p) => p.id === id)?.kept).toEqual({
      reason: 'powers_validated',
      at: new Date('2026-12-14T09:00:00Z'),
    })
    expect(await removePerson(conn.db, w, subId, id)).toMatchObject({
      ok: false,
      status: 409,
      current: 'powers_validated',
    })
    await conn.db
      .update(t.relationship)
      .set({ status: 'proposed', validatedAt: null })
      .where(eq(t.relationship.fromPersonId, id))
    const item = await itemOf()
    await conn.db
      .update(t.requirement)
      .set({ status: 'in_review' })
      .where(eq(t.requirement.id, item.id))
    expect((await people()).persons.find((p) => p.id === id)?.can.remove).toBe(false)
    expect(await removePerson(conn.db, w, subId, id)).toMatchObject({ ok: false, status: 409 })
    await conn.db
      .update(t.requirement)
      .set({ status: item.status })
      .where(eq(t.requirement.id, item.id))
    // A holding 1vest validated: the graph names her, the card has no gesture (13 a).
    const [holding] = await conn.db
      .insert(t.relationship)
      .values({
        fromPersonId: id,
        toOrganisationId: SAS_ORG,
        type: 'owns_capital',
        percentageBp: 3000,
        status: 'validated',
        validatedAt: new Date('2026-12-14T10:00:00Z'),
      })
      .returning({ id: t.relationship.id })
    expect((await people()).persons.find((p) => p.id === id)?.can.remove).toBe(false)
    // « 1vest a validé sa détention de 30 % du capital le 14/12/2026 » (v45 2).
    expect((await people()).persons.find((p) => p.id === id)?.kept).toEqual({
      reason: 'holding_validated',
      at: new Date('2026-12-14T10:00:00Z'),
      capitalBp: 3000,
    })
    expect(await removePerson(conn.db, w, subId, id)).toMatchObject({
      ok: false,
      status: 409,
      current: 'holding_validated',
    })
    await conn.db
      .update(t.relationship)
      .set({ type: 'controls', percentageBp: null })
      .where(eq(t.relationship.id, holding?.id as string))
    expect((await people()).persons.find((p) => p.id === id)?.kept?.reason).toBe(
      'control_validated',
    )
    await conn.db.delete(t.relationship).where(eq(t.relationship.id, holding?.id as string))
  })

  it('keeps a card the signature rule names once the team may no longer revise the rule', async () => {
    const w = await as(HUGUES)
    const nora = (await people()).persons.find((p) => p.firstNames === 'Nora')
    const id = nora?.id as string
    const [powers] = await conn.db
      .select()
      .from(t.requirement)
      .where(
        and(eq(t.requirement.investorFileId, SAS_FILE), eq(t.requirement.kind, 'signatory_powers')),
      )
      .orderBy(desc(t.requirement.createdAt))
      .limit(1)
    await conn.db
      .update(t.holder)
      .set({ signatureRule: 'two_of_n', signatureRulePeople: [P.hugues, id] })
      .where(eq(t.holder.id, SAS))
    await conn.db
      .update(t.requirement)
      .set({ status: 'in_review' })
      .where(eq(t.requirement.id, powers?.id as string))
    // The rule could not be revised after: « à revoir » would hold the section for good.
    expect((await people()).persons.find((p) => p.id === id)?.can.remove).toBe(false)
    expect((await people()).persons.find((p) => p.id === id)?.kept).toMatchObject({
      reason: 'signature_rule',
      inReview: true,
    })
    expect(await removePerson(conn.db, w, subId, id)).toMatchObject({
      ok: false,
      status: 409,
      current: 'signature_rule',
    })
    await conn.db
      .update(t.requirement)
      .set({ status: 'accepted', decidedAt: new Date('2026-12-14T11:00:00Z') })
      .where(eq(t.requirement.id, powers?.id as string))
    expect((await people()).persons.find((p) => p.id === id)?.kept).toEqual({
      reason: 'signature_rule',
      at: new Date('2026-12-14T11:00:00Z'),
      inReview: false,
    })
    // A waiver asked is examined as the powers would be; granted, nothing was validated.
    await conn.db
      .update(t.requirement)
      .set({ status: 'waiver_requested', waiverRequestReason: 'Sans objet ici.' })
      .where(eq(t.requirement.id, powers?.id as string))
    expect((await people()).persons.find((p) => p.id === id)?.kept).toMatchObject({
      reason: 'signature_rule',
      inReview: true,
    })
    await conn.db
      .update(t.requirement)
      .set({ status: 'waived', waivedReason: 'Accordée' })
      .where(eq(t.requirement.id, powers?.id as string))
    expect((await people()).persons.find((p) => p.id === id)?.kept?.reason).not.toBe(
      'signature_rule',
    )
    await conn.db
      .update(t.requirement)
      .set({
        status: powers?.status ?? 'requested',
        decidedAt: powers?.decidedAt ?? null,
        waiverRequestReason: powers?.waiverRequestReason ?? null,
        waivedReason: powers?.waivedReason ?? null,
      })
      .where(eq(t.requirement.id, powers?.id as string))
    expect((await people()).persons.find((p) => p.id === id)?.can.remove).toBe(true)
    await conn.db
      .update(t.holder)
      .set({ signatureRule: 'one_of_n', signatureRulePeople: null })
      .where(eq(t.holder.id, SAS))
  })

  it('leaves a refused or out-of-date item as 1vest left it', async () => {
    const w = await as(HUGUES)
    const nora = (await people()).persons.find((p) => p.firstNames === 'Nora')
    const id = nora?.id as string
    const item = await itemOf()
    for (const status of ['rejected', 'expired'] as const) {
      await conn.db.update(t.requirement).set({ status }).where(eq(t.requirement.id, item.id))
      value(await removePerson(conn.db, w, subId, id))
      expect((await itemOf()).status).toBe(status)
      value(await restorePerson(conn.db, w, subId, id))
      expect((await itemOf()).status).toBe(status)
    }
    await conn.db
      .update(t.requirement)
      .set({ status: item.status })
      .where(eq(t.requirement.id, item.id))
  })
})

describe('INV-64 an owner added before any link ((suite) v34 2)', () => {
  it('holds « Détention et contrôle », not « Personnes », while an owner added has no link (v34 2)', async () => {
    const w = await as(HUGUES)
    const ownership = async () =>
      value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId)).sections.find(
        (s) => s.key === 'ownership',
      )
    // Lucie, added above as an owner with no link, is owed already.
    expect((await ownership())?.linksOwed).toEqual(['Lucie Ferrandi'])
    const { personId } = value(
      await addPerson(conn.db, w, subId, {
        roles: { representative: false, signatory: false, owner: true, contact: false },
        civility: 'Mme',
        lastName: 'Delorme',
        firstNames: 'Sacha',
      }),
    )
    expect((await people()).persons.find((p) => p.id === personId)).toMatchObject({
      declaredOwner: true,
      owner: null,
    })
    // Its pieces all given, the section is held by the link alone.
    const kinds = ['ownership_chart', 'beneficial_owners_declaration', 'share_register']
    await conn.db
      .update(t.requirement)
      .set({ status: 'received' })
      .where(and(eq(t.requirement.investorFileId, SAS_FILE), inArray(t.requirement.kind, kinds)))
    const owed = await ownership()
    expect(owed?.linksOwed).toEqual(['Lucie Ferrandi', 'Sacha Delorme'])
    expect(owed?.sendRefusal).toBe('answers_missing')
    expect(owed?.canSend).toBe(false)
    const file = value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId))
    for (const s of file.sections.filter((x) => x.key !== 'ownership'))
      expect(s.linksOwed).toEqual([])
    expect(await sendSection(conn.db, w, subId, 'ownership')).toMatchObject({
      ok: false,
      status: 409,
      gate: 'answers_missing',
    })
    // Its link given, the section owes it no more.
    const [link] = await conn.db
      .insert(t.relationship)
      .values({
        fromPersonId: personId,
        toOrganisationId: SAS_ORG,
        type: 'owns_capital',
        percentageBp: 3000,
        status: 'validated',
        validatedAt: new Date('2026-12-14T10:00:00Z'),
      })
      .returning({ id: t.relationship.id })
    expect((await ownership())?.linksOwed).toEqual(['Lucie Ferrandi'])
    expect(link).toBeTruthy()
  })

  it('owes no link once any link of hers is in the graph, a small share or a control; keeps the card by the first reason', async () => {
    const ownership = async () =>
      value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId)).sections.find(
        (s) => s.key === 'ownership',
      )
    const lucie = (await people()).persons.find((p) => p.firstNames === 'Lucie')
    const id = lucie?.id as string
    expect(lucie).toMatchObject({ linkOwed: true, kept: null })
    const link = (type: string, status: 'proposed' | 'validated', percentageBp: number | null) =>
      conn.db
        .insert(t.relationship)
        .values({
          fromPersonId: id,
          toOrganisationId: SAS_ORG,
          type: type as 'owns_capital',
          percentageBp,
          status,
          ...(status === 'validated' ? { validatedAt: new Date('2026-12-14T10:00:00Z') } : {}),
        })
        .returning({ id: t.relationship.id })
    // 10 %, proposed: declared, though no owner above 25 % (BO-42 decides it).
    const [small] = await link('owns_capital', 'proposed', 1000)
    expect((await ownership())?.linksOwed).toEqual([])
    expect((await people()).persons.find((p) => p.id === id)).toMatchObject({
      linkOwed: false,
      owner: null,
      kept: null,
    })
    await conn.db.delete(t.relationship).where(eq(t.relationship.id, small?.id as string))
    expect((await ownership())?.linksOwed).toEqual(['Lucie Ferrandi'])
    // A control validated: declared, and the card kept for it (v45).
    await link('controls', 'validated', null)
    expect((await ownership())?.linksOwed).toEqual([])
    expect((await people()).persons.find((p) => p.id === id)?.kept).toMatchObject({
      reason: 'control_validated',
    })
    // A holding validated beside it comes first, a power before both.
    await link('owns_capital', 'validated', 1000)
    expect((await people()).persons.find((p) => p.id === id)?.kept).toMatchObject({
      reason: 'holding_validated',
      capitalBp: 1000,
    })
    await link('authorised_signatory', 'validated', null)
    expect((await people()).persons.find((p) => p.id === id)?.kept).toMatchObject({
      reason: 'powers_validated',
    })
  })
})
