import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, visitorMark } from './_schema'
import { audience, firmRole, grantRole, invitationKind, notificationChannel } from './enums'
import { appUser, holder, organisation } from './parties'
import { subscription } from './subscriptions'

/**
 * A one-time sign-in code and its link (auth ADR; investor PRD 9.1). Every request writes a row,
 * for an unknown address too, so that the answer and the limits are the same either way; only a
 * known user's row is ever sent. Nothing is stored in clear: the code, the link token, the
 * address and the IP are keyed digests (`domain/auth/secrets.ts`).
 */
export const signInCode = app.table(
  'sign_in_code',
  {
    id: id(),
    /** The order of the requests, even within one millisecond: the latest code is the one kept. */
    sequence: bigint('sequence', { mode: 'number' }).generatedAlwaysAsIdentity(),
    audience: audience('audience').notNull(),
    /** The exact address typed: the one key a code is checked and consumed by. */
    emailHash: text('email_hash').notNull(),
    /**
     * The key of the hour's count and of the request's lock (issue #160): an outside address's
     * inbox, so that its variants share them; the address itself inside the demo mailbox.
     */
    inboxHash: text('inbox_hash').notNull(),
    /** Null when the address matches no active user of this audience. */
    userId: uuid('user_id').references(() => appUser.id),
    /**
     * A direct sign-up waiting for its code (issue #160, point 9): the address typed, the names,
     * the phone and the consent's time, sealed. The account and its person are born only when
     * the code or the link is used; a code never used leaves neither.
     */
    signUp: text('sign_up'),
    codeHash: text('code_hash').notNull(),
    linkTokenHash: text('link_token_hash').notNull(),
    ipHash: text('ip_hash').notNull(),
    /** The browser's visitor mark (guided journeys ADR, point D): the hour's count per visitor. */
    visitorId: visitorMark(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: at('expires_at').notNull(),
    consumedAt: at('consumed_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check('sign_in_code_attempts', sql`${t.attempts} BETWEEN 0 AND 3`),
    uniqueIndex('sign_in_code_link_token_hash_key').on(t.linkTokenHash),
    index('sign_in_code_email_idx').on(t.emailHash, t.createdAt),
    index('sign_in_code_inbox_idx').on(t.inboxHash, t.createdAt),
    index('sign_in_code_ip_idx').on(t.ipHash, t.createdAt),
    index('sign_in_code_visitor_idx').on(t.visitorId, t.createdAt),
  ],
)

/**
 * A server-side session opened by a code or a link. The token is random and held by the portal's
 * cookie; only its digest is stored. It carries an identity and one audience, never a right.
 */
export const session = app.table(
  'session',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    audience: audience('audience').notNull(),
    tokenHash: text('token_hash').notNull(),
    /** What the portal reported of the browser, for the list of sessions (INV-103). */
    userAgent: text('user_agent'),
    /**
     * The app's device the session was opened on (INV-103 « Face ID sur cet appareil »), set by
     * the mobile shell once it registers its device; null in a browser.
     */
    deviceId: uuid('device_id').references((): AnyPgColumn => device.id),
    lastSeenAt: at('last_seen_at').notNull().defaultNow(),
    /** The absolute end; inactivity ends it sooner (parameter `auth.session_idle_minutes`). */
    expiresAt: at('expires_at').notNull(),
    revokedAt: at('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('session_token_hash_key').on(t.tokenHash),
    index('session_user_idx').on(t.userId),
  ],
)

/** A registered mobile device: push token and Face ID enrolment. */
export const device = app.table(
  'device',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    platform: text('platform').notNull(),
    label: text('label'),
    pushToken: text('push_token'),
    biometricsEnabled: boolean('biometrics_enabled').notNull().default(false),
    /**
     * The phone's secret for Face ID (investor PRD 11.2 rule 2, #393): 32 random bytes the shell
     * keeps in the keychain behind Face ID, sealed here (AES-256-GCM, `seal`). Dropped with Face
     * ID or the device.
     */
    signingKey: text('signing_key'),
    lastSeenAt: at('last_seen_at'),
    revokedAt: at('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [index('device_user_idx').on(t.userId)],
)

/** Per user, per category and channel. Security notifications cannot be switched off. */
export const notificationPreference = app.table(
  'notification_preference',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    category: text('category').notNull(),
    channel: notificationChannel('channel').notNull(),
    enabled: boolean('enabled').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('notification_preference_key').on(t.userId, t.category, t.channel)],
)

/**
 * An invitation (E2, E3, E4). The link carries a random token, stored hashed; it lets the
 * recipient start without an account and stops working once used or expired.
 */
export const invitation = app.table(
  'invitation',
  {
    id: id(),
    kind: invitationKind('kind').notNull(),
    email: text('email').notNull(),
    tokenHash: text('token_hash').notNull(),
    invitedBy: uuid('invited_by')
      .notNull()
      .references(() => appUser.id),
    holderId: uuid('holder_id').references(() => holder.id),
    clientGroupId: uuid('client_group_id').references(() => organisation.id),
    subscriptionId: uuid('subscription_id').references((): AnyPgColumn => subscription.id),
    grantRole: grantRole('grant_role'),
    /** PAR-60: the firm an adviser is invited to, and the role they take in it. */
    adviserFirmId: uuid('adviser_firm_id').references(() => organisation.id),
    firmRole: firmRole('firm_role'),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    expiresAt: at('expires_at').notNull(),
    acceptedAt: at('accepted_at'),
    acceptedBy: uuid('accepted_by').references(() => appUser.id),
    revokedAt: at('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('invitation_token_hash_key').on(t.tokenHash),
    // A firm and its role come together, or neither.
    check('invitation_firm_role', sql`(${t.adviserFirmId} IS NULL) = (${t.firmRole} IS NULL)`),
  ],
)

/**
 * INV-100 « Changer d'e-mail »: the new address waits for the code sent to it. Six digits, stored
 * hashed, ten minutes, three tries; a new request ends the earlier one.
 */
export const emailChange = app.table(
  'email_change',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    email: text('email').notNull(),
    /** `inboxKey` of the address: the hourly bound counts an inbox, as the sign-in does. */
    inboxHash: text('inbox_hash').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: at('expires_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    usedAt: at('used_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check('email_change_attempts', sql`${t.attempts} BETWEEN 0 AND 3`),
    index('email_change_user_idx').on(t.userId),
    index('email_change_inbox_idx').on(t.inboxHash, t.createdAt),
  ],
)
