import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { insideDemoMailbox } from '../outbox/mailbox'
import { heldByCreatedAccount } from '../outbox/outside'
import { notFound, ok } from '../outcome'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { CONTACT_REQUESTED, CONTACT_TASK } from './lines'
import type { Told } from './service'

const genderOf = (civility: string | null | undefined) =>
  civility === 'Mme' ? ('female' as const) : civility === 'M.' ? ('male' as const) : null

/**
 * BO-26 « Demande de contact » (D3 v108), open or closed: the middle office's task, the request
 * it holds (her case, the channel, her message, when, and the phone to call now, by the rule
 * `requestContact` applied), who was told when she asked, and who closed it with which note.
 * Read by the middle office alone, as it closes the task (`contactDone`); another task is not
 * found. The phone is read from her current file, traced as a staff read of it, and masked as
 * her contact block is for staff (demo guards).
 */
export async function contactTask(db: Database, rights: Rights, taskId: string, mailbox?: string) {
  if (rights.audience !== 'backoffice' || !rights.staffRoles.includes('middle_office')) {
    return notFound()
  }
  const [row] = await db
    .select({ task: t.task, holderId: t.investorFile.holderId })
    .from(t.task)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.task.investorFileId))
    .where(eq(t.task.id, taskId))
  if (!row || row.task.kind !== CONTACT_TASK) return notFound()
  const { task, holderId } = row
  const [line] = await db
    .select({
      id: t.timelineEvent.id,
      at: t.timelineEvent.occurredAt,
      after: t.timelineEvent.after,
      reason: t.timelineEvent.reason,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'holder'),
        eq(t.timelineEvent.subjectId, holderId),
        eq(t.timelineEvent.action, CONTACT_REQUESTED),
        sql`${t.timelineEvent.after}->>'taskId' = ${taskId}`,
      ),
    )
    .limit(1)
  const after = (line?.after ?? {}) as {
    case?: string
    channel?: string
    told?: Told
  }
  const [done] = await db
    .select({ note: t.timelineEvent.reason })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, taskId), eq(t.timelineEvent.action, 'task.done')))
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  const [doneBy] = task.doneBy
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, task.doneBy))
    : []
  return ok({
    id: task.id,
    kind: task.kind,
    status: task.status,
    holderId,
    createdAt: task.createdAt,
    doneAt: task.doneAt,
    doneBy: doneBy ?? null,
    note: done?.note ?? null,
    request: line
      ? {
          lineId: line.id,
          case: after.case ?? null,
          channel: after.channel ?? null,
          message: line.reason,
          requestedAt: line.at,
          phone:
            after.channel === 'phone' ? await phoneToCall(db, rights, holderId, mailbox) : null,
        }
      : null,
    told: await toldOf(db, after.told),
  })
}

/**
 * The phone she can be called on now, by the rule `requestContact` applied: her current file's
 * contact block, else her account's. Reading her file is a staff read of it, traced. Shown as
 * `shownBlock` shows her contact block to staff: in clear only for a persona of the demo (her
 * file's address inside the demo mailbox, no account created by sign-up), else its last two
 * digits.
 */
async function phoneToCall(db: Database, rights: Rights, holderId: string, mailbox?: string) {
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) return null
  const read = await authorize(db, rights, 'file.read', { kind: 'investor_file', id: file.id })
  if (!read.allowed) return null
  const [contact] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        eq(t.fileBlock.kind, 'contact'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  const [account] = await db
    .select({ phone: t.person.phone })
    .from(t.holder)
    .innerJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(eq(t.holder.id, holderId))
    .limit(1)
  const data = (contact?.data ?? {}) as Record<string, unknown>
  const phone = [data.phone, account?.phone].find(
    (p): p is string => typeof p === 'string' && p.trim() !== '',
  )
  if (!phone) return null
  const email = typeof data.email === 'string' ? data.email : ''
  const persona =
    Boolean(email && mailbox && insideDemoMailbox(email, mailbox)) &&
    !(await heldByCreatedAccount(db, holderId))
  return persona ? phone : `•••${phone.replace(/\s/g, '').slice(-2)}`
}

/** Who was told, with the names and the referent's gender of BO-26 « Son conseiller ». */
async function toldOf(db: Database, told?: Told) {
  if (!told) return null
  if (told.kind === 'none') return { kind: 'none' as const }
  const ids = told.kind === 'referent' ? [told.referentId] : []
  const people = ids.length
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName })
        .from(t.appUser)
        .where(inArray(t.appUser.id, ids))
    : []
  const [firm] = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.organisation)
    .where(eq(t.organisation.id, told.firmId))
  const referent =
    told.kind === 'referent'
      ? {
          id: told.referentId,
          name: people[0]?.name ?? null,
          gender: genderOf(ADVISER_CIVILITY.get(told.referentId)),
        }
      : undefined
  return {
    kind: told.kind,
    ...(referent ? { referent } : {}),
    firm: firm ? { id: firm.id, name: firm.name } : null,
  }
}
