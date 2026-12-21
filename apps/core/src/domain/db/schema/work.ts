import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt, visitorMark } from './_schema'
import {
  notificationChannel,
  outboxStatus,
  requestStatus,
  staffRoleName,
  taskStatus,
  writeSource,
} from './enums'
import { investorFile, requirement } from './files'
import { household, spotCheck } from './households'
import { adviserIntroduction } from './introductions'
import { appUser, holder, organisation } from './parties'
import { payment, subscription } from './subscriptions'

/** A targeted demand, with its thread of messages. */
export const request = app.table(
  'request',
  {
    id: id(),
    subscriptionId: uuid('subscription_id').references(() => subscription.id),
    requirementId: uuid('requirement_id').references((): AnyPgColumn => requirement.id),
    investorFileId: uuid('investor_file_id').references((): AnyPgColumn => investorFile.id),
    /** « Contrôler par sondage »: the check, and the household this request is about. */
    spotCheckId: uuid('spot_check_id').references((): AnyPgColumn => spotCheck.id),
    householdId: uuid('household_id').references((): AnyPgColumn => household.id),
    templateKey: text('template_key'),
    subject: text('subject').notNull(),
    addresseeUserId: uuid('addressee_user_id').references(() => appUser.id),
    /** Who is expected to answer: the investor, the adviser, an LP preparer. */
    addresseeRole: text('addressee_role').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => appUser.id),
    dueOn: date('due_on'),
    /**
     * The due date is BO-94's default (`work_queue.request_due_days`), none being typed: the
     * thread says « par défaut » beside it (D3 v209 `BO-24-dossier-etats` 5).
     */
    dueByDefault: boolean('due_by_default').notNull().default(false),
    status: requestStatus('status').notNull().default('open'),
    /**
     * INV-56 « Je l'ai envoyé par e-mail » (#968): when the holder said the piece left by e-mail;
     * the middle office's task attaches it. The request stays open until then.
     */
    sentByEmailAt: at('sent_by_email_at'),
    /**
     * « Pièce introuvable » (#972): the middle office found no such e-mail. The holder reads the
     * fixed sentence under the request, which waits again; she may say it was sent once more.
     */
    emailNotFoundAt: at('email_not_found_at'),
    emailNotFoundBy: uuid('email_not_found_by').references(() => appUser.id),
    answeredAt: at('answered_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'request_has_subject',
      sql`${t.subscriptionId} IS NOT NULL OR ${t.requirementId} IS NOT NULL OR ${t.investorFileId} IS NOT NULL OR ${t.spotCheckId} IS NOT NULL`,
    ),
    check(
      'request_spot_check_household',
      sql`(${t.spotCheckId} IS NULL) = (${t.householdId} IS NULL)`,
    ),
    // A check's request has no other subject and is addressed to the firm (BO-51, BO-24).
    check(
      'request_spot_check_alone',
      sql`${t.spotCheckId} IS NULL OR (${t.subscriptionId} IS NULL AND ${t.requirementId} IS NULL AND ${t.investorFileId} IS NULL AND ${t.addresseeRole} = 'firm')`,
    ),
    index('request_subscription_idx').on(t.subscriptionId),
    uniqueIndex('request_spot_check_household_key').on(t.spotCheckId, t.householdId),
  ],
)

export const requestMessage = app.table('request_message', {
  id: id(),
  requestId: uuid('request_id')
    .notNull()
    .references(() => request.id),
  authorUserId: uuid('author_user_id')
    .notNull()
    .references(() => appUser.id),
  onBehalfOfHolderId: uuid('on_behalf_of_holder_id').references(() => holder.id),
  body: text('body').notNull(),
  documentIds: uuid('document_ids').array().notNull().default(sql`'{}'::uuid[]`),
  createdAt: createdAt(),
})

/** The back-office work queue. Created by status changes. */
export const task = app.table(
  'task',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): the display filter's key. */
    visitorId: visitorMark(),
    kind: text('kind').notNull(),
    subscriptionId: uuid('subscription_id').references(() => subscription.id),
    investorFileId: uuid('investor_file_id').references((): AnyPgColumn => investorFile.id),
    paymentId: uuid('payment_id').references((): AnyPgColumn => payment.id),
    /** « Proposer un conseiller » (#253): the request « Être mis en relation » it is about. */
    adviserIntroductionId: uuid('adviser_introduction_id').references(
      (): AnyPgColumn => adviserIntroduction.id,
    ),
    /** « Clore un contrôle par sondage » (BO-51): the check it closes. */
    spotCheckId: uuid('spot_check_id').references((): AnyPgColumn => spotCheck.id),
    /** « Joindre une pièce reçue par e-mail » (INV-56, #968): the request it answers. */
    requestId: uuid('request_id').references((): AnyPgColumn => request.id),
    /** A staff queue; or, for a reminder escalated to the adviser, the adviser's firm. */
    role: staffRoleName('role'),
    adviserFirmId: uuid('adviser_firm_id').references(() => organisation.id),
    assigneeUserId: uuid('assignee_user_id').references(() => appUser.id),
    dueAt: at('due_at'),
    status: taskStatus('status').notNull().default('open'),
    doneBy: uuid('done_by').references(() => appUser.id),
    doneAt: at('done_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'task_has_target',
      sql`${t.role} IS NOT NULL OR ${t.adviserFirmId} IS NOT NULL OR ${t.assigneeUserId} IS NOT NULL`,
    ),
    index('task_queue_idx').on(t.status, t.role, t.createdAt),
  ],
)

/**
 * The audit trail and the status timeline shown to users. Append-only (trigger).
 * Every write stores the actor, the holder it was done on behalf of, and its source.
 *
 * It is also the register chained by SHA-256 (foundations 8.5, `docs/adr/2026-11-29-register.md`):
 * the database gives each row, on insert, its number in the chain, the hash of the row before and
 * its own hash. A caller never sets them: whatever it passes is replaced by the trigger.
 */
export const timelineEvent = app.table(
  'timeline_event',
  {
    id: id(),
    subjectType: text('subject_type').notNull(),
    subjectId: uuid('subject_id').notNull(),
    holderId: uuid('holder_id').references(() => holder.id),
    actorUserId: uuid('actor_user_id').references(() => appUser.id),
    actorServiceKind: text('actor_service_kind'),
    onBehalfOfHolderId: uuid('on_behalf_of_holder_id').references(() => holder.id),
    source: writeSource('source').notNull(),
    action: text('action').notNull(),
    before: jsonb('before').$type<Record<string, unknown>>(),
    after: jsonb('after').$type<Record<string, unknown>>(),
    reason: text('reason'),
    /** Whether the investor and the adviser see this line, or staff only. */
    visibleToClient: text('visible_to_client').notNull().default('yes'),
    occurredAt: at('occurred_at').notNull().defaultNow(),
    /** Its number in the chain, from 1, with no gap. Set by the database on insert. */
    seq: bigint('seq', { mode: 'number' }).notNull().default(0),
    /** The hash of the row before it, in hexadecimal; 64 zeros for the first. Set on insert. */
    prevHash: text('prev_hash').notNull().default(''),
    /** SHA-256 of its content in the register's written form, in hexadecimal. Set on insert. */
    hash: text('hash').notNull().default(''),
    /** The written form its hash was computed in (`app.register_content`), set on insert. */
    form: smallint('form').notNull().default(1),
  },
  (t) => [
    check(
      'timeline_event_actor',
      sql`(${t.actorUserId} IS NOT NULL) OR (${t.actorServiceKind} IS NOT NULL) OR (${t.source} = 'system')`,
    ),
    check('timeline_event_visible', sql`${t.visibleToClient} IN ('yes', 'no')`),
    check(
      'timeline_event_chained',
      sql`${t.seq} > 0 AND ${t.prevHash} ~ '^[0-9a-f]{64}$' AND ${t.hash} ~ '^[0-9a-f]{64}$'`,
    ),
    index('timeline_event_subject_idx').on(t.subjectType, t.subjectId, t.occurredAt),
    uniqueIndex('timeline_event_seq_idx').on(t.seq),
  ],
)

/**
 * The chains a demo reset closed (foundations 8.5, point 6; owner, 29 November 2026): each entry
 * as it was hashed, copied in the reset's transaction before the timeline is emptied. The reset
 * never empties this table, and nothing updates or deletes a row of it.
 */
export const registerArchive = app.table(
  'register_archive',
  {
    /** The closed chain's number, from 1, in the order the resets closed them. */
    chain: integer('chain').notNull(),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    prevHash: text('prev_hash').notNull(),
    hash: text('hash').notNull(),
    /** The text that was hashed, as `app.register_content` wrote it. */
    content: text('content').notNull(),
    archivedAt: at('archived_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.chain, t.seq] })],
)

/** One in-app notification (N1 to N18). */
export const notification = app.table(
  'notification',
  {
    id: id(),
    recipientUserId: uuid('recipient_user_id')
      .notNull()
      .references(() => appUser.id),
    code: text('code').notNull(),
    category: text('category').notNull(),
    subjectType: text('subject_type'),
    subjectId: uuid('subject_id'),
    /** Route of the screen it opens, with no confidential content. */
    target: text('target'),
    params: jsonb('params').$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
    readAt: at('read_at'),
    createdAt: createdAt(),
  },
  (t) => [index('notification_recipient_idx').on(t.recipientUserId, t.readAt, t.createdAt)],
)

/**
 * Messages to send (e-mail and push), written in the same transaction as the business change.
 * A sent message is append-only (trigger).
 */
export const outboxMessage = app.table(
  'outbox_message',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): the display filter's key. */
    visitorId: visitorMark(),
    channel: notificationChannel('channel').notNull(),
    recipientUserId: uuid('recipient_user_id').references(() => appUser.id),
    /** E-mail address or device id, resolved at write time. */
    recipientAddress: text('recipient_address').notNull(),
    template: text('template').notNull(),
    /** Labels that make the demo mailbox read like separate mailboxes. */
    persona: text('persona'),
    sendingApp: text('sending_app').notNull(),
    params: jsonb('params').$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
    notificationId: uuid('notification_id').references((): AnyPgColumn => notification.id),
    status: outboxStatus('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    providerMessageId: text('provider_message_id'),
    sentAt: at('sent_at'),
    notBefore: at('not_before'),
    /**
     * The journey run whose e-mail this is (PRD 50, section 5), set with `kept` by the trigger
     * `outbox_message_kept` (migration 0061); null for every other message.
     */
    journeyRunId: uuid('journey_run_id'),
    createdAt: createdAt(),
  },
  (t) => [
    index('outbox_pending_idx').on(t.status, t.createdAt),
    index('outbox_run_idx').on(t.journeyRunId, t.createdAt),
  ],
)
