import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import type { Database } from '../domain/db/client'
import * as t from '../domain/db/schema'
import { heldRuns } from '../domain/demo/runs'
import { insideDemoMailbox } from '../domain/outbox/mailbox'
import { SIGN_UP_ORIGIN } from '../domain/outbox/outside'
import { notFound, type Outcome, ok } from '../domain/outcome'
import { type ComposeDeps, ComposeError, composeEmail, type Mail, subjectKeyOf } from './compose'

/**
 * The demonstration mailbox (DL-10, PRD 50 section 5; `docs/adr/2026-12-07-guided-journeys.md`).
 * A visitor reads the e-mails of the runs they started or joined, and in a free visit the ones
 * their own requests wrote to an alias of the demo mailbox (owner's answer 4 of 7 December 2026).
 * Never an address outside the mailbox, never an account of the sign-up nor its code, never
 * another visitor's run. A message is rendered from the same template as a sent one, its code
 * unsealed here only, for the visitor who holds it.
 */
export type MailboxLine = {
  id: string
  to: string
  /** The recipient's name, when the e-mail is to an account (a profile, a created account). */
  toName: string | null
  /** The key of its subject, as BO-92 reads it; null for a template no key names. */
  subjectKey: string | null
  persona: string | null
  app: string
  template: string
  status: string
  runId: string | null
  at: Date
}

/** The newest first; a page of fifty is a mailbox's screen. */
const PAGE = 50

/** The rows a visitor may read: what the list shows and what a message may be opened from. */
async function readable(db: Database, visitor: string, mailbox: string, id?: string) {
  const runs = await heldRuns(db, visitor)
  const signUps = db
    .select({ id: t.timelineEvent.subjectId })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'user'),
        eq(t.timelineEvent.action, 'auth.account_created'),
        sql`${t.timelineEvent.after}->>'by' = ${SIGN_UP_ORIGIN}`,
      ),
    )
  // A sign-in code opens a session: it is read only when it is for the client of a run the visitor
  // holds (point A of the guided journeys), or in a free visit for an account the visitor's own
  // request created (owner's answer 4); never for a profile of the seed nor another visitor's
  // account.
  const clients = runs.length
    ? (
        await db
          .select({ email: t.journeyRun.clientEmail })
          .from(t.journeyRun)
          .where(inArray(t.journeyRun.id, runs))
      ).flatMap((r) => (r.email ? [r.email.toLowerCase()] : []))
    : []
  const ownAccounts = db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(eq(t.appUser.visitorId, visitor))
  const atClient = clients.length
    ? inArray(sql`lower(${t.outboxMessage.recipientAddress})`, clients)
    : undefined
  const rows = await db
    .select()
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.channel, 'email'),
        id ? eq(t.outboxMessage.id, id) : undefined,
        or(
          runs.length > 0 ? inArray(t.outboxMessage.journeyRunId, runs) : sql`false`,
          and(isNull(t.outboxMessage.journeyRunId), eq(t.outboxMessage.visitorId, visitor)),
        ),
        or(
          sql`${t.outboxMessage.template} NOT LIKE 'sign-in.%'`,
          inArray(t.outboxMessage.recipientUserId, ownAccounts),
          atClient,
        ),
        // Never a sign-up's own code, nor an account born of the sign-up, but at a held run's
        // client address: J3 played with the example address (PRD 50, 5.7).
        or(
          atClient,
          and(
            sql`coalesce(${t.outboxMessage.params}->>'origin', '') <> ${SIGN_UP_ORIGIN}`,
            or(
              isNull(t.outboxMessage.recipientUserId),
              sql`${t.outboxMessage.recipientUserId} NOT IN ${signUps}`,
            ),
          ),
        ),
      ),
    )
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(id ? 1 : PAGE)
  // Inside the demo mailbox only: a created account's own address is never shown here.
  return rows.filter((r) => mailbox && insideDemoMailbox(r.recipientAddress, mailbox))
}

/** The list of the visitor's mailbox, newest first (polled while it is open). */
export async function mailboxLines(
  db: Database,
  visitor: string,
  mailbox: string,
): Promise<MailboxLine[]> {
  const rows = await readable(db, visitor, mailbox)
  const users = [...new Set(rows.flatMap((r) => (r.recipientUserId ? [r.recipientUserId] : [])))]
  const names = new Map(
    users.length === 0
      ? []
      : (
          await db
            .select({ id: t.appUser.id, name: t.appUser.displayName })
            .from(t.appUser)
            .where(inArray(t.appUser.id, users))
        ).map((u) => [u.id, u.name]),
  )
  return rows.map((r) => ({
    id: r.id,
    to: r.recipientAddress,
    toName: (r.recipientUserId && names.get(r.recipientUserId)) || null,
    subjectKey: subjectKeyOf(r),
    persona: r.persona,
    app: r.sendingApp,
    template: r.template,
    status: r.status,
    runId: r.journeyRunId,
    at: r.createdAt,
  }))
}

/** One message, rendered as its reader sees it, its code and links in clear. */
export async function mailboxMessage(
  db: Database,
  visitor: string,
  id: string,
  deps: ComposeDeps & { mailbox: string },
): Promise<Outcome<Mail>> {
  const [row] = await readable(db, visitor, deps.mailbox, id)
  if (!row) return notFound()
  try {
    return ok(await composeEmail(row, { ...deps, masked: false }))
  } catch (error) {
    if (error instanceof ComposeError) return notFound()
    throw error
  }
}
