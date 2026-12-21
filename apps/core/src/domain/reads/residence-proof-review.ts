import { and, desc, eq, gte, isNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'

/**
 * What compliance reads of the proof of a new tax residence the adviser joined (D3 v196
 * `BO-41-mise-a-jour-justificatif-etats`): the piece itself, the fields as the adviser checked
 * them with how each came, what was read, the country declared and whether they agree, and who
 * joined it. `joinResidenceProof` (D2 v184 `PAR-26-aide` 19 c) publishes the piece to her as her
 * document; what is the staff's alone is its timeline line, with the fields and their origins.
 */
export type ResidenceProofReview = {
  documentId: string
  title: string
  pages: number | null
  /** « Origine de la pièce »: `meeting`, `email`, `post`, `client_upload`. */
  source: string
  /** « Date de réception », `YYYY-MM-DD`. */
  receivedOn: string
  joinedAt: string
  fields: Record<string, string>
  /** `read`, `corrected` or `typed` for each field, as `core` computed it. */
  marks: Record<string, string>
  /** What the reading proposed, kept beside a corrected field. */
  read: Record<string, string | null>
  /** The country she declared, ISO 3166-1 alpha-2, and whether the proof says the same. */
  declared: string
  matches: boolean
  /** The gap was there when the adviser joined it: « Le conseiller l'a joint en le sachant ». */
  knowingly: boolean
  /** « Déposé par Julien Abadie, Hélianthe Patrimoine »: the adviser and the firm, theirs, that serves her. */
  by: { name: string; firm: string | null }
}

type Line = {
  documentId?: unknown
  source?: unknown
  receivedOn?: unknown
  fields?: unknown
  marks?: unknown
  read?: unknown
  declared?: unknown
  matches?: unknown
}

const strings = (v: unknown): Record<string, string> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(
        Object.entries(v as Record<string, unknown>).filter(
          (e): e is [string, string] => typeof e[1] === 'string',
        ),
      )
    : {}

const read = (v: unknown): Record<string, string | null> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(
        Object.entries(v as Record<string, unknown>).map(([k, x]) => [
          k,
          typeof x === 'string' ? x : null,
        ]),
      )
    : {}

/**
 * The proof joined in the update that opened at `since`, or none: the latest, since an adviser
 * may join one, see it withdrawn with the drawer, and join another. A piece deleted since (the
 * file reset, BO-94) is not shown. `declaredNow` is the country her update declares as it stands:
 * she may declare another inside the same update after the proof was joined, and the proof is
 * then read against that one, so the gap shows (D3 v196 state 3).
 */
export async function residenceProofReview(
  db: Database,
  fileId: string,
  since: Date,
  declaredNow: string | null,
): Promise<ResidenceProofReview | null> {
  const [line] = await db
    .select({ after: t.timelineEvent.after, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        eq(t.timelineEvent.action, 'file.residence_proof_joined'),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  if (!line || line.at < since) return null
  const after = (line.after ?? {}) as Line
  if (typeof after.documentId !== 'string') return null
  const [doc] = await db
    .select({
      id: t.document.id,
      title: t.document.title,
      pages: t.document.pageCount,
      name: t.appUser.displayName,
      firm: t.organisation.legalName,
    })
    .from(t.document)
    .leftJoin(t.appUser, eq(t.appUser.id, t.document.uploadedBy))
    .leftJoin(t.holder, eq(t.holder.id, t.document.holderId))
    // The adviser's firm that serves this holder: an adviser may belong to two firms, and only
    // the one the holder is a client of is theirs to name here (one row: a user is a member of a
    // firm once). A membership since revoked names none.
    .leftJoin(
      t.firmMembership,
      and(
        eq(t.firmMembership.userId, t.document.uploadedBy),
        eq(t.firmMembership.adviserFirmId, t.holder.adviserFirmId),
        isNull(t.firmMembership.revokedAt),
      ),
    )
    .leftJoin(t.organisation, eq(t.organisation.id, t.firmMembership.adviserFirmId))
    .where(and(eq(t.document.id, after.documentId), isNull(t.document.deletedAt)))
    .limit(1)
  if (!doc) return null
  const fields = strings(after.fields)
  const declared = declaredNow ?? (typeof after.declared === 'string' ? after.declared : '')
  return {
    documentId: doc.id,
    title: doc.title,
    pages: doc.pages ?? null,
    source: typeof after.source === 'string' ? after.source : '',
    receivedOn: typeof after.receivedOn === 'string' ? after.receivedOn : '',
    joinedAt: line.at.toISOString(),
    fields,
    marks: strings(after.marks),
    read: read(after.read),
    declared,
    matches: declared !== '' && fields.country === declared,
    knowingly: after.matches === false,
    by: { name: doc.name ?? '', firm: doc.firm ?? null },
  }
}

/**
 * The latest reminder of this update and the side it went from (BO-41 « Rappel envoyé par son
 * conseiller le … »): a firm's adviser, 1vest's staff, or the schedule.
 */
export async function remindedInUpdate(
  db: Database,
  fileId: string,
  since: Date,
): Promise<{ at: string; side: 'partner' | 'staff' | 'system' } | null> {
  const [line] = await db
    .select({
      at: t.timelineEvent.occurredAt,
      source: t.timelineEvent.source,
      service: t.timelineEvent.actorServiceKind,
      audience: t.appUser.audience,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        eq(t.timelineEvent.action, 'file.reminded'),
        gte(t.timelineEvent.occurredAt, since),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  if (!line) return null
  // The schedule writes as the house administrator, a `backoffice` user: its pass is told by
  // the line's source and service, before the actor's audience (a campaign a person launches
  // stays the staff's).
  const side =
    line.source === 'system' || line.service !== null
      ? 'system'
      : line.audience === 'partner'
        ? 'partner'
        : line.audience === 'backoffice'
          ? 'staff'
          : 'system'
  return { at: line.at.toISOString(), side }
}
