import { and, desc, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { PepFunction, PersonPublicFunction } from '../db/schema/parties'
import { loadGraph } from '../ownership/graph'
import { type Basis, candidatesOf } from '../ownership/rules'
import type { Tx } from '../write'
import { TEAM_OPEN } from './entity-update'

/**
 * Who an entity's people are (INV-64 « Personnes »; investor PRD 10, `person.roles`): its
 * officers as its identity block names them, the persons its legal representative and authorised
 * signatory links name, and its beneficial owners as the rules compute them from its graph, each
 * once with their roles. Kept apart from the page's read so that the write of a piece
 * (`documents/service.ts`) checks a person against the same set without importing the page.
 */

/** One part of a holding, the person's own link (« usufruit de 60 % de SC Montclar Patrimoine »). */
export type HoldingLink = {
  type: string
  percentBp: number | null
  /** The entity the link is into, by name; null when into the entity itself (« en direct »). */
  into: string | null
}

export type EntityPersonRoles = {
  personId: string
  /** The office its identity block gives the person (`president`, `chief_executive`). */
  office: string | null
  /** A legal representative: an officer of the register, or a link of that type. */
  representative: boolean
  /**
   * A signatory (the legal representatives and the authorised signatories), with whether 1vest
   * has yet to accept their powers (« pouvoirs en cours de contrôle »): no validated link.
   */
  signatory: { pending: boolean } | null
  /**
   * A beneficial owner: the share the rules give and its basis, and the person's own links.
   * `proposed`: the share rests on links still to validate in the graph (« Lien proposé, à
   * valider dans le graphe »).
   */
  owner: {
    shareBp: number | null
    basis: Basis
    links: HoldingLink[]
    proposed: boolean
  } | null
  /**
   * The team added the person to the file (« Ajouter une personne », (suite) v31 point 9): when,
   * and which member (« Fiche ajoutée par vous », point 13 a). Absent for a person the register,
   * the graph or the seed names.
   */
  added?: { at: Date; by: string | null } | null
  /**
   * « Bénéficiaire effectif » checked by the team on a person it added, before any link says it
   * in « Détention et contrôle » (« Son lien se déclare ensuite dans Détention et contrôle »).
   */
  declaredOwner?: boolean
  /**
   * « 1 lien à déclarer » ((suite) v34 2): declared a beneficial owner by the team, and no link of
   * hers in the graph yet, of any type but a power, proposed or validated. A link that gives her
   * no share above 25 % is still a link declared.
   */
  linkOwed?: boolean
}

const POWERS = ['legal_representative', 'authorised_signatory'] as const

const today = (now: Date) => now.toISOString().slice(0, 10)

/** The entity's organisation, its current file, and the file's current identity block. */
async function entityOf(db: Database | Tx, holderId: string) {
  const [row] = await db
    .select({ organisationId: t.holder.organisationId, type: t.holder.type })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!row?.organisationId || row.type !== 'legal_entity') return null
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  const [identity] = file
    ? await db
        .select({ data: t.fileBlock.data })
        .from(t.fileBlock)
        .where(
          and(
            eq(t.fileBlock.investorFileId, file.id),
            eq(t.fileBlock.kind, 'identity'),
            isNull(t.fileBlock.supersededAt),
          ),
        )
    : []
  return {
    organisationId: row.organisationId,
    fileId: file?.id ?? null,
    identity: (identity?.data ?? null) as Record<string, unknown> | null,
  }
}

/** The officers the identity block names, in its order. */
function officersOf(identity: Record<string, unknown> | null) {
  const officers = identity?.officers
  if (!Array.isArray(officers)) return []
  return officers.flatMap((o: { personId?: unknown; role?: unknown }) =>
    typeof o?.personId === 'string'
      ? [{ personId: o.personId, role: typeof o.role === 'string' ? o.role : null }]
      : [],
  )
}

/**
 * The entity's people, in the order the page lists them before it puts the cards to complete
 * first: its officers, then the persons its powers name, then its owners by share. Empty for a
 * holder that is not a legal entity.
 */
export async function entityPersons(
  db: Database | Tx,
  holderId: string,
  now: Date,
): Promise<{ organisationId: string | null; fileId: string | null; persons: EntityPersonRoles[] }> {
  const entity = await entityOf(db, holderId)
  if (!entity) return { organisationId: null, fileId: null, persons: [] }
  const subject = entity.organisationId
  const powers = await db
    .select({
      personId: t.relationship.fromPersonId,
      type: t.relationship.type,
      status: t.relationship.status,
    })
    .from(t.relationship)
    .where(
      and(
        eq(t.relationship.toOrganisationId, subject),
        inArray(t.relationship.type, [...POWERS]),
        ne(t.relationship.status, 'rejected'),
        isNull(t.relationship.removedAt),
        or(isNull(t.relationship.endsOn), gte(t.relationship.endsOn, today(now))),
      ),
    )
  const graph = await loadGraph(db, subject, now)
  // As the team reads its graph (INV-63): a link it declared counts as 1vest's; one refused
  // (`to_correct`) is out of the calculation until it is declared again.
  const standing = graph.links.filter((l) => l.status !== 'to_correct')
  const actual = candidatesOf(
    subject,
    standing.map((l) => (l.status === 'declared' ? { ...l, status: 'validated' as const } : l)),
  ).candidates
  // What the graph would give once its proposals are validated: an owner it names only so is
  // listed, marked « Lien proposé, à valider dans le graphe » (D1 v269 `Personnes`).
  const assumed = candidatesOf(
    subject,
    standing.map((l) => ({ ...l, status: 'validated' as const })),
  ).candidates.filter((c) => c.basis !== 'legal_representative')
  const byShare = assumed.length > 0
  const owners = [
    // The legal representatives stand in only while nobody would own more than 25 %.
    ...actual.filter((c) => !(byShare && c.basis === 'legal_representative')),
    ...assumed.filter((c) => !actual.some((a) => a.personId === c.personId)),
  ]
  const nameOf = new Map(graph.nodes.map((n) => [n.id, n.name]))
  const linkOf = new Map(graph.links.map((l) => [l.id, l]))
  const roles = new Map<string, EntityPersonRoles>()
  const get = (personId: string) => {
    let r = roles.get(personId)
    if (!r) {
      r = { personId, office: null, representative: false, signatory: null, owner: null }
      roles.set(personId, r)
    }
    return r
  }
  const validatedPowers = (personId: string) =>
    powers.some((p) => p.personId === personId && p.status === 'validated')
  for (const o of officersOf(entity.identity)) {
    const r = get(o.personId)
    r.office = r.office ?? o.role
    r.representative = true
  }
  for (const p of powers) {
    if (!p.personId) continue
    const r = get(p.personId)
    if (p.type === 'legal_representative') r.representative = true
    r.signatory = { pending: false }
  }
  for (const r of roles.values()) {
    if (r.representative || r.signatory) r.signatory = { pending: !validatedPowers(r.personId) }
  }
  for (const c of owners) {
    const own = new Map<string, HoldingLink>()
    for (const path of c.paths) {
      const first = linkOf.get(path[0] ?? '')
      if (!first || own.has(first.id) || first.type === 'legal_representative') continue
      own.set(first.id, {
        type: first.type,
        percentBp: first.percentBp,
        into:
          first.toOrganisationId === subject ? null : (nameOf.get(first.toOrganisationId) ?? null),
      })
    }
    get(c.personId).owner = {
      shareBp: c.shareBp,
      basis: c.basis,
      links: [...own.values()],
      proposed: !actual.some((a) => a.personId === c.personId),
    }
  }
  // The people the team added to this file, with the roles it gave them; one it took off the file
  // is no longer the entity's person here, whatever link was left.
  const team = entity.fileId
    ? await db
        .select({
          personId: t.filePerson.personId,
          addedAt: t.filePerson.addedAt,
          addedBy: t.filePerson.addedBy,
          removedAt: t.filePerson.removedAt,
          roles: t.filePerson.roles,
        })
        .from(t.filePerson)
        .where(and(eq(t.filePerson.investorFileId, entity.fileId), isNotNull(t.filePerson.addedAt)))
        .orderBy(t.filePerson.addedAt)
    : []
  for (const row of team) {
    if (row.removedAt || !row.addedAt) {
      roles.delete(row.personId)
      continue
    }
    const r = get(row.personId)
    r.added = { at: row.addedAt, by: row.addedBy }
    if (row.roles.includes('representative')) r.representative = true
    if (r.representative || row.roles.includes('signatory'))
      r.signatory = { pending: !validatedPowers(row.personId) }
    r.declaredOwner = row.roles.includes('owner')
    r.linkOwed =
      r.declaredOwner &&
      !graph.links.some(
        (l) => l.fromPersonId === row.personId && !(POWERS as readonly string[]).includes(l.type),
      )
  }
  return { organisationId: subject, fileId: entity.fileId, persons: [...roles.values()] }
}

/** Whether a person is one of the entity's people. */
export async function isEntityPerson(
  db: Database | Tx,
  holderId: string,
  personId: string,
  now: Date,
): Promise<boolean> {
  const { persons } = await entityPersons(db, holderId, now)
  return persons.some((p) => p.personId === personId)
}

/** The category a person's identity piece is filed under, as INV-41's (`files/identity-reading.ts`). */
export const PERSON_PIECE_CATEGORY = 'identity_document'
/** The item a person's piece answers: one for all the entity's people (`requirements.ts`). */
export const PERSON_PIECE_KIND = 'people_identity_documents'

export type PersonPiece = { id: string; name: string; at: Date }

/** INV-61's line of a section sent (`identity-pending.ts`). */
const SECTION_SENT = 'entity_file.section_sent'

/** The people's item as the refusal reads it. */
export type PeopleItem = {
  id: string
  status: string
  rejectionReason: string | null
  rejectionCode: string | null
  decidedAt: Date | null
}

/** The latest item « Pièces d'identité des personnes » of a file. */
export async function peopleItem(db: Database | Tx, fileId: string): Promise<PeopleItem | null> {
  const [item] = await db
    .select({
      id: t.requirement.id,
      status: t.requirement.status,
      rejectionReason: t.requirement.rejectionReason,
      rejectionCode: t.requirement.rejectionCode,
      decidedAt: t.requirement.decidedAt,
    })
    .from(t.requirement)
    .where(and(eq(t.requirement.investorFileId, fileId), eq(t.requirement.kind, PERSON_PIECE_KIND)))
    .orderBy(desc(t.requirement.createdAt))
    .limit(1)
  return item ?? null
}

/** 1vest's refusal of the people's pieces, which the team answers now ((suite) v32, #1092). */
export type PeopleRefusal = { at: Date; code: string | null; message: string | null }

/**
 * The refusal the team answers: the item refused, or received again since by a new piece (a piece
 * given on a refused item reopens it, `registerUpload`) and not sent again. Core decides the
 * item, not each piece: one new piece is enough to send the section again (D1, core's answer).
 */
export async function peopleRefusal(
  db: Database | Tx,
  holderId: string,
  item: PeopleItem | null,
): Promise<PeopleRefusal | null> {
  // A refusal has a code, a message, or both: an outside adviser's message stays in his request
  // (`decideRequirement`), the code alone then marks the item refused.
  if (!item?.decidedAt || !(item.rejectionCode ?? item.rejectionReason)) return null
  const refusal = { at: item.decidedAt, code: item.rejectionCode, message: item.rejectionReason }
  if (item.status === 'rejected') return refusal
  if (item.status !== 'received') return null
  // Sent since (then given back and replaced, #1089 state 3): that refusal is answered.
  const [sent] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, holderId),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' = 'people'`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return sent && sent.at > item.decidedAt ? null : refusal
}

/** The piece written on a card was given after the refusal: it replaces the refused one. */
export const replacedSince = (
  p: { idDocument: { documentId?: string } | null },
  given: PersonPiece[],
  at: Date,
) => {
  const written = given.find((f) => f.id === p.idDocument?.documentId)
  return !!written && written.at > at
}

/** Each person's identity pieces on the file, not withdrawn, the latest first. */
export async function personPieces(
  db: Database | Tx,
  fileId: string,
  personIds: string[],
): Promise<Map<string, PersonPiece[]>> {
  const found = new Map<string, PersonPiece[]>()
  if (personIds.length === 0) return found
  const rows = await db
    .select({
      id: t.document.id,
      personId: t.document.personId,
      title: t.document.title,
      fileName: t.document.fileName,
      at: t.document.createdAt,
    })
    .from(t.document)
    .where(
      and(
        eq(t.document.investorFileId, fileId),
        inArray(t.document.personId, personIds),
        eq(t.document.category, PERSON_PIECE_CATEGORY),
        isNull(t.document.deletedAt),
      ),
    )
  for (const r of rows.sort(
    (a, b) => b.at.getTime() - a.at.getTime() || b.id.localeCompare(a.id),
  )) {
    if (!r.personId) continue
    found.set(r.personId, [
      ...(found.get(r.personId) ?? []),
      { id: r.id, name: r.fileName ?? r.title, at: r.at },
    ])
  }
  return found
}

/** The entity's people who have given no identity piece yet, in the page's order. */
export async function personsWithoutPiece(db: Database | Tx, holderId: string, now: Date) {
  const { fileId, persons } = await entityPersons(db, holderId, now)
  if (!fileId) return persons.map((p) => p.personId)
  const pieces = await personPieces(
    db,
    fileId,
    persons.map((p) => p.personId),
  )
  return persons.filter((p) => !pieces.has(p.personId)).map((p) => p.personId)
}

/** A part of a card still owed: what « 1 pièce à fournir » and « 2 réponses à donner » count. */
export type PersonMissing =
  | 'id_document'
  | 'identity'
  | 'residence'
  | 'function'
  | 'public_function'

type Person = typeof t.person.$inferSelect
type FilePerson = typeof t.filePerson.$inferSelect

/**
 * A person as an entity's file sees them: the shared `person` row (name, address, what the
 * register or the team gave) under what this file alone says of them (`file_person`: the identity
 * read on their piece, the piece, the public function, the sources). Nothing one entity's file
 * holds shows on another's.
 */
export type PersonOnFile = Pick<
  Person,
  'id' | 'civility' | 'firstNames' | 'lastName' | 'address'
> & {
  birthDate: string | null
  birthPlace: string | null
  birthCountry: string | null
  nationalities: string[]
  idDocument: FilePerson['idDocument']
  publicFunction: FilePerson['publicFunction']
  entityFunction: string | null
  contact: boolean
  sources: FilePerson['sources']
}

/** The entity's people as its file sees them (`PersonOnFile`), by person. */
export async function personsOnFile(
  db: Database | Tx,
  fileId: string | null,
  personIds: string[],
): Promise<Map<string, PersonOnFile>> {
  const found = new Map<string, PersonOnFile>()
  if (personIds.length === 0) return found
  const rows = await db.select().from(t.person).where(inArray(t.person.id, personIds))
  const own = fileId
    ? await db
        .select()
        .from(t.filePerson)
        .where(
          and(eq(t.filePerson.investorFileId, fileId), inArray(t.filePerson.personId, personIds)),
        )
    : []
  for (const p of rows) {
    const f = own.find((o) => o.personId === p.id)
    // What this file typed or read wins, a value it cleared included; else the person's row.
    const mine = (f?.identity ?? {}) as Record<string, unknown>
    const of = <T>(k: string, row: T): T => (k in mine ? (mine[k] as T) : row)
    found.set(p.id, {
      id: p.id,
      civility: p.civility,
      // A name 1vest corrected on this file's card (#1095) wins over the person's row.
      firstNames: of('firstNames', p.firstNames),
      lastName: of('lastName', p.lastName),
      address: f?.address ?? p.address,
      birthDate: of('birthDate', p.birthDate) ?? null,
      birthPlace: of('birthPlace', p.birthPlace) ?? null,
      birthCountry: of('birthCountry', p.birthCountry) ?? null,
      nationalities: of('nationalities', p.nationalities) ?? [],
      idDocument: f?.idDocument ?? null,
      publicFunction: f?.publicFunction ?? null,
      entityFunction: f?.entityFunction ?? null,
      contact: f?.contact ?? false,
      sources: f?.sources ?? {},
    })
  }
  return found
}

/** Read on a piece or taken from the register: the birth is not typed over (D1, point 10). */
export function identityLocked(p: Pick<PersonOnFile, 'idDocument' | 'sources'>) {
  return !!p.idDocument || p.sources.identity === 'document' || p.sources.identity === 'register'
}

/** What is still owed on a card. A residence is owed by a beneficial owner only (PRD INV-64). */
export function missingOf(
  p: Pick<
    PersonOnFile,
    | 'birthDate'
    | 'birthPlace'
    | 'nationalities'
    | 'address'
    | 'entityFunction'
    | 'publicFunction'
    | 'idDocument'
  >,
  roles: Pick<
    EntityPersonRoles,
    'owner' | 'declaredOwner' | 'representative' | 'signatory' | 'office'
  >,
): PersonMissing[] {
  const missing: PersonMissing[] = []
  // The piece counts once its fields are written on the card (its reading accepted).
  if (!p.idDocument) missing.push('id_document')
  if (!p.birthDate || !p.birthPlace || p.nationalities.length === 0) missing.push('identity')
  if ((roles.owner || roles.declaredOwner) && !p.address) missing.push('residence')
  // « Fonction dans l'entité », owed by a representative or a signatory (PRD INV-64) where the
  // register names no office.
  if ((roles.representative || roles.signatory) && !roles.office && !p.entityFunction)
    missing.push('function')
  if (!publicFunctionAnswered(p.publicFunction)) missing.push('public_function')
  return missing
}

/** Every detail of a function « Oui » asks: its title, country and start (its end, or held). */
const functionGiven = (f: PepFunction | null | undefined) =>
  !!f && !!f.function && !!f.country && !!f.startsOn

/**
 * The answer « Fonction publique importante » given whole: both questions, and for each « Oui »
 * the details (« La fonction de cette personne », « Ce proche »), else « 1 réponse à donner ».
 */
export function publicFunctionAnswered(pf: PersonPublicFunction | null): boolean {
  if (!pf) return false
  if (pf.isPep && !functionGiven(pf.own)) return false
  if (pf.closeToPep) {
    const relatives = pf.relatives ?? []
    if (relatives.length === 0) return false
    if (!relatives.every((r) => !!r.name && !!r.link && functionGiven(r))) return false
  }
  return true
}

/**
 * The names of the beneficial owners the team added in « Personnes » with no link in the graph yet
 * ((suite) v34 2): « Détention et contrôle » owes their link, « Personnes » does not.
 */
export async function linksOwed(db: Database | Tx, holderId: string, now: Date): Promise<string[]> {
  const { persons } = await entityPersons(db, holderId, now)
  const ids = persons.filter((p) => p.linkOwed).map((p) => p.personId)
  if (ids.length === 0) return []
  const names = await db
    .select({ id: t.person.id, first: t.person.firstNames, last: t.person.lastName })
    .from(t.person)
    .where(inArray(t.person.id, ids))
  return ids.map((id) => {
    const n = names.find((x) => x.id === id)
    return n ? `${n.first} ${n.last}`.trim() : ''
  })
}

/**
 * Whether such a link holds the file's own submission (`submitFile`), while the file is the
 * team's. INV-61's sends weigh all of INV-63's graph (`ownershipPending`); the file's submit, the
 * act the back office records too, keeps to the link « Personnes » owes.
 */
export async function linksPending(
  db: Database | Tx,
  file: { holderId: string; status: string },
  now: Date,
): Promise<boolean> {
  if (!TEAM_OPEN.includes(file.status)) return false
  return (await linksOwed(db, file.holderId, now)).length > 0
}

/**
 * Whether the people section owes a card's part (INV-64, « Encore 1 fiche à compléter »): it
 * holds the section open and the file a draft, as INV-62's answers do (`identityPending`), only
 * while the team may still answer (`OPEN_TO_HOLDER`), on an LP entity's file.
 */
export async function peoplePending(
  db: Database | Tx,
  file: { holderId: string; status: string },
  now: Date,
): Promise<boolean> {
  if (!TEAM_OPEN.includes(file.status)) return false
  const [order] = await db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(
      and(eq(t.subscription.holderId, file.holderId), eq(t.subscription.channel, 'institutional')),
    )
    .limit(1)
  if (!order) return false
  // A rule that named a person taken off the file is to review before the section goes.
  if ((await ruleRemoved(db, file.holderId)).length > 0) return true
  const { fileId, persons } = await entityPersons(db, file.holderId, now)
  if (persons.length === 0) return false
  const seen = await personsOnFile(
    db,
    fileId,
    persons.map((p) => p.personId),
  )
  const owed = persons.some((roles) => {
    const p = seen.get(roles.personId)
    return !p || missingOf(p, roles).length > 0
  })
  if (owed || !fileId) return owed
  // A refusal answered only once a new piece is read and written on a card ((suite) v32 2 b):
  // a file given and still being read does not send the section again.
  const refusal = await peopleRefusal(db, file.holderId, await peopleItem(db, fileId))
  if (!refusal) return false
  const ids = persons.map((p) => p.personId)
  const pieces = await personPieces(db, fileId, ids)
  return !ids.some((id) => {
    const p = seen.get(id)
    return !!p && replacedSince(p, pieces.get(id) ?? [], refusal.at)
  })
}

/**
 * The people the signature rule names whom the team took off the entity's current file ((suite)
 * v31 point 13 c): the rule is never changed for them in silence. It reads without them and is
 * « à revoir » until the team saves it again, or puts the person back (v34 state 3).
 */
export async function ruleRemoved(
  db: Database | Tx,
  holderId: string,
): Promise<{ personId: string; firstNames: string; lastName: string }[]> {
  const [holder] = await db
    .select({ people: t.holder.signatureRulePeople })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  const named = holder?.people ?? []
  if (named.length === 0) return []
  return db
    .select({
      personId: t.filePerson.personId,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
    })
    .from(t.filePerson)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.filePerson.investorFileId))
    .innerJoin(t.person, eq(t.person.id, t.filePerson.personId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        inArray(t.filePerson.personId, named),
        isNotNull(t.filePerson.removedAt),
      ),
    )
    .orderBy(t.filePerson.removedAt)
}

/**
 * An American person among the entity's signatories or beneficial owners, by the nationalities
 * its file reads (D2 v215 `PAR-22-societe-cas` 13): its order is not taken online, as a United
 * States person's is not (`subscriptions/holder-case.ts`).
 */
export async function americanPeople(db: Database | Tx, holderId: string, now: Date) {
  const { fileId, persons } = await entityPersons(db, holderId, now)
  const ids = persons.filter((p) => p.signatory || p.owner).map((p) => p.personId)
  const seen = await personsOnFile(db, fileId, ids)
  return [...seen.values()].some((p) => p.nationalities.includes('US'))
}
