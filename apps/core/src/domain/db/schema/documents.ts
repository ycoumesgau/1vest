import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id } from './_schema'
import { documentClass, documentVisibility, locale } from './enums'
import { fundEvent } from './events'
import { investorFile, requirement } from './files'
import { fund, shareClass } from './funds'
import { appUser, holder, organisation, person } from './parties'
import { redemptionRequest } from './redemptions'
import { subscription } from './subscriptions'

/**
 * A document (foundations 10). Generic documents attach to a fund; personal ones to a holder;
 * KYC documents belong to the investor file and follow its stricter rights.
 * The bytes live in Supabase Storage under `storage_key`; `core` issues signed URLs.
 */
export const document = app.table(
  'document',
  {
    id: id(),
    class: documentClass('class').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    fundId: uuid('fund_id').references(() => fund.id),
    shareClassId: uuid('share_class_id').references(() => shareClass.id),
    holderId: uuid('holder_id').references(() => holder.id),
    subscriptionId: uuid('subscription_id').references(() => subscription.id),
    investorFileId: uuid('investor_file_id').references((): AnyPgColumn => investorFile.id),
    /**
     * A person's own piece on an entity's file (INV-64, #721 28.7): the identity document of one
     * of its people, filed on the item « Pièces d'identité des personnes » (`people_identity_documents`),
     * so that the item counts who has given theirs. Set only for a person of the entity's own
     * people (`institutional/entity-persons.ts`); null for any other piece.
     */
    personId: uuid('person_id').references((): AnyPgColumn => person.id),
    /** A firm's own file (class `firm`): the adviser firm it belongs to. */
    adviserFirmId: uuid('adviser_firm_id').references((): AnyPgColumn => organisation.id),
    /**
     * A holder's notice of a fund event (a call or a distribution, filed by `confirmEvent`): the
     * event it notifies, so that the documents name its call (« Tranche 4 · 300 000,00 € », D1
     * v257 `PositionInstit`, #660). The service files it only for a holder the event concerns.
     */
    fundEventId: uuid('fund_event_id').references((): AnyPgColumn => fundEvent.id, {
      onDelete: 'restrict',
    }),
    /**
     * A redemption's execution notice (« avis d'opéré », PRD 5.1, D1 suite v5 `DocAvisOpere`):
     * the request it notifies, filed once at the run's execution. A firm reads it only as it
     * reads that request (#841).
     */
    redemptionRequestId: uuid('redemption_request_id').references(
      (): AnyPgColumn => redemptionRequest.id,
      { onDelete: 'restrict' },
    ),
    /**
     * A notice whose « Solde de parts après l'opération » counts units her direct orders bought
     * while she hid them from her firm (#253), as found at its issue: her firm reads it only
     * once she shows them.
     */
    holdsHiddenUnits: boolean('holds_hidden_units').notNull().default(false),
    periodEnd: date('period_end'),
    language: locale('language').notNull().default('fr'),
    visibility: documentVisibility('visibility').notNull(),
    storageKey: text('storage_key').notNull(),
    /**
     * The name of the file as it was dropped (BO-70, D3 v160: « VCE3_rapport_annuel_2025.pdf »
     * under the title), for the back office only; null for a document the platform made.
     */
    fileName: text('file_name'),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: text('sha256').notNull(),
    pageCount: bigint('page_count', { mode: 'number' }),
    /** Where it came from: upload in app, e-mail, post, import of published documents. */
    source: text('source').notNull(),
    sourceUrl: text('source_url'),
    /**
     * What the automatic reading of a RIB proposed (`files/bank-reading.ts`), its latest reading:
     * the account holder and the IBAN read on the piece, so that BO-21's line 9 sets them beside
     * the file's account (D3 `BO-21-regarder`). Staff-only: no read serves it to a holder or a firm.
     * Null for any other document, or a RIB never read.
     */
    ribRead: jsonb('rib_read').$type<{ accountHolder: string | null; iban: string | null }>(),
    /** Extracted text by page, for `search_fund_documents` (generic documents only). */
    textByPage: jsonb('text_by_page').$type<string[]>(),
    uploadedBy: uuid('uploaded_by').references(() => appUser.id),
    publishedAt: at('published_at'),
    deletedAt: at('deleted_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'document_class_attachment',
      // Compared as text: `firm` joins the enum in the migration that writes this check, and a
      // value added cannot be used before its transaction commits.
      sql`(${t.adviserFirmId} IS NULL) = (${t.class}::text <> 'firm') AND CASE ${t.class}::text
        WHEN 'generic' THEN ${t.fundId} IS NOT NULL AND ${t.holderId} IS NULL
        WHEN 'personal' THEN ${t.holderId} IS NOT NULL
        WHEN 'kyc' THEN ${t.holderId} IS NOT NULL AND ${t.investorFileId} IS NOT NULL
        WHEN 'firm' THEN ${t.holderId} IS NULL AND ${t.fundId} IS NULL
          AND ${t.subscriptionId} IS NULL AND ${t.investorFileId} IS NULL
        ELSE FALSE END`,
    ),
    check(
      'document_visibility_by_class',
      sql`CASE ${t.class}::text
        WHEN 'generic' THEN ${t.visibility} IN ('catalogue', 'fund_holders', 'staff_only')
        ELSE ${t.visibility} IN ('holder', 'staff_only') END`,
    ),
    foreignKey({
      name: 'document_share_class_in_fund_fk',
      columns: [t.shareClassId, t.fundId],
      foreignColumns: [shareClass.id, shareClass.fundId],
    }),
    index('document_fund_idx').on(t.fundId),
    index('document_holder_idx').on(t.holderId),
    index('document_firm_idx').on(t.adviserFirmId),
    index('document_fund_event_idx').on(t.fundEventId),
    index('document_person_idx').on(t.personId),
    // A person's piece is a piece of an entity's file, never a fund's or a firm's.
    check('document_person_kyc', sql`${t.personId} IS NULL OR ${t.class} = 'kyc'`),
    // Only a holder's copy notifies an event: the fund's own notice is the event's
    // `notice_document_id`.
    check('document_fund_event_personal', sql`${t.fundEventId} IS NULL OR ${t.class} = 'personal'`),
    // One notice per request, and only in a holder's documents.
    uniqueIndex('document_redemption_request_idx').on(t.redemptionRequestId),
    check(
      'document_redemption_request_personal',
      sql`${t.redemptionRequestId} IS NULL OR ${t.class} = 'personal'`,
    ),
    // The key a firm's review report is checked against (`client_review`).
    unique('document_firm_key').on(t.id, t.adviserFirmId),
  ],
)

/** Each issue of a signed URL, so that every read of a file is traced. */
export const documentAccess = app.table('document_access', {
  id: id(),
  documentId: uuid('document_id')
    .notNull()
    .references(() => document.id),
  userId: uuid('user_id').references(() => appUser.id),
  purpose: text('purpose').notNull(),
  expiresAt: at('expires_at').notNull(),
  createdAt: createdAt(),
})

/**
 * MOB-06 (#443): a single-use link to send one photo from the phone to one piece of one investor
 * file. It opens no session: its token, stored as a digest, is the only key, for ten minutes,
 * once. The upload is filed as the investor's own, under her rights when the link was made.
 */
export const captureLink = app.table(
  'capture_link',
  {
    id: id(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    investorFileId: uuid('investor_file_id')
      .notNull()
      .references(() => investorFile.id),
    requirementId: uuid('requirement_id').references((): AnyPgColumn => requirement.id),
    /** The person of the entity whose identity piece the photos are (INV-64), on its item. */
    personId: uuid('person_id').references((): AnyPgColumn => person.id),
    /** The kind of document asked, as the drop zone files it. */
    category: text('category').notNull(),
    expiresAt: at('expires_at').notNull(),
    /** The phone opened the page (« Téléphone connecté »). */
    openedAt: at('opened_at'),
    /** The key the phone was given for the next photo, and its type, until it is filed. */
    uploadKey: text('upload_key'),
    mimeType: text('mime_type'),
    /** The photos filed through this link, in order (one per page or face, MPhoto). */
    documentIds: jsonb('document_ids').$type<string[]>().notNull().default([]),
    /** « Terminer »: the link serves no more. */
    finishedAt: at('finished_at'),
    createdAt: createdAt(),
  },
  (t) => [index('capture_link_user_idx').on(t.userId, t.createdAt)],
)
