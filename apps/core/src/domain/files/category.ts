import { and, desc, eq, gt, inArray, isNull, lte, or } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { REQUEST_MAX } from '../institutional/entity-identity-rules'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { REASON_MAX } from '../work/tasks'
import { record, type Tx, type Writer } from '../write'
import { categoryTeamOf } from './category-team'

/**
 * BO-42 « 5. Catégorie d'investisseur » and the review's head (D3 v174 `BO-42-entite`, v186
 * `BO-42-statut-fia-etats`; #889, granted to #573). The class compliance retains is one of MiFID
 * II annex II's three (`holder.mifid_class`), and `holder.mifid_category`, which the rules read,
 * follows it. Where nothing is retained, the category stays what the file declared. The proposal
 * and its basis are computed, never stored. A status the entity declares
 * (`organisation.declared_regulated_status`, the AIF status only) is confirmed or set aside by
 * compliance alone: confirmed, it is copied into `regulated_status`, the only one the rules read
 * (v186 rule 4: « Tant qu'il n'est pas confirmé, l'entité n'a aucune dispense »); set aside, that
 * stays null and the entity is treated as any other legal person. The declaration is never
 * erased. An insurer's or a credit institution's status, as the seed writes it, is shown
 * read-only and counts as confirmed (#889, answer 7501103980).
 */

export type MifidClass = (typeof t.mifidClass.enumValues)[number]
export const MIFID_CLASSES = t.mifidClass.enumValues

/** The statuses of a regulated entity, professional per se (MiFID II annex II, I.1). */
const REGULATED = ['insurer', 'credit_institution', 'aif'] as const

/** The pieces that support a category, in BO-42's order (« Justificatifs »). */
const CATEGORY_PIECES = [
  'annual_accounts',
  'proof_of_authorisation',
  'proof_of_listing',
  'fund_rules',
  'fund_and_manager_authorisation',
] as const

/** The statuses in which compliance decides block 5, as `forDecision` allows them. */
const REVIEWED = ['in_review', 'info_requested'] as const

const CONFIRMED = 'file.regulated_status_confirmed'
const SET_ASIDE = 'file.regulated_status_set_aside'
export const RETAINED = 'file.category_retained'

/**
 * What a class retained does to the team's request to be treated as professional (D3 v223
 * `BO-42-categorie-refus-etats`, #1133): « Non professionnel » refuses it, with an optional reason;
 * a professional class accepts it. Null when the team asked nothing.
 */
export type RequestOutcome = 'refused' | 'accepted'

/** The longest reason of a refusal, as the team's request itself (INV-62's `REQUEST_MAX`). */
export const REFUSAL_MAX = REQUEST_MAX

const professional = (c: MifidClass) => c !== 'retail'

type FileLike = { id: string; holderId: string; status: string }

/** The latest decision on the declared status. */
export async function statusDecision(db: Database | Tx, holderId: string) {
  const [row] = await db
    .select({
      action: t.timelineEvent.action,
      reason: t.timelineEvent.reason,
      by: t.timelineEvent.actorUserId,
      at: t.timelineEvent.occurredAt,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, holderId),
        inArray(t.timelineEvent.action, [CONFIRMED, SET_ASIDE]),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (!row) return null
  return {
    decision: row.action === CONFIRMED ? ('confirmed' as const) : ('not_retained' as const),
    reason: row.reason,
    by: row.by,
    at: row.at.toISOString(),
    documentIds: (row.after as { documentIds?: string[] } | null)?.documentIds ?? [],
  }
}

/** The documents a decision rests on: the file's category pieces that hold one (v186 « Historique »). */
async function piecesOf(tx: Tx, fileId: string) {
  const rows = await tx
    .select({ documentId: t.requirement.documentId })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, fileId),
        inArray(t.requirement.kind, [...CATEGORY_PIECES]),
      ),
    )
  return rows.flatMap((r) => (r.documentId ? [r.documentId] : []))
}

type Entity = NonNullable<Awaited<ReturnType<typeof entityOf>>>

/**
 * Where the declared status stands: confirmed once `regulated_status` holds it, not retained
 * once the latest decision set it aside, to confirm otherwise.
 */
function standing(entity: Entity, decided: Awaited<ReturnType<typeof statusDecision>>) {
  const declared = entity.declaredRegulatedStatus
  if (!declared) return null
  if (entity.regulatedStatus === declared) return 'confirmed' as const
  return decided?.decision === 'not_retained' ? ('not_retained' as const) : ('to_confirm' as const)
}

async function entityOf(db: Database | Tx, holderId: string) {
  const [row] = await db
    .select({
      type: t.holder.type,
      clientGroupId: t.holder.clientGroupId,
      mifidCategory: t.holder.mifidCategory,
      mifidClass: t.holder.mifidClass,
      organisationId: t.holder.organisationId,
      regulatedStatus: t.organisation.regulatedStatus,
      declaredRegulatedStatus: t.organisation.declaredRegulatedStatus,
      companyKind: t.organisation.companyKind,
    })
    .from(t.holder)
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, holderId))
  return row ?? null
}

/**
 * Block 5 as BO-42 reads it, for compliance: the class the file asks for, the one the rules
 * propose and why, the pieces it rests on, the regulated status and its decision, and the class
 * retained. Null for a person's file (BO-42 is an entity's).
 */
export async function categoryOf(db: Database | Tx, file: FileLike) {
  const entity = await entityOf(db, file.holderId)
  if (entity?.type !== 'legal_entity') return null
  const decided = await statusDecision(db, file.holderId)
  const state = standing(entity, decided)
  // The status the rules read: confirmed, or an insurer's or a bank's as the seed gives it.
  const confirmed = REGULATED.some((r) => r === entity.regulatedStatus)
    ? entity.regulatedStatus
    : null
  // What the entity says it is: its declaration, else the status it holds read-only.
  const declared = entity.declaredRegulatedStatus ?? confirmed
  // The proposal reads a status confirmed, or declared and still to confirm (as v186 draws it,
  // pending compliance's decision); never one set aside.
  const regulated = confirmed !== null || state === 'to_confirm'
  const listed = entity.companyKind === 'listed'
  // The class asked: what the file declares (`mifid_category`), professional per se for a
  // regulated entity, professional on request otherwise.
  // Once a class is retained, `mifid_category` follows it: what the file asked is the category
  // before the first decision.
  const [first] = await db
    .select({ before: t.timelineEvent.before })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.holderId, file.holderId), eq(t.timelineEvent.action, RETAINED)))
    .orderBy(t.timelineEvent.seq)
    .limit(1)
  const asked =
    (first?.before as { mifidCategory?: string } | null)?.mifidCategory ?? entity.mifidCategory
  const requested: MifidClass =
    asked === 'professional'
      ? declared !== null && REGULATED.some((r) => r === declared)
        ? 'per_se_professional'
        : 'elective_professional'
      : 'retail'
  // The proposal: a regulated entity is professional per se (annex II, I.1); otherwise the
  // rules have no size bands to read here, and propose what was asked.
  const proposed: MifidClass = regulated
    ? 'per_se_professional'
    : // A status not retained leaves no ground for « par nature »: on request at most.
      requested === 'per_se_professional'
      ? 'elective_professional'
      : requested
  const pieces = await db
    .select({
      id: t.requirement.id,
      kind: t.requirement.kind,
      status: t.requirement.status,
      documentId: t.requirement.documentId,
    })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        inArray(t.requirement.kind, [...CATEGORY_PIECES]),
      ),
    )
  pieces.sort(
    (a, b) =>
      CATEGORY_PIECES.indexOf(a.kind as (typeof CATEGORY_PIECES)[number]) -
      CATEGORY_PIECES.indexOf(b.kind as (typeof CATEGORY_PIECES)[number]),
  )
  const [retainedRow] = entity.mifidClass
    ? await db
        .select({
          by: t.timelineEvent.actorUserId,
          at: t.timelineEvent.occurredAt,
          subjectId: t.timelineEvent.subjectId,
          after: t.timelineEvent.after,
          reason: t.timelineEvent.reason,
        })
        .from(t.timelineEvent)
        .where(
          and(eq(t.timelineEvent.holderId, file.holderId), eq(t.timelineEvent.action, RETAINED)),
        )
        .orderBy(desc(t.timelineEvent.seq))
        .limit(1)
    : []
  // What the team sent on INV-62, once sent (D3 v219 `BO-42-categorie-etats`).
  const team = await categoryTeamOf(db, file, {
    regulated,
    declared: declared !== null,
    company: entity.companyKind,
  })
  return {
    // Decided while the file is in review only: elsewhere block 5 counts nothing to do (#897).
    decidable: REVIEWED.some((r) => r === file.status),
    requested,
    proposed,
    proposedBasis: { regulated, listed },
    documents: pieces,
    regulatedStatus:
      declared === null
        ? null
        : state === null
          ? // Not decided in block 5: read-only, counted as confirmed.
            {
              value: declared,
              decision: 'confirmed' as const,
              fixed: true,
              reason: null,
              decidedBy: null,
              decidedAt: null,
              documentIds: [] as string[],
            }
          : {
              value: declared,
              decision: state,
              fixed: false,
              reason: state === 'to_confirm' ? null : (decided?.reason ?? null),
              decidedBy: state === 'to_confirm' ? null : (decided?.by ?? null),
              decidedAt: state === 'to_confirm' ? null : (decided?.at ?? null),
              documentIds: state === 'to_confirm' ? [] : (decided?.documentIds ?? []),
            },
    retained: entity.mifidClass
      ? {
          value: entity.mifidClass,
          by: retainedRow?.by ?? null,
          at: retainedRow?.at.toISOString() ?? null,
          // What the decision did to the team's request, and the refusal's reason (#1133): read
          // from this file's decision only, never from another file's of the same holder.
          request: retainedRow?.subjectId === file.id ? requestOf(retainedRow.after) : null,
          reason:
            retainedRow?.subjectId === file.id && requestOf(retainedRow.after) === 'refused'
              ? retainedRow.reason
              : null,
        }
      : null,
    team,
  }
}

export type Category = NonNullable<Awaited<ReturnType<typeof categoryOf>>>

/** Block 5's open items: a status to confirm, a class to retain. Never stored. */
export const categoryOpen = (c: Category | null) =>
  c === null || !c.decidable
    ? 0
    : (c.regulatedStatus?.decision === 'to_confirm' ? 1 : 0) + (c.retained ? 0 : 1)

/**
 * The head of BO-42 that the file alone does not give: the client group, and who prepares the
 * file for it, with the day their part began (« Dossier préparé par Paul Estève, préparateur,
 * depuis le 22/10/2026 »).
 */
export async function reviewHeadOf(db: Database, file: FileLike, now: Date) {
  const entity = await entityOf(db, file.holderId)
  if (entity?.type !== 'legal_entity') return null
  const [group] = entity.clientGroupId
    ? await db
        .select({ id: t.organisation.id, name: t.organisation.legalName })
        .from(t.organisation)
        .where(eq(t.organisation.id, entity.clientGroupId))
    : []
  const tx = db as unknown as Tx
  const preparers = await clientUsers(tx, await holderPlace(tx, file.holderId), ['preparer'], now)
  const rows = preparers.length
    ? await db
        .select({
          userId: t.accessGrant.userId,
          name: t.appUser.displayName,
          since: t.accessGrant.startsAt,
        })
        .from(t.accessGrant)
        .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
        .where(
          and(
            inArray(t.accessGrant.userId, preparers),
            eq(t.accessGrant.role, 'preparer'),
            // In force, as `clientUsers` reads it: an ended or revoked grant dates nothing.
            isNull(t.accessGrant.revokedAt),
            lte(t.accessGrant.startsAt, now),
            or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
            or(
              eq(t.accessGrant.holderId, file.holderId),
              entity.clientGroupId
                ? eq(t.accessGrant.clientGroupId, entity.clientGroupId)
                : undefined,
            ),
          ),
        )
    : []
  // One line per person, from their earliest grant in force.
  const byUser = new Map<string, { name: string; since: string }>()
  for (const r of rows.sort((a, b) => a.since.getTime() - b.since.getTime())) {
    if (!byUser.has(r.userId)) byUser.set(r.userId, { name: r.name, since: r.since.toISOString() })
  }
  return {
    clientGroup: group ?? null,
    preparedBy: [...byUser.values()].sort((a, b) => a.name.localeCompare(b.name)),
  }
}

async function forDecision(
  db: Database,
  w: Writer,
  fileId: string,
  write: (
    tx: Tx,
    file: typeof t.investorFile.$inferSelect,
    entity: Entity,
  ) => Promise<Outcome<Category>>,
): Promise<Outcome<Category>> {
  const decision = await authorize(db, w.rights, 'file.decide', {
    kind: 'investor_file',
    id: fileId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const written = await atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    if (!REVIEWED.some((r) => r === file.status)) return wrongStatus(file.status)
    const entity = await entityOf(tx, file.holderId)
    if (entity?.type !== 'legal_entity') return invalid({ holder: 'not_an_entity' })
    return write(tx, file, entity)
  })
  if (!written.ok) return written
  const [file] = await db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
  const category = file ? await categoryOf(db, file) : null
  return category ? ok(category) : notFound()
}

/** The request's outcome a `RETAINED` row records; null before #1133 or with no request. */
export const requestOf = (after: unknown): RequestOutcome | null => {
  const r = (after as { request?: unknown } | null)?.request
  return r === 'refused' || r === 'accepted' ? r : null
}

const reasonOf = (input: unknown) => (typeof input === 'string' ? input.trim() : '')

/**
 * « Enregistrer la catégorie »: the class retained, and the category the rules read with it. Where
 * the team asked to be treated as professional, as block 5 shows the request, the class answers
 * it: « Non professionnel » refuses it, with an optional reason typed in the same gesture (D3
 * v223); a professional class accepts it, and takes no reason.
 */
export function retainCategory(
  db: Database,
  w: Writer,
  fileId: string,
  input: { value?: unknown; reason?: unknown },
) {
  return forDecision(db, w, fileId, async (tx, file, entity) => {
    const value = MIFID_CLASSES.find((c) => c === input.value)
    if (!value) return invalid({ value: 'required' })
    if (input.reason !== undefined && input.reason !== null && typeof input.reason !== 'string')
      return invalid({ reason: 'invalid' })
    const reason = reasonOf(input.reason)
    if (reason.length > REFUSAL_MAX) return invalid({ reason: 'too_long' })
    // The request as block 5 reads it: sent, or the file out of the team's hands.
    const team = await categoryTeamOf(tx, file, {
      regulated: false,
      declared: false,
      company: null,
    })
    const request: RequestOutcome | null = team?.request
      ? professional(value)
        ? 'accepted'
        : 'refused'
      : null
    // A reason refuses a request: none to refuse, or a request accepted, takes none.
    if (reason && request !== 'refused') return invalid({ reason: 'not_a_refusal' })
    const category = professional(value) ? 'professional' : 'retail'
    await tx
      .update(t.holder)
      .set({ mifidClass: value, mifidCategory: category, updatedAt: w.now })
      .where(eq(t.holder.id, file.holderId))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: RETAINED,
      before: { mifidClass: entity.mifidClass, mifidCategory: entity.mifidCategory },
      after: { mifidClass: value, mifidCategory: category, ...(request ? { request } : {}) },
      reason: reason || null,
      staffOnly: true,
    })
    return ok(null as unknown as Category)
  })
}

/** « Fonds d'investissement alternatif (FIA), confirmé »: on the pieces, by compliance alone. */
export function confirmRegulatedStatus(
  db: Database,
  w: Writer,
  fileId: string,
  input: { reason?: unknown },
) {
  return forDecision(db, w, fileId, async (tx, file, entity) => {
    const reason = reasonOf(input.reason)
    if (reason.length > REASON_MAX) return invalid({ reason: 'too_long' })
    // Only a declared status is decided here; confirmed again after « Modifier » too.
    const value = entity.declaredRegulatedStatus
    if (!value || !entity.organisationId) return invalid({ regulatedStatus: 'none_declared' })
    if (entity.regulatedStatus === value) return invalid({ regulatedStatus: 'confirmed' })
    await tx
      .update(t.organisation)
      .set({ regulatedStatus: value, updatedAt: w.now })
      .where(eq(t.organisation.id, entity.organisationId))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: CONFIRMED,
      before: { regulatedStatus: entity.regulatedStatus },
      after: {
        regulatedStatus: value,
        declaredRegulatedStatus: value,
        documentIds: await piecesOf(tx, file.id),
      },
      reason: reason || null,
      staffOnly: true,
    })
    return ok(null as unknown as Category)
  })
}

/** « Non retenu », with a reason: the entity is then treated as any other legal person. */
export function setAsideRegulatedStatus(
  db: Database,
  w: Writer,
  fileId: string,
  input: { reason?: unknown },
) {
  return forDecision(db, w, fileId, async (tx, file, entity) => {
    const reason = reasonOf(input.reason)
    if (!reason) return invalid({ reason: 'required' })
    if (reason.length > REASON_MAX) return invalid({ reason: 'too_long' })
    const value = entity.declaredRegulatedStatus
    if (!value || !entity.organisationId) return invalid({ regulatedStatus: 'none_declared' })
    if (standing(entity, await statusDecision(tx, file.holderId)) === 'not_retained') {
      return invalid({ regulatedStatus: 'set_aside' })
    }
    await tx
      .update(t.organisation)
      .set({ regulatedStatus: null, updatedAt: w.now })
      .where(eq(t.organisation.id, entity.organisationId))
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: SET_ASIDE,
      before: { regulatedStatus: entity.regulatedStatus },
      after: {
        regulatedStatus: null,
        declaredRegulatedStatus: value,
        documentIds: await piecesOf(tx, file.id),
      },
      reason,
      staffOnly: true,
    })
    return ok(null as unknown as Category)
  })
}
