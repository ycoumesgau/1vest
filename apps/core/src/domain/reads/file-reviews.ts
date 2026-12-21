import { and, desc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm'
import { holderScope, type Rights, readsBlock, readsSensitive } from '../access/authorize'
import { STAFF_RIGHTS } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import { parisDay } from '../documents/received'
import { nextReminderAt, signatoryOf } from '../files/remind'
import { RESTRICTION_TASK } from '../files/reviews'
import { notFound, ok } from '../outcome'
import { holderNames, updateRead } from '.'

/**
 * BO-45 « Revues et mises à jour » (D3 v145 `BO-45-revues`; back-office PRD BO-45; foundations
 * 8.4): the investor files kept up to date, by next review date and by block status, the share
 * up to date, and each file's escalation (reminders, adviser told, restriction proposed or decided
 * by compliance, compliance review). Back-office audience, for the roles that read files.
 *
 * A file counts once it has been approved: its current version has a next review date (set at
 * its approval and kept through its updates), whatever its status since. A file is « à jour »
 * when it is approved and its next review is more than 90 days away: within 90 days its update
 * shows to its holder (INV-10) and to the adviser (PAR-26), as D3 counts 79 of 92 with the 13
 * others due or late.
 */

const DAY = 86_400_000
/** The lines of a file's escalation, read for each file of the page in one query. */
const ESCALATION_LINES = [
  'file.reminded',
  'file.adviser_told',
  'file.restriction_proposed',
  'file.restricted',
  'file.restriction_lifted',
  'file.compliance_review',
] as const

export type ReviewBucket = 'overdue' | 'within30Days' | 'within90Days' | 'later'

/**
 * The bucket of a file by the day it is due (D3 « Dossiers par date de prochaine revue », v172
 * `BO-45-etats`), the day its row shows: its next review, or the day a declared change must be
 * answered by. An update the holder sent, in review, is never late: it leaves « En retard » for
 * « Tous ». An update a block's end opened (an identity document, `ageBlocks`) leaves the file
 * under its review day: open, it is not up to date, whatever its bucket.
 */
export function reviewBucket(
  file: { status: string; dueOn: string | null },
  now: Date,
): ReviewBucket {
  const today = parisDay(now)
  const due = file.dueOn
  const waiting = ['approved', 'update_due', 'restricted'].includes(file.status)
  if (!due || due < today) return waiting ? 'overdue' : 'within30Days'
  if (due <= parisDay(new Date(now.getTime() + 30 * DAY))) return 'within30Days'
  if (due <= parisDay(new Date(now.getTime() + 90 * DAY))) return 'within90Days'
  return 'later'
}

export type EscalationFacts = {
  /** The reminders sent since the update opened, the schedule's, the advisers' and campaigns'. */
  reminders: { count: number; lastAt: string | null; dates: string[] }
  adviserToldAt: string | null
  /** The day the escalation reached compliance's review (90 days without an answer). */
  complianceReviewAt: string | null
  /** A restriction proposed to compliance and not decided yet (its task open). */
  restrictionProposedAt: string | null
  /** The restriction compliance decided, while it stands: when, by whom, why. */
  restriction: { at: string; byUserId: string | null; reason: string | null } | null
  /** A restriction lifted since the update opened, while the update is still due. */
  restrictionLifted: { at: string; byUserId: string | null; reason: string | null } | null
}

/**
 * The escalation of each file since its update opened (`since`, by file), from its timeline
 * lines and its open restriction task: one query each for the whole page.
 */
export async function escalationFacts(
  db: Database,
  files: { id: string; status: string; since: Date | null }[],
): Promise<Map<string, EscalationFacts>> {
  const facts = new Map<string, EscalationFacts>()
  const ids = files.map((f) => f.id)
  if (ids.length === 0) return facts
  const lines = await db
    .select({
      fileId: t.timelineEvent.subjectId,
      action: t.timelineEvent.action,
      at: t.timelineEvent.occurredAt,
      actor: t.timelineEvent.actorUserId,
      reason: t.timelineEvent.reason,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        inArray(t.timelineEvent.subjectId, ids),
        inArray(t.timelineEvent.action, [...ESCALATION_LINES]),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const tasks = await db
    .select({ fileId: t.task.investorFileId, at: t.task.createdAt })
    .from(t.task)
    .where(
      and(
        inArray(t.task.investorFileId, ids),
        eq(t.task.kind, RESTRICTION_TASK),
        eq(t.task.status, 'open'),
      ),
    )
  for (const f of files) {
    const since = f.since?.getTime() ?? Number.POSITIVE_INFINITY
    const mine = lines.filter((l) => l.fileId === f.id && l.at.getTime() >= since)
    const reminded = mine.filter((l) => l.action === 'file.reminded')
    const told = mine.find((l) => l.action === 'file.adviser_told')
    const restricted = mine.find((l) => l.action === 'file.restricted')
    const lastDecision = mine.find(
      (l) => l.action === 'file.restricted' || l.action === 'file.restriction_lifted',
    )
    const review = mine.find((l) => l.action === 'file.compliance_review')
    const proposed = tasks.find((x) => x.fileId === f.id)
    const decision = (l: (typeof mine)[number]) => ({
      at: l.at.toISOString(),
      byUserId: l.actor,
      reason: l.reason,
    })
    facts.set(f.id, {
      reminders: {
        count: reminded.length,
        lastAt: reminded[0]?.at.toISOString() ?? null,
        dates: reminded.map((l) => l.at.toISOString()).reverse(),
      },
      adviserToldAt: told?.at.toISOString() ?? null,
      complianceReviewAt: review?.at.toISOString() ?? null,
      restrictionProposedAt:
        proposed && f.status !== 'restricted' ? proposed.at.toISOString() : null,
      restriction: f.status === 'restricted' && restricted ? decision(restricted) : null,
      restrictionLifted:
        f.status === 'update_due' && lastDecision?.action === 'file.restriction_lifted'
          ? decision(lastDecision)
          : null,
    })
  }
  return facts
}

const BLOCK_STATUS = {
  up_to_date: 'upToDate',
  pending_validation: 'pendingValidation',
  due_soon: 'updateExpected',
  overdue: 'updateExpected',
} as const

export async function getFileReviews(db: Database, rights: Rights, now = new Date()) {
  // The roles that read files (compliance, middle office); a refusal for the others.
  if (!readsFiles(rights)) return notFound()
  return ok(await reviewsOf(db, rights, holderScope(rights, 'file.read'), now))
}

/**
 * BO-12 « Dossiers à jour » (PRD BO-12, every staff role): BO-45's counts over every file, read
 * without a holder, a firm or an update served. Its caller checks the right: a staff session.
 */
export async function reviewFigures(db: Database, now = new Date()) {
  const rows = await db
    .select({
      id: t.investorFile.id,
      status: t.investorFile.status,
      nextReviewAt: t.investorFile.nextReviewAt,
    })
    .from(t.investorFile)
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .where(reviewed(sql`true`))
  const files = []
  for (const file of rows) {
    const update = file.status === 'approved' ? null : await updateRead(db, file)
    files.push({
      status: file.status,
      bucket: reviewBucket({ status: file.status, dueOn: dueOn(file, update) }, now),
    })
  }
  return reviewCounts(files)
}

/** The current files with a review day that `scope` lets in, under the journeys' filter. */
const reviewed = (scope: SQL) =>
  and(
    eq(t.investorFile.isCurrent, 'yes'),
    sql`${t.investorFile.nextReviewAt} IS NOT NULL`,
    scope,
    // The display filter of the guided journeys (PRD 50, 6.2).
    visible([t.holder.visitorId]),
  )

/** A declared change is due by its answer day (INV-106), else the file by its review. */
const dueOn = (
  file: { nextReviewAt: string | null },
  update: { change?: unknown; answerBy?: string | null } | null,
) => (update?.change && update.answerBy ? update.answerBy : file.nextReviewAt)

/** « Dossiers à jour »: approved with its review more than 90 days away; then by review day. */
function reviewCounts(files: { status: string; bucket: ReviewBucket }[]) {
  const count = (bucket: ReviewBucket) => files.filter((f) => f.bucket === bucket).length
  return {
    upToDate: {
      count: files.filter((f) => f.status === 'approved' && f.bucket === 'later').length,
      total: files.length,
    },
    byReviewDate: {
      overdue: count('overdue'),
      within30Days: count('within30Days'),
      within90Days: count('within90Days'),
      later: count('later'),
    },
  }
}

/** BO-45's read over the holders `scope` lets in; the caller checks the right. */
async function reviewsOf(db: Database, rights: Rights, scope: SQL, now: Date) {
  const rows = await db
    .select({
      file: {
        id: t.investorFile.id,
        holderId: t.investorFile.holderId,
        status: t.investorFile.status,
        nextReviewAt: t.investorFile.nextReviewAt,
        vigilanceLevel: t.investorFile.vigilanceLevel,
        escalationState: t.investorFile.escalationState,
      },
      holderType: t.holder.type,
      civility: t.person.civility,
      channel: t.holder.channelOfOrigin,
      firmId: t.holder.adviserFirmId,
      firmName: t.organisation.legalName,
    })
    .from(t.investorFile)
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.adviserFirmId))
    .where(reviewed(scope))
  const names = await holderNames(
    db,
    rows.map((r) => r.file.holderId),
  )
  // The update each file not approved is in, or the one its holder sent (INV-106).
  const updates = new Map<string, Awaited<ReturnType<typeof updateRead>>>()
  for (const r of rows) {
    if (r.file.status !== 'approved') updates.set(r.file.id, await updateRead(db, r.file))
  }
  const facts = await escalationFacts(
    db,
    rows.map((r) => {
      const since = updates.get(r.file.id)?.since
      return { id: r.file.id, status: r.file.status, since: since ? new Date(since) : null }
    }),
  )
  const blocks =
    rows.length === 0
      ? []
      : await db
          .select({
            fileId: t.fileBlock.investorFileId,
            kind: t.fileBlock.kind,
            status: t.fileBlock.status,
          })
          .from(t.fileBlock)
          .where(
            and(
              inArray(
                t.fileBlock.investorFileId,
                rows.map((r) => r.file.id),
              ),
              isNull(t.fileBlock.supersededAt),
            ),
          )
  const byBlock = new Map<
    string,
    { upToDate: number; pendingValidation: number; updateExpected: number }
  >()
  // The politically-exposed-person block is compliance's alone (BO-31): left out for the others.
  const shownBlocks = blocks.filter((b) => readsBlock(rights, b.kind))
  for (const b of shownBlocks) {
    const counts = byBlock.get(b.kind) ?? { upToDate: 0, pendingValidation: 0, updateExpected: 0 }
    counts[BLOCK_STATUS[b.status]]++
    byBlock.set(b.kind, counts)
  }
  // « Positions » in « Décider une restriction »: what the holder holds, by fund and class, and
  // the day units were last issued to them in that class.
  const positions =
    rows.length === 0
      ? []
      : await db
          .select({
            holderId: t.position.holderId,
            fundId: t.fund.id,
            fundName: t.fund.name,
            fundShortName: t.fund.shortName,
            shareClass: t.shareClass.code,
            lastIssuedAt: sql<Date | null>`(SELECT max(s.status_changed_at) FROM app.subscription s
              WHERE s.holder_id = ${t.position.holderId}
                AND s.share_class_id = ${t.position.shareClassId}
                AND s.status = 'units_issued')`,
          })
          .from(t.position)
          .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
          .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
          .where(
            and(
              inArray(
                t.position.holderId,
                rows.map((r) => r.file.holderId),
              ),
              sql`${t.position.unitsScaled} > 0`,
            ),
          )
  // How each open update opened (its `file.update_due` line from approved): a campaign ahead of
  // the review day, or a block that ended (an identity document, foundations 8.4).
  const openedIds = rows.filter((r) => updates.get(r.file.id)).map((r) => r.file.id)
  const openings = new Map<string, Record<string, unknown>>()
  if (openedIds.length > 0) {
    const lines = await db
      .select({ fileId: t.timelineEvent.subjectId, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectType, 'investor_file'),
          inArray(t.timelineEvent.subjectId, openedIds),
          eq(t.timelineEvent.action, 'file.update_due'),
          sql`${t.timelineEvent.before}->>'status' = 'approved'`,
        ),
      )
      .orderBy(desc(t.timelineEvent.seq))
    for (const l of lines) if (!openings.has(l.fileId)) openings.set(l.fileId, l.after ?? {})
  }
  // Whom a campaign's request reaches, and from when (48 hours after the person's last reminder).
  const reminderFrom = new Map<string, string | null>()
  for (const r of rows) {
    const to = await signatoryOf(db, r.file.holderId, now)
    const next = to ? await nextReminderAt(db, r.file.id, to.personId, now) : null
    reminderFrom.set(r.file.id, next?.toISOString() ?? null)
  }
  const files = rows
    .map((r) => {
      const update = updates.get(r.file.id) ?? null
      const opening = openings.get(r.file.id) ?? {}
      const due = dueOn(r.file, update)
      const bucket = reviewBucket({ status: r.file.status, dueOn: due }, now)
      return {
        fileId: r.file.id,
        holderId: r.file.holderId,
        holderName: names.get(r.file.holderId) ?? null,
        holderType: r.holderType,
        civility: r.civility,
        channel: r.channel,
        firm: r.firmId ? { id: r.firmId, name: r.firmName } : null,
        status: r.file.status,
        nextReviewAt: r.file.nextReviewAt,
        // Compliance's alone (`SENSITIVE_FILE_FIELDS`): the middle office reads no level.
        vigilanceLevel: readsSensitive(rights) ? r.file.vigilanceLevel : null,
        escalationState: r.file.escalationState,
        dueOn: due,
        bucket,
        update,
        // Its update opened ahead of its review day by a campaign.
        openedEarly: !!update && opening.campaign === true,
        // The block whose end opened its update (an identity document), the day it ended; or
        // the piece the holder opened it to replace (`renew_identity`, `byHolder`), and its end;
        // or the block she opened it to change (`open_update`, `byHolder`, no end).
        endingBlock:
          update && typeof opening.block === 'string' && readsBlock(rights, opening.block)
            ? {
                kind: opening.block,
                validUntil: typeof opening.validUntil === 'string' ? opening.validUntil : null,
                byHolder: false,
              }
            : update && opening.piece === 'identity' && readsBlock(rights, 'identity')
              ? {
                  kind: 'identity',
                  validUntil: typeof opening.validUntil === 'string' ? opening.validUntil : null,
                  byHolder: true,
                }
              : // Or the block she opened it to change from INV-101 (`open_update`, #920 lot 5).
                update && typeof opening.edit === 'string' && readsBlock(rights, opening.edit)
                ? { kind: opening.edit, validUntil: null, byHolder: true }
                : null,
        nextReminderAt: reminderFrom.get(r.file.id) ?? null,
        ...(facts.get(r.file.id) as EscalationFacts),
        positions: positions
          .filter((p) => p.holderId === r.file.holderId)
          .map(({ holderId: _, lastIssuedAt, ...p }) => ({
            ...p,
            lastIssuedOn: lastIssuedAt ? parisDay(new Date(lastIssuedAt)) : null,
          })),
      }
    })
    .sort(
      (a, b) =>
        (a.dueOn ?? '').localeCompare(b.dueOn ?? '') ||
        (a.holderName ?? '').localeCompare(b.holderName ?? ''),
    )
  return {
    asOf: now.toISOString(),
    ...reviewCounts(files),
    byBlock: [...byBlock.entries()].map(([kind, counts]) => ({ kind, ...counts })),
    files,
  }
}

/** A back-office session whose roles read investor files. */
export const readsFiles = (rights: Rights) =>
  rights.audience === 'backoffice' &&
  rights.staffRoles.some((role) => STAFF_RIGHTS[role].includes('file.read'))
