import { randomUUID } from 'node:crypto'
import { and, eq, gte, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { limitOf } from '../demo/limit-value'
import { parisDayStart } from '../outbox/outside'
import { atomically, type Outcome } from '../outcome'
import { SIGN_IN_HELP_CEILING, SIGN_IN_HELP_PER_ADDRESS } from './help-limits'
import { digest } from './secrets'
import { type Audience, type AuthConfig, inboxKey, isEmail, personaOf } from './signIn'

/** The outbox's template of the message, rendered by the code only (`email/compose.ts`). */
export const SIGN_IN_HELP = 'sign_in_help'
/** The timeline row of a message sent, which the caps count. */
export const SIGN_IN_HELP_SENT = 'auth.sign_in_help_sent'
export const MESSAGE_MAX = 2000

export type SignInHelpInput = {
  audience: Audience
  email: string
  message: string
  /** The visitor's IP, as `clientIp` reads it: the caller picks the address, not the IP. */
  ip: string
}

/**
 * « Écrire à 1vest » of « Aide à la connexion »: a message from a visitor who cannot sign in,
 * written to the demo mailbox only, never to the address typed (rule 9: only a created
 * account's address gets mail), so nothing promises a reply. The address and the message go in
 * the e-mail to the demo mailbox, which the back office's log shows without its parameters.
 * Refused: an address that is not one, an empty or too long message (400), a reached cap (429):
 * per address, per IP (the same number, so one visitor cannot spend the day's ceiling by typing
 * new addresses), and over all.
 * Without a demo mailbox nothing can be written: 409, gate `no_mailbox`, said as a failure.
 */
export async function sendSignInHelp(
  db: Database,
  config: Pick<AuthConfig, 'secret' | 'mailbox' | 'now'>,
  input: SignInHelpInput,
): Promise<Outcome<{ sent: true }>> {
  const email = input.email.trim()
  const message = input.message.trim()
  const fields: Record<string, string> = {}
  if (!isEmail(email)) fields.email = 'invalid'
  if (message === '') fields.message = 'required'
  else if (message.length > MESSAGE_MAX) fields.message = 'too_long'
  if (Object.keys(fields).length) return { ok: false, status: 400, error: 'invalid', fields }
  const mailbox = config.mailbox
  if (!mailbox) return { ok: false, status: 409, error: 'gate', gate: 'no_mailbox' }
  const now = config.now?.() ?? new Date()
  // The inbox's keyed digest (#160): what counts, never the address in the timeline.
  const inbox = inboxKey(config, email)
  const ip = digest(config.secret, 'ip', input.ip)
  return atomically(db, async (tx) => {
    // One at a time over all addresses: two messages at once cannot both pass the last place.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${SIGN_IN_HELP_SENT}))`)
    const since = parisDayStart(now)
    const sent = await tx
      .select({
        inbox: sql<string>`${t.timelineEvent.after}->>'inbox'`,
        ip: sql<string | null>`${t.timelineEvent.after}->>'ip'`,
      })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.action, SIGN_IN_HELP_SENT), gte(t.timelineEvent.occurredAt, since)),
      )
    const [perAddress, ceiling] = await Promise.all([
      limitOf(tx, SIGN_IN_HELP_PER_ADDRESS),
      limitOf(tx, SIGN_IN_HELP_CEILING),
    ])
    if (
      sent.length >= ceiling ||
      sent.filter((row) => row.inbox === inbox).length >= perAddress ||
      sent.filter((row) => row.ip === ip).length >= perAddress
    )
      return { ok: false, status: 429, error: 'daily_cap', feature: 'sign_in_help' }
    const id = randomUUID()
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: null,
      recipientAddress: mailbox,
      template: SIGN_IN_HELP,
      persona: personaOf(mailbox, mailbox),
      sendingApp: input.audience,
      params: { locale: 'fr', from: email, message, sentAt: now.toISOString() },
    })
    await tx.insert(t.timelineEvent).values({
      subjectType: 'sign_in_help',
      subjectId: id,
      source: 'system',
      action: SIGN_IN_HELP_SENT,
      after: { audience: input.audience, inbox, ip },
      visibleToClient: 'no',
      occurredAt: now,
    })
    return { ok: true, value: { sent: true } }
  })
}
