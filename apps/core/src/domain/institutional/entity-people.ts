import { countryOf } from '@1vest/places'
import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type {
  Address,
  PepFunction,
  PepRelative,
  PersonPublicFunction,
  PersonSource,
  PersonSources,
} from '../db/schema/parties'
import type { Storage } from '../documents/storage'
import { readPiece } from '../files/address-reading'
import { revokeUnfounded } from '../files/early-signatory'
import { DOCUMENT_TYPES, isDay } from '../files/fields'
import { type IdentityEngine, type IdentityRead, proposedIdentity } from '../files/identity-reading'
import { SUBMITTABLE } from '../files/service'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Tx, type Writer } from '../write'
import { currentFile, type FileOf, type ItemStatus, reach, sentAtOf } from './entity-file'
import {
  type EntityPersonRoles,
  entityPersons,
  identityLocked,
  missingOf,
  PERSON_PIECE_CATEGORY,
  PERSON_PIECE_KIND,
  type PeopleItem,
  type PeopleRefusal,
  type PersonMissing,
  type PersonPiece,
  peopleItem,
  peopleRefusal,
  personPieces,
  personsOnFile,
  replacedSince,
  ruleRemoved,
} from './entity-persons'
import { RULE_OPEN } from './entity-rule'
import { TEAM_OPEN } from './entity-update'
import { type PersonReportView, personReportsOf, piecesAskedOn } from './person-reports'

/**
 * INV-64 « Personnes » (D1 v269 `Personnes`; (suite) v29 `FiscalitePersonnesEtats` points 11 and
 * 15; investor PRD 10, INV-64): one card per person of the entity, with their roles, identity,
 * residence, identity piece, public function and holding (read from the graph), each part with
 * where it came from, and the entity's signature rule. The identity piece is deposited on the
 * card, read (« Pièce d'abord »), and what the team accepts is written on the person. The forms
 * the design has not drawn yet (#1090: « Ajouter une personne », « Compléter la fiche », the
 * signature rule's « Modifier ») are not served.
 */

/** The person's piece as the card prints it: none yet, or the item's status once given. */
export type PersonPieceStatus = 'requested' | 'received' | 'in_review' | 'accepted' | 'refused'

export type EntityPersonCard = Omit<EntityPersonRoles, 'personId' | 'added'> & {
  /**
   * « Fiche ajoutée par vous le … » (13 a), « … par Paul Estève … » (v43 1): when the team added
   * the card, whether the reader did, and the member's name.
   */
  added: { at: Date; byMe: boolean; by: string | null } | null
  /** A card the team added that `core` keeps on the file, and why (v43 2, v45). */
  kept: Kept | null
  id: string
  civility: string | null
  firstNames: string
  lastName: string
  identity: {
    birthDate: string | null
    birthPlace: string | null
    birthCountry: string | null
    nationalities: string[]
    source: PersonSource | null
    /** Where the birth came from when the team typed it (« Compléter la fiche »). */
    birthSource: PersonSource | null
    /**
     * Read on a piece or taken from the register: read only, with « Signaler une erreur »
     * ((suite) v31 point 10, D1 decision); the piece proves it.
     */
    readOnly: boolean
  }
  residence: { address: Address | null; source: PersonSource | null }
  /** « Fonction dans l'entité » as the team typed it, where the register gives no office. */
  entityFunction: string | null
  /** The role « Contact », the team's to give. */
  contact: boolean
  /** The piece's fields once its reading was accepted: never a document id. */
  idDocument: {
    type: string
    number: string
    expiresOn: string | null
    source: PersonSource | null
  } | null
  piece: {
    status: PersonPieceStatus
    /** The files given and not yet written on the card (the reading to accept), latest first. */
    files: PersonPiece[]
    /** When the piece written on the card was given (« Déposée le 27/11/2026 », (suite) v32). */
    depositedAt: Date | null
    /** It was given after 1vest refused the item: the refusal's date (« remplace la pièce refusée le … »). */
    replaces: Date | null
  }
  publicFunction: (PersonPublicFunction & { source: PersonSource | null }) | null
  missing: PersonMissing[]
  can: {
    /** Deposit the piece, or another in place of the one being read. */
    provide: boolean
    /** Withdraw a file given and not yet written on the card. */
    withdraw: boolean
    /** « Modifier », « Compléter la fiche »: the card's form, what the team typed. */
    edit: boolean
    /**
     * « Retirer cette personne » ((suite) v31 point 13): a card the team added, while the cards
     * may be typed on, and none of whose powers 1vest validated (`removePerson`).
     */
    remove: boolean
    /**
     * « Signaler une erreur » ((suite) v31 10 c, #1095): a value read on a piece or taken from the
     * register, while the file is the team's.
     */
    report: boolean
  }
  /** The team's reports on the card and 1vest's answers ((suite) v33), oldest first. */
  reports: PersonReportView[]
}

export type EntityPeople = {
  /** The item « Pièces d'identité des personnes », where a piece goes; null when not asked. */
  itemId: string | null
  persons: EntityPersonCard[]
  rule: {
    kind: 'one_of_n' | 'two_of_n' | 'delegation'
    /** The delegation's limit, in minor units (cents). */
    limit: number | null
    /** The people who sign, by name, in the page's order. */
    signatories: string[]
    /** « Statuts, article 14 »: the clause or delegation it rests on. */
    reference: string | null
    document: { id: string; title: string; at: Date } | null
    /** The item « Pouvoirs des signataires »' status: « En cours de contrôle »… */
    status: ItemStatus | null
    /** The item « Pouvoirs des signataires »: the delegation is deposited on it (14 a). */
    itemId: string | null
    /** The people it names, as the team chose them ((suite) v31 point 14); null: every signatory. */
    people: string[] | null
    /** « Saisi par vous »: the team saved it; null, the register's or the seed's. */
    source: 'team' | null
    /**
     * « Règle de signature à revoir » (13 c): the people it named whom the team took off the
     * file, by name; empty, nothing to review.
     */
    review: string[]
    /** « Les statuts » (14 a): the articles deposited in « Identité de l'entité ». */
    articles: { id: string; title: string }[]
    /** The commitment's amount, minor units: a delegation's limit is checked against it (14 b). */
    commitment: number | null
    /** « Modifier »: who fills the file, while the item is not under review or decided. */
    canEdit: boolean
  }
  canFill: boolean
  /**
   * « Ajouter une personne » ((suite) v31 point 9): who may fill the file, while the cards may be
   * typed on (`editFor`).
   */
  canAdd: boolean
  /** The refusal the team answers ((suite) v32): the reason once, under the section's title. */
  refusal: PeopleRefusal | null
}

const ITEM_OF: Record<string, PersonPieceStatus> = {
  received: 'received',
  in_review: 'in_review',
  accepted: 'accepted',
  rejected: 'refused',
}
const STATUS: Record<string, ItemStatus> = {
  requested: 'requested',
  expired: 'requested',
  received: 'received',
  in_review: 'in_review',
  accepted: 'accepted',
  rejected: 'refused',
  waived: 'waived',
  waiver_requested: 'waiver_requested',
}
/** The item's statuses on which a piece may still be given (`registerUpload`). */
const OPEN_ITEM = ['requested', 'expired', 'received', 'rejected'] as const

/** The incomplete cards first, each group in the order the entity's people come. */
const ordered = (cards: EntityPersonCard[]) =>
  cards
    .map((c, i) => ({ c, i }))
    .sort(
      (a, b) => Number(a.c.missing.length === 0) - Number(b.c.missing.length === 0) || a.i - b.i,
    )
    .map(({ c }) => c)

/** The cards of an entity's people, read for its file (no right checked here). */
async function cardsOf(
  db: Database | Tx,
  holderId: string,
  now: Date,
  item: PeopleItem | null,
  mayProvide: boolean,
  mayEdit = mayProvide,
  refusal: PeopleRefusal | null = null,
  userId: string | null = null,
) {
  const { fileId, persons } = await entityPersons(db, holderId, now)
  const ids = persons.map((p) => p.personId)
  const seen = await personsOnFile(db, fileId, ids)
  const pieces = fileId ? await personPieces(db, fileId, ids) : new Map<string, PersonPiece[]>()
  const adders = [...new Set(persons.flatMap((r) => (r.added?.by ? [r.added.by] : [])))]
  const memberNames = new Map(
    (adders.length > 0
      ? await db
          .select({ id: t.appUser.id, name: t.appUser.displayName })
          .from(t.appUser)
          .where(inArray(t.appUser.id, adders))
      : []
    ).map((u) => [u.id, u.name]),
  )
  const cards: EntityPersonCard[] = []
  for (const roles of persons) {
    const p = seen.get(roles.personId)
    if (!p) continue
    const sources: PersonSources = p.sources
    const given = pieces.get(p.id) ?? []
    const named = new Set([p.idDocument?.documentId, p.idDocument?.backDocumentId].filter(Boolean))
    // Given after the piece written on the card: an older one was replaced by it (v32 3 a).
    const writtenAt = given.find((f) => f.id === p.idDocument?.documentId)?.at ?? null
    const files = given.filter((f) => !named.has(f.id) && (!writtenAt || f.at > writtenAt))
    const itemStatus = item ? (ITEM_OF[item.status] ?? 'received') : 'received'
    // Given after 1vest refused the item: the new piece; the others stay the refused ones.
    const refusedAt = item && (item.rejectionCode ?? item.rejectionReason) ? item.decidedAt : null
    const replaces = refusedAt && replacedSince(p, given, refusedAt) ? refusedAt : null
    const refused = !!refusal && !replaces && given.length > 0
    const { personId: _, added, ...rest } = roles
    const kept = added ? await keptOf(db, holderId, fileId, roles.personId) : null
    cards.push({
      ...rest,
      added: added
        ? {
            at: added.at,
            byMe: !!userId && added.by === userId,
            by: added.by ? (memberNames.get(added.by) ?? null) : null,
          }
        : null,
      kept,
      id: p.id,
      civility: p.civility,
      firstNames: p.firstNames,
      lastName: p.lastName,
      identity: {
        birthDate: p.birthDate,
        birthPlace: p.birthPlace,
        birthCountry: p.birthCountry,
        nationalities: p.nationalities,
        source: sources.identity ?? null,
        birthSource: sources.birth ?? null,
        readOnly: identityLocked(p),
      },
      residence: {
        address: p.address ?? null,
        source: p.address ? (sources.residence ?? null) : null,
      },
      idDocument: p.idDocument
        ? {
            type: p.idDocument.type,
            number: p.idDocument.number,
            expiresOn: p.idDocument.expiresOn,
            source: sources.idDocument ?? null,
          }
        : null,
      piece: {
        status: refused ? 'refused' : given.length > 0 ? itemStatus : 'requested',
        files,
        depositedAt: writtenAt,
        replaces: item && ['accepted', 'waived'].includes(item.status) ? null : replaces,
      },
      entityFunction: p.entityFunction,
      contact: p.contact,
      publicFunction: p.publicFunction
        ? { ...p.publicFunction, source: sources.publicFunction ?? null }
        : null,
      missing: missingOf(p, roles),
      can: {
        // « Remplacer » on a refused piece ((suite) v32 1 c), as « Fournir » on a missing one.
        provide: mayProvide && (given.length === 0 || files.length > 0 || refused),
        // Taken back only while the item is not in review (`withdrawPersonPiece`).
        withdraw:
          mayProvide &&
          files.length > 0 &&
          !!item &&
          (OPEN_ITEM as readonly string[]).includes(item.status),
        edit: mayEdit,
        remove: mayEdit && !!added && !kept,
        report: false,
      },
      reports: [],
    })
  }
  return { fileId, cards: ordered(cards) }
}

/**
 * A file the team gives the people's pieces on: its own to submit, or 1vest's request to answer
 * (`info_requested`: BO-24 or BO-42 « Demander une pièce » asked the item again, #1095 v33 2 a).
 */
const takesPieces = (status: string) =>
  (SUBMITTABLE as readonly string[]).includes(status) || status === 'info_requested'

/** The fields a reading of a person's piece writes on the card (`savePersonIdentity`). */
const READ_FIELDS = ['birth_date', 'birth_place', 'nationality', 'id_number', 'id_expires_on']

/**
 * Whether the people's item still takes a piece and its reading: asked, received or refused, or
 * in review on a file 1vest gave back to the team (#1089 state 3); never once accepted.
 */
function openFor(item: { status: string } | null, file: { status: string }) {
  if (!item || !takesPieces(file.status)) return false
  if ((OPEN_ITEM as readonly string[]).includes(item.status)) return true
  // In review, only on a file given back to the team: a request of 1vest's on another item
  // (`info_requested`) leaves the people's reviewed cards as they are.
  return (
    item.status === 'in_review' &&
    file.status !== 'info_requested' &&
    TEAM_OPEN.includes(file.status)
  )
}

/**
 * Whether the team may still type on the cards (« Modifier », « Compléter la fiche »): while the
 * file is the team's to answer (`OPEN_TO_HOLDER`, as INV-62's answers), until 1vest accepted
 * the people's pieces.
 */
export function editFor(item: { status: string } | null, file: { status: string }) {
  return (
    TEAM_OPEN.includes(file.status) &&
    // Sent for review (`in_review`), the card is compliance's to read until it answers (v32 3 b).
    !(item && ['accepted', 'waived', 'in_review'].includes(item.status))
  )
}

/** The entity's item of a kind on its current file, the latest. */
async function itemOf(db: Database | Tx, fileId: string, kind: string) {
  const [item] = await db
    .select({
      id: t.requirement.id,
      status: t.requirement.status,
      decidedAt: t.requirement.decidedAt,
      updatedAt: t.requirement.updatedAt,
    })
    .from(t.requirement)
    .where(and(eq(t.requirement.investorFileId, fileId), eq(t.requirement.kind, kind)))
    .orderBy(desc(t.requirement.createdAt))
    .limit(1)
  return item ?? null
}

/**
 * `GET /v1/investor/subscriptions/{id}/entity-file/people`: the cards and the signature rule, to
 * whoever reads INV-61's file (`reach`); deposits and readings to whoever may fill it.
 */
export async function getEntityPeople(
  db: Database,
  rights: Parameters<typeof reach>[1],
  of: FileOf,
  now = new Date(),
): Promise<Outcome<EntityPeople>> {
  const reached = await reach(db, rights, of)
  if (!reached.ok) return reached
  const { holderId, sub } = reached.value
  const file = await currentFile(db, holderId)
  if (!file) return notFound()
  const canFill = (await authorize(db, rights, 'file.fill', { kind: 'investor_file', id: file.id }))
    .allowed
  const item = await peopleItem(db, file.id)
  const mayProvide = canFill && openFor(item, file)
  const refusal = TEAM_OPEN.includes(file.status) ? await peopleRefusal(db, holderId, item) : null
  const { cards: read } = await cardsOf(
    db,
    holderId,
    now,
    item,
    mayProvide,
    canFill && editFor(item, file),
    refusal,
    rights.userId,
  )
  // The reports on each card (#1095); one may be sent while the file is the team's.
  const reports = await personReportsOf(
    db,
    holderId,
    file.id,
    (await sentAtOf(db, of)).get('people') ?? null,
  )
  const mayReport = canFill && TEAM_OPEN.includes(file.status)
  // Given back to the team, only the persons whose piece 1vest asked take one.
  const asked = file.status === 'info_requested' ? await piecesAskedOn(db, file.id) : null
  const cards = read.map((c) => ({
    ...c,
    reports: reports.get(c.id) ?? [],
    can: {
      ...c.can,
      // « Fournir » under « Pièce demandée le … » ((suite) v33 2): a newer piece, while the
      // people's item takes one (the request asked it on that item).
      provide: asked
        ? mayProvide && asked.has(c.id)
        : c.can.provide ||
          (mayProvide && (reports.get(c.id) ?? []).some((r) => r.state === 'piece_requested')),
      // Only a value the team cannot type over is reported (D1 decision, point 10).
      report: mayReport && c.identity.readOnly,
    },
  }))
  const [holder] = await db
    .select({
      rule: t.holder.signatureRule,
      limit: t.holder.signatureLimit,
      reference: t.holder.signatureRuleReference,
      documentId: t.holder.signatureRuleDocumentId,
      people: t.holder.signatureRulePeople,
    })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  const [doc] = holder?.documentId
    ? await db
        .select({ id: t.document.id, title: t.document.title, at: t.document.createdAt })
        .from(t.document)
        .where(and(eq(t.document.id, holder.documentId), isNull(t.document.deletedAt)))
    : []
  const powers = await itemOf(db, file.id, 'signatory_powers')
  const articles = await db
    .select({ id: t.document.id, title: t.document.title })
    .from(t.document)
    .where(
      and(
        eq(t.document.holderId, holderId),
        eq(t.document.investorFileId, file.id),
        eq(t.document.category, 'articles_of_association'),
        isNull(t.document.deletedAt),
      ),
    )
    .orderBy(desc(t.document.createdAt))
  // A person the team took off the file leaves the rule « à revoir », the rule unchanged (13 c).
  const review = await ruleRemoved(db, holderId)
  const gone = new Set(review.map((p) => p.personId))
  const named = holder?.people?.filter((id) => !gone.has(id)) ?? null
  return ok({
    itemId: item?.id ?? null,
    persons: cards,
    rule: {
      kind: holder?.rule ?? 'one_of_n',
      limit: holder?.limit ?? null,
      signatories: cards
        .filter((c) => c.signatory && (!named || named.includes(c.id)))
        .map((c) => `${c.firstNames} ${c.lastName}`.trim()),
      reference: holder?.reference ?? null,
      document: doc ?? null,
      status: powers ? (STATUS[powers.status] ?? null) : null,
      itemId: powers?.id ?? null,
      people: named,
      source: named ? 'team' : null,
      review: review.map((p) => `${p.firstNames} ${p.lastName}`.trim()),
      articles,
      commitment: sub?.amount ?? null,
      canEdit:
        canFill &&
        TEAM_OPEN.includes(file.status) &&
        powers !== null &&
        (RULE_OPEN as readonly string[]).includes(powers.status),
    },
    canFill,
    canAdd: canFill && editFor(item, file),
    refusal,
  })
}

/**
 * The person, the entity's current file and the reader's right to fill it, or a refusal: 404 for
 * a person who is none of the entity's people (another entity's cannot be reached from here).
 */
async function personReach(db: Database, w: Writer, of: FileOf, personId: unknown) {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const { holderId } = reached.value
  const file = await currentFile(db, holderId)
  if (!file) return notFound()
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: file.id })
  if (!fill.allowed) return forbidden()
  if (typeof personId !== 'string') return notFound()
  const { persons } = await entityPersons(db, holderId, w.now)
  const roles = persons.find((p) => p.personId === personId.toLowerCase())
  if (!roles) return notFound()
  return ok({ holderId, file, personId: roles.personId })
}

/** One of the person's own pieces on the file, not withdrawn. */
async function ownPiece(db: Database | Tx, fileId: string, personId: string, documentId: unknown) {
  if (typeof documentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(documentId)) return null
  const [doc] = await db
    .select({ id: t.document.id })
    .from(t.document)
    .where(
      and(
        eq(t.document.id, documentId.toLowerCase()),
        eq(t.document.investorFileId, fileId),
        eq(t.document.personId, personId),
        eq(t.document.category, PERSON_PIECE_CATEGORY),
        isNull(t.document.deletedAt),
      ),
    )
  return doc?.id ?? null
}

/** The fields the card's reading proposes ((suite) v29 point 11 c). */
export const PERSON_READ_FIELDS = [
  'type',
  'number',
  'expiresOn',
  'birthDate',
  'birthPlace',
  'nationality',
] as const
export type PersonRead = Pick<IdentityRead, (typeof PERSON_READ_FIELDS)[number]>

/**
 * `POST …/entity-file/people/{personId}/identity-reading` `{ documentId }`: what the engine read on
 * the person's piece just deposited, proposed field by field (« Lu sur le document »), and how many
 * fields it gives. Counted in the day's share of readings (`readPiece`); nothing read is kept.
 */
export async function readPersonIdentity(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: IdentityEngine | null,
  of: FileOf,
  personId: unknown,
  input: { documentId?: unknown },
): Promise<Outcome<PersonRead & { documentId: string; read: number }>> {
  const reached = await personReach(db, w, of, personId)
  if (!reached.ok) return reached
  const { file } = reached.value
  const documentId = await ownPiece(db, file.id, reached.value.personId, input.documentId)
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
  const read = Object.fromEntries(PERSON_READ_FIELDS.map((k) => [k, all[k]])) as PersonRead
  return ok({ documentId, ...read, read: PERSON_READ_FIELDS.filter((k) => read[k]).length })
}

/** The line of a card's identity written from its piece: which piece, never the values. */
export const PERSON_IDENTITY_SAVED = 'entity_file.person_identity_saved'
/** The line of a person's piece withdrawn before it was written on the card. */
export const PERSON_PIECE_WITHDRAWN = 'entity_file.person_piece_withdrawn'

export const text = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim() !== '' && v.trim().length <= max ? v.trim() : null

const withoutKey = <T extends object>(o: T, k: keyof T): T => {
  const { [k]: _, ...rest } = o
  return rest as T
}

/**
 * `POST …/entity-file/people/{personId}/identity`: the reading accepted (or typed as the piece
 * says, when it could not be read), written on the person: the piece's type, number and expiry,
 * the birth date and place, the nationality, each marked « Lu sur un document ». While the file is
 * open to the team (`takesPieces`) and the piece is the person's own on it.
 */
export async function savePersonIdentity(
  db: Database,
  w: Writer,
  of: FileOf,
  personId: unknown,
  input: Record<string, unknown>,
): Promise<Outcome<{ personId: string }>> {
  const reached = await personReach(db, w, of, personId)
  if (!reached.ok) return reached
  const { file, holderId } = reached.value
  const id = reached.value.personId
  const fields: Record<string, string> = {}
  const type = typeof input.type === 'string' ? input.type : ''
  if (!(DOCUMENT_TYPES as readonly string[]).includes(type)) fields.type = 'required'
  const number = text(input.number, 40)
  if (!number) fields.number = 'required'
  const day = (k: string) => {
    const v = input[k]
    if (typeof v === 'string' && isDay(v)) return v
    fields[k] = typeof v !== 'string' || v === '' ? 'required' : 'invalid'
    return null
  }
  const expiresOn = day('expiresOn')
  const birthDate = day('birthDate')
  if (birthDate && birthDate >= w.now.toISOString().slice(0, 10)) fields.birthDate = 'invalid'
  const birthPlace = text(input.birthPlace, 100)
  if (!birthPlace) fields.birthPlace = 'required'
  const nationality = typeof input.nationality === 'string' ? input.nationality.toUpperCase() : ''
  if (!countryOf(nationality)) fields.nationality = 'required'
  const front = await ownPiece(db, file.id, id, input.documentId)
  if (!front) fields.documentId = 'unknown_document'
  const back =
    input.backDocumentId === undefined || input.backDocumentId === null
      ? null
      : await ownPiece(db, file.id, id, input.backDocumentId)
  if (input.backDocumentId && !back) fields.backDocumentId = 'unknown_document'
  if (Object.keys(fields).length > 0) return invalid(fields)
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select({ status: t.investorFile.status, isCurrent: t.investorFile.isCurrent })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, file.id))
      .for('update')
    if (!locked || locked.isCurrent !== 'yes') return notFound()
    if (!takesPieces(locked.status)) return wrongStatus(locked.status)
    // Accepted, or in review while the file is 1vest's, the card is not rewritten in place.
    const [item] = await tx
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(
        and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, PERSON_PIECE_KIND)),
      )
      .orderBy(desc(t.requirement.createdAt))
      .limit(1)
      .for('update')
    if (!openFor(item ?? null, locked)) return wrongStatus(item?.status ?? 'unknown')
    // Given back to the team, only a person whose piece 1vest asked takes a reading.
    if (locked.status === 'info_requested' && !(await piecesAskedOn(tx, file.id)).has(id))
      return wrongStatus(locked.status)
    const [person] = await tx.select().from(t.person).where(eq(t.person.id, id))
    if (!person) return notFound()
    // The piece is checked again under the lock: withdrawn meanwhile, nothing is written.
    if (!(await ownPiece(tx, file.id, id, front)))
      return invalid({ documentId: 'unknown_document' })
    const [before] = await tx
      .select()
      .from(t.filePerson)
      .where(and(eq(t.filePerson.investorFileId, file.id), eq(t.filePerson.personId, id)))
    const known = before?.identity?.nationalities ?? person.nationalities
    // Written on this file only (`file_person`): the shared person row is never touched, so no
    // other entity's file that names the person reads what this one was given.
    // What the piece reads replaces those fields, a value 1vest retained on them included; a
    // name 1vest corrected, the country of birth, and its other values stay (#1095).
    const retained = { ...(before?.identity?.retained ?? {}) }
    for (const k of READ_FIELDS) delete retained[k]
    const values = {
      identity: {
        ...(before?.identity ?? {}),
        birthDate: birthDate as string,
        birthPlace: birthPlace as string,
        nationalities: [nationality, ...known.filter((n) => n !== nationality)],
        retained,
      },
      idDocument: {
        type,
        number: number as string,
        expiresOn,
        documentId: front as string,
        backDocumentId: back,
      },
      // The piece now proves the birth: what the team typed of it gives way.
      sources: {
        ...withoutKey(before?.sources ?? {}, 'birth'),
        identity: 'document' as const,
        idDocument: 'document' as const,
      },
      updatedAt: w.now,
    }
    if (before) {
      await tx.update(t.filePerson).set(values).where(eq(t.filePerson.id, before.id))
    } else {
      await tx.insert(t.filePerson).values({ investorFileId: file.id, personId: id, ...values })
    }
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: PERSON_IDENTITY_SAVED,
      // Which pieces, never the values read.
      before: before?.idDocument
        ? {
            personId: id,
            documentId: before.idDocument.documentId,
            backDocumentId: before.idDocument.backDocumentId ?? null,
          }
        : null,
      after: { personId: id, documentId: front, backDocumentId: back },
    })
    return ok({ personId: id })
  })
}

/**
 * `POST …/entity-file/people/{personId}/withdraw` `{ documentId }`: « Retirer » a file the team
 * gave for the person and has not yet written on the card ((suite) v29 point 11 c). Kept, marked
 * withdrawn. The item, received with it as the last person's piece, is asked again.
 */
export async function withdrawPersonPiece(
  db: Database,
  w: Writer,
  of: FileOf,
  personId: unknown,
  input: { documentId?: unknown },
): Promise<Outcome<{ documentId: string }>> {
  const reached = await personReach(db, w, of, personId)
  if (!reached.ok) return reached
  const { file, holderId } = reached.value
  const id = reached.value.personId
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, file.id))
      .for('update')
    if (!locked || !takesPieces(locked.status)) return wrongStatus(locked?.status ?? 'unknown')
    if (locked.status === 'info_requested' && !(await piecesAskedOn(tx, file.id)).has(id))
      return wrongStatus(locked.status)
    const documentId = await ownPiece(tx, file.id, id, input.documentId)
    const [written] = await tx
      .select({ idDocument: t.filePerson.idDocument })
      .from(t.filePerson)
      .where(and(eq(t.filePerson.investorFileId, file.id), eq(t.filePerson.personId, id)))
    const named = [written?.idDocument?.documentId, written?.idDocument?.backDocumentId]
    if (!documentId || named.includes(documentId))
      return invalid({ documentId: 'unknown_document' })
    const [item] = await tx
      .select()
      .from(t.requirement)
      .where(
        and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, PERSON_PIECE_KIND)),
      )
      .orderBy(desc(t.requirement.createdAt))
      .limit(1)
      .for('update')
    // Sent for review or decided, the piece is 1vest's to judge: it is not taken back.
    if (!item || !(OPEN_ITEM as readonly string[]).includes(item.status))
      return wrongStatus(item?.status ?? 'unknown')
    await tx.update(t.document).set({ deletedAt: w.now }).where(eq(t.document.id, documentId))
    const { persons } = await entityPersons(tx, holderId, w.now)
    const left = await personPieces(
      tx,
      file.id,
      persons.map((p) => p.personId),
    )
    // The person has no piece left: the item, if it was complete, is asked again; it names the
    // latest piece still given.
    const latest = [...left.values()].flat().sort((a, b) => b.at.getTime() - a.at.getTime())[0]
    await tx
      .update(t.requirement)
      .set({
        ...(!left.has(id) && item.status === 'received' ? { status: 'requested' as const } : {}),
        documentId: latest?.id ?? null,
        updatedAt: w.now,
      })
      .where(eq(t.requirement.id, item.id))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: PERSON_PIECE_WITHDRAWN,
      after: { personId: id, documentId },
    })
    return ok({ documentId })
  })
}

/** The line of a card's typed parts saved: which parts, never their values. */
export const PERSON_CARD_SAVED = 'entity_file.person_card_saved'

/** « Son lien avec … » ((suite) v31 point 12 b), as the list gives it. */
export const RELATIVE_LINKS = [
  'spouse',
  'child',
  'child_spouse',
  'parent',
  'sibling',
  'associate',
] as const

/** A relative's details at most: more is not a demonstration's case. */
const RELATIVES_MAX = 5
const BIRTH_KEYS = ['birthDate', 'birthPlace', 'birthCountry', 'nationalities'] as const
/** A person the team added: the name it typed stays its own to change, as its roles. */
const NAME_KEYS = ['civility', 'lastName', 'firstNames'] as const
const CIVILITIES = ['M.', 'Mme'] as const
/** The roles of a card the team added, its powers as the entity's own links (`entity-person-add`). */
const TEAM_ROLES = ['representative', 'signatory', 'owner'] as const
const POWER_TYPES = ['legal_representative', 'authorised_signatory'] as const

export type Fields = Record<string, string>

/** A day, or null when left empty; an error under the field otherwise. */
export function dayOrNull(v: unknown, k: string, fields: Fields) {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'string' && isDay(v)) return v
  fields[k] = 'invalid'
  return null
}

/** A text, or null when left empty; too long is an error. */
export function textOrNull(v: unknown, k: string, max: number, fields: Fields) {
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return null
  if (typeof v === 'string' && v.trim().length <= max) return v.trim()
  fields[k] = 'invalid'
  return null
}

/** A country of the closed list, or null when left empty. */
export function countryOrNull(v: unknown, k: string, fields: Fields) {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'string' && countryOf(v.toUpperCase())) return v.toUpperCase()
  fields[k] = 'invalid'
  return null
}

/** A function's details as typed, each part possibly still empty (« Indiquez la fonction. »). */
function functionOf(v: unknown, at: string, today: string, fields: Fields): PepFunction | null {
  if (v === null || v === undefined) return null
  if (typeof v !== 'object') {
    fields[at] = 'invalid'
    return null
  }
  const o = v as Record<string, unknown>
  const startsOn = dayOrNull(o.startsOn, `${at}.startsOn`, fields)
  const endsOn = dayOrNull(o.endsOn, `${at}.endsOn`, fields)
  if (startsOn && startsOn > today) fields[`${at}.startsOn`] = 'invalid'
  if (startsOn && endsOn && endsOn < startsOn) fields[`${at}.endsOn`] = 'invalid'
  return {
    function: textOrNull(o.function, `${at}.function`, 200, fields),
    country: countryOrNull(o.country, `${at}.country`, fields),
    startsOn,
    endsOn,
  }
}

/** « Fonction publique importante » as typed: both answers, and the details of each « Oui ». */
export function publicFunctionOf(v: unknown, today: string, fields: Fields) {
  if (v === null) return null
  if (typeof v !== 'object' || v === undefined) {
    fields.publicFunction = 'invalid'
    return null
  }
  const o = v as Record<string, unknown>
  if (typeof o.isPep !== 'boolean' || typeof o.closeToPep !== 'boolean') {
    fields.publicFunction = 'required'
    return null
  }
  const own = o.isPep ? functionOf(o.own ?? {}, 'publicFunction.own', today, fields) : null
  const list = o.closeToPep ? (Array.isArray(o.relatives) ? o.relatives : []) : []
  if (list.length > RELATIVES_MAX) fields['publicFunction.relatives'] = 'invalid'
  const relatives: PepRelative[] = list.slice(0, RELATIVES_MAX).map((r, i) => {
    const at = `publicFunction.relatives.${i}`
    const x = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
    const link = x.link === null || x.link === undefined || x.link === '' ? null : x.link
    if (link !== null && !(RELATIVE_LINKS as readonly unknown[]).includes(link))
      fields[`${at}.link`] = 'invalid'
    return {
      name: textOrNull(x.name, `${at}.name`, 200, fields),
      link: typeof link === 'string' ? link : null,
      ...(functionOf(x, at, today, fields) as PepFunction),
    }
  })
  return { isPep: o.isPep, closeToPep: o.closeToPep, own, relatives } as PersonPublicFunction
}

/** A residence typed whole (« Adresse », « Code postal », « Ville », « Pays de résidence »). */
export function addressOf(v: unknown, fields: Fields): Address | null {
  if (v === null) return null
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const line1 = text(o.line1, 200)
  const postalCode = text(o.postalCode, 20)
  const city = text(o.city, 100)
  const country = typeof o.country === 'string' ? o.country.toUpperCase() : ''
  if (!line1) fields['address.line1'] = 'required'
  if (!postalCode) fields['address.postalCode'] = 'required'
  if (!city) fields['address.city'] = 'required'
  if (!countryOf(country)) fields['address.country'] = 'required'
  return line1 && postalCode && city && countryOf(country)
    ? { line1, postalCode, city, country }
    : null
}

/**
 * `POST …/entity-file/people/{personId}/card`: what the team types on a card ((suite) v31 points
 * 10 and 12, « Modifier », « Compléter la fiche »): the birth where no piece and no register gave
 * it, the residence, the function where the register names no office, the role « Contact », and
 * « Fonction publique importante » with its details. A key left out stays as it was; null clears
 * it. The card may stay incomplete: what remains is counted on it, and the section waits. What a
 * piece or the register gave is read only (D1 decision): sent, it is refused. Written on this
 * file only (`file_person`), never on the shared person row.
 */
const CARD_KEYS = [
  ...BIRTH_KEYS,
  'address',
  'entityFunction',
  'contact',
  'publicFunction',
  ...NAME_KEYS,
  'roles',
] as const

export async function savePersonCard(
  db: Database,
  w: Writer,
  of: FileOf,
  personId: unknown,
  input: Record<string, unknown>,
): Promise<Outcome<{ personId: string }>> {
  const reached = await personReach(db, w, of, personId)
  if (!reached.ok) return reached
  const { file, holderId } = reached.value
  const id = reached.value.personId
  if (!input || typeof input !== 'object') return invalid({ body: 'required' })
  const has = (k: string) => Object.hasOwn(input, k)
  const fields: Fields = {}
  const today = w.now.toISOString().slice(0, 10)
  const identity: Record<string, unknown> = {}
  if (has('birthDate')) {
    const d = dayOrNull(input.birthDate, 'birthDate', fields)
    if (d && d >= today) fields.birthDate = 'invalid'
    identity.birthDate = d
  }
  if (has('birthPlace'))
    identity.birthPlace = textOrNull(input.birthPlace, 'birthPlace', 100, fields)
  if (has('birthCountry'))
    identity.birthCountry = countryOrNull(input.birthCountry, 'birthCountry', fields)
  if (has('nationalities')) {
    const list = input.nationalities
    const ok =
      Array.isArray(list) &&
      list.length <= 3 &&
      list.every((n) => typeof n === 'string' && countryOf(n.toUpperCase()))
    if (!ok) fields.nationalities = 'invalid'
    else identity.nationalities = [...new Set(list.map((n: string) => n.toUpperCase()))]
  }
  const address = has('address') ? addressOf(input.address, fields) : undefined
  const entityFunction = has('entityFunction')
    ? textOrNull(input.entityFunction, 'entityFunction', 120, fields)
    : undefined
  if (has('contact') && typeof input.contact !== 'boolean') fields.contact = 'invalid'
  const names: { civility?: string | null; lastName?: string; firstNames?: string } = {}
  if (has('civility')) {
    const c = input.civility
    if (c === null || (CIVILITIES as readonly unknown[]).includes(c)) names.civility = c as string
    else fields.civility = 'invalid'
  }
  for (const [k, max] of [
    ['lastName', 100],
    ['firstNames', 200],
  ] as const) {
    if (!has(k)) continue
    const v = text(input[k], max)
    if (v) names[k] = v
    else fields[k] = typeof input[k] === 'string' && input[k] !== '' ? 'invalid' : 'required'
  }
  let teamRoles: (typeof TEAM_ROLES)[number][] | undefined
  if (has('roles')) {
    const r = input.roles as Record<string, unknown> | null
    if (!r || typeof r !== 'object' || TEAM_ROLES.some((k) => typeof r[k] !== 'boolean'))
      fields.roles = 'invalid'
    else teamRoles = TEAM_ROLES.filter((k) => r[k] === true)
  }
  const publicFunction = has('publicFunction')
    ? publicFunctionOf(input.publicFunction, today, fields)
    : undefined
  if (!CARD_KEYS.some(has)) fields.body = 'required'
  if (Object.keys(fields).length > 0) return invalid(fields)
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select({ status: t.investorFile.status, isCurrent: t.investorFile.isCurrent })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, file.id))
      .for('update')
    if (!locked || locked.isCurrent !== 'yes') return notFound()
    const [item] = await tx
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(
        and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, PERSON_PIECE_KIND)),
      )
      .orderBy(desc(t.requirement.createdAt))
      .limit(1)
      // Held against compliance's decision on the item meanwhile (`decideRequirement`).
      .for('update')
    if (!editFor(item ?? null, locked)) return wrongStatus(item?.status ?? locked.status)
    // The roles as they stand under the lock: the office decides whether the function is typed.
    const { persons } = await entityPersons(tx, holderId, w.now)
    const roles = persons.find((p) => p.personId === id)
    const seen = (await personsOnFile(tx, file.id, [id])).get(id)
    if (!seen) return notFound()
    // What a piece or the register gave is not typed over: it is reported instead (10 c).
    const locks: Fields = {}
    if (identityLocked(seen)) for (const k of BIRTH_KEYS) if (has(k)) locks[k] = 'read_only'
    const residence = seen.sources.residence
    // A person the team added keeps its name and roles the team's (point 9); any other's are the
    // register's or the graph's: reported, never typed over.
    const added = !!roles?.added
    if (!added) {
      for (const k of [...NAME_KEYS, 'roles'] as const) if (has(k)) locks[k] = 'read_only'
    } else if (identityLocked(seen)) {
      for (const k of NAME_KEYS) if (has(k)) locks[k] = 'read_only'
    }
    if (address !== undefined && residence && residence !== 'team') locks.address = 'read_only'
    // The register's office is the team's to report; the adviser who prepares a firm's company
    // types the function the client holds (D2 v215 `PAR-22-societe-saisie` 5), « Saisi par vous ».
    if (entityFunction !== undefined && roles?.office && w.rights.audience !== 'partner')
      locks.entityFunction = 'read_only'
    if (Object.keys(locks).length > 0) return invalid(locks)
    const contactAfter = has('contact') ? (input.contact as boolean) : seen.contact
    // One role at least, or « Contact »: checked against the roles kept when only « Contact » is
    // sent, so a card the team added is never left with none.
    const rolesAfter =
      teamRoles ??
      (added && has('contact')
        ? ((
            await tx
              .select({ roles: t.filePerson.roles })
              .from(t.filePerson)
              .where(and(eq(t.filePerson.investorFileId, file.id), eq(t.filePerson.personId, id)))
          )[0]?.roles ?? [])
        : undefined)
    if (rolesAfter && rolesAfter.length === 0 && !contactAfter)
      return invalid({ roles: 'required' })
    // A power 1vest validated is not undone by unticking its role: reported instead (10 c).
    if (teamRoles && (await validatedDropped(tx, holderId, id, teamRoles)))
      return invalid({ roles: 'read_only' })
    // Only what this file typed can be cleared: the person's row would show again in its place.
    if (address === null) {
      const [row] = await tx
        .select({ address: t.person.address })
        .from(t.person)
        .where(eq(t.person.id, id))
      if (row?.address) return invalid({ address: 'required' })
    }
    const [before] = await tx
      .select()
      .from(t.filePerson)
      .where(and(eq(t.filePerson.investorFileId, file.id), eq(t.filePerson.personId, id)))
    const sources: PersonSources = { ...(before?.sources ?? {}) }
    if (Object.keys(identity).length > 0) sources.birth = 'team'
    if (address !== undefined) {
      if (address) sources.residence = 'team'
      else delete sources.residence
    }
    if (publicFunction !== undefined) {
      if (publicFunction) sources.publicFunction = 'team'
      else delete sources.publicFunction
    }
    const values = {
      ...(Object.keys(identity).length > 0
        ? { identity: { ...(before?.identity ?? {}), ...identity } }
        : {}),
      ...(address !== undefined ? { address } : {}),
      ...(entityFunction !== undefined ? { entityFunction } : {}),
      ...(has('contact') ? { contact: input.contact as boolean } : {}),
      ...(teamRoles ? { roles: [...teamRoles] } : {}),
      ...(publicFunction !== undefined ? { publicFunction } : {}),
      sources,
      updatedAt: w.now,
    }
    if (before) {
      await tx.update(t.filePerson).set(values).where(eq(t.filePerson.id, before.id))
    } else {
      await tx.insert(t.filePerson).values({ investorFileId: file.id, personId: id, ...values })
    }
    // The person the team added is its own: their row is this file's alone.
    if (Object.keys(names).length > 0)
      await tx
        .update(t.person)
        .set({ ...names, updatedAt: w.now })
        .where(eq(t.person.id, id))
    if (teamRoles) await syncPowers(tx, w, holderId, id, teamRoles)
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: PERSON_CARD_SAVED,
      // Which parts, never what was typed: a public function is compliance's to read.
      after: {
        personId: id,
        fields: [
          ...Object.keys(identity),
          ...(['address', 'entityFunction', 'contact', 'publicFunction'] as const).filter(has),
          ...NAME_KEYS.filter(has),
          ...(teamRoles ? ['roles'] : []),
        ],
      },
    })
    return ok({ personId: id })
  })
}

/**
 * The powers a person the team added holds, as the entity's own links (declared by the team, no
 * `proposedBy`): a representative's, else a signatory's, else none. A link of another kind, or
 * proposed by a reading or the staff, is left as it is.
 */
function wantedPower(roles: readonly string[]) {
  return roles.includes('representative')
    ? 'legal_representative'
    : roles.includes('signatory')
      ? 'authorised_signatory'
      : null
}

/** Whether these roles still say a power: a representative signs too (`entityPersons`). */
function covers(type: string, roles: readonly string[]) {
  return type === 'legal_representative'
    ? roles.includes('representative')
    : roles.includes('representative') || roles.includes('signatory')
}

/**
 * Whether these roles would take away a power of the person that 1vest validated, whoever
 * proposed it (the team, a reading, the staff). Adding a power to it takes nothing away.
 */
export async function validatedDropped(
  tx: Database | Tx,
  holderId: string,
  personId: string,
  roles: readonly string[],
) {
  const [entity] = await tx
    .select({ organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!entity?.organisationId) return false
  const held = await tx
    .select({ type: t.relationship.type })
    .from(t.relationship)
    .where(
      and(
        eq(t.relationship.fromPersonId, personId),
        eq(t.relationship.toOrganisationId, entity.organisationId),
        inArray(t.relationship.type, [...POWER_TYPES]),
        eq(t.relationship.status, 'validated'),
      ),
    )
  return held.some((h) => !covers(h.type, roles))
}

export type KeptReason =
  | 'powers_validated'
  | 'signature_rule'
  | 'holding_validated'
  | 'control_validated'

/**
 * Why `core` keeps a card the team added on the file (v43 2, v45 `PersonnesFichesGardees`), one
 * reason in D1's order: a signing power 1vest validated; the signature rule naming the person
 * while it can no longer be revised (its powers in review or decided: taken off, the rule would
 * stay « à revoir » with nobody able to revise it); a holding or control link 1vest validated
 * (the graph then names them, 13 a). `at`: the validation, the rule's lock.
 */
export type Kept = {
  reason: KeptReason
  at: Date
  /** The rule's powers in review (« depuis le … »), not decided. */
  inReview?: boolean
  /** A capital holding: its share (« 30 % du capital »). */
  capitalBp?: number | null
}

export async function keptOf(
  tx: Database | Tx,
  holderId: string,
  fileId: string | null,
  personId: string,
): Promise<Kept | null> {
  const [holder] = await tx
    .select({ organisationId: t.holder.organisationId, people: t.holder.signatureRulePeople })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!holder) return null
  const links = holder.organisationId
    ? await tx
        .select({
          type: t.relationship.type,
          percentBp: t.relationship.percentageBp,
          validatedAt: t.relationship.validatedAt,
          createdAt: t.relationship.createdAt,
        })
        .from(t.relationship)
        .where(
          and(
            eq(t.relationship.fromPersonId, personId),
            eq(t.relationship.toOrganisationId, holder.organisationId),
            eq(t.relationship.status, 'validated'),
          ),
        )
    : []
  const when = (l: (typeof links)[number]) => l.validatedAt ?? l.createdAt
  const latest = (ls: typeof links) =>
    [...ls].sort((a, b) => when(b).getTime() - when(a).getTime())[0]
  const isPower = (type: string) => (POWER_TYPES as readonly string[]).includes(type)
  const power = latest(links.filter((l) => isPower(l.type)))
  if (power) return { reason: 'powers_validated', at: when(power) }
  if (fileId && holder.people?.includes(personId)) {
    const powers = await itemOf(tx, fileId, 'signatory_powers')
    // Validated (« l'a validée le … »), or still examined, the powers or their waiver (« examine
    // … depuis le … »); waived, nothing was validated and no reason is drawn: not kept for it.
    if (powers && ['accepted', 'in_review', 'waiver_requested'].includes(powers.status)) {
      const inReview = powers.status !== 'accepted'
      return {
        reason: 'signature_rule',
        at: inReview ? powers.updatedAt : (powers.decidedAt ?? powers.updatedAt),
        inReview,
      }
    }
  }
  const holding = latest(links.filter((l) => !isPower(l.type) && l.type !== 'controls'))
  if (holding)
    return {
      reason: 'holding_validated',
      at: when(holding),
      capitalBp: holding.type === 'owns_capital' ? holding.percentBp : null,
    }
  const control = latest(links.filter((l) => l.type === 'controls'))
  if (control) return { reason: 'control_validated', at: when(control) }
  return null
}

export async function syncPowers(
  tx: Tx,
  w: Writer,
  holderId: string,
  personId: string,
  roles: readonly string[],
) {
  const [entity] = await tx
    .select({ organisationId: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!entity?.organisationId) return
  const want = wantedPower(roles)
  const held = await tx
    .select({
      id: t.relationship.id,
      type: t.relationship.type,
      status: t.relationship.status,
      by: t.relationship.proposedBy,
    })
    .from(t.relationship)
    .where(
      and(
        eq(t.relationship.fromPersonId, personId),
        eq(t.relationship.toOrganisationId, entity.organisationId),
        inArray(t.relationship.type, [...POWER_TYPES]),
      ),
    )
  // Only the team's own link still proposed goes: one 1vest decided stays as decided (a
  // validated one is refused before any write by `validatedDropped`; a refused one stays
  // refused), and one a reading or the staff proposed is theirs to settle.
  const stale = held
    .filter((h) => h.by === null && h.type !== want && h.status === 'proposed')
    .map((h) => h.id)
  if (stale.length > 0) await tx.delete(t.relationship).where(inArray(t.relationship.id, stale))
  // Already said by any link of that kind, whoever proposed it: not said twice.
  if (want && !held.some((h) => h.type === want))
    await tx.insert(t.relationship).values({
      fromPersonId: personId,
      toOrganisationId: entity.organisationId,
      type: want,
      status: 'proposed',
      createdAt: w.now,
    })
  // A firm's company's representative who is no longer one: the grant his role founded ends
  // (#1245, « withdrawn if the representative changes »).
  if (stale.length > 0) await revokeUnfounded(tx, w, holderId)
}
