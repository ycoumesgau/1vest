import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { CONTACT_REQUESTED, CONTACT_TASK } from '../assisted/lines'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { beginReview } from '../files/review-start'
import { atomically, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { notify, record, type Tx, type Writer } from '../write'

/**
 * The work queue's tasks taken and handed on (BO-10, lot 1, #138; owner, 29 November 2026). A
 * task belongs to a staff team (its role): any member of the team takes it, or gives it to
 * another member, with an optional reason. Nothing else of the task changes: it stays open, of
 * its kind, on its subject, and closes when its subject's owner acts. Someone outside the team
 * is told the task does not exist, as for any target the session does not read.
 */

type Task = typeof t.task.$inferSelect
type StaffRole = (typeof t.staffRoleName.enumValues)[number]

const memberOf = (rights: Rights, task: Task) =>
  rights.audience === 'backoffice' &&
  task.role !== null &&
  (rights.staffRoles as readonly string[]).includes(task.role)

async function lockTask(tx: Tx, id: string) {
  const [task] = await tx.select().from(t.task).where(eq(t.task.id, id)).for('update')
  return task
}

/** The holder a task is about, for its history line. */
async function holderOfTask(tx: Tx, task: Task): Promise<string | null> {
  if (task.subscriptionId) {
    const [s] = await tx
      .select({ holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.id, task.subscriptionId))
    return s?.holderId ?? null
  }
  if (task.adviserIntroductionId) {
    const [i] = await tx
      .select({ holderId: t.adviserIntroduction.holderId })
      .from(t.adviserIntroduction)
      .where(eq(t.adviserIntroduction.id, task.adviserIntroductionId))
    return i?.holderId ?? null
  }
  if (task.investorFileId) {
    const [f] = await tx
      .select({ holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, task.investorFileId))
    return f?.holderId ?? null
  }
  return null
}

/** The active staff users of a team. */
async function teamOf(db: Database | Tx, role: StaffRole) {
  return db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.staffRole)
    .innerJoin(t.appUser, eq(t.appUser.id, t.staffRole.userId))
    .where(
      and(eq(t.staffRole.role, role), isNull(t.staffRole.revokedAt), isNull(t.appUser.disabledAt)),
    )
    .orderBy(t.appUser.displayName)
}

/**
 * Who took the first decision of each second look among these tasks (BO-41): its file's first
 * approval. The task is never theirs to take (#897).
 */
export async function firstDeciders(
  tx: Tx | Database,
  tasks: readonly { id: string; kind: string; investorFileId: string | null }[],
): Promise<Map<string, string>> {
  const looks = tasks.filter((task) => task.kind === 'second_look' && task.investorFileId)
  const out = new Map<string, string>()
  if (looks.length === 0) return out
  const files = await tx
    .select({ id: t.investorFile.id, approvedBy: t.investorFile.approvedBy })
    .from(t.investorFile)
    .where(
      inArray(
        t.investorFile.id,
        looks.map((task) => task.investorFileId as string),
      ),
    )
  for (const task of looks) {
    const by = files.find((f) => f.id === task.investorFileId)?.approvedBy
    if (by) out.set(task.id, by)
  }
  return out
}

async function reassign(
  db: Database,
  w: Writer,
  id: string,
  to: string,
  action: 'task.taken' | 'task.assigned',
  reason: string | null,
): Promise<Outcome<Task>> {
  return atomically(db, async (tx) => {
    const task = await lockTask(tx, id)
    if (!task || !memberOf(w.rights, task)) return notFound()
    if (task.status !== 'open') return wrongStatus(task.status)
    // « Prendre » takes a task nobody holds; a colleague's is given on with « Réassigner », so
    // that its holder is never dispossessed unseen.
    if (action === 'task.taken' && task.assigneeUserId && task.assigneeUserId !== to) {
      return wrongStatus('assigned')
    }
    const team = await teamOf(tx, task.role as StaffRole)
    if (!team.some((m) => m.id === to)) return invalid({ userId: 'not_in_team' })
    // A second look is another person's than who decided first (BO-41, four eyes): it is neither
    // taken by them nor given to them (#897, D3 v205 `BO-41-regard-etats` 2).
    if ((await firstDeciders(tx, [task])).get(task.id) === to) {
      return invalid({ userId: 'decided_first' })
    }
    // Compliance taking a file's review starts it (BO-41 « Dossier en revue »): before, its pieces
    // cannot be decided. Its holder starts it too by opening it (« Ouvrir » takes it again): a
    // task given on with « Réassigner », or held before the review started.
    const starts =
      action === 'task.taken' &&
      task.kind === 'review_file' &&
      task.role === 'compliance' &&
      task.investorFileId
    // Only for someone who may decide the file, as `start_review` asks.
    if (
      starts &&
      (await authorize(tx, w.rights, 'file.decide', { kind: 'investor_file', id: starts })).allowed
    ) {
      await beginReview(tx, w, starts)
    }
    // Taken again by its holder, nothing else changes: no second line, no notice.
    if (action === 'task.taken' && task.assigneeUserId === to) return ok(task)
    const [after] = await tx
      .update(t.task)
      .set({ assigneeUserId: to })
      .where(eq(t.task.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'task',
      subjectId: id,
      holderId: await holderOfTask(tx, task),
      action,
      before: { assigneeUserId: task.assigneeUserId },
      after: { assigneeUserId: to },
      reason,
      staffOnly: true,
    })
    // The new holder of the task is told, never the one who gave it (notify skips the actor): in
    // the app and by e-mail unless they switched « Tâches » off, never by push (BO-10, D3 v238).
    await notify(tx, w, [to], {
      code: 'TASK',
      subjectType: 'task',
      subjectId: id,
      target: task.subscriptionId
        ? `/subscriptions/${task.subscriptionId}`
        : task.investorFileId
          ? `/files/${task.investorFileId}`
          : task.adviserIntroductionId
            ? `/mises-en-relation/${task.adviserIntroductionId}`
            : '/',
    })
    return ok(after as Task)
  })
}

/** « Prendre » / "Take": the session becomes the task's assignee. */
export function takeTask(db: Database, w: Writer, id: string) {
  return reassign(db, w, id, w.rights.userId, 'task.taken', null)
}

/** The longest reason, written as given in the history. */
export const REASON_MAX = 1000

/** « Réassigner » / "Reassign": to another member of the task's team, with a reason or not. */
export function assignTask(
  db: Database,
  w: Writer,
  id: string,
  input: { userId?: unknown; reason?: unknown },
): Promise<Outcome<Task>> {
  if (typeof input.userId !== 'string') return Promise.resolve(invalid({ userId: 'required' }))
  if (
    input.reason != null &&
    (typeof input.reason !== 'string' || input.reason.trim().length > REASON_MAX)
  ) {
    return Promise.resolve(invalid({ reason: 'invalid' }))
  }
  const reason =
    typeof input.reason === 'string' && input.reason.trim() ? input.reason.trim() : null
  return reassign(db, w, id, input.userId, 'task.assigned', reason)
}

/**
 * The members of a staff team, to give a task to: `?role=` one of the session's own roles. A
 * staff session reads the teams it belongs to; another is told none.
 */
export async function listStaff(
  db: Database,
  rights: Rights,
  role: string | null,
): Promise<Outcome<{ id: string; name: string }[]>> {
  if (rights.audience !== 'backoffice') return notFound()
  const mine = rights.staffRoles as readonly string[]
  if (role === null) return invalid({ role: 'required' })
  if (!(t.staffRoleName.enumValues as readonly string[]).includes(role)) {
    return invalid({ role: 'unknown' })
  }
  if (!mine.includes(role)) return ok([])
  return ok(await teamOf(db, role as StaffRole))
}

/** What each task of a page is about and who holds it, read once for the page (BO-10). */
export async function taskLabels(db: Database, tasks: Task[]) {
  const ids = (pick: (x: Task) => string | null) => [
    ...new Set(tasks.flatMap((x) => (pick(x) ? [pick(x) as string] : []))),
  ]
  const users = ids((x) => x.assigneeUserId)
  const subs = ids((x) => x.subscriptionId)
  const payments = ids((x) => x.paymentId)
  const files = ids((x) => x.investorFileId)
  const introductions = ids((x) => x.adviserIntroductionId)
  const checks = ids((x) => x.spotCheckId)
  const spot = new Map(
    (checks.length === 0 ? [] : await spotCheckSubjects(db, checks)).map((c) => [c.id, c]),
  )
  const names = new Map(
    users.length === 0
      ? []
      : (
          await db
            .select({ id: t.appUser.id, name: t.appUser.displayName })
            .from(t.appUser)
            .where(inArray(t.appUser.id, users))
        ).map((u) => [u.id, u.name]),
  )
  const paymentSub = new Map(
    payments.length === 0
      ? []
      : (
          await db
            .select({ id: t.payment.id, subscriptionId: t.payment.subscriptionId })
            .from(t.payment)
            .where(inArray(t.payment.id, payments))
        ).map((p) => [p.id, p.subscriptionId]),
  )
  const allSubs = [
    ...new Set([...subs, ...[...paymentSub.values()].filter((x): x is string => !!x)]),
  ]
  const references = new Map(
    allSubs.length === 0
      ? []
      : (
          await db
            .select({ id: t.subscription.id, reference: t.subscription.reference })
            .from(t.subscription)
            .where(inArray(t.subscription.id, allSubs))
        ).map((s) => [s.id, s.reference]),
  )
  const holders = new Map(
    files.length === 0
      ? []
      : (
          await db
            .select({
              id: t.investorFile.id,
              first: t.person.firstNames,
              last: t.person.lastName,
              legal: t.organisation.legalName,
            })
            .from(t.investorFile)
            .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
            .leftJoin(t.person, eq(t.person.id, t.holder.personId))
            .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
            .where(inArray(t.investorFile.id, files))
        ).map((f) => [f.id, f.legal ?? [f.first, f.last].filter(Boolean).join(' ')]),
  )
  // « Proposer un conseiller » (#253): the client of the request.
  const asked = new Map(
    introductions.length === 0
      ? []
      : (
          await db
            .select({
              id: t.adviserIntroduction.id,
              first: t.person.firstNames,
              last: t.person.lastName,
            })
            .from(t.adviserIntroduction)
            .innerJoin(t.holder, eq(t.holder.id, t.adviserIntroduction.holderId))
            .leftJoin(t.person, eq(t.person.id, t.holder.personId))
            .where(inArray(t.adviserIntroduction.id, introductions))
        ).map((r) => [r.id, [r.first, r.last].filter(Boolean).join(' ')]),
  )
  // BO-10 « Souscription à deux · Par téléphone »: a contact request's case and channel, from
  // the line she wrote, so that the queue reads neither her file nor her phone (BO-26 reads them).
  const contacts = tasks.filter((x) => x.kind === CONTACT_TASK).map((x) => x.id)
  const asks = new Map(
    contacts.length === 0
      ? []
      : (
          await db
            .select({ after: t.timelineEvent.after })
            .from(t.timelineEvent)
            .where(
              and(
                eq(t.timelineEvent.action, CONTACT_REQUESTED),
                inArray(sql<string>`${t.timelineEvent.after}->>'taskId'`, contacts),
              ),
            )
        ).flatMap((r) => {
          const after = (r.after ?? {}) as { taskId?: unknown; case?: unknown; channel?: unknown }
          return typeof after.taskId === 'string'
            ? [
                [
                  after.taskId,
                  {
                    case: typeof after.case === 'string' ? after.case : null,
                    channel: typeof after.channel === 'string' ? after.channel : null,
                  },
                ] as const,
              ]
            : []
        }),
  )
  return (task: Task) => ({
    ...(task.kind === CONTACT_TASK ? { contact: asks.get(task.id) ?? null } : {}),
    assignee: task.assigneeUserId
      ? { id: task.assigneeUserId, name: names.get(task.assigneeUserId) ?? null }
      : null,
    // The most precise subject: a payment, else an order, else a file.
    subject: task.paymentId
      ? {
          kind: 'payment' as const,
          id: task.paymentId,
          label: references.get(paymentSub.get(task.paymentId) ?? '') ?? null,
        }
      : task.subscriptionId
        ? {
            kind: 'subscription' as const,
            id: task.subscriptionId,
            label: references.get(task.subscriptionId) ?? null,
          }
        : task.investorFileId
          ? {
              kind: 'investor_file' as const,
              id: task.investorFileId,
              label: holders.get(task.investorFileId) ?? null,
            }
          : task.adviserIntroductionId
            ? {
                kind: 'adviser_introduction' as const,
                id: task.adviserIntroductionId,
                label: asked.get(task.adviserIntroductionId) ?? null,
              }
            : task.spotCheckId
              ? {
                  kind: 'spot_check' as const,
                  id: task.spotCheckId,
                  label: spot.get(task.spotCheckId)?.firmName ?? null,
                  spotCheck: spot.get(task.spotCheckId) ?? null,
                }
              : null,
  })
}

/**
 * The subject of « Clore un contrôle par sondage » (D3 v200 state 6): the firm, its attestation's
 * year, the date, and how many requests are late or answered (« 1 demande sur 3 en retard »,
 * « 3 réponses sur 3, à lire »).
 */
async function spotCheckSubjects(db: Database, ids: string[]) {
  const checks = await db
    .select({
      id: t.spotCheck.id,
      firmId: t.spotCheck.adviserFirmId,
      firmName: t.organisation.legalName,
      year: t.spotCheck.year,
      dueOn: t.spotCheck.dueOn,
    })
    .from(t.spotCheck)
    .innerJoin(t.organisation, eq(t.organisation.id, t.spotCheck.adviserFirmId))
    .where(inArray(t.spotCheck.id, ids))
  const requests = await db
    .select({ checkId: t.request.spotCheckId, status: t.request.status })
    .from(t.request)
    .where(inArray(t.request.spotCheckId, ids))
  return checks.map((c) => {
    const own = requests.filter((r) => r.checkId === c.id)
    return {
      ...c,
      total: own.length,
      answered: own.filter((r) => r.status === 'answered').length,
      waiting: own.filter((r) => r.status === 'open').length,
    }
  })
}
