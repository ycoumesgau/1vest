import { and, eq, inArray, isNotNull, isNull, notInArray, or } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import {
  partnerCategoryOf,
  preferenceOf,
  STAFF_EMAIL_OFF,
  staffCategoryOf,
} from '../account/categories'
import { personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { lockRegister } from '../register/lock'

/**
 * The one write path (AGENTS.md rule 7): every domain change runs in `write`, which gives the
 * change its transaction, and the timeline row, the notifications, the tasks and the outbox rows
 * are written in that same transaction through the functions below.
 */
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]
export type WriteSource = (typeof t.writeSource.enumValues)[number]

/** Who writes, for whom, from what: the timeline's columns (foundations 7.4, rule 6). */
export type Writer = {
  rights: Rights
  source: WriteSource
  /** The holder the change was made for, when the actor is not one of its users. */
  onBehalfOfHolderId?: string | null
  now: Date
  /** The machine that made the change for its user (a Salesforce call, #390). */
  serviceKind?: (typeof t.serviceKind.enumValues)[number] | null
}

export const writer = (rights: Rights, values: Partial<Omit<Writer, 'rights'>> = {}): Writer => ({
  rights,
  source: values.source ?? 'in_app',
  onBehalfOfHolderId: values.onBehalfOfHolderId ?? null,
  now: values.now ?? new Date(),
  serviceKind: values.serviceKind ?? null,
})

export function write<T>(db: Database, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await lockRegister(tx)
    return fn(tx)
  })
}

export type Event = {
  subjectType: string
  subjectId: string
  holderId?: string | null
  action: string
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
  reason?: string | null
  /** Staff-only lines (an internal reason, a takeover's detail) are hidden from clients. */
  staffOnly?: boolean
}

export async function record(tx: Tx, w: Writer, e: Event): Promise<void> {
  await tx.insert(t.timelineEvent).values({
    subjectType: e.subjectType,
    subjectId: e.subjectId,
    holderId: e.holderId ?? null,
    actorUserId: w.rights.userId,
    actorServiceKind: w.serviceKind ?? null,
    onBehalfOfHolderId: w.onBehalfOfHolderId ?? null,
    source: w.source,
    action: e.action,
    before: e.before ?? null,
    after: e.after ?? null,
    reason: e.reason ?? null,
    visibleToClient: e.staffOnly ? 'no' : 'yes',
    occurredAt: w.now,
  })
}

/**
 * The notification codes of foundations 12.1 and the e-mail each one sends. The in-app line and
 * the e-mail say what happened and open the screen; never an amount, a fund or a document name.
 */
export const NOTICES = {
  N1: { category: 'subscription', email: 'E5', push: true },
  N2: { category: 'request', email: 'E5', push: true },
  N3: { category: 'request', email: 'E5', push: true },
  N4: { category: 'file', email: 'E6', push: true },
  N5: { category: 'subscription', email: 'E5', push: true },
  N6: { category: 'subscription', email: 'E6', push: true },
  N7: { category: 'subscription', email: 'E6', push: true },
  N8: { category: 'payment', email: 'E5', push: true },
  N9: { category: 'subscription', email: 'E6', push: true },
  N10: { category: 'document', email: 'E7', push: true },
  N11: { category: 'file', email: 'E8', push: true },
  N12: { category: 'reminder', email: 'E9', push: true },
  N13: { category: 'subscription', email: 'E6', push: true },
  N14: { category: 'subscription', email: 'E5', push: true },
  N15: { category: 'security', email: 'E1', push: true },
  N16: { category: 'subscription', email: null, push: false },
  /** A capital call, a distribution or an assembly announced, confirmed or cancelled (6.5). */
  N17: { category: 'calendar', email: 'E10', push: true },
  /** A direct debit was rejected and a transfer is asked (foundations 9). */
  N18: { category: 'payment', email: 'E5', push: true },
  // Foundations 12.1: a redemption centralised, executed, partly executed or not executed
  // (#561); a request the adviser prepares for her code is N1.
  N19: { category: 'redemption', email: 'E10', push: true },
  /** A change of owner that 12.1 gives no number: E5 to the new owner. */
  OWNER: { category: 'subscription', email: 'E5', push: true },
  /**
   * A task of the work queue given to a staff user: in the app and by E5, no push (D3 v238
   * « Tâches qui vous reviennent », #1244); each switch is the member's own.
   */
  TASK: { category: 'subscription', email: 'E5', push: false },
  /** A staff member's task past its due date (D3 v238 « Relances et retards »): E9. */
  TASK_LATE: { category: 'reminder', email: 'E9', push: false },
  /**
   * D3 v238 « Réponses des clients et des cabinets »: a client's contact details changed by her
   * or her firm, a piece asked for received. E6, off until the member switches it on.
   */
  STAFF_CONTACT_CHANGED: { category: 'file', email: 'E6', push: false },
  STAFF_PIECE_RECEIVED: { category: 'file', email: 'E6', push: false },
  /**
   * D3 v238 « Suivi des opérations », to the middle office: a payment received (its case in
   * `params.case`), a centralisation executed, a document published. E6, off until switched on.
   */
  STAFF_PAYMENT_RECEIVED: { category: 'payment', email: 'E6', push: false },
  STAFF_CENTRALISED: { category: 'subscription', email: 'E6', push: false },
  STAFF_DOCUMENT_PUBLISHED: { category: 'document', email: 'E6', push: false },
  /**
   * D2 v216 `PAR-26-kbis` 3: a register extract saved while the register did not answer differs
   * from it once compared, told to the adviser who entered it (E5, which names no company).
   */
  REGISTRY_GAP: { category: 'file', email: 'E5', push: false },
  /** "Your subscription has moved forward" (7.3): E6 to the investor. */
  PROGRESS: { category: 'subscription', email: 'E6', push: true },
  /**
   * « Être mis en relation » (#253): 1vest proposes a client to the firm's adviser (an e-mail
   * that names no client); the firm's adviser invites her (her e-mail is the request's own,
   * `introduction.invited`, which names the adviser and the firm: not E5 besides); she answered
   * (in the app only).
   */
  INTRO_PROPOSED: { category: 'request', email: 'E5', push: false },
  INTRO_INVITED: { category: 'request', email: null, push: true },
  INTRO_ANSWERED: { category: 'request', email: null, push: false },
  /** Her client asked to be contacted on the assisted path (investor PRD 5): in the app only. */
  CONTACT_ASKED: { category: 'request', email: null, push: false },
  /**
   * #1247, a firm's company's file (D1 (suite) v64 1 c, D2 v212 1 and 3): sent to its legal
   * representative to confirm and sign; a value he reports, to the adviser who prepared it; the
   * adviser's correction sent back. E5, which names neither the company nor a value.
   */
  COMPANY_FILE_TO_CONFIRM: { category: 'file', email: 'E5', push: true },
  COMPANY_FILE_REPORTED: { category: 'file', email: 'E5', push: false },
  COMPANY_FILE_CORRECTED: { category: 'file', email: 'E5', push: true },
  /** His report answered without a change (D1 (suite) v70 3 c): « … a répondu à votre signalement ». */
  COMPANY_FILE_ANSWERED: { category: 'file', email: 'E5', push: true },
  /**
   * INV-102 (D1 v219 « votre cabinet en est informé »): his client shows, or hides again, the
   * orders she made alone. In the app only; it names no order and no fund.
   */
  DIRECT_ORDERS_SHOWN: { category: 'request', email: null, push: false },
  DIRECT_ORDERS_HIDDEN: { category: 'request', email: null, push: false },
  /**
   * BO-84 (D3 v142): 1vest refused the firm's new billing account; its head reads the reason in
   * « Le cabinet », block « Facturation ». E5 names no account and no amount.
   */
  BILLING_ACCOUNT_REFUSED: { category: 'payment', email: 'E5', push: false },
  /**
   * BO-84 (D3 v144): 1vest refused the invoice the firm deposited (its head reads the reason on
   * the statement), or paid a statement (« Le cabinet en est averti »). Neither names an amount.
   */
  RETRO_INVOICE_REFUSED: { category: 'payment', email: 'E5', push: false },
  RETRO_STATEMENT_PAID: { category: 'payment', email: 'E5', push: false },
  /**
   * A remuneration statement is available (12.1, N20; BO-84 « Émettre », D3 v145
   * `BO-84-apercu`): to the firm's heads, in the app and by E11, which says a statement is
   * available, with no amount (rule 9), no push.
   */
  N20: { category: 'payment', email: 'E11', push: false },
  /**
   * « Contrôler par sondage » (BO-51, D2 v194): 1vest asks the firm for review reports. In the
   * app for its heads; the e-mail is the day's own (`spot_check`), one a Paris day.
   */
  SPOT_CHECK: { category: 'request', email: null, push: false },
  /**
   * INV-63 (D3 v224 state 4, v228): the entity's team declared again a link compliance refused;
   * its refuser decides it. In the app only, as a staff task.
   */
  LINK_CORRECTED: { category: 'file', email: null, push: false },
  /**
   * « Écrire à mon conseiller » (#1258, D2 v214 states 2 to 5): a client wrote to the adviser. In
   * the app, naming the client and the subject; by its own e-mail (`client.message`), which names
   * neither, at most one an hour while unread (`quiet`).
   */
  CLIENT_MESSAGE: { category: 'request', email: 'E5', push: false },
} as const satisfies Record<string, { category: string; email: string | null; push: boolean }>

export type NoticeCode = keyof typeof NOTICES

export type Notice = {
  code: NoticeCode
  subjectType: string
  subjectId: string
  /** The route of the screen it opens, with no confidential content. */
  target: string
  params?: Record<string, string>
  /** For a code 12.1 gives two e-mails (N14: E5 when assigned, E6 when it moves forward). */
  email?: 'E5' | 'E6'
  /**
   * An e-mail worded for its case, in place of the code's notice: the adviser's reminder of a
   * file (`file.reminder`, E9 for N12), with what it names (the client, the adviser).
   */
  template?: { name: 'file.reminder' | 'client.message'; params: Record<string, string> }
  /** No e-mail this time, the in-app line only (a client message's hourly gap, #1258). */
  quiet?: boolean
}

/** The investor portal's two file targets, which open its holder's file (#920). */
const FILE_TARGETS = ['/file', '/file/update']

/**
 * A file notice names its file's holder (`?holder=`), so that a session with several holders (an
 * LP signatory of two entities of a group) lands on the file the notice is about, not on its first
 * holder's (#920, INV-A3b). Its subject is the file, or a request or a requirement on the file.
 * Any other target, or a subject with no file, is kept as written.
 */
async function ofHolder(tx: Tx, notice: Notice): Promise<string> {
  if (!FILE_TARGETS.includes(notice.target)) return notice.target
  const fileId =
    notice.subjectType === 'investor_file'
      ? notice.subjectId
      : notice.subjectType === 'request'
        ? (
            await tx
              .select({ id: t.request.investorFileId })
              .from(t.request)
              .where(eq(t.request.id, notice.subjectId))
          )[0]?.id
        : notice.subjectType === 'requirement'
          ? (
              await tx
                .select({ id: t.requirement.investorFileId })
                .from(t.requirement)
                .where(eq(t.requirement.id, notice.subjectId))
            )[0]?.id
          : null
  if (!fileId) return notice.target
  const [file] = await tx
    .select({ holderId: t.investorFile.holderId })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
  return file ? `${notice.target}?holder=${file.holderId}` : notice.target
}

/**
 * One in-app notification per recipient, with its e-mail and its pushes in the outbox. The actor
 * is never notified of their own change. A recipient who switched the category off for a channel
 * gets nothing on it, except security.
 */
export async function notify(
  tx: Tx,
  w: Writer,
  recipientUserIds: readonly string[],
  notice: Notice,
): Promise<string[]> {
  const ids = [...new Set(recipientUserIds)].filter((id) => id !== w.rights.userId)
  if (ids.length === 0) return []
  const target = await ofHolder(tx, notice)
  const users = await tx
    .select({
      id: t.appUser.id,
      email: t.appUser.email,
      audience: t.appUser.audience,
      locale: t.appUser.locale,
    })
    .from(t.appUser)
    .where(and(inArray(t.appUser.id, ids), isNull(t.appUser.disabledAt)))
  const spec = NOTICES[notice.code]
  // The switches that govern the notice: INV-103's by the notice's category for an investor
  // (`preferenceOf`), PAR-80's by its code for an adviser (`partnerCategoryOf`), BO-10's by its
  // code for a staff member (`staffCategoryOf`, D3 v238).
  const investorKey = preferenceOf(spec.category) ?? spec.category
  const partnerKey = partnerCategoryOf(notice.code)
  const staffKey = staffCategoryOf(notice.code)
  const keys = [investorKey, ...(partnerKey ? [partnerKey] : []), ...(staffKey ? [staffKey] : [])]
  const switches = await tx
    .select({
      userId: t.notificationPreference.userId,
      category: t.notificationPreference.category,
      channel: t.notificationPreference.channel,
      enabled: t.notificationPreference.enabled,
    })
    .from(t.notificationPreference)
    .where(
      and(
        inArray(t.notificationPreference.userId, ids),
        inArray(t.notificationPreference.category, [...new Set(keys)]),
      ),
    )
  // An LP's users are signed by Investor Relations (brand guide 6.2): an investor with a grant on
  // a client group or on a holder that is an entity.
  const institutional = new Set(
    (
      await tx
        .selectDistinct({ userId: t.accessGrant.userId })
        .from(t.accessGrant)
        .leftJoin(t.holder, eq(t.holder.id, t.accessGrant.holderId))
        .where(
          and(
            inArray(t.accessGrant.userId, ids),
            isNull(t.accessGrant.revokedAt),
            or(eq(t.accessGrant.scope, 'client_group'), isNotNull(t.holder.organisationId)),
          ),
        )
    ).map((g) => g.userId),
  )
  const switchedOff = (user: { id: string; audience: string }, channel: string) => {
    if (spec.category === 'security') return false
    const key =
      user.audience === 'partner'
        ? partnerKey
        : user.audience === 'backoffice'
          ? staffKey
          : investorKey
    const set = switches.find(
      (o) => o.userId === user.id && o.category === key && o.channel === channel,
    )
    if (set) return !set.enabled
    // D3 v238: a staff member's answers and operations reach the mailbox only once switched on.
    return (
      user.audience === 'backoffice' &&
      channel === 'email' &&
      key !== null &&
      (STAFF_EMAIL_OFF as readonly string[]).includes(key)
    )
  }
  const created: string[] = []
  for (const user of users) {
    // An adviser or a staff member who switched « Dans l'espace » off gets no line in the space;
    // the e-mail, when its own switch is on, still goes (PAR-80, BO-10: one switch per channel).
    const inApp = !(
      (user.audience === 'partner' || user.audience === 'backoffice') &&
      switchedOff(user, 'in_app')
    )
    let notificationId: string | null = null
    if (inApp) {
      const [row] = await tx
        .insert(t.notification)
        .values({
          recipientUserId: user.id,
          code: notice.code,
          category: spec.category,
          subjectType: notice.subjectType,
          subjectId: notice.subjectId,
          target,
          params: notice.params ?? {},
          createdAt: w.now,
        })
        .returning({ id: t.notification.id })
      if (!row) continue
      created.push(row.id)
      notificationId = row.id
    }
    const params: Record<string, string> = {
      locale: user.locale,
      code: notice.code,
      target,
    }
    if (institutional.has(user.id)) params.mode = 'institutional'
    const email = notice.email ?? spec.email
    if (email && !notice.quiet && !switchedOff(user, 'email')) {
      await tx.insert(t.outboxMessage).values({
        channel: 'email',
        recipientUserId: user.id,
        recipientAddress: user.email,
        template: notice.template?.name ?? `notice.${email}`,
        persona: personaOf(user.email),
        sendingApp: user.audience,
        params: notice.template ? { ...notice.template.params, ...params } : params,
        notificationId,
        createdAt: w.now,
      })
    }
    if (spec.push && user.audience === 'investor' && !switchedOff(user, 'push')) {
      const devices = await tx
        .select({ id: t.device.id, pushToken: t.device.pushToken })
        .from(t.device)
        .where(and(eq(t.device.userId, user.id), isNull(t.device.revokedAt)))
      for (const d of devices) {
        if (!d.pushToken) continue
        await tx.insert(t.outboxMessage).values({
          channel: 'push',
          recipientUserId: user.id,
          recipientAddress: d.id,
          template: `push.${notice.code}`,
          persona: personaOf(user.email),
          sendingApp: 'mobile',
          // Its subject, for a text that depends on it (#561).
          params: { ...params, subjectType: notice.subjectType },
          notificationId,
          createdAt: w.now,
        })
      }
    }
  }
  return created
}

export type TaskInput = {
  kind: string
  role?: (typeof t.staffRoleName.enumValues)[number] | null
  adviserFirmId?: string | null
  subscriptionId?: string | null
  investorFileId?: string | null
  paymentId?: string | null
  /** « Proposer un conseiller » (#253): its request, and its due date from BO-94's delays. */
  adviserIntroductionId?: string | null
  /** « Clore un contrôle par sondage » (BO-51): the check it closes. */
  spotCheckId?: string | null
  /** « Joindre une pièce reçue par e-mail » (INV-56, #968): the request it answers. */
  requestId?: string | null
  /** Who it is given to from the start (« Clore un contrôle par sondage »: whoever sent it). */
  assigneeUserId?: string | null
  dueAt?: Date | null
}

/**
 * INV-56 « Je l'ai envoyé par e-mail » (#968): the middle office attaches the piece. It follows
 * its request, not its order's or its file's owner: a move or a decision leaves it open.
 */
export const ATTACH_EMAILED_TASK = 'attach_emailed_document'

/** A task in a back-office queue (7.3: "one task when the owner is a staff role"). */
export async function openTask(tx: Tx, w: Writer, task: TaskInput): Promise<string> {
  const [row] = await tx
    .insert(t.task)
    .values({ ...task, createdAt: w.now })
    .returning({ id: t.task.id })
  if (!row) throw new Error('task not created')
  return row.id
}

/** Closes the open tasks of a subject, when its owner acted. */
export async function closeTasks(
  tx: Tx,
  w: Writer,
  where: {
    subscriptionId?: string
    investorFileId?: string
    paymentId?: string
    /** The tasks of these requests (« Joindre une pièce reçue par e-mail »), once they ended. */
    requestIds?: readonly string[]
    kind?: string
    /** Kinds left open: a task that does not follow the order's owner. */
    keep?: readonly string[]
  },
): Promise<void> {
  const conditions = [eq(t.task.status, 'open')]
  if (where.kind) conditions.push(eq(t.task.kind, where.kind))
  if (where.keep?.length) conditions.push(notInArray(t.task.kind, [...where.keep]))
  if (where.subscriptionId) conditions.push(eq(t.task.subscriptionId, where.subscriptionId))
  if (where.investorFileId) conditions.push(eq(t.task.investorFileId, where.investorFileId))
  if (where.paymentId) conditions.push(eq(t.task.paymentId, where.paymentId))
  if (where.requestIds) {
    if (where.requestIds.length === 0) return
    conditions.push(inArray(t.task.requestId, [...where.requestIds]))
  }
  await tx
    .update(t.task)
    .set({ status: 'done', doneBy: w.rights.userId, doneAt: w.now })
    .where(and(...conditions))
}
