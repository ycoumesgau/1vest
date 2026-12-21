import { sql } from 'drizzle-orm'
import { boolean, index, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { app, at, createdAt, id } from './_schema'
import { appUser } from './parties'

/**
 * INV-27 and PAR-27 « Ajouter à mon agenda » (#101): a person's calendar subscribes to a private
 * address. Its token is never stored: it is computed again from the row and `AUTH_SECRET`, so
 * that the window can show it at each opening; only its digest is kept, to find the row. One live
 * feed per person; « Régénérer le lien » revokes it and makes another.
 */
export const calendarFeed = app.table(
  'calendar_feed',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    /** Random, so that a new feed of the same person has a new token. */
    nonce: text('nonce').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: createdAt(),
    revokedAt: at('revoked_at'),
    /** The last time a calendar read it (« abonnement envoyé à votre agenda »). */
    readAt: at('read_at'),
  },
  (t) => [uniqueIndex('calendar_feed_live_idx').on(t.userId).where(sql`${t.revokedAt} IS NULL`)],
)

/**
 * The QR code of the window (#101, owner's decision of 1 December 2026): a link of its own,
 * kept as a digest, valid ten minutes and once, replaced at each opening of the window. Its only
 * answer is the feed's address in `webcal://`; it opens no session.
 */
export const calendarFeedLink = app.table(
  'calendar_feed_link',
  {
    id: id(),
    tokenHash: text('token_hash').notNull().unique(),
    feedId: uuid('feed_id')
      .notNull()
      .references(() => calendarFeed.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    expiresAt: at('expires_at').notNull(),
    usedAt: at('used_at'),
    /** Replaced by a newer link of the same window. */
    replacedAt: at('replaced_at'),
    createdAt: createdAt(),
  },
  (t) => [index('calendar_feed_link_user_idx').on(t.userId, t.createdAt)],
)

/**
 * An ended feed's digest (#101): its next read gets an empty calendar once, so that the
 * subscribed calendar empties, then nothing. No key to a person. A token of ours whose rows the
 * reset emptied gets its row here at that one answer.
 */
export const calendarFeedEnded = app.table('calendar_feed_ended', {
  tokenHash: text('token_hash').primaryKey(),
  endedAt: at('ended_at').notNull(),
  answeredAt: at('answered_at'),
})

/**
 * The reads of the feed's address, for its limits: per token, and per address on a token
 * `core` never made. Those older than a day are dropped at each read.
 */
export const calendarFeedRead = app.table(
  'calendar_feed_read',
  {
    id: id(),
    /** The digest of the token read, known or not. */
    tokenHash: text('token_hash').notNull(),
    /** The caller's address, as a keyed digest. */
    ipHash: text('ip_hash').notNull(),
    /** Whether the token is ours: its HMAC holds, or the database knows its digest. */
    known: boolean('known').notNull(),
    at: at('at').notNull(),
  },
  (t) => [
    index('calendar_feed_read_token_idx').on(t.tokenHash, t.at),
    index('calendar_feed_read_ip_idx').on(t.ipHash, t.at),
    index('calendar_feed_read_at_idx').on(t.at),
  ],
)
