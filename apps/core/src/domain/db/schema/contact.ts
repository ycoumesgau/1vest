import { sql } from 'drizzle-orm'
import { bigint, check, index, primaryKey, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, visitorMark } from './_schema'
import { appUser, holder, organisation, person } from './parties'
import { subscription } from './subscriptions'

/**
 * INV-105 « Écrire à 1vest » (D1 v239 `AideContact`, `AideContactInstit`, #396; the contract
 * granted on #721, point 11): what an investor asks 1vest's investor relations from the app.
 * The platform keeps the request and gives its reference at once; the Salesforce connector reads
 * the ones it has not linked yet and makes a case of each (`salesforce_case_id`).
 */

/**
 * The subjects of v239's two forms and of D2 PAR-80-aide's. « Autre chose » is in all three and is
 * one key, so is « Une souscription »; the retail keys go without `holder_id` and
 * `client_group_id`, an LP's with one of them, an adviser's with `adviser_firm_id` (checked by the
 * service).
 */
export const contactSubject = app.enum('contact_subject', [
  'investor_file',
  'subscription',
  'portfolio_documents',
  'space_access',
  'capital_call_or_distribution',
  'meeting_or_vote',
  'team_rights',
  'entity_file',
  'other',
  // D2 PAR-80-aide: an adviser's.
  'client',
  'fund',
  'agreement_and_remuneration',
  'partner_space',
])

/** The longest message the field takes, as the other long texts of the app. */
export const CONTACT_MESSAGE_MAX = 2000

export const contactRequest = app.table(
  'contact_request',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): the display filter's key. */
    visitorId: visitorMark(),
    /** `DEM-YYYY-NNNNN`, numbered per Paris year. */
    reference: text('reference').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    /** The author's person, when the account has one: what the connector matches a contact on. */
    personId: uuid('person_id').references(() => person.id),
    /**
     * The entity an LP's request is made for (« Au nom de »); the client an adviser's is about
     * (« Client concerné »), or the holder of its subscription.
     */
    holderId: uuid('holder_id').references(() => holder.id),
    /** The group it is made for, or the entity's group. */
    clientGroupId: uuid('client_group_id').references(() => organisation.id),
    /** The firm of an adviser's request (D2 PAR-80-aide): what makes it a partner's. */
    adviserFirmId: uuid('adviser_firm_id').references(() => organisation.id),
    /**
     * « Écrire à mon conseiller » (#1258; D1 suite v66, D2 v214): the firm an investor's message
     * goes to, the holder's at the send; null for a request to 1vest. Never set with
     * `adviserFirmId`. Its readers are `contact_request_recipient`'s, and the firm's reach.
     */
    recipientFirmId: uuid('recipient_firm_id').references(() => organisation.id),
    /** « Souscription concernée » of an adviser's request, or of an investor's to her adviser. */
    subscriptionId: uuid('subscription_id').references(() => subscription.id),
    subject: contactSubject('subject').notNull(),
    message: text('message').notNull(),
    /**
     * The attachment, the request's own: its object in the bucket under a key `core` derived,
     * its file name as given, its type, size and fingerprint as `core` read them.
     */
    attachmentKey: text('attachment_key'),
    attachmentName: text('attachment_name'),
    attachmentMime: text('attachment_mime'),
    attachmentSize: bigint('attachment_size', { mode: 'number' }),
    attachmentSha256: text('attachment_sha256'),
    /** The Salesforce case (`500…`) the connector made of it, written back once. */
    salesforceCaseId: text('salesforce_case_id'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('contact_request_reference_key').on(t.reference),
    uniqueIndex('contact_request_salesforce_case_key').on(t.salesforceCaseId),
    // One request per uploaded object, behind the service's check under the register's lock.
    uniqueIndex('contact_request_attachment_key').on(t.attachmentKey),
    index('contact_request_user_idx').on(t.userId),
    // The connector's list: the requests no case holds yet, oldest first.
    index('contact_request_unlinked_idx').on(t.createdAt).where(sql`${t.salesforceCaseId} IS NULL`),
    // A subscription is named on an adviser's request, or on a message to an adviser, only.
    check(
      'contact_request_subscription_of_adviser',
      sql`${t.subscriptionId} IS NULL OR ${t.adviserFirmId} IS NOT NULL OR ${t.recipientFirmId} IS NOT NULL`,
    ),
    // From an adviser, or to one: never both.
    check(
      'contact_request_one_direction',
      sql`${t.adviserFirmId} IS NULL OR ${t.recipientFirmId} IS NULL`,
    ),
    index('contact_request_recipient_firm_idx').on(t.recipientFirmId, t.holderId),
    check('contact_request_reference_format', sql`${t.reference} ~ '^DEM-[0-9]{4}-[0-9]{5}$'`),
    check(
      'contact_request_message_length',
      sql`char_length(${t.message}) BETWEEN 1 AND ${sql.raw(String(CONTACT_MESSAGE_MAX))}`,
    ),
    // An attachment is whole or absent.
    check(
      'contact_request_attachment_whole',
      sql`(${t.attachmentKey} IS NULL) = (${t.attachmentName} IS NULL)
        AND (${t.attachmentKey} IS NULL) = (${t.attachmentMime} IS NULL)
        AND (${t.attachmentKey} IS NULL) = (${t.attachmentSize} IS NULL)
        AND (${t.attachmentKey} IS NULL) = (${t.attachmentSha256} IS NULL)`,
    ),
  ],
)

/**
 * Who receives an investor's message to her adviser (#1258, D2 v214 state 8): the holder's
 * referent while still a member of the firm, else the firm's heads. `readAt` null is that
 * person's unread mark, cleared on open and set back by « Marquer comme non lu »; the investor
 * never sees it.
 */
export const contactRequestRecipient = app.table(
  'contact_request_recipient',
  {
    contactRequestId: uuid('contact_request_id')
      .notNull()
      .references(() => contactRequest.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    readAt: at('read_at'),
  },
  (t) => [
    primaryKey({ columns: [t.contactRequestId, t.userId] }),
    index('contact_request_recipient_user_idx').on(t.userId),
  ],
)
