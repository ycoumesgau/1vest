import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import { STAFF_RIGHTS } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleHolder } from '../demo/visitors'
import {
  DEMO_PROVIDER,
  entityPeople,
  PROVIDER_TIMEOUT_MS,
  type ScreeningProvider,
} from '../files/screening'
import { nextPassAt, RESCREEN_DEFAULT, RESCREEN_PARAMETER } from '../files/screening-monitor'
import { notFound, ok } from '../outcome'

/**
 * BO-44 « Criblage » (D3 v172 `BO-44-criblage`, `-etats`, `-relancer`), compliance's only: the
 * scheduled screening and its last pass, the provider's state, the runs with their trigger and
 * their hits, and the holders « Relancer un criblage » can screen.
 */

/** The roles that read the screening monitor: those that decide a hit (compliance). */
export const readsScreening = (rights: Rights) =>
  rights.audience === 'backoffice' &&
  rights.staffRoles.some((role) => STAFF_RIGHTS[role].includes('screening.decide'))

export async function rescreenDays(db: Database) {
  const [row] = await db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, RESCREEN_PARAMETER))
  const value = Number(row?.value)
  return Number.isInteger(value) && value > 0 ? value : RESCREEN_DEFAULT
}

/**
 * Whether the cron's calls can open a run: the scheduler's key provisioned by a production build
 * and not revoked (`2026-12-06-scheduler.md`). Without it every call answers 401: no next pass.
 */
async function schedulerActive(db: Database) {
  const [account] = await db
    .select({ id: t.serviceAccount.id })
    .from(t.serviceAccount)
    .where(and(eq(t.serviceAccount.kind, 'scheduler'), isNull(t.serviceAccount.revokedAt)))
    .limit(1)
  return account !== undefined
}

/**
 * The page's two boxes: the scheduled screening (its rule, its last pass, and its next one where
 * the platform runs it each night: production; elsewhere a pass runs when asked, and none is
 * given) and the provider (its name, whether it is simulated,
 * its last exchange and its last failure, if it came at or after the last run).
 */
export async function getScreening(
  db: Database,
  rights: Rights,
  opts: { provider?: ScreeningProvider; nightly?: boolean; now?: Date } = {},
) {
  if (!readsScreening(rights)) return notFound()
  const provider = opts.provider ?? DEMO_PROVIDER
  const [pass] = await db
    .select()
    .from(t.screeningPass)
    .orderBy(desc(t.screeningPass.startedAt))
    .limit(1)
  const state = await providerState(db, provider)
  return ok({
    schedule: {
      sinceDays: await rescreenDays(db),
      nextPassAt:
        opts.nightly && (await schedulerActive(db)) ? nextPassAt(opts.now ?? new Date()) : null,
      lastPass: pass
        ? {
            id: pass.id,
            startedAt: pass.startedAt,
            due: pass.due,
            screened: pass.screened,
            hits: pass.hits,
            left: pass.due - pass.screened,
            interrupted: pass.interrupted,
            // Not closed: it runs (or it was stopped before it could close).
            running: pass.finishedAt === null,
          }
        : null,
    },
    provider: {
      name: provider.name,
      simulated: provider.simulated === true,
      state: state.state,
      lastExchangeAt: state.lastExchangeAt,
      lastSuccessAt: state.lastSuccessAt,
      listsAsOf: state.listsAsOf,
      lastFailure: state.lastFailure,
      // When the day's ceiling was reached, and whether the caller's own share is spent
      // (« Relancer un criblage »); null for the demonstration's provider, which has none.
      limits: state.limits && {
        dailyReachedAt: state.limits.dailyReachedAt,
        mineReached: state.limits.mineReached,
      },
      timeoutSeconds: Math.round(
        Math.min(provider.timeoutMs ?? PROVIDER_TIMEOUT_MS, PROVIDER_TIMEOUT_MS) / 1000,
      ),
    },
  })
}

/**
 * The provider's state as BO-44's box « Fournisseur » and BO-93's line « Criblage » show it: failed
 * when its last failure came at or after its last run, limited when the day's ceiling is reached,
 * simulated for the demonstration's provider, otherwise connected; its last exchange, last
 * success, the lists it last answered against and its last failure.
 */
export async function providerState(db: Database, provider: ScreeningProvider) {
  const [run] = await db
    .select({ at: sql<Date | null>`max(${t.screeningRun.ranAt})` })
    .from(t.screeningRun)
    .where(eq(t.screeningRun.provider, provider.name))
  // The lists the provider last answered against (#808; D3 v183 `BO-44-criblage`, « Listes du »).
  const [lists] = await db
    .select({ at: t.screeningRun.listsAsOf })
    .from(t.screeningRun)
    .where(and(eq(t.screeningRun.provider, provider.name), isNotNull(t.screeningRun.listsAsOf)))
    .orderBy(desc(t.screeningRun.ranAt))
    .limit(1)
  // The live provider's ceilings (D3 v187 `BO-44-direct-etats`): a ceiling reached is a limit
  // of the demonstration, not a failure of the provider, which still answers. Once the total is
  // spent nothing is drawn yet (#806): the failure stays, as before.
  const limits = (await provider.limits?.()) ?? null
  const [failure] = await db
    .select({ at: t.screeningFailure.at, reason: t.screeningFailure.reason })
    .from(t.screeningFailure)
    .where(
      and(
        eq(t.screeningFailure.provider, provider.name),
        limits?.totalReached ? undefined : ne(t.screeningFailure.reason, 'quota'),
      ),
    )
    .orderBy(desc(t.screeningFailure.at))
    .limit(1)
  const lastSuccessAt = run?.at ? new Date(run.at) : null
  // A pass's runs and its failure share their instant: a failure at that instant came after.
  const failing = failure && (!lastSuccessAt || failure.at >= lastSuccessAt) ? failure : null
  const [lastQuery] = limits
    ? await db
        .select({ at: sql<Date | null>`max(${t.screeningCall.at})` })
        .from(t.screeningCall)
        .where(eq(t.screeningCall.provider, provider.name))
    : []
  return {
    state: failing
      ? ('failed' as const)
      : limits?.dailyReachedAt
        ? ('limited' as const)
        : provider.simulated
          ? ('simulated' as const)
          : ('connected' as const),
    lastExchangeAt:
      [lastSuccessAt, failure?.at ?? null, lastQuery?.at ? new Date(lastQuery.at) : null]
        .filter((d): d is Date => d !== null)
        .sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
    lastSuccessAt,
    listsAsOf: lists?.at ?? null,
    lastFailure: failing ? { at: failing.at, reason: failing.reason } : null,
    limits,
  }
}

export const SCREENING_TRIGGERS = ['file_submitted', 'subscription', 'scheduled', 'manual'] as const
export const RUNS_PER_PAGE = 8

export type RunQuery = {
  subject?: string
  trigger?: string
  result?: string
  since?: Date | null
  until?: Date | null
  pass?: string
  /** The runs of one holder's file (the result of « Relancer un criblage »). */
  holder?: string
  page?: number
  /** Lines a page: 8 (the page), up to 100 (the drawer's result, every subject of one run). */
  perPage?: number
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * « Exécutions »: one line per subject screened, newest first, by subject (a name, or an order's
 * reference), trigger, result, period, or the runs of one pass (« Voir ces criblages »).
 */
export async function getScreeningRuns(db: Database, rights: Rights, q: RunQuery) {
  if (!readsScreening(rights)) return notFound()
  const subjectName = sql<string>`coalesce(${t.organisation.legalName}, ${t.person.firstNames} || ' ' || ${t.person.lastName})`
  const where: SQL[] = []
  const text = q.subject?.trim().slice(0, 100)
  if (text) {
    const like = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
    where.push(or(ilike(subjectName, like), ilike(t.subscription.reference, like)) as SQL)
  }
  if (q.trigger && (SCREENING_TRIGGERS as readonly string[]).includes(q.trigger)) {
    where.push(eq(t.screeningRun.trigger, q.trigger))
  }
  if (q.result === 'hits') where.push(sql`${t.screeningRun.hitCount} > 0`)
  if (q.result === 'none') where.push(eq(t.screeningRun.hitCount, 0))
  if (q.since) where.push(gte(t.screeningRun.ranAt, q.since))
  if (q.until) where.push(lt(t.screeningRun.ranAt, q.until))
  if (q.pass && UUID.test(q.pass)) where.push(eq(t.screeningRun.passId, q.pass))
  if (q.holder && UUID.test(q.holder)) where.push(eq(t.investorFile.holderId, q.holder))
  else {
    // The display filter of the guided journeys (PRD 50, 6.2); one holder's runs are a detail.
    const shown = and(visible([t.subscription.visitorId]), visibleHolder(t.investorFile.holderId))
    if (shown) where.push(shown)
  }
  const filter = where.length > 0 ? and(...where) : undefined
  const base = () =>
    db
      .select({
        id: t.screeningRun.id,
        ranAt: t.screeningRun.ranAt,
        listsAsOf: t.screeningRun.listsAsOf,
        provider: t.screeningRun.provider,
        trigger: t.screeningRun.trigger,
        hitCount: t.screeningRun.hitCount,
        sinceDays: t.screeningRun.sinceDays,
        personId: t.screeningRun.personId,
        organisationId: t.screeningRun.organisationId,
        name: subjectName,
        civility: t.person.civility,
        fileId: t.investorFile.id,
        holderId: t.investorFile.holderId,
        fileStatus: t.investorFile.status,
        nextReviewAt: t.investorFile.nextReviewAt,
        requestedBy: t.screeningRun.requestedBy,
        byName: t.appUser.displayName,
        subscriptionId: t.subscription.id,
        reference: t.subscription.reference,
        subscriptionStatus: t.subscription.status,
        signedAt: t.subscription.signedAt,
        // « Confirmé par le client »: the holder's own act submitted the file at this run's
        // instant (`confirmFile` writes both in one transaction).
        confirmed: sql<boolean>`exists (select 1 from app.timeline_event e where e.subject_type = 'investor_file' and e.subject_id = ${t.screeningRun.investorFileId} and e.action = 'file.confirmed_by_holder' and e.occurred_at = ${t.screeningRun.ranAt})`,
      })
      .from(t.screeningRun)
      .leftJoin(t.person, eq(t.person.id, t.screeningRun.personId))
      .leftJoin(t.organisation, eq(t.organisation.id, t.screeningRun.organisationId))
      .leftJoin(t.investorFile, eq(t.investorFile.id, t.screeningRun.investorFileId))
      .leftJoin(t.appUser, eq(t.appUser.id, t.screeningRun.requestedBy))
      .leftJoin(t.subscription, eq(t.subscription.id, t.screeningRun.subscriptionId))
  const [{ total } = { total: 0 }] = await db
    .select({ total: count() })
    .from(t.screeningRun)
    .leftJoin(t.person, eq(t.person.id, t.screeningRun.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.screeningRun.organisationId))
    .leftJoin(t.subscription, eq(t.subscription.id, t.screeningRun.subscriptionId))
    .leftJoin(t.investorFile, eq(t.investorFile.id, t.screeningRun.investorFileId))
    .where(filter)
  const per = Math.min(100, Math.max(1, Math.floor(q.perPage ?? RUNS_PER_PAGE)))
  const pages = Math.max(1, Math.ceil(total / per))
  const page = Math.min(pages, Math.max(1, Math.floor(q.page ?? 1)))
  const rows = await base()
    .where(filter)
    .orderBy(desc(t.screeningRun.ranAt), t.screeningRun.id)
    .limit(per)
    .offset((page - 1) * per)
  const hits =
    rows.length > 0
      ? await db
          .select({
            id: t.screeningHit.id,
            runId: t.screeningHit.runId,
            decision: t.screeningHit.decision,
            reason: t.screeningHit.reason,
            decidedAt: t.screeningHit.decidedAt,
            name: t.screeningHit.name,
            scoreBp: t.screeningHit.scoreBp,
            // Scenario S-B's namesake beside a live provider's answers: invented.
            example: sql<boolean>`coalesce((${t.screeningHit.details}->>'example')::boolean, false)`,
          })
          .from(t.screeningHit)
          .where(
            inArray(
              t.screeningHit.runId,
              rows.map((r) => r.id),
            ),
          )
          .orderBy(t.screeningHit.createdAt)
      : []
  const today = now().toISOString().slice(0, 10)
  return ok({
    total,
    page,
    perPage: per,
    items: rows.map((r) => ({
      id: r.id,
      ranAt: r.ranAt,
      // BO-44 « contre les listes du … » (#808): the live provider's lists, when read.
      listsAsOf: r.listsAsOf,
      provider: r.provider,
      trigger: r.trigger,
      subject: {
        kind: r.organisationId ? 'organisation' : 'person',
        name: r.name,
        civility: r.organisationId ? null : r.civility,
        holderId: r.holderId,
        fileId: r.fileId,
        fileStatus: r.fileStatus,
        reviewOverdue: Boolean(r.nextReviewAt && r.nextReviewAt < today),
      },
      by: r.requestedBy
        ? { id: r.requestedBy, name: r.byName, isMe: r.requestedBy === rights.userId }
        : null,
      subscription: r.subscriptionId
        ? {
            id: r.subscriptionId,
            reference: r.reference,
            status: r.subscriptionStatus,
            // Signed when it was screened: retail orders are screened at their signature,
            // institutional ones at their KYB, before it.
            signed: Boolean(r.signedAt && new Date(r.signedAt) <= new Date(r.ranAt)),
          }
        : null,
      confirmedByHolder: r.trigger === 'file_submitted' && Boolean(r.confirmed),
      sinceDays: r.sinceDays,
      hitCount: r.hitCount,
      // Every entry of the demonstration's provider is invented (S-B's namesake), as is S-B's
      // beside a live provider's answers: marked « Exemple de démonstration » (D3 v188).
      hits: hits
        .filter((h) => h.runId === r.id)
        .map(({ runId: _, ...h }) => ({
          ...h,
          example: h.example || r.provider !== 'opensanctions',
        })),
    })),
  })
}

const now = () => new Date()

/**
 * « Relancer un criblage », its search (D3 v172 `BO-44-relancer`, states 1, 2, 7): the people and
 * entities that have a file, even a closed one, by name; each with its file, its channel, its
 * last screening and, for an entity, the people screened with it.
 */
export async function searchScreeningSubjects(db: Database, rights: Rights, query: string) {
  if (!readsScreening(rights)) return notFound()
  // Empty: every holder with a file, for the kit's Combobox to search as one types.
  const text = query.trim().slice(0, 100)
  const like = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  const name = sql<string>`coalesce(${t.organisation.legalName}, ${t.person.firstNames} || ' ' || ${t.person.lastName})`
  const firm = sql<string | null>`firm.legal_name`
  const rows = await db
    .select({
      holderId: t.holder.id,
      personId: t.holder.personId,
      organisationId: t.holder.organisationId,
      name,
      civility: t.person.civility,
      channel: t.holder.channelOfOrigin,
      firmName: firm,
      fileId: t.investorFile.id,
      fileStatus: t.investorFile.status,
      approvedAt: t.investorFile.approvedAt,
      vigilanceLevel: t.investorFile.vigilanceLevel,
      nextReviewAt: t.investorFile.nextReviewAt,
    })
    .from(t.holder)
    .innerJoin(
      t.investorFile,
      and(eq(t.investorFile.holderId, t.holder.id), eq(t.investorFile.isCurrent, 'yes')),
    )
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .leftJoin(sql`app.organisation firm`, sql`firm.id = ${t.holder.adviserFirmId}`)
    .where(text ? ilike(name, like) : undefined)
    .orderBy(name)
    .limit(500)
  const fileIds = rows.map((r) => r.fileId)
  const last =
    fileIds.length > 0
      ? await db
          .select({
            fileId: t.screeningRun.investorFileId,
            ranAt: t.screeningRun.ranAt,
            trigger: t.screeningRun.trigger,
            hitCount: t.screeningRun.hitCount,
          })
          .from(t.screeningRun)
          .where(inArray(t.screeningRun.investorFileId, fileIds))
          .orderBy(desc(t.screeningRun.ranAt))
      : []
  const today = now().toISOString().slice(0, 10)
  // An entity's people as its screening takes them (`entityPeople`): the card names who a run
  // screens, no fewer.
  const peopleOf = new Map<string, { name: string; roles: string[] }[]>()
  for (const r of rows) {
    if (!r.organisationId) continue
    const people = await entityPeople(db, now(), { id: r.fileId }, r.organisationId)
    peopleOf.set(
      r.holderId,
      people.map((p) => ({ name: p.name, roles: p.roles })),
    )
  }
  const shaped = rows.map((r) => {
    const run = last.find((l) => l.fileId === r.fileId)
    return {
      holderId: r.holderId,
      kind: r.organisationId ? ('organisation' as const) : ('person' as const),
      name: r.name,
      civility: r.organisationId ? null : r.civility,
      channel: r.channel,
      firmName: r.channel === 'advised' ? r.firmName : null,
      file: {
        id: r.fileId,
        status: r.fileStatus,
        approvedAt: r.approvedAt,
        vigilanceLevel: r.vigilanceLevel,
        nextReviewAt: r.nextReviewAt,
        reviewOverdue: Boolean(r.nextReviewAt && r.nextReviewAt < today),
      },
      // The last run's matches, over every subject it screened (they share its instant).
      lastRun: run
        ? {
            ranAt: run.ranAt,
            trigger: run.trigger,
            hits: last
              .filter((l) => l.fileId === r.fileId && +new Date(l.ranAt) === +new Date(run.ranAt))
              .reduce((n, l) => n + l.hitCount, 0),
          }
        : null,
      people: peopleOf.get(r.holderId) ?? [],
    }
  })
  return ok({
    people: shaped.filter((s) => s.kind === 'person'),
    entities: shaped.filter((s) => s.kind === 'organisation'),
  })
}
