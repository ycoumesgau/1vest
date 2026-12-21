import { createHash } from 'node:crypto'
import { catalogue, type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { and, count, eq, gte, isNotNull, isNull, like, lte, sql } from 'drizzle-orm'
import type { PushService, PushTicket } from '../../push/expo'
import { loadRights } from '../access/authorize'
import { isDemoProfile } from '../account/demo-profile'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { limitOf } from '../demo/limit-value'
import { expectedActions } from '../reads/expected'
import type { Delivery, OutboxRow } from './delivery'
import { parisDayStart } from './outside'
import {
  invalidQuietHours,
  isQuiet,
  nextMorning,
  PUSHES_PER_DAY_DEFAULT,
  PUSHES_PER_DAY_PARAMETER,
  QUIET_HOURS_DEFAULT,
  QUIET_HOURS_PARAMETER,
  quietEnd,
  REMINDERS,
  REMINDERS_DEFAULT,
  REMINDERS_PARAMETER,
} from './push-parameters'

/**
 * A push of the mobile app (foundations 12.1, investor PRD 11.2 rule 4), from its outbox row:
 * written with the business change by `notify` (`write/index.ts`), one row per live device with
 * a token, sent here through the push service (`push/expo.ts`).
 *
 * - It says what happened or what is expected, in the recipient's language: the in-app line of
 *   its notice (`portal.notif.*`), which holds no placeholder, so never an amount, a fund or a
 *   document name (rule 9). It opens the notice's page of the investor portal.
 * - No push at night: between `push.quiet_hours` (Paris time, 21 h to 8 h by default) a push
 *   waits until the end of the night, not counted as an attempt.
 * - Reminders are grouped: the reminders (N12) of one device due at once leave as one push,
 *   « 3 actions vous attendent ».
 * - Its badge is the number of actions waiting on the recipient, as the menu counts them.
 * - A loop is held by a daily cap per user (`demo.pushes_per_day`).
 * - Expo answering `DeviceNotRegistered`, on the ticket or later on its receipt, drops the
 *   device's token: the app was removed, or its permission withdrawn.
 * - A demo profile is one user for every visitor (`account/demo-profile.ts`): its push goes only
 *   to a phone seen within the day (`DEMO_DEVICE_HOURS`), so a visitor's phone stops hearing of
 *   others' demos once theirs is over.
 */
export const DEMO_DEVICE_HOURS = 24

/** The notice whose pushes are grouped: the reminder of an action not done. */
export const GROUPED_NOTICE = 'N12'

async function parameter<T>(
  db: Database,
  key: string,
  fallback: T,
  valid: (v: unknown) => boolean,
) {
  const [row] = await db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, key))
  return row && valid(row.value) ? (row.value as T) : fallback
}

/** A relative path of the portal, as the shell accepts it; the home otherwise. */
export function pathOf(target: unknown): string {
  return typeof target === 'string' && /^\/(?![/\\])[^\s]*$/.test(target) ? target : '/'
}

/** The words of a push: one notice's in-app line, or the count of grouped reminders. */
export function pushText(code: string, locale: Locale, grouped: number, subjectType?: string) {
  const title = text('push.title', locale)
  if (grouped > 1)
    return { title, body: text('push.grouped', locale).replace('{{count}}', String(grouped)) }
  // By its code and subject first (#561: N1 for a redemption prepared), then by its code.
  const key = [subjectType ? `portal.notif.${code}.${subjectType}` : null, `portal.notif.${code}`]
    .filter((k): k is string => k !== null)
    .find((k) => k in catalogue(locale))
  const body = text((key ?? 'portal.notif.other') as MessageKey, locale)
  return { title, body }
}

/** The actions waiting on the recipient, as INV-10 lists them (`reads/expected.ts`). */
async function badgeOf(db: Database, userId: string, now: Date): Promise<number> {
  const rights = await loadRights(db, { sessionId: 'push', userId, audience: 'investor' }, now)
  return expectedActions(db, rights, now)
}

/** Drops a device's token: Expo says Apple no longer knows it. */
async function forgetToken(db: Database, deviceId: string, token: string) {
  const dropped = await db
    .update(t.device)
    .set({ pushToken: null })
    .where(and(eq(t.device.id, deviceId), eq(t.device.pushToken, token)))
    .returning({ id: t.device.id })
  return dropped.length > 0
}

/**
 * A short digest of the token a push went to, kept in its provider id
 * (`expo:<ticket>:<tag>`): the receipt then drops that token only. Never the token itself.
 */
export const tokenTag = (token: string) =>
  createHash('sha256').update(token).digest('hex').slice(0, 16)

const unregistered = (ticket: PushTicket) =>
  ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered'

const errorCode = (ticket: PushTicket) =>
  ticket.status === 'error' && /^[A-Za-z]{1,40}$/.test(ticket.details?.error ?? '')
    ? `expo_${(ticket.details?.error ?? '').replace(/[A-Z]/g, (c, i) => (i ? '_' : '') + c.toLowerCase())}`
    : 'expo_error'

/** One push row to Expo. Without a service, pushes are held, as e-mails are without a transport. */
export function makePushDeliver(
  db: Database,
  service: PushService | null,
  clock: () => Date = () => new Date(),
) {
  return async (row: OutboxRow, batch: readonly OutboxRow[] = [row]): Promise<Delivery> => {
    if (!service) return { status: 'held', reason: 'no_push_service' }
    const now = clock()
    // A reminder grouped into another's push of this run already left with it.
    const [current] = await db
      .select({ status: t.outboxMessage.status })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.id, row.id))
    if (current && current.status !== 'pending') return { status: 'grouped' }
    const quiet = await parameter(
      db,
      QUIET_HOURS_PARAMETER,
      QUIET_HOURS_DEFAULT,
      (v) => invalidQuietHours(v) === null,
    )
    if (isQuiet(now, quiet)) return { status: 'deferred', until: quietEnd(now, quiet) }
    const [device] = await db
      .select({ id: t.device.id, token: t.device.pushToken, seen: t.device.lastSeenAt })
      .from(t.device)
      .where(
        and(
          eq(t.device.id, row.recipientAddress),
          eq(t.device.userId, row.recipientUserId as string),
          isNull(t.device.revokedAt),
          isNotNull(t.device.pushToken),
        ),
      )
    if (!device?.token || !row.recipientUserId)
      return { status: 'failed', error: 'no_device', retry: false }
    if (
      (await isDemoProfile(db, row.recipientUserId)) &&
      (device.seen?.getTime() ?? 0) < now.getTime() - DEMO_DEVICE_HOURS * 3_600_000
    ) {
      return { status: 'failed', error: 'demo_device_away', retry: false }
    }
    // A cap of the demo, set in the CMS (`demo/limit-value.ts`).
    const cap = await limitOf(db, {
      parameter: PUSHES_PER_DAY_PARAMETER,
      fallback: PUSHES_PER_DAY_DEFAULT,
    })
    const [sent] = await db
      .select({ n: count() })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.channel, 'push'),
          eq(t.outboxMessage.recipientUserId, row.recipientUserId),
          eq(t.outboxMessage.status, 'sent'),
          gte(t.outboxMessage.sentAt, parisDayStart(now)),
          like(t.outboxMessage.providerMessageId, 'expo:%'),
        ),
      )
    if ((sent?.n ?? 0) >= cap) return { status: 'failed', error: 'daily_cap', retry: false }
    const code = typeof row.params.code === 'string' ? row.params.code : ''
    let grouped: string[] = []
    const reminders = await parameter(db, REMINDERS_PARAMETER, REMINDERS_DEFAULT, (v) =>
      (REMINDERS as readonly unknown[]).includes(v),
    )
    if (code === GROUPED_NOTICE && reminders === 'daily') {
      // One reminder push a day per phone (investor PRD 7, BO-94): a later one waits for the
      // next morning, where it leaves with the others of the night.
      const [already] = await db
        .select({ n: count() })
        .from(t.outboxMessage)
        .where(
          and(
            eq(t.outboxMessage.channel, 'push'),
            eq(t.outboxMessage.recipientAddress, row.recipientAddress),
            eq(t.outboxMessage.template, row.template),
            eq(t.outboxMessage.status, 'sent'),
            gte(t.outboxMessage.sentAt, parisDayStart(now)),
            like(t.outboxMessage.providerMessageId, 'expo:%'),
          ),
        )
      if ((already?.n ?? 0) > 0) return { status: 'deferred', until: nextMorning(now, quiet) }
      // The reminders of this phone that this run claimed: no other run may hold them.
      grouped = batch
        .filter(
          (other) =>
            other.id !== row.id &&
            other.channel === 'push' &&
            other.recipientAddress === row.recipientAddress &&
            other.template === row.template,
        )
        .map((other) => other.id)
    }
    const locale: Locale = row.params.locale === 'en' ? 'en' : 'fr'
    const subjectType =
      typeof row.params.subjectType === 'string' ? row.params.subjectType : undefined
    const { title, body } = pushText(code, locale, grouped.length + 1, subjectType)
    const ticket = await service.send({
      to: device.token,
      title,
      body,
      badge: await badgeOf(db, row.recipientUserId, now),
      sound: 'default',
      // Grouped reminders open the home, where INV-10 lists them all.
      data: { path: grouped.length > 0 ? '/' : pathOf(row.params.target) },
    })
    if (ticket.status === 'ok') {
      // Expo's ticket ids are UUIDs: anything else is not kept, and no receipt is asked for it.
      const ticketId = /^[A-Za-z0-9-]{1,100}$/.test(ticket.id ?? '') ? ticket.id : 'none'
      const id = `expo:${ticketId}:${tokenTag(device.token)}`
      for (const other of grouped) {
        await db
          .update(t.outboxMessage)
          .set({
            status: 'sent',
            sentAt: now,
            providerMessageId: `grouped:${row.id}`,
            lastError: null,
          })
          .where(and(eq(t.outboxMessage.id, other), eq(t.outboxMessage.status, 'pending')))
      }
      return { status: 'sent', providerMessageId: id }
    }
    if (unregistered(ticket)) {
      try {
        await forgetToken(db, device.id, device.token)
      } catch (error) {
        // A query error quotes its parameters, the token among them: its kind only.
        console.error('push token not dropped', error instanceof Error ? error.name : 'unknown')
      }
      return { status: 'failed', error: 'device_not_registered', retry: false }
    }
    const retry = ticket.details?.error === 'MessageRateExceeded'
    return { status: 'failed', error: errorCode(ticket), retry }
  }
}

/** Receipts are asked a while after the send, and no later than Expo keeps them (a day). */
export const RECEIPT_AFTER_MINUTES = 15
const RECEIPT_WITHIN_HOURS = 24

/** Tickets whose receipt this process already read: a receipt is asked once per process. */
const asked = new Set<string>()

/**
 * Reads Expo's receipts of the pushes sent between a day and a quarter of an hour ago, whose
 * device still holds the token they went to (`tokenTag` in the provider id): a
 * `DeviceNotRegistered` drops that token, never a newer one. A sent message is append-only
 * (migration 0001), so nothing marks it: a receipt read is remembered by the process, and asked
 * again only by another, which changes nothing twice.
 */
export async function readPushReceipts(
  db: Database,
  service: PushService | null,
  now = new Date(),
) {
  if (!service) return { read: 0, forgotten: 0 }
  const rows = await db
    .select({
      provider: t.outboxMessage.providerMessageId,
      device: t.device.id,
      token: t.device.pushToken,
    })
    .from(t.outboxMessage)
    .innerJoin(t.device, sql`${t.device.id}::text = ${t.outboxMessage.recipientAddress}`)
    .where(
      and(
        eq(t.outboxMessage.channel, 'push'),
        eq(t.outboxMessage.status, 'sent'),
        like(t.outboxMessage.providerMessageId, 'expo:%:%'),
        isNotNull(t.device.pushToken),
        lte(t.outboxMessage.sentAt, new Date(now.getTime() - RECEIPT_AFTER_MINUTES * 60_000)),
        gte(t.outboxMessage.sentAt, new Date(now.getTime() - RECEIPT_WITHIN_HOURS * 3_600_000)),
      ),
    )
    .orderBy(t.outboxMessage.sentAt)
    .limit(1000)
  const due = rows
    .map((r) => {
      const [, ticket, tag] = (r.provider ?? '').split(':')
      return { ...r, ticket: ticket ?? '', tag }
    })
    .filter(
      (r) =>
        r.ticket &&
        r.ticket !== 'none' &&
        !asked.has(r.ticket) &&
        r.tag === tokenTag(r.token as string),
    )
  if (due.length === 0) return { read: 0, forgotten: 0 }
  const receipts = await service.receipts(due.map((r) => r.ticket))
  let read = 0
  let forgotten = 0
  for (const row of due) {
    const receipt = receipts[row.ticket]
    if (!receipt) continue
    if (asked.size > 10_000) asked.clear()
    asked.add(row.ticket)
    read++
    if (unregistered(receipt) && (await forgetToken(db, row.device, row.token as string))) {
      forgotten++
    }
  }
  return { read, forgotten }
}
