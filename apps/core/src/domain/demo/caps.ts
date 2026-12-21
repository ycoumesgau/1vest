import { and, eq, gte, inArray, sql } from 'drizzle-orm'
import { isDemoProfile } from '../account/demo-profile'
import { profileUserIds } from '../auth/demo'
import type { Database } from '../db/client'
import { currentVisitor, UUID } from '../db/context'
import * as t from '../db/schema'
import { inboxOf, insideDemoMailbox } from '../outbox/mailbox'
import {
  CARRIED_PARAMETER,
  type Carried,
  carriedToday,
  parisDayStart,
  SIGN_UP_ORIGIN,
} from '../outbox/outside'
import type { Refusal } from '../outcome'
import { limitOf } from './limit-value'

/**
 * The daily caps of what a session reaches beyond the screens, paid or outbound (issue #160,
 * point 4, and its complement: the same caps for a created account's sessions). Every account of
 * the demo is either a persona anyone opens from the picker or an account created from scratch,
 * so the caps count per account and per day, from midnight in Paris (the « demain » of D0 v93's
 * DemoLimits); a created account at an outside address joins every created account of its
 * inbox, so the variants of one address share it, and one at an alias of the demo mailbox
 * counts alone, as a persona does. Each feature counts the rows it writes: an upload, its
 * signed URL's timeline row, registered or not, since the URL alone lets bytes into storage.
 * Each entry below is a cap set in the CMS (`limit-value.ts`), the code's value standing while
 * none is written there; the dictation takes its own when it is built.
 */
/** The timeline row of a signed upload URL: what the uploads' cap counts. */
export const UPLOAD_PREPARED = 'document.upload_prepared'

/**
 * The timeline row of an automatic reading of a document (a paper form and its mandate, #243;
 * the evidence of « Remplir pour le client », #239; a piece on an item, BO-41): what the
 * readings' cap counts.
 */
export const DOCUMENT_READ = 'subscription.document_read'

/**
 * The timeline row of a turn of Claire (lot 4, #144): a question asked in the chat, the
 * copilot or a video session, each a paid call of the model with its tools.
 */
export const ASSISTANT_TURN = 'assistant.turn'

/** Each feature, its key in the CMS, the code's value, and the timeline row it counts. */
export const CAPS = {
  uploads: { parameter: 'demo.uploads_per_day', fallback: 20, action: UPLOAD_PREPARED },
  // A paper form is read in the adviser's dialog, then again when it is filed; an evidence once.
  readings: { parameter: 'demo.readings_per_day', fallback: 30, action: DOCUMENT_READ },
  // About 0.033 USD a question with tools on Gemini 3.8 Flash, Vertex EU (the inference ADR: 3.25
  // USD per 100, about 6.50 from 1 January 2027): 50 turns, about 1.60 USD per account per day,
  // then 3.25. A proposal: the number is the owner's (a price), asked on #144.
  assistant: { parameter: 'demo.assistant_turns_per_day', fallback: 50, action: ASSISTANT_TURN },
  // INV-91: a five-minute session costs about 1 USD at most (Runway, the video-assistant ADR's
  // rates, [V]), so 3 is about 3 USD per account per day. A proposal, presented to the owner with
  // the assistant's (#395); set in the CMS, changed without code.
  // Per visitor since the guided journeys (owner's answer 2 of 7 December 2026, #824): 2, was 3.
  video_sessions: {
    parameter: 'demo.video_sessions_per_day',
    fallback: 2,
    action: 'assistant.video_session_opened',
  },
  // BO-93's « Resynchroniser »: no price, but each request makes Salesforce read everything
  // again (#390's proposal, 20).
  salesforce_resync: {
    parameter: 'demo.salesforce_resyncs_per_day',
    fallback: 20,
    action: 'salesforce.resync_requested',
  },
  // BO-93's « Resynchroniser » on the screening, the register and push (the owner, 14 December
  // 2026): a screening pass of the owed files (paid queries, under the night's quota), one
  // register call, or the refused pushes queued again. A proposal: 10 a day per account.
  integration_resync: {
    parameter: 'demo.integration_resyncs_per_day',
    fallback: 10,
    action: 'integration.resync_requested',
  },
  // BO-63: a holding's activity translated French to English (Mistral, EU), a short text each.
  // A proposal on #437 (100); the number is the owner's. Agreed on #489.
  translations: {
    parameter: 'demo.translations_per_day',
    fallback: 100,
    action: 'fund_holding.translated',
  },
  // PAR-71: one model call per assembly of a meeting pack or « Régénérer avec les données du
  // jour », about 0.01 to 0.03 USD each on the accepted model: 10 is at most about 0.30 USD per
  // account per day. Agreed on #558; what counts is an assembly that succeeded, a regeneration
  // included (D2 v164, #568 item 6); the service counts the ones running as spent.
  meeting_packs: {
    parameter: 'demo.meeting_packs_per_day',
    fallback: 10,
    action: 'meeting_pack.assembled',
  },
  // PAR-61 « Relire le site » of a real site: up to six requests (the page, two style sheets,
  // three logos tried), each with three redirects at most, and one short call of the reading
  // model (about 0.001 USD); counted before the first request. The seed's reserved site, which
  // sends nothing, is not counted. The owner's numbers (15 December 2026, #1046): 10 a visitor,
  // 200 in all.
  site_readings: {
    parameter: 'demo.site_readings_per_day',
    fallback: 10,
    action: 'firm.site_read',
  },
  // BO-71 « Dépôt en masse »: the owner's numbers on #437 (7 December 2026, « OK pour
  // 200/200 »), each file's signed URL and each file read, per account and per day.
  bulk_files: {
    parameter: 'demo.bulk_files_per_day',
    fallback: 200,
    action: 'document.deposit_file_prepared',
  },
  bulk_readings: {
    parameter: 'demo.bulk_readings_per_day',
    fallback: 200,
    action: 'document.deposit_file_read',
  },
  // INV-105 « Écrire à 1vest »: no price, but each request becomes a Salesforce case (#721,
  // point 11: 20 a day per account).
  contact_requests: {
    parameter: 'demo.contact_requests_per_day',
    fallback: 20,
    action: 'contact_request.created',
  },
  // INV-60 « Une autre société »: each search the public register is asked live (#721, point
  // 27: 30 a day per account; core's number, changed in the CMS).
  company_searches: {
    parameter: 'demo.company_searches_per_day',
    fallback: 30,
    action: 'vehicle.company_searched',
  },
} as const

export type CappedFeature = keyof typeof CAPS

/**
 * The day's ceiling over all visitors (PRD 50, 6.7), which bounds the cost whatever the number of
 * visitors: the owner's answer 2 of 7 December 2026 on #824, about 31 USD a day at worst. Set in
 * the CMS, like the caps. A feature without one counts per
 * account, never per visitor (`capReached`). The live screening keeps its own ceilings (live-screening ADR).
 */
export const CEILINGS = {
  assistant: { parameter: 'demo.assistant_turns_ceiling_per_day', fallback: 400 },
  video_sessions: { parameter: 'demo.video_sessions_ceiling_per_day', fallback: 6 },
  readings: { parameter: 'demo.readings_ceiling_per_day', fallback: 300 },
  meeting_packs: { parameter: 'demo.meeting_packs_ceiling_per_day', fallback: 100 },
  uploads: { parameter: 'demo.uploads_ceiling_per_day', fallback: 300 },
  // INV-60: the owner, 8 December 2026: the 30 searches a day go to each visitor of a shared
  // demo profile, not to the profile; all visitors together, 600 (the register asks no key nor
  // price, but each search is an outbound call).
  company_searches: { parameter: 'demo.company_searches_ceiling_per_day', fallback: 600 },
  // PAR-61 « Relire le site »: per visitor of the shared firm head's profile, as INV-60's
  // searches (an outbound feature, the owner's rule of 8 December 2026); all visitors together,
  // 200 (about 0.20 USD of the model, and the requests). The owner's numbers (15 December 2026).
  site_readings: { parameter: 'demo.site_readings_ceiling_per_day', fallback: 200 },
} as const satisfies Partial<Record<CappedFeature, { parameter: string; fallback: number }>>

/** The keys a carried count uses beside the accounts' ids: a visitor's, and all visitors'. */
export const carriedVisitor = (id: string) => `visitor:${id}`
export const CARRIED_ALL = 'all'

/** The refusal of a capped feature: 429 `{ error: 'daily_cap', feature }` (domain API ADR). */
export const dailyCap = (feature: CappedFeature): Refusal => ({
  ok: false,
  status: 429,
  error: 'daily_cap',
  feature,
})

/** The accounts whose use counts with this one's: itself, and an outside created account's inbox. */
export async function countedWith(
  db: Database,
  userId: string,
  mailbox: string | undefined,
): Promise<string[]> {
  const [user] = await db
    .select({ email: t.appUser.email, audience: t.appUser.audience })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  if (!user || (mailbox && insideDemoMailbox(user.email, mailbox))) return [userId]
  const born = await db
    .select({ id: t.timelineEvent.subjectId })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'user'),
        eq(t.timelineEvent.action, 'auth.account_created'),
        sql`${t.timelineEvent.after}->>'by' = ${SIGN_UP_ORIGIN}`,
      ),
    )
  const signUps = born.map((b) => b.id)
  if (!signUps.includes(userId)) return [userId]
  const inbox = inboxOf(user.email)
  const domain = inbox.slice(inbox.indexOf('@'))
  const siblings = await db
    .select({ id: t.appUser.id, email: t.appUser.email })
    .from(t.appUser)
    .where(
      and(
        inArray(t.appUser.id, signUps),
        sql`lower(${t.appUser.email}) LIKE ${`%${domain === '@gmail.com' ? '@g%mail.com' : domain}`}`,
      ),
    )
  return [userId, ...siblings.filter((s) => inboxOf(s.email) === inbox).map((s) => s.id)]
}

async function capOf(db: Database, feature: CappedFeature): Promise<number> {
  return limitOf(db, CAPS[feature])
}

/**
 * Whether this request has used its day's share of a feature, or all visitors the day's ceiling.
 * The share is the visitor's (PRD 50, 6.7) when a portal's request carries a mark on a profile of
 * the seed, for a feature with a ceiling, in a run or a free visit (the owner, 7 December 2026): a
 * cleared browser gets a new mark, and only the ceiling bounds what new marks spend. Any other
 * request counts per account, as before; an
 * account born of the sign-up keeps its inbox's count (guards ADR), and one a visitor created
 * (an invitation, a staff user) its own.
 */
export async function capReached(
  db: Database,
  userId: string,
  feature: CappedFeature,
  now: Date = new Date(),
  mailbox: string | undefined = process.env.DEMO_MAILBOX,
  /** Uses asked and not yet written, counted as spent (a meeting pack's assembly running). */
  pending = 0,
  visitor: string | null = marked(),
): Promise<boolean> {
  const since = parisDayStart(now)
  const carried = (await carriedToday(db, now))?.[feature]
  const users = await countedWith(db, userId, mailbox)
  const action = CAPS[feature].action
  const cap = await capOf(db, feature)
  if (visitor && feature in CEILINGS && (await isDemoProfile(db, userId))) {
    const [used] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.visitorAction)
      .innerJoin(t.timelineEvent, eq(t.timelineEvent.id, t.visitorAction.eventId))
      .where(
        and(
          eq(t.visitorAction.visitorId, visitor),
          eq(t.visitorAction.action, action),
          gte(t.visitorAction.occurredAt, since),
          sharedProfileActor([...profileUserIds()]),
        ),
      )
    const before = carried?.[carriedVisitor(visitor)] ?? 0
    if ((used?.n ?? 0) + before + pending >= cap) return true
  } else {
    const [used] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, action),
          inArray(t.timelineEvent.actorUserId, users),
          gte(t.timelineEvent.occurredAt, since),
        ),
      )
    const before = users.reduce((n, u) => n + (carried?.[u] ?? 0), 0)
    if ((used?.n ?? 0) + before + pending >= cap) return true
  }
  return ceilingReached(db, feature, now, pending)
}

/**
 * A visitor's share counts what the shared profiles did (`isDemoProfile`, in SQL): a profile of
 * the picker, or an account of the seed. An account a visitor created counts per account, so its
 * actions never spend the share of the visitor whose mark it writes with (`account-mark.ts`).
 */
const sharedProfileActor = (profiles: string[]) =>
  sql`(${t.timelineEvent.actorUserId} = ANY(${sql.param(profiles)}::uuid[]) OR NOT EXISTS (
    SELECT 1 FROM app.timeline_event b WHERE b.subject_type = 'user'
      AND b.subject_id = ${t.timelineEvent.actorUserId} AND b.action = 'auth.account_created'))`

/** The request's visitor mark, when a portal forwarded one, in a run or a free visit. */
const marked = () => {
  const mark = currentVisitor()?.visitor
  return mark && UUID.test(mark) ? mark : null
}

/** Whether all visitors together have used a feature's ceiling of the day (PRD 50, 6.7). */
export async function ceilingReached(
  db: Database,
  feature: CappedFeature,
  now: Date = new Date(),
  pending = 0,
): Promise<boolean> {
  const ceiling = (
    CEILINGS as Partial<Record<CappedFeature, { parameter: string; fallback: number }>>
  )[feature]
  if (!ceiling) return false
  const since = parisDayStart(now)
  const [used] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(t.timelineEvent)
    .where(
      and(eq(t.timelineEvent.action, CAPS[feature].action), gte(t.timelineEvent.occurredAt, since)),
    )
  const before = (await carriedToday(db, now))?.[feature]?.[CARRIED_ALL] ?? 0
  return (used?.n ?? 0) + before + pending >= (await limitOf(db, ceiling))
}

/**
 * The day's use of the caps, read before a reset or a checkpoint empties the tables, then
 * written back after the seed (`seed/index.ts`): the e-mails sent today, in all and outside, and today's
 * uploads per account, which keep their ids for the seed's personas. A created account is gone
 * with the reset, and its count with it.
 */
export async function carriedCaps(
  db: Pick<Database, 'select'>,
  mailbox: string | undefined,
  now: Date = new Date(),
): Promise<Carried> {
  const since = parisDayStart(now)
  const before = await carriedToday(db as Database, now)
  const sent = await db
    .select({ to: t.outboxMessage.recipientAddress })
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.channel, 'email'),
        eq(t.outboxMessage.status, 'sent'),
        gte(t.outboxMessage.sentAt, since),
      ),
    )
  const used = async (feature: CappedFeature) => {
    const counts: Record<string, number> = { ...(before?.[feature] ?? {}) }
    const rows = await db
      .select({ by: t.timelineEvent.actorUserId, n: sql<number>`count(*)::int` })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, CAPS[feature].action),
          gte(t.timelineEvent.occurredAt, since),
        ),
      )
      .groupBy(t.timelineEvent.actorUserId)
    for (const r of rows) if (r.by) counts[r.by] = (counts[r.by] ?? 0) + r.n
    // The ceiling over all visitors counts every row, a machine's or the seed's included.
    counts[CARRIED_ALL] = (counts[CARRIED_ALL] ?? 0) + rows.reduce((n, r) => n + r.n, 0)
    const visitors = await db
      .select({ by: t.visitorAction.visitorId, n: sql<number>`count(*)::int` })
      .from(t.visitorAction)
      .where(
        and(
          eq(t.visitorAction.action, CAPS[feature].action),
          gte(t.visitorAction.occurredAt, since),
        ),
      )
      .groupBy(t.visitorAction.visitorId)
    for (const v of visitors) {
      const key = carriedVisitor(v.by)
      counts[key] = (counts[key] ?? 0) + v.n
    }
    return counts
  }
  return {
    day: since.toISOString(),
    outsideEmails:
      (before?.outsideEmails ?? 0) +
      sent.filter((r) => !(mailbox && insideDemoMailbox(r.to, mailbox))).length,
    emails: (before?.emails ?? 0) + sent.length,
    // Every capped feature, so that a cap added to `CAPS` is carried with it.
    ...(Object.fromEntries(
      await Promise.all(
        (Object.keys(CAPS) as CappedFeature[]).map(async (f) => [f, await used(f)] as const),
      ),
    ) as Record<CappedFeature, Record<string, number>>),
  }
}

export { CARRIED_PARAMETER }
