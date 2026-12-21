import { and, desc, eq, isNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { firmAdvisers, ownHolder } from '../introductions/service'
import { atomically, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { notify, openTask, record, type Tx, type Writer } from '../write'
import { withoutAddresses } from './addresses'
import { CONTACT_REQUESTED, CONTACT_TASK } from './lines'

export { CONTACT_TASK }

/**
 * The assisted path (investor PRD section 5; D1 `BrancheAssistee`): the cases the model holds and
 * the demo does not run to the end. Each ends on « Cette situation est prévue » and a contact
 * request that creates a task for the middle office.
 */
export const ASSISTED_CASES = [
  /** INV-51 « Ce n'est pas votre situation ? »: two holders. */
  'joint',
  'minor',
  'protected_adult',
  'dismemberment',
  /** A company or a holding of a retail client. */
  'company',
  /** INV-51 « Autre mode de détention ? »: units held at a bank or a broker. */
  'administered',
  /** INV-41 and INV-44 (D1 `ResidenceFiscaleEtatsUnis`): a « Oui » on the United States. */
  'us_person',
  /** INV-45: an account outside the EU and the EEA. */
  'outside_eea',
  /** INV-47 « Non approprié », or « Non adapté » refused by the house rule. */
  'not_suitable',
  /** INV-21 « Transférer des parts »: a sale, a gift, an inheritance. */
  'transfer',
  /** Section 10.4, institutional: a trust, a chain of foreign entities, a US entity, a nominee, a fund. */
  'trust',
  'foreign_chain',
  'us_entity',
  'nominee',
  'investment_fund',
] as const
export type AssistedCase = (typeof ASSISTED_CASES)[number]

/** How she would like to be contacted: by e-mail, or by phone at the number of her file. */
export const CONTACT_CHANNELS = ['email', 'phone'] as const

const MESSAGE_MAX = 2000

/** Who was told of her request when she asked: her referent, her firm's advisers, or no one. */
export type Told =
  | { kind: 'referent'; referentId: string; firmId: string }
  | { kind: 'firm'; firmId: string }
  | { kind: 'none' }

/**
 * Her request while its task is open (D1 v211 ContactEtats « Votre demande est en cours »): when
 * she sent it and by which channel; null once the middle office closed it, or with none.
 */
export async function openContactRequest(
  db: Database | Tx,
  holderId: string,
): Promise<{ requestedAt: Date; channel: string } | null> {
  const [open] = await db
    .select({ id: t.task.id })
    .from(t.task)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.task.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.task.kind, CONTACT_TASK),
        eq(t.task.status, 'open'),
      ),
    )
    .limit(1)
  if (!open) return null
  const [line] = await db
    .select({ at: t.timelineEvent.occurredAt, after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'holder'),
        eq(t.timelineEvent.subjectId, holderId),
        eq(t.timelineEvent.action, CONTACT_REQUESTED),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  const channel = (line?.after as { channel?: unknown } | null)?.channel
  return line && typeof channel === 'string' ? { requestedAt: line.at, channel } : null
}

/**
 * « Demander à être contactée » `{ case, channel, message? }`, by the client on her own holder:
 * one task « Recontacter la cliente » for the middle office on her current file, a line of her
 * history (the case and the channel; her message for staff only), and her adviser told in the app
 * when she has one. One request open at a time: a second, while the task is open, is refused
 * (409 `contact_requested`).
 */
export async function requestContact(
  db: Database,
  w: Writer,
  holderId: string,
  input: { case?: unknown; channel?: unknown; message?: unknown },
): Promise<Outcome<{ taskId: string; requestedAt: Date }>> {
  if (w.rights.audience !== 'investor') return notFound()
  const fields: Record<string, string> = {}
  if (!(ASSISTED_CASES as readonly unknown[]).includes(input.case)) fields.case = 'required'
  if (!(CONTACT_CHANNELS as readonly unknown[]).includes(input.channel)) {
    fields.channel = 'required'
  }
  if (input.message !== undefined && input.message !== null && typeof input.message !== 'string') {
    fields.message = 'invalid'
  }
  const typed = typeof input.message === 'string' ? input.message.trim() : ''
  if (typed.length > MESSAGE_MAX) fields.message = 'too_long'
  if (Object.keys(fields).length > 0) return invalid(fields)
  const message = withoutAddresses(typed)
  const kase = input.case as AssistedCase
  const channel = input.channel as (typeof CONTACT_CHANNELS)[number]
  return atomically(db, async (tx) => {
    const own = await ownHolder(tx, w.rights)
    if (!own || own.id !== holderId) return notFound()
    const [holder] = await tx
      .select({
        adviserFirmId: t.holder.adviserFirmId,
        referentAdviserId: t.holder.referentAdviserId,
        personId: t.holder.personId,
      })
      .from(t.holder)
      .where(eq(t.holder.id, own.id))
      .for('update')
    const [file] = await tx
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, own.id), eq(t.investorFile.isCurrent, 'yes')))
    if (!holder || !file) return notFound()
    const [open] = await tx
      .select({ id: t.task.id })
      .from(t.task)
      .where(
        and(
          eq(t.task.kind, CONTACT_TASK),
          eq(t.task.investorFileId, file.id),
          eq(t.task.status, 'open'),
        ),
      )
    if (open) {
      const request = await openContactRequest(tx, own.id)
      return { ...wrongStatus('contact_requested'), ...(request ? { request } : {}) }
    }
    // By phone, at the number of her file (INV-42), or else of her account (the sign-up's
    // mobile, which INV-42 starts from): none at all, she is asked for it first.
    if (channel === 'phone') {
      const [contact] = await tx
        .select({ data: t.fileBlock.data })
        .from(t.fileBlock)
        .where(
          and(
            eq(t.fileBlock.investorFileId, file.id),
            eq(t.fileBlock.kind, 'contact'),
            isNull(t.fileBlock.supersededAt),
          ),
        )
      const filed = (contact?.data as Record<string, unknown> | null)?.phone
      const [account] = holder.personId
        ? await tx
            .select({ phone: t.person.phone })
            .from(t.person)
            .where(eq(t.person.id, holder.personId))
        : []
      const phone = [filed, account?.phone].find((p) => typeof p === 'string' && p.trim())
      if (!phone) return invalid({ channel: 'no_phone' })
    }
    const taskId = await openTask(tx, w, {
      kind: CONTACT_TASK,
      role: 'middle_office',
      investorFileId: file.id,
    })
    // « Elle est traitée avec votre conseiller ou avec notre équipe »: her adviser is told, in
    // the app only; the notice names neither the case nor her message. A referent who left
    // the firm since is not: the firm's advisers are, as for an introduction.
    const firmId = holder.adviserFirmId
    const firm = firmId ? (await firmAdvisers(tx, [firmId])).map((a) => a.id) : []
    const referent = holder.referentAdviserId
    const toReferent = Boolean(referent && firm.includes(referent))
    const advisers = toReferent && referent ? [referent] : firm
    // Who was told, for staff (BO-26 « Son conseiller »), as it stood when she asked.
    const told: Told =
      toReferent && referent && firmId
        ? { kind: 'referent', referentId: referent, firmId }
        : firm.length > 0 && firmId
          ? { kind: 'firm', firmId }
          : { kind: 'none' }
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: own.id,
      holderId: own.id,
      action: CONTACT_REQUESTED,
      after: { case: kase, channel, told, taskId },
      reason: message || null,
    })
    await notify(tx, w, advisers, {
      code: 'CONTACT_ASKED',
      subjectType: 'holder',
      subjectId: own.id,
      target: `/clients/${own.id}`,
    })
    return ok({ taskId, requestedAt: w.now })
  })
}

/**
 * « Cliente contactée » (BO-10's queue): a member of the middle office closes the task of a
 * contact request once it has contacted her, with a note or not (staff's, on the task's line).
 * She may then ask again. Another task, or someone outside the team, is not found.
 */
export async function contactDone(
  db: Database,
  w: Writer,
  taskId: string,
  input: { note?: unknown },
): Promise<Outcome<{ taskId: string; doneAt: Date }>> {
  if (input.note != null && (typeof input.note !== 'string' || input.note.length > MESSAGE_MAX)) {
    return invalid({ note: 'invalid' })
  }
  // Masked as her message: a note says how she was reached (demo guards).
  const note =
    typeof input.note === 'string' && input.note.trim() ? withoutAddresses(input.note.trim()) : null
  if (w.rights.audience !== 'backoffice' || !w.rights.staffRoles.includes('middle_office')) {
    return notFound()
  }
  return atomically(db, async (tx) => {
    const [task] = await tx.select().from(t.task).where(eq(t.task.id, taskId)).for('update')
    if (!task || task.kind !== CONTACT_TASK) return notFound()
    if (task.status !== 'open') return wrongStatus(task.status)
    const [file] = await tx
      .select({ holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, task.investorFileId as string))
    await tx
      .update(t.task)
      .set({ status: 'done', doneBy: w.rights.userId, doneAt: w.now })
      .where(eq(t.task.id, taskId))
    await record(tx, w, {
      subjectType: 'task',
      subjectId: taskId,
      holderId: file?.holderId ?? null,
      action: 'task.done',
      reason: note,
      staffOnly: true,
    })
    return ok({ taskId, doneAt: w.now })
  })
}
