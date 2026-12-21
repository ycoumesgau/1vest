import { and, asc, eq, gte, inArray, isNull, like, or } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { lineLink, OWNERSHIP_LINES, ownershipLines } from '../institutional/entity-ownership-view'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import { record, type Tx, type Writer } from '../write'
import { revokeUnfounded } from './early-signatory'
import { teamRoles } from './ownership'
import { isUuid } from './screening'
import { decidableFor } from './section-decidable'

/** « Obligatoire, 2 000 caractères au plus » (D3 v216 state 1's panel). */
export const POWER_REASON_MAX = 2000

/**
 * BO-42 « 4. Pouvoirs » (D3 v174 `BO-42-entite`; #889 point 3, granted on comment 7488560887).
 * Compliance reads the entity's signature rule and each officer's power, and accepts or refuses
 * each: `accept_power` validates the `legal_representative` or `authorised_signatory` link,
 * `refuse_power {reason}` rejects it, so BO-34 rule 2 (`signatoryOf`, `signatoryRefusal`) reads an
 * accepted power as a validated signing link and nothing else. Served to compliance only (the
 * guard of `screening.decide`, as blocks 1 and 2); decided while the file is in review, or a draft
 * whose « Personnes » is sent (`decidableFor`, #1228). Every
 * gesture is a staff-only line of the file's history.
 */

const POWER_TYPES = ['legal_representative', 'authorised_signatory'] as const

type FileLike = { id: string; holderId: string; status: string }

/** A power as compliance decides it: accepted once it validated it, refused once rejected. */
type Decision = 'to_decide' | 'accepted' | 'refused'
type PowerLink = {
  status: string
  validatedBy: string | null
  proposedBy: string | null
  sourceDocumentId: string | null
}

/**
 * A power's decision: refused when rejected, accepted when validated by compliance. A legal
 * representative compliance added in block 1 with no piece arrives to decide, as a power with no
 * document (D3 v216 state 10: « Ajouté au bloc 1 sans pièce, il arrive à décider »).
 */
const decisionOf = (l: PowerLink): Decision =>
  l.status === 'rejected' || l.status === 'to_correct'
    ? 'refused'
    : l.status === 'validated' &&
        l.validatedBy !== null &&
        !(l.proposedBy === 'staff' && l.sourceDocumentId === null)
      ? 'accepted'
      : 'to_decide'

/**
 * A representative compliance added in block 1 with its piece, accepted there and never decided
 * here (v216 state 10): corrected or removed in block 1, no gesture here.
 */
const fromBlock1 = (l: PowerLink, decidedHere: boolean) =>
  l.proposedBy === 'staff' && decisionOf(l) === 'accepted' && !decidedHere

/**
 * A representative compliance added that block 1 removed (`file.link_removed`): rejected with no
 * refusal here as its last decision. It is no power any more, never read as a refusal.
 */
const removedInBlock1 = (l: PowerLink, lastAction: string | undefined) =>
  l.proposedBy === 'staff' && l.status === 'rejected' && lastAction !== 'file.power_refused'

/**
 * A representative the entity's team declared (INV-63, D3 v228): decided here, on its own line
 * (« Déclaré par le client »). Refused, it goes back to the team `to_correct` with the reason it
 * reads, never `rejected`; « Annuler » brings it back `declared`.
 */
const declaredByTeam = (l: PowerLink) => l.proposedBy === 'client'

/** A line of `file.power_*`'s link. */
const linkOfLine = (l: { before: unknown; after: unknown }) => {
  const of = (v: unknown) =>
    v && typeof v === 'object' && typeof (v as { linkId?: unknown }).linkId === 'string'
      ? ((v as { linkId: string }).linkId as string)
      : null
  return of(l.after) ?? of(l.before)
}

/** Whether a power was decided on this file (a `file.power_*` line names it). */
async function decidedOn(db: Database | Tx, fileId: string, linkId: string) {
  return (await powerLines(db, fileId)).some((l) => linkOfLine(l) === linkId)
}

async function holderOf(db: Database | Tx, holderId: string) {
  const [row] = await db
    .select({
      type: t.holder.type,
      organisationId: t.holder.organisationId,
      rule: t.holder.signatureRule,
      limit: t.holder.signatureLimit,
      sourceId: t.holder.signatureRuleDocumentId,
      reference: t.holder.signatureRuleReference,
    })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  return row?.type === 'legal_entity' && row.organisationId
    ? { ...row, organisationId: row.organisationId }
    : null
}

/** The entity's current powers: an officer's link to it, not ended, refused ones kept. */
async function powerLinks(db: Database | Tx, organisationId: string, now: Date) {
  return db
    .select({
      id: t.relationship.id,
      personId: t.relationship.fromPersonId,
      type: t.relationship.type,
      status: t.relationship.status,
      sourceDocumentId: t.relationship.sourceDocumentId,
      validatedBy: t.relationship.validatedBy,
      validatedAt: t.relationship.validatedAt,
      startsOn: t.relationship.startsOn,
      proposedBy: t.relationship.proposedBy,
      sourcePage: t.relationship.sourcePage,
      declaredBy: t.relationship.declaredBy,
      declaredAt: t.relationship.declaredAt,
      refusedBy: t.relationship.refusedBy,
      refusedAt: t.relationship.refusedAt,
      refusedReason: t.relationship.refusedReason,
      civility: t.person.civility,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
    })
    .from(t.relationship)
    .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
    .where(
      and(
        eq(t.relationship.toOrganisationId, organisationId),
        inArray(t.relationship.type, [...POWER_TYPES]),
        // One the entity's team removed (INV-63) is no power any more.
        isNull(t.relationship.removedAt),
        or(
          isNull(t.relationship.endsOn),
          gte(t.relationship.endsOn, now.toISOString().slice(0, 10)),
        ),
      ),
    )
    .orderBy(asc(t.relationship.startsOn), asc(t.relationship.createdAt))
}

/** The file's gestures on powers, oldest first (`file.power_*`): who refused, when, why. */
async function powerLines(db: Database | Tx, fileId: string) {
  return db
    .select({
      action: t.timelineEvent.action,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
      reason: t.timelineEvent.reason,
      by: t.timelineEvent.actorUserId,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        like(t.timelineEvent.action, 'file.power_%'),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
}

/** « Statuts de la SAS, article 14. Voir le document » (v216): the document setting the rule. */
async function ruleSourceOf(
  db: Database | Tx,
  holderId: string,
  holder: { sourceId: string | null; reference: string | null },
) {
  if (!holder.sourceId) return null
  const [doc] = await db
    .select({ id: t.document.id, title: t.document.title })
    .from(t.document)
    .where(
      and(
        eq(t.document.id, holder.sourceId),
        eq(t.document.holderId, holderId),
        isNull(t.document.deletedAt),
      ),
    )
  return doc ? { documentId: doc.id, title: doc.title, reference: holder.reference } : null
}

/** Block 4 as D3 v174 draws it: the rule, and each officer's power with its document. */
export async function powersOf(db: Database | Tx, file: FileLike, now: Date) {
  const holder = await holderOf(db, file.holderId)
  if (!holder) return null
  const links = await powerLinks(db, holder.organisationId, now)
  // The team's lines on its declared representatives (INV-63): the function it typed, and the
  // version 1vest refused before the team corrected it (« Avant la correction », D3 v228 3).
  const teamLines = links.some(declaredByTeam) ? await ownershipLines(db, file.id) : []
  const said = (id: string, key: string) => {
    const v = teamLines
      .filter((l) => lineLink(l) === id && l.after)
      .map((l) => l.after?.[key])
      .filter((x) => typeof x === 'string')
      .at(-1)
    return (v as string | undefined) ?? null
  }
  const corrections = (id: string) =>
    teamLines.filter((l) => lineLink(l) === id && l.action === OWNERSHIP_LINES.corrected)
  const before = (r: Record<string, unknown> | null, key: string) =>
    r && typeof r[key] === 'string' ? (r[key] as string) : null
  // A document behind a power: the holder's own only, never another holder's piece.
  const docIds = [
    ...new Set(
      [
        ...links.map((l) => l.sourceDocumentId),
        ...teamLines.map((l) => before(l.before, 'sourceDocumentId')),
      ].filter((d) => d !== null),
    ),
  ]
  const docs =
    docIds.length === 0
      ? []
      : await db
          .select({ id: t.document.id, title: t.document.title, at: t.document.createdAt })
          .from(t.document)
          .where(and(inArray(t.document.id, docIds), eq(t.document.holderId, file.holderId)))
  const titles = new Map(docs.map((d) => [d.id, d]))
  // Each power's latest decision line, and the decision last cancelled (D3 v216 state 2).
  type Line = Awaited<ReturnType<typeof powerLines>>[number]
  const latest = new Map<string, Line>()
  const cancelled = new Map<string, { decided: Line; cancel: Line }>()
  for (const l of await powerLines(db, file.id)) {
    const id = linkOfLine(l)
    if (!id) continue
    if (l.action === 'file.power_decision_cancelled') {
      const decided = latest.get(id)
      if (decided) cancelled.set(id, { decided, cancel: l })
      latest.delete(id)
    } else latest.set(id, l)
  }
  // The pieces compliance accepted on this file: what « Accepter » may attach (v216 state 4).
  const pieces = await acceptedPieces(db, file)
  const userIds = [
    ...new Set(
      [
        ...links.map((l) => l.validatedBy),
        ...links.map((l) => l.declaredBy),
        ...links.map((l) => l.refusedBy),
        ...teamLines.map((l) => l.by),
        ...teamLines.map((l) => before(l.before, 'refusedBy')),
        ...[...latest.values()].map((r) => r.by),
        ...[...cancelled.values()].flatMap((c) => [c.decided.by, c.cancel.by]),
      ].filter((id): id is string => id !== null),
    ),
  ]
  const users =
    userIds.length === 0
      ? []
      : await db
          .select({ id: t.appUser.id, name: t.appUser.displayName })
          .from(t.appUser)
          .where(inArray(t.appUser.id, userIds))
  const names = new Map(users.map((u) => [u.id, u.name]))
  const who = (id: string | null) => (id ? { id, name: names.get(id) ?? null } : null)
  const decidable = await decidableFor(db, file, 'people')
  // A representative block 1 removed is no power any more; one refused here stays, refused.
  const standing = links.filter((l) => !removedInBlock1(l, latest.get(l.id)?.action))
  const roles = await teamRoles(
    db,
    file.holderId,
    links.flatMap((l) => (declaredByTeam(l) && l.declaredBy ? [l.declaredBy] : [])),
  )
  const declarer = (id: string | null) => {
    const named = who(id)
    return named ? { ...named, role: roles.get(named.id) ?? null } : null
  }
  const signatories = standing.map((l) => {
    const decision = decisionOf(l)
    const team = declaredByTeam(l)
    // A team's representative refused is back with the team: its refusal is on the row.
    const refusal =
      team && l.status === 'to_correct'
        ? { by: l.refusedBy, at: l.refusedAt as Date, reason: l.refusedReason }
        : decision === 'refused' && latest.get(l.id)?.action === 'file.power_refused'
          ? latest.get(l.id)
          : undefined
    const fixed = team ? corrections(l.id).at(-1) : undefined
    const undone = decision === 'to_decide' ? cancelled.get(l.id) : undefined
    return {
      linkId: l.id,
      personId: l.personId as string,
      name: [l.firstNames, l.lastName].filter(Boolean).join(' '),
      // « Représentant légal » or « Représentante légale »: the role agreed with the person.
      civility: l.civility,
      role: l.type as (typeof POWER_TYPES)[number],
      // The post a reading of the document named (« Président »): no reading keeps it yet, so
      // the role is the link's kind alone, never a post guessed (#1054, core's point 1). The
      // function the entity's team declared is its own words (D3 v228).
      roleTitle: team ? said(l.id, 'function') : null,
      // Under `delegation`, an authorised signatory is the delegate (« délégataire »).
      delegate: holder.rule === 'delegation' && l.type === 'authorised_signatory',
      document:
        l.sourceDocumentId && titles.has(l.sourceDocumentId)
          ? {
              documentId: l.sourceDocumentId,
              title: titles.get(l.sourceDocumentId)?.title as string,
              // « Procès-verbal de nomination du 02/09/2025 » (v216 state 1's panel).
              date: titles.get(l.sourceDocumentId)?.at.toISOString() as string,
              page: l.sourcePage,
            }
          : null,
      decision,
      decidedBy: decision === 'accepted' ? who(l.validatedBy) : refusal ? who(refusal.by) : null,
      decidedAt:
        decision === 'accepted'
          ? (l.validatedAt?.toISOString() ?? null)
          : (refusal?.at.toISOString() ?? null),
      reason: refusal?.reason ?? null,
      // « Refusé le 05/11/2026, annulé par vous le 05/11/2026 » (v216 state 2).
      cancelled: undone
        ? {
            decision: (undone.decided.action === 'file.power_refused'
              ? 'refused'
              : 'accepted') as Exclude<Decision, 'to_decide'>,
            decidedAt: undone.decided.at.toISOString(),
            by: who(undone.cancel.by),
            at: undone.cancel.at.toISOString(),
          }
        : null,
      // A legal representative compliance added in block 1 (v216 state 10): corrected there.
      addedInBlock1: fromBlock1(l, latest.has(l.id) || cancelled.has(l.id)),
      // Declared by the entity's team (D3 v228): who, with their role, when; back with it once
      // refused (« chez le client »); its correction and the version refused before it.
      declared:
        team && l.declaredAt
          ? {
              by: declarer(l.declaredBy),
              at: (corrections(l.id).at(0)?.before?.declaredAt?.toString() ??
                l.declaredAt.toISOString()) as string,
              withClient: l.status === 'to_correct',
              corrected:
                fixed && l.status !== 'to_correct'
                  ? {
                      by: who(fixed.by),
                      at: fixed.at.toISOString(),
                      before: {
                        document: (() => {
                          const id = before(fixed.before, 'sourceDocumentId')
                          const doc = id ? titles.get(id) : undefined
                          return doc
                            ? {
                                documentId: id as string,
                                title: doc.title,
                                date: doc.at.toISOString(),
                              }
                            : null
                        })(),
                        page:
                          typeof fixed.before?.sourcePage === 'number'
                            ? fixed.before.sourcePage
                            : null,
                        refusedAt: before(fixed.before, 'refusedAt'),
                        refusedBy: who(before(fixed.before, 'refusedBy')),
                        reason: before(fixed.before, 'refusedReason'),
                      },
                    }
                  : null,
            }
          : null,
    }
  })
  const toDecide = signatories.filter((s) => s.decision === 'to_decide').length
  // « 1 chez le client » (D3 v228 2): refused, waiting for the team's correction.
  const withClient = signatories.filter((s) => s.declared?.withClient).length
  const ruleMet = ruleMetBy(holder.rule, signatories)
  return {
    decidable,
    rule: holder.rule,
    // Minor units: the amount up to which a delegate signs alone (INV-64), for `delegation`.
    limit: holder.rule === 'delegation' ? holder.limit : null,
    // The rule's justification, the holder's own document only; none: « Non fourni » (state 5).
    ruleSource: await ruleSourceOf(db, file.holderId, holder),
    // Whether the accepted powers satisfy the rule (v216 state 8, core's point 3).
    ruleMet,
    signatories,
    pieces,
    withClient,
    // What block 4 holds before the decision: the powers to decide or with the client, else one
    // action while the rule is not met (no signatory, or a refusal leaving too few).
    open: !decidable ? 0 : toDecide + withClient > 0 ? toDecide + withClient : ruleMet ? 0 : 1,
  }
}

/**
 * Whether the accepted powers satisfy the entity's rule (#1054, core's point 3): one signatory
 * alone, at least one accepted; two jointly, at least two; a delegation, the delegate or a legal
 * representative accepted. A refused power never counts.
 */
export function ruleMetBy(
  rule: 'one_of_n' | 'two_of_n' | 'delegation',
  signatories: readonly { personId: string; role: string; decision: Decision }[],
) {
  // People, never links: one officer holding two powers is one signatory.
  const accepted = acceptedPeople(signatories)
  if (rule === 'two_of_n') return accepted >= 2
  return accepted >= 1
}

/** How many people hold an accepted power. */
export const acceptedPeople = (signatories: readonly { personId: string; decision: Decision }[]) =>
  new Set(signatories.filter((s) => s.decision === 'accepted').map((s) => s.personId)).size

/** The documents of the pieces compliance accepted on this file, the holder's own only. */
async function acceptedPieces(db: Database | Tx, file: FileLike) {
  const rows = await db
    .select({ id: t.document.id, title: t.document.title, at: t.document.createdAt })
    .from(t.requirement)
    .innerJoin(t.document, eq(t.document.id, t.requirement.documentId))
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        eq(t.requirement.status, 'accepted'),
        eq(t.document.holderId, file.holderId),
      ),
    )
    .orderBy(asc(t.document.createdAt))
  // One entry per document, however many pieces it accepts.
  const byId = new Map(rows.map((r) => [r.id, r] as const))
  return [...byId.values()].map((r) => ({
    documentId: r.id,
    title: r.title,
    date: r.at.toISOString(),
  }))
}

export type Powers = NonNullable<Awaited<ReturnType<typeof powersOf>>>

/** What block 4 still holds before the decision: the powers to decide, or the rule unmet. */
export const powersOpen = (p: Powers | null) => (p ? p.open : 0)

export async function getPowers(db: Database, rights: Rights, fileId: string, now: Date) {
  if (!isUuid(fileId)) return notFound()
  const allowed = await authorize(db, rights, 'screening.decide', {
    kind: 'investor_file',
    id: fileId,
  })
  if (!allowed.allowed) return allowed.status === 404 ? notFound() : forbidden()
  const [file] = await db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
  if (!file) return notFound()
  const powers = await powersOf(db, file, now)
  return powers ? ok(powers) : invalid({ holder: 'not_an_entity' })
}

/** One decision on a power: compliance, a file in review, a power of this entity; then the read. */
async function decidePower(
  db: Database,
  w: Writer,
  fileId: string,
  linkId: unknown,
  write: (
    tx: Tx,
    file: typeof t.investorFile.$inferSelect,
    link: Awaited<ReturnType<typeof powerLinks>>[number],
  ) => Promise<Outcome<null>>,
): Promise<Outcome<Powers>> {
  if (!isUuid(fileId)) return notFound()
  const allowed = await authorize(db, w.rights, 'file.decide', {
    kind: 'investor_file',
    id: fileId,
  })
  if (!allowed.allowed) return allowed.status === 404 ? notFound() : forbidden()
  const written = await atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    if (!(await decidableFor(tx, file, 'people'))) return wrongStatus(file.status)
    const holder = await holderOf(tx, file.holderId)
    if (!holder) return invalid({ holder: 'not_an_entity' })
    const link = isUuid(linkId)
      ? (await powerLinks(tx, holder.organisationId, w.now)).find((l) => l.id === linkId)
      : undefined
    if (!link) return invalid({ linkId: 'not_a_power' })
    const last = (await powerLines(tx, file.id)).filter((l) => linkOfLine(l) === link.id).at(-1)
    if (removedInBlock1(link, last?.action)) return invalid({ linkId: 'not_a_power' })
    const done = await write(tx, file, link)
    if (done.ok) await revokeUnfounded(tx, w, file.holderId)
    return done
  })
  if (!written.ok) return written
  const [file] = await db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
  const powers = file ? await powersOf(db, file, w.now) : null
  return powers ? ok(powers) : notFound()
}

const snapshot = (l: { id: string; personId: string | null; type: string; status: string }) => ({
  linkId: l.id,
  personId: l.personId,
  type: l.type,
  status: l.status,
})

/**
 * « Accepter » a power: the link validated by compliance, so the officer may sign (BO-34). A power
 * rests on a document: with none behind it, compliance attaches one of the pieces it accepted on
 * this file (`documentId`), in the same transaction; with no such piece it is refused (409
 * `no_document`, v216 state 4).
 */
export function acceptPower(
  db: Database,
  w: Writer,
  fileId: string,
  input: { linkId?: unknown; documentId?: unknown },
) {
  return decidePower(db, w, fileId, input.linkId, async (tx, file, link) => {
    if (decisionOf(link) === 'accepted') return invalid({ linkId: 'already_accepted' })
    // A refusal is undone first, back to decide (#1054 point 4), never turned over at once.
    if (decisionOf(link) === 'refused') return invalid({ linkId: 'already_refused' })
    let documentId = link.sourceDocumentId
    const own =
      documentId !== null &&
      (
        await tx
          .select({ id: t.document.id })
          .from(t.document)
          .where(and(eq(t.document.id, documentId), eq(t.document.holderId, file.holderId)))
      ).length > 0
    if (!own) {
      const pieces = await acceptedPieces(tx, file)
      if (input.documentId === undefined || input.documentId === null) {
        return gateClosed('no_document')
      }
      const piece = pieces.find((p) => p.documentId === input.documentId)
      if (!piece) return invalid({ documentId: 'not_an_accepted_piece' })
      documentId = piece.documentId
    } else if (input.documentId !== undefined && input.documentId !== null) {
      return invalid({ documentId: 'already_attached' })
    }
    await tx
      .update(t.relationship)
      .set({
        status: 'validated',
        validatedBy: w.rights.userId,
        validatedAt: w.now,
        sourceDocumentId: documentId,
      })
      .where(eq(t.relationship.id, link.id))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'file.power_accepted',
      before: { ...snapshot(link), documentId: link.sourceDocumentId },
      after: { ...snapshot(link), status: 'validated', documentId },
      reason: null,
      staffOnly: true,
    })
    return ok(null)
  })
}

/** « Refuser » a power, with a reason: the link rejected, so the officer may not sign. */
export function refusePower(
  db: Database,
  w: Writer,
  fileId: string,
  input: { linkId?: unknown; reason?: unknown },
) {
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (!reason) return Promise.resolve(invalid({ reason: 'required' }))
  if (reason.length > POWER_REASON_MAX) return Promise.resolve(invalid({ reason: 'too_long' }))
  return decidePower(db, w, fileId, input.linkId, async (tx, file, link) => {
    if (decisionOf(link) === 'refused') return invalid({ linkId: 'already_refused' })
    if (fromBlock1(link, await decidedOn(tx, file.id, link.id))) {
      return invalid({ linkId: 'added_in_block_1' })
    }
    // The team's declaration goes back to it « à corriger » with the reason it reads (D3 v228 2).
    const team = declaredByTeam(link)
    const status = team ? ('to_correct' as const) : ('rejected' as const)
    await tx
      .update(t.relationship)
      .set(
        team
          ? {
              status,
              validatedBy: null,
              validatedAt: null,
              refusedBy: w.rights.userId,
              refusedAt: w.now,
              refusedReason: reason,
            }
          : { status, validatedBy: null, validatedAt: null },
      )
      .where(eq(t.relationship.id, link.id))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'file.power_refused',
      before: snapshot(link),
      after: { ...snapshot(link), status },
      reason,
      staffOnly: true,
    })
    return ok(null)
  })
}

/**
 * « Annuler » a decision (v216 state 2, core's point 4): an accepted or refused power back to
 * decide, no reason asked, while the file is in review; the earlier decision stays in the
 * history. A legal representative compliance added in block 1 is corrected there, never here.
 */
export function cancelPowerDecision(
  db: Database,
  w: Writer,
  fileId: string,
  input: { linkId?: unknown },
) {
  return decidePower(db, w, fileId, input.linkId, async (tx, file, link) => {
    if (fromBlock1(link, await decidedOn(tx, file.id, link.id))) {
      return invalid({ linkId: 'added_in_block_1' })
    }
    if (decisionOf(link) === 'to_decide') return invalid({ linkId: 'not_decided' })
    // The team's declaration is back to decide as declared, its refusal undone (D3 v228).
    const status = declaredByTeam(link) ? ('declared' as const) : ('proposed' as const)
    await tx
      .update(t.relationship)
      .set(
        status === 'declared'
          ? {
              status,
              validatedBy: null,
              validatedAt: null,
              refusedBy: null,
              refusedAt: null,
              refusedReason: null,
            }
          : { status, validatedBy: null, validatedAt: null },
      )
      .where(eq(t.relationship.id, link.id))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'file.power_decision_cancelled',
      before: snapshot(link),
      after: { ...snapshot(link), status },
      reason: null,
      staffOnly: true,
    })
    return ok(null)
  })
}
