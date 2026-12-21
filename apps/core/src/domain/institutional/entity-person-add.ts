import { and, desc, eq, inArray, isNotNull, isNull, notExists, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { PersonSources } from '../db/schema/parties'
import type { Storage } from '../documents/storage'
import { readPiece } from '../files/address-reading'
import { DOCUMENT_TYPES, isDay } from '../files/fields'
import { type IdentityEngine, type IdentityRead, proposedIdentity } from '../files/identity-reading'
import { closeRefusalRequests } from '../files/refusal'
import { isUuid } from '../files/screening'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { openTask, record, type Tx, type Writer } from '../write'
import { currentFile, type FileOf, reach } from './entity-file'
import {
  addressOf,
  countryOrNull,
  dayOrNull,
  editFor,
  type Fields,
  keptOf,
  publicFunctionOf,
  syncPowers,
  text,
  textOrNull,
} from './entity-people'
import {
  entityPersons,
  PERSON_PIECE_CATEGORY,
  PERSON_PIECE_KIND,
  personPieces,
  personsWithoutPiece,
} from './entity-persons'

/**
 * INV-64 « Ajouter une personne » ((suite) v31 `PersonnesFiche` 9 a and 9 b): a new card at the
 * top of the list, its roles, then its identity piece first, read to propose the identity, then
 * the rest of the card. The piece is filed on the file before the person exists, for nobody
 * (`personId` null), by whoever adds them; read here; taken back on « Annuler »; given to the
 * person when the card is saved. The person is the team's: a new `person` row, and what this file
 * says of them in `file_person` (who added them, when, the roles given), never another file's.
 * The powers given also stand as the entity's own links (`relationship`, proposed, declared by the
 * team) for 1vest to check, as BO-42 reads them.
 */

/** The timeline line of a person added: which person and which roles, never a name. */
export const PERSON_ADDED = 'entity_file.person_added'
/** The line of a piece taken back before its person was saved (« Annuler », « Retirer »). */
export const NEW_PIECE_WITHDRAWN = 'entity_file.new_person_piece_withdrawn'

/** The roles the team gives on a card it adds; « Contact » is the card's own (`contact`). */
export const TEAM_ROLES = ['representative', 'signatory', 'owner'] as const
export type TeamRole = (typeof TEAM_ROLES)[number]

const CIVILITIES = ['M.', 'Mme'] as const

/** The new card's place: the subscription's entity, its current file, the right to fill it. */
async function fileReach(db: Database, w: Writer, of: FileOf) {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const { holderId } = reached.value
  // People are added to a legal entity's file only: a person holder has no « Personnes ».
  const [holder] = await db
    .select({ type: t.holder.type, organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (holder?.type !== 'legal_entity' || !holder.organisationId) return notFound()
  const file = await currentFile(db, holderId)
  if (!file) return notFound()
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: file.id })
  if (!fill.allowed) return forbidden()
  return ok({ holderId, file, organisationId: holder.organisationId })
}

/**
 * A piece filed for the new card: on this file, an identity piece, given to nobody yet, not
 * taken back, and filed by the caller (another member's card in progress is theirs).
 */
async function newPiece(db: Database | Tx, fileId: string, userId: string, documentId: unknown) {
  if (!isUuid(documentId)) return null
  const [doc] = await db
    .select({ id: t.document.id })
    .from(t.document)
    .where(
      and(
        eq(t.document.id, (documentId as string).toLowerCase()),
        eq(t.document.investorFileId, fileId),
        isNull(t.document.personId),
        eq(t.document.category, PERSON_PIECE_CATEGORY),
        eq(t.document.uploadedBy, userId),
        isNull(t.document.deletedAt),
        // Not a piece an item already holds (filed against another line by hand).
        notExists(
          db
            .select({ id: t.requirement.id })
            .from(t.requirement)
            .where(eq(t.requirement.documentId, t.document.id)),
        ),
      ),
    )
  return doc?.id ?? null
}

/** The fields the new card's reading proposes (9 b): the name too, unlike a known person's. */
export const NEW_READ_FIELDS = [
  'civility',
  'lastName',
  'firstNames',
  'birthDate',
  'birthPlace',
  'birthCountry',
  'nationality',
  'type',
  'number',
  'expiresOn',
] as const
export type NewPersonRead = Pick<IdentityRead, (typeof NEW_READ_FIELDS)[number]>

/**
 * `POST …/entity-file/people/new-piece/reading` `{ documentId }`: what the engine read on the
 * piece just dropped on the new card, proposed field by field (« Lu sur le document »).
 */
export async function readNewPersonPiece(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: IdentityEngine | null,
  of: FileOf,
  input: { documentId?: unknown },
): Promise<Outcome<NewPersonRead & { documentId: string; read: number }>> {
  const reached = await fileReach(db, w, of)
  if (!reached.ok) return reached
  const { file } = reached.value
  const documentId = await newPiece(db, file.id, w.rights.userId, input.documentId)
  if (!documentId) {
    const named = typeof input.documentId === 'string' && input.documentId.trim() !== ''
    return invalid({ documentId: named ? 'unknown_document' : 'required' })
  }
  const outcome = await readPiece(
    db,
    w,
    storage,
    file.id,
    { documentId },
    PERSON_PIECE_CATEGORY,
    engine ? (scan) => engine.identity(scan) : null,
  )
  if (!outcome.ok) return outcome
  const all = proposedIdentity(outcome.value.read)
  const read = Object.fromEntries(NEW_READ_FIELDS.map((k) => [k, all[k] ?? null])) as NewPersonRead
  return ok({ documentId, ...read, read: NEW_READ_FIELDS.filter((k) => read[k]).length })
}

/**
 * `POST …/entity-file/people/new-piece/withdraw` `{ documentId }`: the piece dropped on the new
 * card taken back (« Retirer », « Remplacer », « Annuler »): kept, marked withdrawn.
 */
export async function withdrawNewPersonPiece(
  db: Database,
  w: Writer,
  of: FileOf,
  input: { documentId?: unknown },
): Promise<Outcome<{ documentId: string }>> {
  const reached = await fileReach(db, w, of)
  if (!reached.ok) return reached
  const { file, holderId } = reached.value
  return atomically(db, async (tx) => {
    // Taken back while the card could still be saved (`addPerson`'s own guard): sent for review
    // or decided, the file and the item are 1vest's, and nothing of them is taken back.
    const [locked] = await tx
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, file.id))
      .for('update')
    if (!locked) return notFound()
    const [item] = await tx
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(
        and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, PERSON_PIECE_KIND)),
      )
      .orderBy(desc(t.requirement.createdAt))
      .limit(1)
      .for('update')
    if (!editFor(item ?? null, locked)) return wrongStatus(item?.status ?? locked.status)
    // Given to its person meanwhile (the card saved in another tab), it is the card's now.
    const documentId = await newPiece(tx, file.id, w.rights.userId, input.documentId)
    if (!documentId) return invalid({ documentId: 'unknown_document' })
    await tx.update(t.document).set({ deletedAt: w.now }).where(eq(t.document.id, documentId))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: NEW_PIECE_WITHDRAWN,
      after: { documentId },
    })
    return ok({ documentId })
  })
}

type Piece = {
  documentId: string
  /** An identity card's other face, dropped under the first (as the other cards take it). */
  backDocumentId: string | null
  /** What its reading gave of the piece itself, accepted: written as the card's piece. */
  idDocument: { type: string; number: string; expiresOn: string } | null
  /** The birth fields sent as read and accepted, not typed over: « Lu sur un document ». */
  read: Set<string>
}

/** The birth fields a reading may give, as the portal names them in `piece.read`. */
const BIRTH_READ = ['birthDate', 'birthPlace', 'nationality'] as const

/** The piece sent with the card: its id, and its own fields when all three are given. */
function pieceOf(v: unknown, fields: Fields): Piece | null | undefined {
  if (v === undefined || v === null) return null
  if (typeof v !== 'object') {
    fields.piece = 'invalid'
    return undefined
  }
  const o = v as Record<string, unknown>
  if (!isUuid(o.documentId)) {
    fields['piece.documentId'] = 'unknown_document'
    return undefined
  }
  const type =
    typeof o.type === 'string' && (DOCUMENT_TYPES as readonly string[]).includes(o.type)
      ? o.type
      : null
  const number = text(o.number, 40)
  const expiresOn = typeof o.expiresOn === 'string' && isDay(o.expiresOn) ? o.expiresOn : null
  let backDocumentId: string | null = null
  if (o.backDocumentId !== undefined && o.backDocumentId !== null) {
    if (
      !isUuid(o.backDocumentId) ||
      o.backDocumentId.toLowerCase() === (o.documentId as string).toLowerCase()
    ) {
      fields['piece.backDocumentId'] = 'unknown_document'
      return undefined
    }
    backDocumentId = o.backDocumentId.toLowerCase()
  }
  const read = new Set(
    Array.isArray(o.read)
      ? o.read.filter((k): k is string => (BIRTH_READ as readonly unknown[]).includes(k))
      : [],
  )
  return {
    documentId: (o.documentId as string).toLowerCase(),
    backDocumentId,
    idDocument: type && number && expiresOn ? { type, number, expiresOn } : null,
    read,
  }
}

/**
 * `POST …/entity-file/people`: « Enregistrer la fiche » on the new card ((suite) v31 point 9).
 * Its roles (one at least), the name (civility, « Nom », « Prénoms »), and what the card takes as
 * « Modifier » does: the birth, the residence, the function, « Contact », « Fonction publique
 * importante »; the piece dropped first, given to the person. Saved even incomplete, as a card
 * is: what remains is counted on it. While the file is the team's and the people's item is not
 * under review or decided (`editFor`).
 */
export async function addPerson(
  db: Database,
  w: Writer,
  of: FileOf,
  input: Record<string, unknown>,
): Promise<Outcome<{ personId: string }>> {
  const reached = await fileReach(db, w, of)
  if (!reached.ok) return reached
  const { file, holderId } = reached.value
  if (!input || typeof input !== 'object') return invalid({ body: 'required' })
  const fields: Fields = {}
  const today = w.now.toISOString().slice(0, 10)
  const r = (input.roles && typeof input.roles === 'object' ? input.roles : null) as Record<
    string,
    unknown
  > | null
  const roles = TEAM_ROLES.filter((k) => r?.[k] === true)
  const contact = r?.contact === true
  if (!r || [...TEAM_ROLES, 'contact'].some((k) => r[k] !== undefined && typeof r[k] !== 'boolean'))
    fields.roles = 'invalid'
  else if (roles.length === 0 && !contact) fields.roles = 'required'
  const given = input.civility !== undefined && input.civility !== null
  const civility = (CIVILITIES as readonly unknown[]).includes(input.civility)
    ? (input.civility as string)
    : null
  if (given && !civility) fields.civility = 'invalid'
  const lastName = text(input.lastName, 100)
  if (!lastName) fields.lastName = typeof input.lastName === 'string' ? 'invalid' : 'required'
  const firstNames = text(input.firstNames, 200)
  if (!firstNames) fields.firstNames = typeof input.firstNames === 'string' ? 'invalid' : 'required'
  const identity: Record<string, unknown> = {}
  const birthDate = dayOrNull(input.birthDate, 'birthDate', fields)
  if (birthDate && birthDate >= today) fields.birthDate = 'invalid'
  if (birthDate) identity.birthDate = birthDate
  const birthPlace = textOrNull(input.birthPlace, 'birthPlace', 100, fields)
  if (birthPlace) identity.birthPlace = birthPlace
  const birthCountry = countryOrNull(input.birthCountry, 'birthCountry', fields)
  if (birthCountry) identity.birthCountry = birthCountry
  if (input.nationalities !== undefined && input.nationalities !== null) {
    const list = input.nationalities
    const valid =
      Array.isArray(list) &&
      list.length <= 3 &&
      list.every((n) => typeof n === 'string' && countryOrNull(n, 'nationalities', {}) !== null)
    if (!valid) fields.nationalities = 'invalid'
    else if (list.length > 0)
      identity.nationalities = [...new Set(list.map((n: string) => n.toUpperCase()))]
  }
  const address =
    input.address === undefined || input.address === null ? null : addressOf(input.address, fields)
  const entityFunction = textOrNull(input.entityFunction, 'entityFunction', 120, fields)
  const publicFunction =
    input.publicFunction === undefined || input.publicFunction === null
      ? null
      : publicFunctionOf(input.publicFunction, today, fields)
  const piece = pieceOf(input.piece, fields)
  if (Object.keys(fields).length > 0) return invalid(fields)

  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select({ status: t.investorFile.status, isCurrent: t.investorFile.isCurrent })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, file.id))
      .for('update')
    if (!locked || locked.isCurrent !== 'yes') return notFound()
    const [item] = await tx
      .select()
      .from(t.requirement)
      .where(
        and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, PERSON_PIECE_KIND)),
      )
      .orderBy(desc(t.requirement.createdAt))
      .limit(1)
      .for('update')
    if (!editFor(item ?? null, locked)) return wrongStatus(item?.status ?? locked.status)
    // The piece checked again under the lock: taken back meanwhile, nothing is written.
    if (piece && !(await newPiece(tx, file.id, w.rights.userId, piece.documentId)))
      return invalid({ 'piece.documentId': 'unknown_document' })
    if (
      piece?.backDocumentId &&
      !(await newPiece(tx, file.id, w.rights.userId, piece.backDocumentId))
    )
      return invalid({ 'piece.backDocumentId': 'unknown_document' })
    // A person declared by hand in this entity's graph by these names, with no card on this file
    // yet: declared at step 2, her card completes at step 3 (D2 v215 `PAR-22-societe-saisie` 1,
    // 6, 7), never a second person beside her node. Only a person whose every link to the entity
    // was declared, live, and none of them a power: the register's officers, a client holder, a
    // reading's proposal are never taken over by a name.
    const others = alias(t.relationship, 'other_link')
    const [known] = await tx
      .select({ id: t.person.id })
      .from(t.relationship)
      .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
      .leftJoin(
        t.filePerson,
        and(eq(t.filePerson.personId, t.person.id), eq(t.filePerson.investorFileId, file.id)),
      )
      .where(
        and(
          eq(t.relationship.toOrganisationId, reached.value.organisationId),
          isNotNull(t.relationship.declaredBy),
          sql`lower(${t.person.firstNames}) = lower(${firstNames as string})`,
          sql`lower(${t.person.lastName}) = lower(${lastName as string})`,
          isNull(t.filePerson.id),
          notExists(
            tx.select({ id: t.holder.id }).from(t.holder).where(eq(t.holder.personId, t.person.id)),
          ),
          notExists(
            tx
              .select({ id: others.id })
              .from(others)
              .where(
                and(
                  eq(others.fromPersonId, t.person.id),
                  eq(others.toOrganisationId, reached.value.organisationId),
                  or(
                    isNull(others.declaredBy),
                    inArray(others.proposedBy, ['reading', 'staff']),
                    isNotNull(others.removedAt),
                    eq(others.status, 'rejected'),
                    inArray(others.type, ['legal_representative', 'authorised_signatory']),
                  ),
                ),
              ),
          ),
        ),
      )
      .limit(1)
    const [person] = known
      ? [known]
      : await tx
          .insert(t.person)
          .values({ civility, firstNames: firstNames as string, lastName: lastName as string })
          .returning({ id: t.person.id })
    const personId = (person as { id: string }).id
    // The piece is written as the card's only with the whole birth, as `savePersonIdentity`
    // writes it: else it waits on the card, and the birth stays the team's to give.
    const wholeBirth = Boolean(identity.birthDate && identity.birthPlace && identity.nationalities)
    const idDocument =
      piece?.idDocument && wholeBirth
        ? {
            ...piece.idDocument,
            documentId: piece.documentId,
            backDocumentId: piece.backDocumentId,
          }
        : null
    // The birth read on the piece and accepted is the piece's (« Lu sur un document »), read
    // only; any part typed or typed over makes it the team's (« Saisi par vous »), editable.
    const given = BIRTH_READ.filter((k) =>
      k === 'nationality' ? Boolean(identity.nationalities) : Boolean(identity[k]),
    )
    const asRead = given.length > 0 && given.every((k) => piece?.read.has(k))
    const sources: PersonSources = {}
    if (idDocument) sources.idDocument = 'document'
    if (idDocument && asRead) sources.identity = 'document'
    else if (given.length > 0) sources.birth = 'team'
    if (address) sources.residence = 'team'
    if (publicFunction) sources.publicFunction = 'team'
    await tx.insert(t.filePerson).values({
      investorFileId: file.id,
      personId,
      ...(Object.keys(identity).length > 0 ? { identity } : {}),
      idDocument,
      address,
      entityFunction,
      contact,
      publicFunction,
      sources,
      addedBy: w.rights.userId,
      addedAt: w.now,
      roles: [...roles],
      updatedAt: w.now,
    })
    // The powers given, as the entity's own declaration: 1vest checks them (« pouvoirs en
    // cours de contrôle ») as it does the register's.
    await syncPowers(tx, w, holderId, personId, roles)
    if (piece) {
      const ids = [piece.documentId, piece.backDocumentId].filter((d): d is string => Boolean(d))
      await tx.update(t.document).set({ personId }).where(inArray(t.document.id, ids))
    }
    if (item) await settleItem(tx, w, { holderId, fileId: file.id }, item, piece?.documentId)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: PERSON_ADDED,
      // Which person and roles, never a name nor what was typed.
      after: {
        personId,
        roles: [...roles],
        contact,
        piece: piece ? piece.documentId : null,
        back: piece?.backDocumentId ?? null,
      },
    })
    return ok({ personId })
  })
}

/** The item's statuses a piece still answers (`registerUpload`'s, in review included). */
const ANSWERED = ['requested', 'received', 'rejected', 'expired', 'in_review'] as const

/**
 * The people's item once a person joined the file: with their piece, as a filed piece moves it
 * (`registerUpload`): received once nobody owes one, its refusal's request answered and
 * compliance told, else naming the latest piece; without, asked again if it was received.
 */
async function settleItem(
  tx: Tx,
  w: Writer,
  place: { holderId: string; fileId: string },
  item: typeof t.requirement.$inferSelect,
  documentId: string | undefined,
) {
  const owing = (await personsWithoutPiece(tx, place.holderId, w.now)).length > 0
  if (!documentId) {
    if (owing && item.status === 'received')
      await tx
        .update(t.requirement)
        .set({ status: 'requested', updatedAt: w.now })
        .where(eq(t.requirement.id, item.id))
    return
  }
  if (!(ANSWERED as readonly string[]).includes(item.status)) return
  if (owing) {
    await tx
      .update(t.requirement)
      .set({ documentId, updatedAt: w.now })
      .where(eq(t.requirement.id, item.id))
    return
  }
  await tx
    .update(t.requirement)
    .set({ status: 'received', documentId, updatedAt: w.now })
    .where(and(eq(t.requirement.id, item.id), inArray(t.requirement.status, [...ANSWERED])))
  await closeRefusalRequests(
    tx,
    w,
    { id: item.id, investorFileId: place.fileId, subscriptionId: null },
    { documentId },
  )
  // Compliance is told when the item becomes received, not again for each piece after.
  if (item.status !== 'received')
    await openTask(tx, w, {
      kind: 'requirement_received',
      role: 'compliance',
      investorFileId: place.fileId,
      subscriptionId: null,
    })
}

/** The line of a card the team added taken off the file (« Retirer cette personne »). */
export const PERSON_REMOVED = 'entity_file.person_removed'
/** The line of that card put back (« Annuler » in the toast, (suite) v34 state 3). */
export const PERSON_RESTORED = 'entity_file.person_restored'

/**
 * `POST …/entity-file/people/{personId}/remove`: « Retirer cette personne » ((suite) v31 point
 * 13), on a card the team added only; `…/restore` puts it back (« Annuler », v34 state 3). The
 * card leaves the file with its piece (`removed_at`): nothing is deleted, so that « Annuler »
 * gives it back as it was. The team's own powers still proposed go, and come back with it; a
 * power 1vest validated keeps the card (409). A signature rule that names the person is not
 * changed: it is « à revoir » (`ruleRemoved`). While the cards may be typed on (`editFor`).
 */
export async function removePerson(
  db: Database,
  w: Writer,
  of: FileOf,
  personId: unknown,
): Promise<Outcome<{ personId: string }>> {
  return membership(db, w, of, personId, 'remove')
}

export async function restorePerson(
  db: Database,
  w: Writer,
  of: FileOf,
  personId: unknown,
): Promise<Outcome<{ personId: string }>> {
  return membership(db, w, of, personId, 'restore')
}

async function membership(
  db: Database,
  w: Writer,
  of: FileOf,
  personId: unknown,
  move: 'remove' | 'restore',
): Promise<Outcome<{ personId: string }>> {
  const reached = await fileReach(db, w, of)
  if (!reached.ok) return reached
  const { holderId, file } = reached.value
  if (!isUuid(personId)) return notFound()
  const id = (personId as string).toLowerCase()
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select({ status: t.investorFile.status, isCurrent: t.investorFile.isCurrent })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, file.id))
      .for('update')
    if (!locked || locked.isCurrent !== 'yes') return notFound()
    const [item] = await tx
      .select()
      .from(t.requirement)
      .where(
        and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, PERSON_PIECE_KIND)),
      )
      .orderBy(desc(t.requirement.createdAt))
      .limit(1)
      .for('update')
    if (!editFor(item ?? null, locked)) return wrongStatus(item?.status ?? locked.status)
    // A card the team added only: on the file to take off, taken off to put back.
    const [row] = await tx
      .select({ roles: t.filePerson.roles })
      .from(t.filePerson)
      .where(
        and(
          eq(t.filePerson.investorFileId, file.id),
          eq(t.filePerson.personId, id),
          isNotNull(t.filePerson.addedAt),
          move === 'remove' ? isNull(t.filePerson.removedAt) : isNotNull(t.filePerson.removedAt),
        ),
      )
      .for('update')
    if (!row) return notFound()
    // Kept on the file (v45): the 409 says why, in D1's order.
    const kept = move === 'remove' ? await keptOf(tx, holderId, file.id, id) : null
    if (kept) return wrongStatus(kept.reason)
    await tx
      .update(t.filePerson)
      .set({ removedAt: move === 'remove' ? w.now : null, updatedAt: w.now })
      .where(and(eq(t.filePerson.investorFileId, file.id), eq(t.filePerson.personId, id)))
    await syncPowers(tx, w, holderId, id, move === 'remove' ? [] : row.roles)
    if (item) await resettle(tx, w, { holderId, fileId: file.id }, item)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: move === 'remove' ? PERSON_REMOVED : PERSON_RESTORED,
      after: { personId: id },
    })
    return ok({ personId: id })
  })
}

/**
 * The people's item once a card left the file or came back: received when nobody owes a piece
 * any more, asked again when someone does; it names the latest piece of the people on the file.
 * Compliance gets a task when it becomes received, unless one of the file's is still open (a card
 * taken off, put back and taken off again tells it once). Refused, expired (pieces out of date
 * that only new ones answer) or in review, it stays as 1vest left it.
 */
async function resettle(
  tx: Tx,
  w: Writer,
  place: { holderId: string; fileId: string },
  item: typeof t.requirement.$inferSelect,
) {
  if (!['requested', 'received'].includes(item.status)) return
  const { persons } = await entityPersons(tx, place.holderId, w.now)
  const left = await personPieces(
    tx,
    place.fileId,
    persons.map((p) => p.personId),
  )
  const latest = [...left.values()].flat().sort((a, b) => b.at.getTime() - a.at.getTime())[0]
  const owing = (await personsWithoutPiece(tx, place.holderId, w.now)).length > 0
  const status =
    !owing && latest ? 'received' : item.status === 'received' ? 'requested' : item.status
  await tx
    .update(t.requirement)
    .set({ status, documentId: latest?.id ?? null, updatedAt: w.now })
    .where(eq(t.requirement.id, item.id))
  if (status !== 'received' || item.status === 'received') return
  const [open] = await tx
    .select({ id: t.task.id })
    .from(t.task)
    .where(
      and(
        eq(t.task.investorFileId, place.fileId),
        eq(t.task.kind, 'requirement_received'),
        eq(t.task.status, 'open'),
      ),
    )
    .limit(1)
  if (!open)
    await openTask(tx, w, {
      kind: 'requirement_received',
      role: 'compliance',
      investorFileId: place.fileId,
      subscriptionId: null,
    })
}
