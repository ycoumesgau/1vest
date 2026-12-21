import { and, eq, gte, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { limitOf } from '../demo/limit-value'
import type { OutboxRow } from './delivery'
import { insideDemoMailbox, plainAddress } from './mailbox'

/**
 * What may leave for an address outside the demo mailbox (issue #160, points 2, 5 and 9;
 * foundations section 12). Only a created account's own e-mails: the code of a sign-up whose
 * account is not born yet, marked so by the sign-in itself, and every message to an account born
 * of the direct sign-up, at the address it signed up with. Never by a template's name alone: an
 * invitation, a persona's message or another account's code to an outside address is refused.
 * Under a daily cap, inside the cap on every e-mail, so the personas' messages keep
 * flowing; the day turns at midnight in Paris (D0 v93, DemoLimits: « demain »).
 */
export type OutsideVerdict = 'allowed' | 'not_a_created_account' | 'daily_cap'

/** E-mails a day to addresses outside the demo mailbox, a cap set in the CMS (`limit-value.ts`). */
export const OUTSIDE_EMAILS_PARAMETER = 'demo.outside_emails_per_day'
export const OUTSIDE_EMAILS_DEFAULT = 40

/**
 * E-mails a day in all, the demo mailbox's aliases included (issue #234, the owner's card of
 * 2026-11-30): below the sending service's own daily limit, so that the demo stops itself,
 * with a code BO-92 shows, before the service refuses it. Resend's free plan, the account's
 * (read on 2026-12-01, #378), sends 100 a day and 3,000 a month: 80 a day stays under both,
 * with room for the one batch two runs at once may pass the cap by (`RESEND_FREE_PLAN`). Codes asked in a loop still stop the day's later e-mails. The
 * outside cap counts inside it.
 */
export const EMAILS_PARAMETER = 'demo.emails_per_day'
export const EMAILS_DEFAULT = 80

/** The limits of the sending service's plan, which the caps above stay under (#378). */
export const RESEND_FREE_PLAN = { perDay: 100, perMonth: 3000 } as const

/**
 * What the day had used of the caps when a reset or a checkpoint emptied the tables (written by
 * `carriedCaps`, `demo/caps.ts`): the reset is open to anyone through the administrator's
 * persona, and must not give the day's caps back. Not a house parameter: no check accepts it.
 */
export const CARRIED_PARAMETER = 'demo.carried_today'
export type Carried = {
  day: string
  outsideEmails: number
  /** Every e-mail sent that day; absent from a row carried before #234. */
  emails?: number
  uploads: Record<string, number>
  /** The paper forms read, per account (#243); absent from a row carried before it. */
  readings?: Record<string, number>
  /** Claire's turns, per account (lot 4, #144); absent from a row carried before it. */
  assistant?: Record<string, number>
  /** The video sessions opened, per account (#395); absent from a row carried before it. */
  video_sessions?: Record<string, number>
  salesforce_resync?: Record<string, number>
  /** BO-93's other resynchronisations, per account; absent from a row before them. */
  integration_resync?: Record<string, number>
  /** BO-63's machine translations, per account (#489); absent from a row carried before it. */
  translations?: Record<string, number>
  /** PAR-71's assemblies of a meeting pack, per account (#558); absent from a row before it. */
  meeting_packs?: Record<string, number>
  /** PAR-61's readings of a firm's site, per account; absent from a row before it. */
  site_readings?: Record<string, number>
  /** INV-105's contact requests, per account (#721); absent from a row before it. */
  contact_requests?: Record<string, number>
  /** INV-60's searches of the public register, per account (#721 pt 27); absent before it. */
  company_searches?: Record<string, number>
  /** BO-71's files and readings, per account (#437); absent from a row before it. */
  bulk_files?: Record<string, number>
  bulk_readings?: Record<string, number>
}

/** The day's carried use, or nothing when it is another day's. */
export async function carriedToday(
  db: Pick<Database, 'select'>,
  now: Date,
): Promise<Carried | null> {
  const [row] = await db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, CARRIED_PARAMETER))
  const carried = row?.value as Carried | undefined
  return carried?.day === parisDayStart(now).toISOString() ? carried : null
}

/** The parameter that marks a sign-up's code, written by the sign-in only (`requestCode`). */
export const SIGN_UP_ORIGIN = 'sign_up'

const PARIS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/** Paris's wall clock at `at`, as if it were UTC: its date parts and its offset from UTC. */
function parisClock(at: Date) {
  const parts = PARIS.formatToParts(at)
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const wall = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'))
  return {
    midnight: Date.UTC(n('year'), n('month') - 1, n('day')),
    offset: wall - Math.floor(at.getTime() / 1000) * 1000,
  }
}

/**
 * The start of the day in Paris that holds `now`. The offset is the one at that midnight, not
 * at `now`: on the days the clocks change, they differ by an hour.
 */
export function parisDayStart(now: Date): Date {
  const { midnight, offset } = parisClock(now)
  const guess = midnight - offset
  return new Date(midnight - parisClock(new Date(guess)).offset)
}

async function bornOfSignUp(db: Database, userId: string, address: string): Promise<boolean> {
  const [user] = await db
    .select({ email: t.appUser.email })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  if (!user || user.email.toLowerCase() !== address.toLowerCase()) return false
  return accountBornOfSignUp(db, userId)
}

/** Whether the account was born of the direct sign-up, whatever its address now. */
export async function accountBornOfSignUp(
  db: Pick<Database, 'select'>,
  userId: string,
): Promise<boolean> {
  const [born] = await db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'user'),
        eq(t.timelineEvent.subjectId, userId),
        eq(t.timelineEvent.action, 'auth.account_created'),
        sql`${t.timelineEvent.after}->>'by' = ${SIGN_UP_ORIGIN}`,
      ),
    )
    .limit(1)
  return Boolean(born)
}

/**
 * Whether an account born of the direct sign-up reaches this holder: its own person, or a live
 * grant on the holder or its client group. Its file's contact block is then masked to staff by
 * the account's origin, whatever address the block holds (issue #160, point 8).
 */
export async function heldByCreatedAccount(db: Database, holderId: string): Promise<boolean> {
  const { rows } = await db.execute<{ found: boolean }>(sql`
    SELECT EXISTS (
      SELECT 1
      FROM ${t.appUser} u
      JOIN ${t.timelineEvent} e
        ON e.subject_type = 'user' AND e.subject_id = u.id
       AND e.action = 'auth.account_created' AND e.after->>'by' = ${SIGN_UP_ORIGIN}
      JOIN ${t.holder} h ON h.id = ${holderId}
      WHERE u.person_id = h.person_id
         OR EXISTS (
           SELECT 1 FROM ${t.accessGrant} g
           WHERE g.user_id = u.id AND g.revoked_at IS NULL
             AND (g.ends_at IS NULL OR g.ends_at > now())
             AND (g.holder_id = h.id OR g.client_group_id = h.client_group_id)
         )
    ) AS found`)
  return Boolean(rows[0]?.found)
}

/** The mode of the code that confirms a new address (`account/email-change.ts`). */
export const EMAIL_CHANGE_MODE = 'email_change'

async function changeAskedTo(db: Database, userId: string, address: string): Promise<boolean> {
  const [asked] = await db
    .select({ id: t.emailChange.id })
    .from(t.emailChange)
    .where(
      and(
        eq(t.emailChange.userId, userId),
        sql`lower(${t.emailChange.email}) = ${address.toLowerCase()}`,
      ),
    )
    .limit(1)
  return Boolean(asked)
}

/** Whether this row may leave for its outside address now. */
export async function outsideVerdict(
  db: Database,
  row: OutboxRow,
  mailbox: string,
  now: Date = new Date(),
): Promise<OutsideVerdict> {
  // An invitation never leaves the mailbox (point 6), even to a created account's address.
  if (
    row.channel !== 'email' ||
    !plainAddress(row.recipientAddress) ||
    row.template.startsWith('invitation.')
  ) {
    return 'not_a_created_account'
  }
  const ownCode =
    row.recipientUserId === null &&
    row.template === 'sign-in.investor' &&
    row.params.origin === SIGN_UP_ORIGIN
  // INV-100: the code that confirms a created account's new address, to the address it asked.
  const emailChange =
    row.recipientUserId !== null &&
    row.template === 'signature-code' &&
    row.params.mode === EMAIL_CHANGE_MODE &&
    (await changeAskedTo(db, row.recipientUserId, row.recipientAddress)) &&
    (await accountBornOfSignUp(db, row.recipientUserId))
  const created =
    ownCode ||
    emailChange ||
    (row.recipientUserId !== null &&
      (await bornOfSignUp(db, row.recipientUserId, row.recipientAddress)))
  if (!created) return 'not_a_created_account'
  return (await outsideCapReached(db, mailbox, now)) ? 'daily_cap' : 'allowed'
}

/**
 * Whether the day's e-mails to addresses outside the demo mailbox reached their cap: the sender
 * holds the rest, and a sign-up asked meanwhile is refused at once (`requestCode`), so that its
 * visitor does not wait for a code that will not leave (D1 v182, CreationCompteRefus).
 */
export async function outsideCapReached(
  db: Pick<Database, 'select' | 'execute'>,
  mailbox: string,
  now: Date = new Date(),
): Promise<boolean> {
  const cap = await capValue(db, OUTSIDE_EMAILS_PARAMETER, OUTSIDE_EMAILS_DEFAULT)
  const sent = await sentToday(db, now)
  const outside =
    sent.filter((r) => !insideDemoMailbox(r.to, mailbox)).length +
    ((await carriedToday(db, now))?.outsideEmails ?? 0)
  return outside >= cap
}

/** A cap as the CMS sets it, or the code's value while none is written there. */
const capValue = (db: Pick<Database, 'execute'>, parameter: string, fallback: number) =>
  limitOf(db, { parameter, fallback })

/** The e-mails sent since midnight in Paris, by their address. */
function sentToday(db: Pick<Database, 'select'>, now: Date) {
  return db
    .select({ to: t.outboxMessage.recipientAddress })
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.channel, 'email'),
        eq(t.outboxMessage.status, 'sent'),
        gte(t.outboxMessage.sentAt, parisDayStart(now)),
      ),
    )
}

/**
 * Whether one more e-mail may leave today, whatever its address (issue #234): the e-mails sent
 * since midnight in Paris, and those a reset carried, against `demo.emails_per_day`. Two
 * deliveries at once may each pass the last batch, as with the outside cap.
 */
export async function totalVerdict(
  db: Database,
  now: Date = new Date(),
): Promise<'allowed' | 'daily_cap'> {
  const cap = await capValue(db, EMAILS_PARAMETER, EMAILS_DEFAULT)
  const sent = (await sentToday(db, now)).length + ((await carriedToday(db, now))?.emails ?? 0)
  return sent >= cap ? 'daily_cap' : 'allowed'
}
