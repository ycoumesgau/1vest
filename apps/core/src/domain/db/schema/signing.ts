import { sql } from 'drizzle-orm'
import { check, index, integer, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt } from './_schema'
import { device } from './auth'
import { document } from './documents'
import { investorFile } from './files'
import { appUser, holder, organisation } from './parties'
import { subscription } from './subscriptions'

/**
 * A signatory's reading of a document of a subscription before signing (foundations 4.3,
 * section 10; issue 68): the key information document, the fund rules, the subscription form.
 * One row per signatory, document and version; the furthest page reached, and the end of the
 * reading once the last page was shown. A fund document's version is its document; the form's
 * is the fingerprint of the order it shows, since it is generated, not stored, until signed.
 */
export const documentReading = app.table(
  'document_reading',
  {
    id: id(),
    subscriptionId: uuid('subscription_id')
      .notNull()
      .references(() => subscription.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    category: text('category').notNull(),
    documentId: uuid('document_id').references(() => document.id),
    version: text('version').notNull(),
    pages: integer('pages').notNull(),
    page: integer('page').notNull(),
    readAt: at('read_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'document_reading_category',
      sql`${t.category} IN ('kid', 'regulation', 'subscription_form')`,
    ),
    check('document_reading_page', sql`${t.pages} > 0 AND ${t.page} BETWEEN 1 AND ${t.pages}`),
    check('document_reading_done_at_end', sql`${t.readAt} IS NULL OR ${t.page} = ${t.pages}`),
    uniqueIndex('document_reading_key').on(t.subscriptionId, t.userId, t.category, t.version),
  ],
)

/**
 * A six-digit code sent by e-mail to sign (INV-54: valid ten minutes, three attempts). Only its
 * keyed digest is stored; the last code sent for a subscription, signatory and purpose is the
 * only one that counts. `purpose`: `sign` the form (and its mandate), or `mandate` alone, when the
 * method turns to the direct debit after the signature (INV-57).
 */
export const signatureCode = app.table(
  'signature_code',
  {
    id: id(),
    /** An order's code (`sign`, `mandate`), or the holder's confirmation of a file (`file`). */
    subscriptionId: uuid('subscription_id').references(() => subscription.id),
    investorFileId: uuid('investor_file_id').references(() => investorFile.id),
    /**
     * The firm head's change of the firm's account (`billing_account`, D2 PAR-60 state 3), or
     * signature of the yearly attestation (`attestation`, PAR-62 step 3).
     */
    adviserFirmId: uuid('adviser_firm_id').references(() => organisation.id),
    /**
     * A holder's redemption, asked or confirmed by their signatory (`redemption`, INV-26, #563),
     * or the holder's vote in a consultation (`vote`, INV-28).
     */
    holderId: uuid('holder_id').references(() => holder.id),
    /**
     * A change of an LP team's rights, confirmed by its team administrator (`team`, INV-72: « Un
     * changement de droits est confirmé par un code »): an invitation, a right changed or ended.
     */
    clientGroupId: uuid('client_group_id').references(() => organisation.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    purpose: text('purpose').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: at('expires_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    usedAt: at('used_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'signature_code_purpose',
      sql`${t.purpose} IN ('sign', 'mandate', 'file', 'billing_account', 'attestation', 'redemption', 'team', 'vote')`,
    ),
    // INV-48: the file's code is the holder's act on the file, distinct from an order's; the
    // firm's account, the firm head's act on the firm. One subject each.
    check(
      'signature_code_subject',
      sql`(${t.purpose} = 'file') = (${t.investorFileId} IS NOT NULL)
        AND (${t.purpose} IN ('billing_account', 'attestation')) = (${t.adviserFirmId} IS NOT NULL)
        AND (${t.purpose} IN ('sign', 'mandate')) = (${t.subscriptionId} IS NOT NULL)
        AND (${t.purpose} IN ('redemption', 'vote')) = (${t.holderId} IS NOT NULL)
        AND (${t.purpose} = 'team') = (${t.clientGroupId} IS NOT NULL)`,
    ),
    check('signature_code_attempts', sql`${t.attempts} BETWEEN 0 AND 3`),
    index('signature_code_subscription_idx').on(t.subscriptionId, t.userId),
    index('signature_code_file_idx').on(t.investorFileId, t.userId),
    index('signature_code_firm_idx').on(t.adviserFirmId, t.userId),
    index('signature_code_holder_idx').on(t.holderId, t.userId),
    index('signature_code_group_idx').on(t.clientGroupId, t.userId),
  ],
)

/**
 * A Face ID challenge (investor PRD 11.2 rule 2, #393): asked by the calling session's device for
 * one act on one order or file, answered once with the HMAC of its message under the phone's
 * secret, within two minutes. Only its digest is kept. A new challenge of the device spends the
 * earlier ones.
 */
export const signingChallenge = app.table(
  'signing_challenge',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => device.id),
    purpose: text('purpose').notNull(),
    // A challenge goes with its order or file: a draft deleted takes its challenges with it.
    subscriptionId: uuid('subscription_id').references(() => subscription.id, {
      onDelete: 'cascade',
    }),
    investorFileId: uuid('investor_file_id').references(() => investorFile.id, {
      onDelete: 'cascade',
    }),
    // A redemption (#439): the holder it is asked for, and the act it confirms as the code's
    // (`redemptionAct`: her own ask with its figures, or the request her adviser prepared),
    // digested, so that the proof confirms that act and no other.
    holderId: uuid('holder_id').references(() => holder.id, { onDelete: 'cascade' }),
    actHash: text('act_hash'),
    challengeHash: text('challenge_hash').notNull(),
    expiresAt: at('expires_at').notNull(),
    usedAt: at('used_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'signing_challenge_purpose',
      sql`${t.purpose} IN ('sign', 'mandate', 'file', 'redemption')`,
    ),
    check(
      'signing_challenge_subject',
      sql`(${t.purpose} = 'file') = (${t.investorFileId} IS NOT NULL)
        AND (${t.purpose} IN ('sign', 'mandate')) = (${t.subscriptionId} IS NOT NULL)
        AND (${t.purpose} = 'redemption') = (${t.holderId} IS NOT NULL)
        AND (${t.purpose} = 'redemption') = (${t.actHash} IS NOT NULL)`,
    ),
    uniqueIndex('signing_challenge_hash_key').on(t.challengeHash),
    index('signing_challenge_device_idx').on(t.deviceId),
  ],
)
