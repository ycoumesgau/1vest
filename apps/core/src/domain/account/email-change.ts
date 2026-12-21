import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm'
import { digest, newCode, sameDigest, seal } from '../auth/secrets'
import { inboxKey, isEmail, personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { insideDemoMailbox, plainAddress } from '../outbox/mailbox'
import { EMAIL_CHANGE_MODE, outsideCapReached } from '../outbox/outside'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  tooMany,
  wrongStatus,
} from '../outcome'
import { maskAddress } from '../signing/service'
import { record, type Writer } from '../write'
import { isDemoProfile } from './demo-profile'
import { close, isSessionRow } from './sessions'

const VALID_MINUTES = 10
const ATTEMPTS = 3
const ASKS_PER_HOUR = 3

export type EmailChangeConfig = { secret: string; mailbox: string }

const hashOf = (secret: string, id: string, code: string) =>
  digest(secret, 'code', `email-change:${id}:${code}`)

/**
 * INV-100 « Changer d'e-mail »: a code to the new address, which confirms it. A demo profile
 * does not change its address: it is shared, and its address is the demo mailbox's (issue #160;
 * 409 `demo_profile`). An address another account of the same space holds is refused (409
 * `email_taken`). Three asks an hour per account and per inbox; outside the demo mailbox, under
 * the day's cap. Answers the masked address and the end of validity; the code leaves only sealed
 * in the outbox, and to the domain's own caller (`code`), which the route never answers.
 */
export async function requestEmailChange(
  db: Database,
  w: Writer,
  input: Record<string, unknown>,
  config: EmailChangeConfig,
): Promise<Outcome<{ to: string; expiresAt: Date; code: string }>> {
  if (w.onBehalfOfHolderId) return forbidden()
  const email = typeof input.email === 'string' ? input.email.trim() : ''
  if (!isEmail(email)) return invalid({ email: 'invalid' })
  if (await isDemoProfile(db, w.rights.userId)) return wrongStatus('demo_profile')
  const outside = !insideDemoMailbox(email, config.mailbox)
  // Delivery refuses for good an outside address that is not plain: refused here, as the
  // sign-up does, rather than a code that never leaves.
  if (outside && !plainAddress(email)) return invalid({ email: 'invalid' })
  if (outside && (await outsideCapReached(db, config.mailbox, w.now))) {
    return { ok: false, status: 429, error: 'daily_cap', feature: 'outside_emails' }
  }
  const inbox = inboxKey(config, email)
  return atomically(db, async (tx) => {
    const [user] = await tx
      .select({ email: t.appUser.email, locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
      .for('update')
    if (!user) return notFound()
    if (user.email.toLowerCase() === email.toLowerCase()) return invalid({ email: 'same' })
    if (await taken(tx, w, email)) return wrongStatus('email_taken')
    const [asked] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.emailChange)
      .where(
        and(
          eq(t.emailChange.userId, w.rights.userId),
          gt(t.emailChange.createdAt, new Date(w.now.getTime() - 3_600_000)),
        ),
      )
    if ((asked?.n ?? 0) >= ASKS_PER_HOUR) return tooMany()
    // And three an hour to one address, whichever accounts ask: several created accounts never
    // turn the change into a stream of codes to a stranger's inbox.
    // The inbox, as the sign-in counts it (a `+tag` or a Gmail dot is the same inbox), under its
    // lock: two accounts asking at once are counted one after the other.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(1, hashtext(${inbox}))`)
    const [toInbox] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.emailChange)
      .where(
        and(
          eq(t.emailChange.inboxHash, inbox),
          gt(t.emailChange.createdAt, new Date(w.now.getTime() - 3_600_000)),
        ),
      )
    if ((toInbox?.n ?? 0) >= ASKS_PER_HOUR) return tooMany()
    // A new ask ends the earlier ones.
    await tx
      .update(t.emailChange)
      .set({ expiresAt: w.now, attempts: ATTEMPTS })
      .where(
        and(
          eq(t.emailChange.userId, w.rights.userId),
          isNull(t.emailChange.usedAt),
          gt(t.emailChange.expiresAt, w.now),
        ),
      )
    const id = crypto.randomUUID()
    const code = newCode()
    const expiresAt = new Date(w.now.getTime() + VALID_MINUTES * 60_000)
    await tx.insert(t.emailChange).values({
      id,
      userId: w.rights.userId,
      email,
      inboxHash: inbox,
      codeHash: hashOf(config.secret, id, code),
      expiresAt,
      createdAt: w.now,
    })
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: w.rights.userId,
      recipientAddress: email,
      template: 'signature-code',
      persona: personaOf(email),
      sendingApp: w.rights.audience,
      params: {
        locale: user.locale,
        requestedAt: w.now.toISOString(),
        validMinutes: String(VALID_MINUTES),
        mode: EMAIL_CHANGE_MODE,
        sealed: seal(config.secret, { code }),
      },
      createdAt: w.now,
    })
    // The new address stays out of the timeline: the change's row holds it until it is used.
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: 'user.email_change_asked',
      after: { changeId: id },
      staffOnly: true,
    })
    return ok({ to: maskAddress(email), expiresAt, code })
  })
}

async function taken(tx: Pick<Database, 'select'>, w: Writer, email: string): Promise<boolean> {
  const [other] = await tx
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(
      and(
        sql`lower(${t.appUser.email}) = ${email.toLowerCase()}`,
        eq(t.appUser.audience, w.rights.audience),
        ne(t.appUser.id, w.rights.userId),
      ),
    )
    .limit(1)
  return Boolean(other)
}

/**
 * The code received at the new address: the account's address becomes it. A wrong code counts a
 * try, kept although the change is refused; after three, or ten minutes, the code is spent.
 */
export async function confirmEmailChange(
  db: Database,
  w: Writer,
  input: Record<string, unknown>,
  config: EmailChangeConfig,
): Promise<Outcome<{ email: string }>> {
  if (w.onBehalfOfHolderId) return forbidden()
  const code = input.code
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return invalid({ code: 'invalid' })
  type Checked = { email: string } | { refused: 'invalid' | 'attempts' }
  const outcome = await atomically<Checked>(db, async (tx) => {
    const [row] = await tx
      .select()
      .from(t.emailChange)
      .where(eq(t.emailChange.userId, w.rights.userId))
      // Two asks in the same millisecond: the one a later ask ended has its end at that ask.
      .orderBy(desc(t.emailChange.createdAt), desc(t.emailChange.expiresAt))
      .limit(1)
      .for('update')
    if (!row || row.usedAt) return invalid({ code: 'invalid' })
    if (row.attempts >= ATTEMPTS) return invalid({ code: 'attempts' })
    if (row.expiresAt.getTime() <= w.now.getTime()) return invalid({ code: 'expired' })
    if (!sameDigest(row.codeHash, hashOf(config.secret, row.id, code))) {
      const attempts = row.attempts + 1
      await tx.update(t.emailChange).set({ attempts }).where(eq(t.emailChange.id, row.id))
      // The try is kept: the refusal is the answer, not a rollback.
      return ok({ refused: attempts >= ATTEMPTS ? 'attempts' : 'invalid' })
    }
    if (await taken(tx, w, row.email)) return wrongStatus('email_taken')
    await tx.update(t.emailChange).set({ usedAt: w.now }).where(eq(t.emailChange.id, row.id))
    await tx
      .update(t.appUser)
      .set({ email: row.email, updatedAt: w.now })
      .where(eq(t.appUser.id, w.rights.userId))
    // The sign-in moves to the new address: the account's other sessions end, and a code sent
    // to the old address before the change no longer opens one.
    const ended = await tx
      .update(t.session)
      .set({ revokedAt: w.now })
      .where(
        and(
          eq(t.session.userId, w.rights.userId),
          isSessionRow(w.rights.sessionId) ? ne(t.session.id, w.rights.sessionId) : undefined,
          isNull(t.session.revokedAt),
        ),
      )
      .returning({ id: t.session.id })
    await close(
      tx,
      w,
      ended.map((s) => s.id),
      'email_change',
    )
    await tx
      .update(t.signInCode)
      .set({ consumedAt: w.now })
      .where(and(eq(t.signInCode.userId, w.rights.userId), isNull(t.signInCode.consumedAt)))
    await record(tx, w, {
      subjectType: 'user',
      subjectId: w.rights.userId,
      action: 'user.email_changed',
      after: { changeId: row.id },
      staffOnly: true,
    })
    return ok({ email: row.email })
  })
  if (!outcome.ok) return outcome
  return 'refused' in outcome.value ? invalid({ code: outcome.value.refused }) : ok(outcome.value)
}
