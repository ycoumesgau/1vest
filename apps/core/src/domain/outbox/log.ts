import { and, desc, eq, gte, ilike, inArray, isNull, lt, or } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible } from '../demo/visitors'
import { forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { decode, encode, limitOf, type Page, type PageInput } from '../reads'
import {
  backoffMinutes,
  type Deliver,
  type DeliveryReport,
  deliverPending,
  MAX_ATTEMPTS,
  type OutboxRow,
} from './delivery'
import { shownAddress } from './mailbox'

/**
 * A line of the back office's e-mail log (BO-92): template, recipient, status, date. The sealed
 * code and link of a sign-in never leave the row; only the parameters the e-mail shows in clear
 * are kept (its language, the notice's code and the page it opens). A recipient outside the demo
 * mailbox shows nothing before its « @ » (issue #160): a created account's address is a real
 * person's, and any staff user can be opened by anyone.
 */
export type LogLine = Omit<OutboxRow, 'params'> & {
  params: Record<string, string>
  /** Who the message is for, when it is a user's (an invitation is not yet anyone's). */
  recipient: Recipient | null
  /**
   * A message waiting after a passing failure (D3 v116 `BO-92-emails-attente`): when the last
   * try failed, when the next is due, which try it is and how many there are at most. Null for
   * any other message, and for one being sent right now.
   */
  retry: { failedAt: Date; nextAt: Date; attempt: number; of: number } | null
  /**
   * A message of a guided journey's run (D3 v199 `BO-92-emails-garde`): its journey's code,
   * whether the run has a journey file (J8 and J9 have none), and whether it is to the file's
   * client. Null for any other message.
   */
  run: { journey: string; file: boolean; client: boolean } | null
}

/**
 * The recipient as BO-92 names them: their name, and what makes the line under it (« Cliente »,
 * « Conseiller, Hélianthe Patrimoine », « Middle office »).
 */
export type Recipient = {
  name: string
  audience: (typeof t.audience.enumValues)[number]
  /** The person's civility (« Mme », « M. »), for « Cliente » or « Client »; null if none. */
  civility: string | null
  /** An adviser's firm, the first they still belong to. */
  firm: string | null
  /** A staff member's roles, still held. */
  roles: string[]
}

/**
 * The parameters shown, per kind of template: a sign-in's when it was asked and from what, a
 * notice's code and the page it opens. Any other parameter, the sealed code first, stays out.
 */
const SHOWN_PARAMS: Record<string, readonly string[]> = {
  'sign-in': ['locale', 'requestedAt', 'device', 'validMinutes'],
  // `mode: 'file'` names a file's confirmation code apart from a signature's (its subject).
  'signature-code': ['locale', 'mode'],
  notice: ['locale', 'code', 'target', 'mode'],
  invitation: ['locale', 'validDays', 'mode', 'sentAt'],
  push: ['locale', 'code', 'target'],
}

const shownFor = (template: string) => SHOWN_PARAMS[template.split('.')[0] ?? ''] ?? ['locale']

/**
 * The retry of a pending message that failed once, from the pause `delivery.ts` set: only while
 * that pause runs. A message on its last try is never tried again (the next run fails it). A
 * run's claim sets a lease (15 minutes) longer than any pause (2 then 4 minutes): a wait longer
 * than the pause is a try under way, not a retry. Once the pause is over, the next try waits
 * for a run, at no time that can be said.
 */
function retryOf(row: OutboxRow, now: Date): LogLine['retry'] {
  if (row.status !== 'pending' || !row.lastError || row.attempts < 1 || !row.notBefore) return null
  if (row.attempts >= MAX_ATTEMPTS || row.notBefore <= now) return null
  const failedAt = new Date(row.notBefore.getTime() - backoffMinutes(row.attempts) * 60_000)
  if (failedAt > now) return null
  return { failedAt, nextAt: row.notBefore, attempt: row.attempts + 1, of: MAX_ATTEMPTS }
}

export const logLine = (
  row: OutboxRow,
  mailbox: string | undefined,
  recipient: Recipient | null = null,
  now: Date = new Date(),
  run: { journey: string; clientEmail: string | null } | null = null,
): LogLine => {
  const shown = shownFor(row.template)
  return {
    ...row,
    recipient,
    retry: retryOf(row, now),
    run: run
      ? {
          journey: run.journey,
          file: run.clientEmail !== null,
          client:
            run.clientEmail !== null &&
            run.clientEmail.toLowerCase() === row.recipientAddress.toLowerCase(),
        }
      : null,
    recipientAddress: shownAddress(row.recipientAddress, mailbox),
    params: Object.fromEntries(Object.entries(row.params).filter(([key]) => shown.includes(key))),
  }
}

const STATUSES = t.outboxStatus.enumValues
const CHANNELS = t.notificationChannel.enumValues

async function mayRead(db: Database, rights: Rights) {
  const decision = await authorize(db, rights, 'outbox.read', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

/** The recipients of a page of the log, by user: name, civility, firm and roles. */
export async function recipientsOf(db: Database, userIds: string[]) {
  const ids = [...new Set(userIds)]
  const found = new Map<string, Recipient>()
  if (ids.length === 0) return found
  const users = await db
    .select({
      id: t.appUser.id,
      name: t.appUser.displayName,
      audience: t.appUser.audience,
      civility: t.person.civility,
    })
    .from(t.appUser)
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(inArray(t.appUser.id, ids))
  const firms = await db
    .select({ userId: t.firmMembership.userId, name: t.organisation.legalName })
    .from(t.firmMembership)
    .innerJoin(t.organisation, eq(t.organisation.id, t.firmMembership.adviserFirmId))
    .where(and(inArray(t.firmMembership.userId, ids), isNull(t.firmMembership.revokedAt)))
    .orderBy(t.firmMembership.createdAt)
  const roles = await db
    .select({ userId: t.staffRole.userId, role: t.staffRole.role })
    .from(t.staffRole)
    .where(and(inArray(t.staffRole.userId, ids), isNull(t.staffRole.revokedAt)))
    .orderBy(t.staffRole.createdAt)
  for (const u of users) {
    found.set(u.id, {
      name: u.name,
      audience: u.audience,
      civility: u.civility,
      firm: firms.find((f) => f.userId === u.id)?.name ?? null,
      roles: roles.filter((r) => r.userId === u.id).map((r) => r.role),
    })
  }
  return found
}

/**
 * An ISO time with its offset (`2026-11-29T23:00:00.000Z`), within years Postgres holds; undefined
 * for anything else, which `new Date` would read loosely (« 1 » as 2001) or Postgres refuse.
 */
export function instantOf(text: string): Date | undefined {
  const iso = /^(\d{4})-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(text)
  if (!iso || Number(iso[1]) < 1900) return undefined
  const at = new Date(text)
  return Number.isNaN(at.getTime()) ? undefined : at
}

/** A name typed in the filter, its wildcards taken as letters. */
const likeOf = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

/**
 * The e-mail log (BO-92), newest first: the administrator's and the middle office's. `status`
 * narrows it; `channel` shows the pushes instead of the e-mails; `since` and `until` keep the
 * messages written from the one and before the other; `recipient` keeps those to a user whose
 * name holds it.
 */
export async function listOutbox(
  db: Database,
  rights: Rights,
  input: PageInput & {
    status?: string | null
    channel?: string | null
    /** `DEMO_MAILBOX`: its addresses are shown in clear, any other is masked. */
    mailbox?: string
    /** An ISO time: the messages written from then on. */
    since?: string | null
    /** An ISO time: the messages written before it. */
    until?: string | null
    /** Part of the recipient's name, any case. */
    recipient?: string | null
  } = {},
): Promise<Outcome<Page<LogLine>>> {
  const refusal = await mayRead(db, rights)
  if (refusal) return refusal
  if (input.status && !(STATUSES as readonly string[]).includes(input.status)) {
    return invalid({ status: 'unknown' })
  }
  if (input.channel && !(CHANNELS as readonly string[]).includes(input.channel)) {
    return invalid({ channel: 'unknown' })
  }
  const since = input.since ? instantOf(input.since) : null
  if (since === undefined) return invalid({ since: 'date' })
  const until = input.until ? instantOf(input.until) : null
  if (until === undefined) return invalid({ until: 'date' })
  const name = input.recipient?.trim().slice(0, 100) || null
  const status = (input.status || null) as OutboxRow['status'] | null
  const channel = (input.channel || 'email') as OutboxRow['channel']
  const limit = limitOf(input)
  const after = decode(input.cursor)
  const rows = await db
    .select()
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.channel, channel),
        // The display filter of the guided journeys (PRD 50, 6.2): another visitor's e-mails.
        visible([t.outboxMessage.visitorId]),
        status ? eq(t.outboxMessage.status, status) : undefined,
        since ? gte(t.outboxMessage.createdAt, since) : undefined,
        until ? lt(t.outboxMessage.createdAt, until) : undefined,
        name
          ? inArray(
              t.outboxMessage.recipientUserId,
              db
                .select({ id: t.appUser.id })
                .from(t.appUser)
                .where(ilike(t.appUser.displayName, likeOf(name))),
            )
          : undefined,
        after
          ? or(
              lt(t.outboxMessage.createdAt, after.at),
              and(eq(t.outboxMessage.createdAt, after.at), lt(t.outboxMessage.id, after.id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(t.outboxMessage.createdAt), desc(t.outboxMessage.id))
    .limit(limit + 1)
  const items = rows.slice(0, limit)
  const last = items.at(-1)
  const recipients = await recipientsOf(
    db,
    items.flatMap((row) => (row.recipientUserId ? [row.recipientUserId] : [])),
  )
  const runIds = [...new Set(items.flatMap((row) => (row.journeyRunId ? [row.journeyRunId] : [])))]
  const runs = new Map(
    runIds.length === 0
      ? []
      : (
          await db
            .select({
              id: t.journeyRun.id,
              journey: t.journeyRun.journey,
              clientEmail: t.journeyRun.clientEmail,
            })
            .from(t.journeyRun)
            .where(inArray(t.journeyRun.id, runIds))
        ).map((r) => [r.id, r]),
  )
  return ok({
    items: items.map((row) =>
      logLine(
        row,
        input.mailbox,
        recipients.get(row.recipientUserId ?? '') ?? null,
        undefined,
        runs.get(row.journeyRunId ?? '') ?? null,
      ),
    ),
    next: rows.length > limit && last ? encode(last.createdAt, last.id) : null,
  })
}

/** One message of the log, with the raw row the preview is rendered from (never sent out). */
export async function outboxRow(
  db: Database,
  rights: Rights,
  id: string,
): Promise<Outcome<OutboxRow>> {
  const refusal = await mayRead(db, rights)
  if (refusal) return refusal
  const [row] = await db.select().from(t.outboxMessage).where(eq(t.outboxMessage.id, id))
  return row ? ok(row) : notFound()
}

/** Runs the delivery now, from the back office, as the scheduler does (`schedule.run`). */
export async function runDelivery(
  db: Database,
  rights: Rights,
  deliver: Deliver,
): Promise<Outcome<DeliveryReport>> {
  const decision = await authorize(db, rights, 'schedule.run', { kind: 'house' })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return ok(await deliverPending(db, deliver))
}
