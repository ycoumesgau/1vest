import { createHash, randomUUID } from 'node:crypto'
import type { LanguageModel } from 'ai'
import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { agreedClasses } from '../access/firm-classes'
import type { ToolContext } from '../assistant/tools'
import type { Database } from '../db/client'
import type { PackSection, PackSectionKind } from '../db/schema'
import * as t from '../db/schema'
import { capReached, dailyCap } from '../demo/caps'
import { parisDay } from '../documents/received'
import { type Storage, StorageUnavailable } from '../documents/storage'
import { printedLogo } from '../firm/brand'
import { firmOfHousehold } from '../households/file'
import {
  atomically,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import { accountLocale } from '../reads/locale'
import { memberOf } from '../remuneration/service'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { notify, record, type Tx, type Writer } from '../write'
import { compose } from './compose'
import { type Facts, factsDigest, hasFacts, readFacts, type SectionPlan, sectionKey } from './facts'
import { firmColor, type PackFacts, packDocument, packFileName, packPage, renderPack } from './pdf'

/**
 * PAR-71 « Dossier de rendez-vous » (#437 step 3; contract agreed on #558; « Régénérer » drawn in
 * D2 v163 `PAR-71-regenerer`). An adviser of the client's firm prepares a pack for a client or a
 * household: the assistant assembles it after the answer, the adviser edits, ticks « J'ai relu
 * ce document », then downloads the PDF or shares it in each client's documents. Every step is a
 * line of the timeline; the adviser's preparation is the firm's, the sharing the client's too.
 */

export const PURPOSES = ['annual_review', 'fund_presentation', 'file_update', 'other'] as const
export type Purpose = (typeof PURPOSES)[number]
export const PURPOSE_TEXT_MAX = 120
/** « Fonds à présenter »: « Trois au plus », in the adviser's order (D2 v164, #568 item 5). */
export const FUNDS_MAX = 3
/** An assembly asked longer ago than this, with no outcome, is read as failed. */
export const STALE_MS = 5 * 60 * 1000
export const SECTION_TEXT_MAX = 2000
export const NOTE_TEXT_MAX = 2000

/** The category of a shared pack's document (« Dossier de rendez-vous »). */
export const PACK_CATEGORY = 'meeting_pack'

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Pack = typeof t.meetingPack.$inferSelect

/** Who a pack is for, as the adviser reads them. */
type Target = {
  firmId: string
  holderId: string | null
  householdId: string | null
  /** The holders whose figures the pack reads: the client's, or every one of the household. */
  holderIds: string[]
  name: string
}

const personName = (p: { firstNames: string | null; lastName: string | null }) =>
  [p.firstNames, p.lastName].filter(Boolean).join(' ')

async function holderNames(db: Database | Tx, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>()
  const rows = await db
    .select({
      id: t.holder.id,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      legalName: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(inArray(t.holder.id, ids))
  return new Map(rows.map((r) => [r.id, r.legalName ?? personName(r)]))
}

/** A client of a firm the adviser belongs to, as PAR-21 reads it; else not found. */
async function clientTarget(db: Database, rights: Rights, id: string): Promise<Outcome<Target>> {
  if (rights.audience !== 'partner' || !ID.test(id)) return notFound()
  const holderId = id.toLowerCase()
  const decision = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!decision.allowed) return notFound()
  const [h] = await db
    .select({ firmId: t.holder.adviserFirmId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!h?.firmId || !memberOf(rights, h.firmId).ok) return notFound()
  const names = await holderNames(db, [holderId])
  return ok({
    firmId: h.firmId,
    holderId,
    householdId: null,
    holderIds: [holderId],
    name: names.get(holderId) ?? '',
  })
}

/** A household of a firm the adviser belongs to, with its subscribers; else not found. */
async function householdTarget(db: Database, rights: Rights, id: string): Promise<Outcome<Target>> {
  const found = await firmOfHousehold(db, rights, id)
  if (!found.ok) return found
  const householdId = id.toLowerCase()
  const holderIds = await householdHolders(db, householdId, found.value.firmId)
  const members = await currentMembers(db, householdId)
  return ok({
    firmId: found.value.firmId,
    holderId: null,
    householdId,
    holderIds,
    name: found.value.name ?? members.map((m) => m.name).join(', '),
  })
}

async function currentMembers(db: Database | Tx, householdId: string) {
  const rows = await db
    .select({
      personId: t.householdMember.personId,
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      civility: t.person.civility,
    })
    .from(t.householdMember)
    .innerJoin(t.person, eq(t.person.id, t.householdMember.personId))
    .where(and(eq(t.householdMember.householdId, householdId), isNull(t.householdMember.endedOn)))
    .orderBy(asc(t.householdMember.startedOn), asc(t.person.lastName))
  return rows.map((r) => ({
    personId: r.personId,
    name: personName(r),
    firstNames: r.firstNames ?? '',
    lastName: r.lastName ?? '',
    // Stored as typed: only « Mme » and « M. » say a gender.
    civility:
      r.civility === 'Mme' ? ('Mme' as const) : r.civility === 'M.' ? ('M.' as const) : null,
  }))
}

/** The pack, if the session reads who it is for; its target. */
async function readable(
  db: Database,
  rights: Rights,
  id: string,
): Promise<Outcome<{ pack: Pack; target: Target }>> {
  if (rights.audience !== 'partner' || !ID.test(id)) return notFound()
  const [pack] = await db.select().from(t.meetingPack).where(eq(t.meetingPack.id, id.toLowerCase()))
  if (!pack) return notFound()
  const target = pack.holderId
    ? await clientTarget(db, rights, pack.holderId)
    : await householdTarget(db, rights, pack.householdId as string)
  if (!target.ok || target.value.firmId !== pack.adviserFirmId) return notFound()
  return ok({ pack, target: target.value })
}

export type Assembly = 'running' | 'done' | 'failed'

/** Running while asked and neither assembled nor failed since, for at most `STALE_MS`. */
export function assemblyOf(
  p: Pick<Pack, 'assemblyRequestedAt' | 'assembledAt' | 'assemblyFailedAt'>,
  now: Date,
): Assembly {
  const asked = p.assemblyRequestedAt.getTime()
  const done = p.assembledAt?.getTime() ?? -1
  const failed = p.assemblyFailedAt?.getTime() ?? -1
  if (done >= asked && done >= failed) return 'done'
  if (failed >= asked) return 'failed'
  if (now.getTime() - asked > STALE_MS) return 'failed'
  return 'running'
}

/** « Le rendez-vous » changed after the last assembly (D2 v164, state 3). */
export const needsRegeneration = (p: Pick<Pack, 'assembledAt' | 'meetingChangedAt'>) =>
  p.assembledAt !== null &&
  p.meetingChangedAt !== null &&
  p.meetingChangedAt.getTime() > p.assembledAt.getTime()

/**
 * The holders each pack was last assembled from, as `holderStates` read them
 * (`meeting_pack.assembled`'s `holders`); absent for a line written before they were recorded.
 */
async function assembledHolders(db: Database | Tx, ids: string[]) {
  const lines = await db
    .select({ id: t.timelineEvent.subjectId, after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'meeting_pack'),
        inArray(t.timelineEvent.subjectId, ids),
        eq(t.timelineEvent.action, 'meeting_pack.assembled'),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.seq))
  const holders = new Map<string, string[] | undefined>()
  for (const l of lines) {
    if (holders.has(l.id)) continue
    const read = (l.after as { holders?: unknown } | null)?.holders
    holders.set(
      l.id,
      Array.isArray(read) && read.every((h) => typeof h === 'string') ? read : undefined,
    )
  }
  return holders
}

/**
 * What decides what a pack may show of each holder: the holder, its person, its firm, its
 * household, and whether the firm reads its direct orders (`directOrdersShown`). Sorted.
 */
async function holderStates(db: Database | Tx, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return []
  const rows = await db
    .select({
      id: t.holder.id,
      personId: t.holder.personId,
      firmId: t.holder.adviserFirmId,
      householdId: t.holder.householdId,
      shown: t.holder.directOrdersShown,
    })
    .from(t.holder)
    .where(inArray(t.holder.id, ids))
  return rows
    .map((h) => [h.id, h.personId ?? '', h.firmId ?? '', h.householdId ?? '', h.shown].join('|'))
    .sort()
}

/**
 * The holders are no longer as the pack was assembled from them (a member left or joined the
 * household, a holder moved or changed person, a client hid their direct orders from the firm):
 * the pack would show what is no longer theirs or the firm's to read, or miss some, so it is
 * regenerated before it is ticked, exported or shared. An assembly recorded before the holders
 * were (`undefined`) counts as changed: one « Régénérer », never a pack filed unseen.
 */
const holdersChanged = (assembled: string[] | undefined, now: string[]) =>
  assembled === undefined ||
  assembled.length !== now.length ||
  assembled.some((h, i) => h !== now[i])

/** The household's holders at the firm now, as an assembly reads them. */
async function householdHolders(db: Database | Tx, householdId: string, firmId: string) {
  const rows = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(and(eq(t.holder.householdId, householdId), eq(t.holder.adviserFirmId, firmId)))
    .orderBy(asc(t.holder.createdAt))
  return rows.map((h) => h.id)
}

export type PackView = {
  id: string
  for: { kind: 'client' | 'household'; id: string; name: string }
  purpose: Purpose
  purposeText: string | null
  language: 'fr' | 'en'
  funds: {
    shareClassId: string
    fundId: string
    fund: string
    shortName: string | null
    shareClass: string
  }[]
  sections: {
    key: string
    kind: PackSectionKind
    shareClassId: string | null
    kept: boolean
    text: string | null
    textByHand: boolean
    /** The day the figures a kept text was written with were read. */
    textFactsOn: string | null
    /** A text written by the adviser whose section's figures changed since (D2 v163, 3). */
    factsChanged: boolean
    facts: Facts
  }[]
  note: string | null
  noteByHand: boolean
  assembly: Assembly
  assembledAt: string | null
  assembledBy: { id: string; name: string } | null
  assemblyFailedAt: string | null
  /** Assembled more than once: the badges of D2 v163 state 2 apply. */
  regenerated: boolean
  /** When « Le rendez-vous » last changed after an assembly (D2 v164, state 3). */
  meetingChangedAt: string | null
  /**
   * « Le rendez-vous », or the holders, changed since the last assembly: ticked, exported and
   * shared once regenerated only.
   */
  needsRegeneration: boolean
  /** The holders are no longer as the pack was assembled from them (`holdersChanged` above). */
  holdersChanged: boolean
  validatedAt: string | null
  validatedBy: { id: string; name: string } | null
  /** « Date du rendez-vous » (D2 v182 14 a, 14 b): `YYYY-MM-DD`, null until set or reviewed. */
  meetingOn: string | null
  /**
   * The annual review recorded from the pack (PAR-71 rule 6), if any: its date, and whether it
   * follows « Date du rendez-vous », or has its own since it was edited elsewhere (D2 v182 14 e).
   */
  review: { on: string; follows: boolean } | null
  createdAt: string
  createdBy: { id: string; name: string }
  /** The last sharing, if any: when, and with whom. */
  shared: { at: string; with: string[] } | null
  /**
   * A household's pack: the members the adviser may choose to share it with (D2 v167, 11 a to
   * 11 c), none chosen beforehand. `holderId` is the holder in their own name, the one the pack
   * is filed for; null when they are a client through companies only (`companies`), never
   * chosen. Empty for a client's pack, which goes to its client.
   */
  /**
   * A household's sharing (D2 v167): the members it may go to, and the companies whose holdings
   * the pack reads, which every recipient sees whoever represents them.
   */
  share: { members: ShareMember[]; companies: string[] }
  /** What « J'ai relu » ticks: changed by any write to the pack. */
  version: string
}

async function packView(db: Database, pack: Pack, target: Target, now: Date): Promise<PackView> {
  const funds = await db
    .select({
      shareClassId: t.meetingPackFund.shareClassId,
      fundId: t.fund.id,
      fund: t.fund.name,
      shortName: t.fund.shortName,
      shareClass: t.shareClass.code,
    })
    .from(t.meetingPackFund)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.meetingPackFund.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(eq(t.meetingPackFund.meetingPackId, pack.id))
    .orderBy(asc(t.meetingPackFund.position))
  const users = [
    pack.createdBy,
    ...(pack.validatedBy ? [pack.validatedBy] : []),
    ...(pack.assembledBy ? [pack.assembledBy] : []),
  ]
  const named = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.appUser)
    .where(inArray(t.appUser.id, users))
  const nameOf = (id: string) => named.find((u) => u.id === id)?.name ?? ''
  const steps = await db
    .select({
      action: t.timelineEvent.action,
      at: t.timelineEvent.occurredAt,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'meeting_pack'),
        eq(t.timelineEvent.subjectId, pack.id),
        inArray(t.timelineEvent.action, ['meeting_pack.assembled', 'meeting_pack.shared']),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.seq))
  const assembled = steps.filter((s) => s.action === 'meeting_pack.assembled').length
  const moved =
    pack.assembledAt !== null &&
    holdersChanged(
      (await assembledHolders(db, [pack.id])).get(pack.id),
      await holderStates(db, target.holderIds),
    )
  const lastShare = steps.find((s) => s.action === 'meeting_pack.shared')
  const shared = lastShare
    ? {
        at: lastShare.at.toISOString(),
        with: steps
          .filter(
            (s) => s.action === 'meeting_pack.shared' && s.at.getTime() === lastShare.at.getTime(),
          )
          .map((s) => String((s.after as { name?: string } | null)?.name ?? ''))
          .reverse(),
      }
    : null
  const reviews = await db
    .select({ on: t.clientReview.reviewedOn, follows: t.clientReview.followsMeeting })
    .from(t.clientReview)
    .where(eq(t.clientReview.meetingPackId, pack.id))
    .orderBy(desc(t.clientReview.followsMeeting), desc(t.clientReview.reviewedOn))
  const members = pack.householdId ? await shareMembers(db, pack, now) : []
  const companies = pack.householdId ? await packCompanies(db, target.holderIds) : []
  return {
    id: pack.id,
    for: target.holderId
      ? { kind: 'client', id: target.holderId, name: target.name }
      : { kind: 'household', id: target.householdId as string, name: target.name },
    purpose: pack.purpose as Purpose,
    purposeText: pack.purposeText,
    language: pack.language,
    funds,
    sections: pack.sections.map((s) => ({
      key: sectionKey(s),
      kind: s.kind,
      shareClassId: s.shareClassId ?? null,
      kept: s.kept,
      text: s.text,
      textByHand: s.textByHand,
      textFactsOn: s.textByHand ? s.textFactsOn : null,
      factsChanged: s.textByHand && s.textFacts !== null && s.textFacts !== s.factsDigest,
      facts: s.facts,
    })),
    note: pack.note,
    noteByHand: pack.noteByHand,
    assembly: assemblyOf(pack, now),
    assembledAt: pack.assembledAt?.toISOString() ?? null,
    assembledBy: pack.assembledBy ? { id: pack.assembledBy, name: nameOf(pack.assembledBy) } : null,
    assemblyFailedAt: pack.assemblyFailedAt?.toISOString() ?? null,
    regenerated: assembled > 1,
    meetingChangedAt: pack.meetingChangedAt?.toISOString() ?? null,
    needsRegeneration: needsRegeneration(pack) || moved,
    holdersChanged: moved,
    share: { members, companies },
    validatedAt: pack.validatedAt?.toISOString() ?? null,
    validatedBy: pack.validatedBy ? { id: pack.validatedBy, name: nameOf(pack.validatedBy) } : null,
    meetingOn: pack.meetingOn,
    // A household's review is one row per member: it follows while every row does.
    review: reviews[0] ? { on: reviews[0].on, follows: reviews.every((r) => r.follows) } : null,
    createdAt: pack.createdAt.toISOString(),
    createdBy: { id: pack.createdBy, name: nameOf(pack.createdBy) },
    shared,
    version: pack.updatedAt.toISOString(),
  }
}

/** `GET /v1/partner/meeting-packs/{id}`: the pack, with its assembly's state. */
export async function getPack(
  db: Database,
  rights: Rights,
  id: string,
  now: Date = new Date(),
): Promise<Outcome<PackView>> {
  const found = await readable(db, rights, id)
  if (!found.ok) return found
  return ok(await packView(db, found.value.pack, found.value.target, now))
}

/**
 * `GET /v1/partner/meeting-packs/{id}` as PAR-71's page reads it: the pack, each section with the
 * figures the PDF prints, and the PDF's cover and page 2's head, from the PDF's own facts.
 */
export async function getPackPage(
  db: Database,
  rights: Rights,
  id: string,
  now: Date = new Date(),
): Promise<Outcome<ReturnType<typeof packPage>>> {
  const found = await readable(db, rights, id)
  if (!found.ok) return found
  const { pack, target } = found.value
  const view = await packView(db, pack, target, now)
  return ok(packPage(await pdfFacts(db, view, pack)))
}

export type PackLine = {
  id: string
  purpose: Purpose
  purposeText: string | null
  /** The presented funds' short names, in order (« Présentation d'un fonds : VCE 3 »). */
  funds: string[]
  assembly: Assembly
  assembledAt: string
  assembledBy: { id: string; name: string }
  validatedAt: string | null
  /** The last sharing; null reads « Brouillon » (D2 v164, item 7). */
  sharedAt: string | null
  needsRegeneration: boolean
}

/**
 * Whether the pack waits for « Régénérer »: « Le rendez-vous » changed since the assembly (D2
 * v164, state 3), or the holders did.
 */
async function waitsForRegeneration(db: Database | Tx, pack: Pack, holderIds: string[]) {
  if (needsRegeneration(pack)) return true
  if (!pack.assembledAt) return false
  return holdersChanged(
    (await assembledHolders(db, [pack.id])).get(pack.id),
    await holderStates(db, holderIds),
  )
}

/**
 * `GET /v1/partner/clients/{id}/meeting-packs` and `…/households/{id}/meeting-packs`: the packs
 * assembled for this client or household, the latest first (D2 v164, item 7). A pack whose
 * first assembly never succeeded is not listed: « Réessayer » runs on its id from the page.
 */
export async function listPacks(
  db: Database,
  rights: Rights,
  of: { holderId: string } | { householdId: string },
  now: Date = new Date(),
): Promise<Outcome<PackLine[]>> {
  const target =
    'holderId' in of
      ? await clientTarget(db, rights, of.holderId)
      : await householdTarget(db, rights, of.householdId)
  if (!target.ok) return target
  const rows = await db
    .select({ pack: t.meetingPack, by: t.appUser.displayName })
    .from(t.meetingPack)
    .innerJoin(t.appUser, eq(t.appUser.id, t.meetingPack.assembledBy))
    .where(
      and(
        eq(t.meetingPack.adviserFirmId, target.value.firmId),
        'holderId' in of
          ? eq(t.meetingPack.holderId, target.value.holderId as string)
          : eq(t.meetingPack.householdId, target.value.householdId as string),
      ),
    )
    .orderBy(desc(t.meetingPack.assembledAt))
  const ids = rows.map((r) => r.pack.id)
  if (ids.length === 0) return ok([])
  const funds = await db
    .select({
      id: t.meetingPackFund.meetingPackId,
      name: t.fund.shortName,
      full: t.fund.name,
    })
    .from(t.meetingPackFund)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.meetingPackFund.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(inArray(t.meetingPackFund.meetingPackId, ids))
    .orderBy(asc(t.meetingPackFund.position))
  const shares = await db
    .select({ id: t.timelineEvent.subjectId, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'meeting_pack'),
        inArray(t.timelineEvent.subjectId, ids),
        eq(t.timelineEvent.action, 'meeting_pack.shared'),
      ),
    )
  const from = await assembledHolders(db, ids)
  const states = await holderStates(db, target.value.holderIds)
  const sharedAt = new Map<string, Date>()
  for (const sh of shares) {
    const was = sharedAt.get(sh.id)
    if (!was || sh.at > was) sharedAt.set(sh.id, sh.at)
  }
  return ok(
    rows.map(({ pack, by }) => ({
      id: pack.id,
      purpose: pack.purpose as Purpose,
      purposeText: pack.purposeText,
      funds: funds.filter((f) => f.id === pack.id).map((f) => f.name ?? f.full),
      assembly: assemblyOf(pack, now),
      assembledAt: (pack.assembledAt as Date).toISOString(),
      assembledBy: { id: pack.assembledBy as string, name: by },
      validatedAt: pack.validatedAt?.toISOString() ?? null,
      sharedAt: sharedAt.get(pack.id)?.toISOString() ?? null,
      needsRegeneration: needsRegeneration(pack) || holdersChanged(from.get(pack.id), states),
    })),
  )
}

/**
 * « Depuis le dernier rendez-vous » (PRD PAR-71, « Votre portefeuille »): the day of the last
 * review held with the client, or with any member of the household, recorded at the firm (PAR-62).
 */
async function lastMeeting(db: Database, pack: Pack): Promise<string | null> {
  let where: ReturnType<typeof eq>
  if (pack.householdId) {
    where = eq(t.clientReview.householdId, pack.householdId)
  } else {
    const [h] = await db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, pack.holderId as string))
    if (!h?.personId) return null
    where = eq(t.clientReview.personId, h.personId)
  }
  const [last] = await db
    .select({ on: t.clientReview.reviewedOn })
    .from(t.clientReview)
    .where(
      and(
        where,
        eq(t.clientReview.adviserFirmId, pack.adviserFirmId),
        eq(t.clientReview.outcome, 'done'),
      ),
    )
    .orderBy(desc(t.clientReview.reviewedOn))
    .limit(1)
  return last?.on ?? null
}

/** The language the client reads: the first holder's account's with one; French when none. */
async function clientLanguage(db: Database, holderIds: string[]): Promise<'fr' | 'en'> {
  // A household's first subscriber may be a company with no account: the first one with one.
  for (const holderId of holderIds) {
    const users = await clientUsers(
      db as unknown as Tx,
      await holderPlace(db as unknown as Tx, holderId),
    )
    for (const id of users) {
      const locale = await accountLocale(db, id)
      if (locale) return locale
    }
  }
  return 'fr'
}

/** The classes a pack may present: open to the firm today, of a fund open for subscription. */
async function presentable(db: Database, firmId: string, ids: string[], now: Date) {
  const agreed = await agreedClasses(db, [firmId], now)
  if (ids.some((id) => !agreed.has(id))) return null
  const rows = await db
    .select({ id: t.shareClass.id, open: t.fund.openForSubscription, status: t.shareClass.status })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(inArray(t.shareClass.id, ids))
  if (rows.length !== ids.length) return null
  return rows.every((r) => r.open && r.status === 'published') ? ids : null
}

/**
 * The classes of a fund that a pack for this client or household may present, as `presentable`
 * accepts them: agreed to the firm today, published, of a fund open for subscription. For the
 * assistant (PAR-70, « Prépare mon rendez-vous »), which names a fund, never a class.
 */
export async function presentableClasses(
  db: Database,
  rights: Rights,
  input: { holderId?: string; householdId?: string },
  fundId: string,
  now: Date,
): Promise<Outcome<{ id: string; code: string }[]>> {
  const target = input.holderId
    ? await clientTarget(db, rights, input.holderId)
    : await householdTarget(db, rights, input.householdId ?? '')
  if (!target.ok) return target
  const agreed = await agreedClasses(db, [target.value.firmId], now)
  const rows = await db
    .select({ id: t.shareClass.id, code: t.shareClass.code })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(
      and(
        eq(t.shareClass.fundId, fundId),
        eq(t.fund.openForSubscription, true),
        eq(t.shareClass.status, 'published'),
      ),
    )
    .orderBy(asc(t.shareClass.code))
  return ok(rows.filter((r) => agreed.has(r.id)))
}

type Meeting = { purpose: Purpose; purposeText: string | null; fundIds: string[] }

/**
 * « Le rendez-vous »'s purpose, its words for « Autre » and the classes it presents, from a
 * request, over what the pack holds (`current`, for `PATCH`): 400 on what cannot be (the house
 * answers 400 for every invalid field, not the request's 422).
 */
async function meetingInput(
  db: Database,
  firmId: string,
  now: Date,
  input: { purpose?: unknown; purposeText?: unknown; fundIds?: unknown },
  current: Meeting | null,
): Promise<Outcome<Meeting>> {
  const purpose = input.purpose === undefined && current ? current.purpose : input.purpose
  if (!(PURPOSES as readonly unknown[]).includes(purpose)) return invalid({ purpose: 'required' })
  let purposeText: string | null = null
  if (purpose === 'other') {
    const asked =
      input.purposeText === undefined && current ? current.purposeText : input.purposeText
    purposeText = typeof asked === 'string' ? asked.trim() : ''
    if (!purposeText) return invalid({ purposeText: 'required' })
    if (purposeText.length > PURPOSE_TEXT_MAX) return invalid({ purposeText: 'too_long' })
  } else if (input.purposeText !== undefined && input.purposeText !== null) {
    return invalid({ purposeText: 'other_only' })
  }
  if (input.fundIds === undefined && current) {
    return ok({ purpose: purpose as Purpose, purposeText, fundIds: current.fundIds })
  }
  const raw = input.fundIds ?? []
  if (!Array.isArray(raw) || raw.some((f) => typeof f !== 'string' || !ID.test(f))) {
    return invalid({ fundIds: 'invalid' })
  }
  const fundIds = [...new Set((raw as string[]).map((f) => f.toLowerCase()))]
  if (fundIds.length > FUNDS_MAX) return invalid({ fundIds: 'too_many' })
  if (fundIds.length > 0 && !(await presentable(db, firmId, fundIds, now))) {
    return invalid({ fundIds: 'not_open' })
  }
  return ok({ purpose: purpose as Purpose, purposeText, fundIds })
}

/**
 * The day's cap (D2 v164, item 6): what counts is an assembly that succeeded
 * (`meeting_pack.assembled`), a regeneration included. Checked when one is asked, under the
 * register's lock, with the assemblies this account asked that are still running counted as
 * spent: assemblies asked together cannot pass it.
 */
async function capped(tx: Tx, w: Writer): Promise<boolean> {
  const asked = await tx
    .select({ id: t.timelineEvent.subjectId, at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, 'meeting_pack.assembly_requested'),
        eq(t.timelineEvent.actorUserId, w.rights.userId),
        gte(t.timelineEvent.occurredAt, new Date(w.now.getTime() - STALE_MS)),
      ),
    )
  let running = 0
  if (asked.length > 0) {
    const packs = await tx
      .select()
      .from(t.meetingPack)
      .where(
        inArray(
          t.meetingPack.id,
          asked.map((a) => a.id),
        ),
      )
    running = packs.filter(
      (p) =>
        assemblyOf(p, w.now) === 'running' &&
        asked.some((a) => a.id === p.id && a.at.getTime() === p.assemblyRequestedAt.getTime()),
    ).length
  }
  return capReached(
    tx as unknown as Database,
    w.rights.userId,
    'meeting_packs',
    w.now,
    undefined,
    running,
  )
}

export type CreateInput = {
  holderId?: unknown
  householdId?: unknown
  purpose?: unknown
  purposeText?: unknown
  fundIds?: unknown
  /** Prepared from the adviser's chat (PAR-70): written on the timeline's line. Never a body's. */
  origin?: { from: 'assistant'; conversationId: string | null }
}

/**
 * `POST /v1/partner/meeting-packs`: a pack for a client or a household of the adviser's firm,
 * its purpose and the classes it presents; its first assembly is asked at once, under the day's
 * cap (429), and runs after the answer (`runAssembly`). The route answers 503 without a model,
 * before this writes anything.
 */
export async function createPack(
  db: Database,
  w: Writer,
  input: CreateInput,
): Promise<Outcome<{ id: string }>> {
  const forHolder = typeof input.holderId === 'string'
  const forHousehold = typeof input.householdId === 'string'
  if (forHolder === forHousehold) return invalid({ for: 'one_of_client_or_household' })
  const target = forHolder
    ? await clientTarget(db, w.rights, input.holderId as string)
    : await householdTarget(db, w.rights, input.householdId as string)
  if (!target.ok) return target
  const meeting = await meetingInput(db, target.value.firmId, w.now, input, null)
  if (!meeting.ok) return meeting
  const { purpose, purposeText, fundIds } = meeting.value
  const id = randomUUID()
  const language = await clientLanguage(db, target.value.holderIds)
  return atomically(db, async (tx) => {
    if (await capped(tx, w)) return dailyCap('meeting_packs')
    await tx.insert(t.meetingPack).values({
      id,
      adviserFirmId: target.value.firmId,
      holderId: target.value.holderId,
      householdId: target.value.householdId,
      purpose,
      purposeText,
      language,
      assemblyRequestedAt: w.now,
      createdBy: w.rights.userId,
      createdAt: w.now,
      updatedAt: w.now,
    })
    if (fundIds.length > 0) {
      await tx
        .insert(t.meetingPackFund)
        .values(
          fundIds.map((shareClassId, position) => ({ meetingPackId: id, shareClassId, position })),
        )
    }
    await record(tx, w, {
      subjectType: 'meeting_pack',
      subjectId: id,
      holderId: target.value.holderId,
      action: 'meeting_pack.created',
      after: {
        for: target.value.holderId ? 'client' : 'household',
        householdId: target.value.householdId,
        purpose,
        fundIds,
        ...(input.origin?.from === 'assistant'
          ? { from: 'assistant', conversationId: input.origin.conversationId }
          : {}),
      },
      staffOnly: true,
    })
    await askAssembly(tx, w, id, target.value.holderId, false)
    return ok({ id })
  })
}

/** An assembly is asked: its running counts against the day's cap until it ends. */
async function askAssembly(tx: Tx, w: Writer, id: string, holderId: string | null, again: boolean) {
  await record(tx, w, {
    subjectType: 'meeting_pack',
    subjectId: id,
    holderId,
    action: 'meeting_pack.assembly_requested',
    after: { again },
    staffOnly: true,
  })
}

/**
 * `POST /v1/partner/meeting-packs/{id}/assemble`, « Régénérer avec les données du jour » (D2
 * v163): asked again under the day's cap; 409 `assembling` while one runs. The row changes only
 * when it succeeds (`runAssembly`).
 */
export async function requestAssembly(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<{ id: string }>> {
  const found = await readable(db, w.rights, id)
  if (!found.ok) return found
  const { pack, target } = found.value
  if (assemblyOf(pack, w.now) === 'running') return gateClosed('assembling')
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select()
      .from(t.meetingPack)
      .where(eq(t.meetingPack.id, pack.id))
      .for('update')
    if (!locked || assemblyOf(locked, w.now) === 'running') return gateClosed('assembling')
    if (await capped(tx, w)) return dailyCap('meeting_packs')
    await tx
      .update(t.meetingPack)
      .set({ assemblyRequestedAt: w.now, updatedAt: w.now })
      .where(eq(t.meetingPack.id, pack.id))
    await askAssembly(tx, w, pack.id, target.holderId, true)
    return ok({ id: pack.id })
  })
}

/** The sections a pack plans: its order once assembled, else PAR-71's, a « Fonds présenté » per class. */
function planOf(pack: Pack, funds: { shareClassId: string; fundId: string }[]): SectionPlan[] {
  const fundOf = new Map(funds.map((f) => [f.shareClassId, f.fundId]))
  const base: SectionPlan[] = [
    { kind: 'portfolio' },
    { kind: 'look_through' },
    { kind: 'fund_life' },
    ...funds.map((f) => ({
      kind: 'fund_presented' as const,
      shareClassId: f.shareClassId,
      fundId: f.fundId,
    })),
    { kind: 'file' },
    { kind: 'next_steps' },
  ]
  if (pack.sections.length === 0) return base
  // The adviser's order; a fund no longer presented leaves (D2 v164, state 3).
  const kept: SectionPlan[] = pack.sections
    .filter((s) => s.kind !== 'fund_presented' || fundOf.has(s.shareClassId ?? ''))
    .map((s) => ({
      kind: s.kind,
      ...(s.shareClassId
        ? { shareClassId: s.shareClassId, fundId: fundOf.get(s.shareClassId) }
        : {}),
    }))
  const have = new Set(kept.map(sectionKey))
  const missing = base.filter((s) => !have.has(sectionKey(s)))
  // A fund added goes after the funds presented, else where PAR-71 places the first one.
  const lastFund = kept.reduce((at, s, i) => (s.kind === 'fund_presented' ? i : at), -1)
  const after = lastFund >= 0 ? lastFund : kept.findIndex((s) => s.kind === 'fund_life')
  const added = missing.filter((s) => s.kind === 'fund_presented')
  const others = missing.filter((s) => s.kind !== 'fund_presented')
  const at = after >= 0 ? after + 1 : kept.length
  return [...kept.slice(0, at), ...added, ...kept.slice(at), ...others]
}

export type AssemblyDeps = {
  model: LanguageModel
  /** The tools' context of the adviser who asked: their rights, their language. */
  tools: ToolContext
}

/**
 * The assembly, after the answer: the figures read with the adviser's rights, the texts the
 * model proposes for what the adviser did not write, then the row replaced in one transaction
 * if no later assembly was asked meanwhile. Kept by a regeneration (D2 v163): the sections'
 * order and ticks, every text by hand and the note by hand, the meeting's fields; cleared: « J'ai
 * relu ». On failure the row stays as it was, but for `assembly_failed_at`.
 */
export async function runAssembly(
  db: Database,
  w: Writer,
  /** Null when the model or the tools are gone since the request: the assembly fails. */
  deps: AssemblyDeps | null,
  id: string,
): Promise<Assembly> {
  const [pack] = await db.select().from(t.meetingPack).where(eq(t.meetingPack.id, id))
  if (!pack) return 'failed'
  const asked = pack.assemblyRequestedAt
  const fail = async () => {
    await atomically(db, async (tx) => {
      const [now] = await tx
        .update(t.meetingPack)
        .set({ assemblyFailedAt: w.now, updatedAt: w.now })
        .where(and(eq(t.meetingPack.id, id), eq(t.meetingPack.assemblyRequestedAt, asked)))
        .returning({ id: t.meetingPack.id })
      if (now) {
        await record(tx, w, {
          subjectType: 'meeting_pack',
          subjectId: id,
          holderId: pack.holderId,
          action: 'meeting_pack.assembly_failed',
          staffOnly: true,
        })
      }
      return ok(null)
    })
    return 'failed' as const
  }
  if (!deps) return await fail()
  try {
    const target = pack.holderId
      ? await clientTarget(db, w.rights, pack.holderId)
      : await householdTarget(db, w.rights, pack.householdId as string)
    if (!target.ok) return await fail()
    // The holders as the facts are read: a change during the assembly is seen after it.
    const states = await holderStates(db, target.value.holderIds)
    const funds = await db
      .select({ shareClassId: t.meetingPackFund.shareClassId, fundId: t.shareClass.fundId })
      .from(t.meetingPackFund)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.meetingPackFund.shareClassId))
      .where(eq(t.meetingPackFund.meetingPackId, id))
      .orderBy(asc(t.meetingPackFund.position))
    const plan = planOf(pack, funds)
    const facts = await readFacts(
      deps.tools,
      target.value.holderIds,
      plan,
      w.now,
      await lastMeeting(db, pack),
    )
    const previous = new Map(pack.sections.map((s) => [sectionKey(s), s]))
    const [adviser] = await db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, pack.createdBy))
    const ask = plan.filter(
      (s) => s.kind !== 'fund_presented' && !previous.get(sectionKey(s))?.textByHand,
    )
    const composed = await compose(deps.model, {
      locale: pack.language,
      today: parisDay(w.now),
      purpose: pack.purpose,
      purposeText: pack.purposeText,
      forName: target.value.name,
      adviser: adviser?.name ?? '',
      sections: ask.map((s) => ({
        key: sectionKey(s),
        kind: s.kind,
        facts: facts.get(sectionKey(s)) ?? null,
      })),
      note: !pack.noteByHand,
    })
    const applied = await atomically(db, async (tx) => {
      const [current] = await tx
        .select()
        .from(t.meetingPack)
        .where(eq(t.meetingPack.id, id))
        .for('update')
      // A later « Régénérer » asked meanwhile: its own run writes.
      if (!current || current.assemblyRequestedAt.getTime() !== asked.getTime()) return ok(false)
      const now = new Map(current.sections.map((s) => [sectionKey(s), s]))
      const sections: PackSection[] = plan.map((p) => {
        const key = sectionKey(p)
        const f = facts.get(key) ?? {}
        const digest = factsDigest(f)
        const was = now.get(key)
        const byHand = Boolean(was?.textByHand)
        return {
          kind: p.kind,
          ...(p.shareClassId ? { shareClassId: p.shareClassId } : {}),
          kept: was ? was.kept : hasFacts(p.kind, facts.get(key) ?? null),
          text: byHand ? (was?.text ?? null) : (composed.texts.get(key) ?? null),
          textByHand: byHand,
          textFacts: byHand ? (was?.textFacts ?? null) : null,
          textFactsOn: byHand ? (was?.textFactsOn ?? null) : null,
          facts: f,
          factsDigest: digest,
        }
      })
      await tx
        .update(t.meetingPack)
        .set({
          sections,
          note: current.noteByHand ? current.note : composed.note,
          assembledAt: w.now,
          assembledBy: w.rights.userId,
          validatedAt: null,
          validatedBy: null,
          updatedAt: w.now,
        })
        .where(eq(t.meetingPack.id, id))
      await record(tx, w, {
        subjectType: 'meeting_pack',
        subjectId: id,
        holderId: current.holderId,
        action: 'meeting_pack.assembled',
        after: {
          again: current.assembledAt !== null,
          sections: sections.map(sectionKey),
          keptByHand: sections.filter((s) => s.textByHand).map(sectionKey),
          noteByHand: current.noteByHand,
          holders: states,
        },
        staffOnly: true,
      })
      return ok(true)
    })
    return applied.ok && applied.value ? 'done' : 'running'
  } catch {
    return await fail()
  }
}

export type EditInput = {
  sections?: unknown
  note?: unknown
  purpose?: unknown
  purposeText?: unknown
  fundIds?: unknown
  holderId?: unknown
  householdId?: unknown
  /** « Date du rendez-vous » (D2 v182): `YYYY-MM-DD`, or null for the day of the review. */
  meetingOn?: unknown
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
/** The first year PAR-62 records a review in (`recordReviews`' `yearOk`). */
const REVIEW_YEAR_MIN = 2020

/**
 * « Date du rendez-vous » as written: a real day, never after today in Paris (D2 v182 14 b), nor
 * before the years an annual review may be recorded in (PAR-62, 2020 on).
 */
function meetingOnInput(value: unknown, now: Date): Outcome<string | null> {
  if (value === null) return ok(null)
  if (
    typeof value !== 'string' ||
    !DAY.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  ) {
    return invalid({ meetingOn: 'invalid' })
  }
  if (Number(value.slice(0, 4)) < REVIEW_YEAR_MIN) return invalid({ meetingOn: 'invalid' })
  // The review records what happened: a meeting to come is dated once it has taken place.
  if (value > parisDay(now)) return invalid({ meetingOn: 'future' })
  return ok(value)
}

/**
 * The annual reviews recorded from the pack follow its new date (D2 v182 14 e). One whose date was
 * changed through PAR-21 or PAR-62 since keeps its own. A date in another year is refused (409
 * `review_other_year`, asked on #826): PAR-62 keeps one review per client and year, and moving it
 * would take it out of a year whose attestation may count it, or onto another review of the new
 * year. Answers how many rows moved.
 */
async function followReviews(
  tx: Tx,
  w: Writer,
  packId: string,
  on: string,
): Promise<Outcome<number>> {
  const rows = await tx
    .select()
    .from(t.clientReview)
    .where(and(eq(t.clientReview.meetingPackId, packId), eq(t.clientReview.followsMeeting, true)))
    .orderBy(asc(t.clientReview.personId))
    .for('update')
  const year = Number(on.slice(0, 4))
  const moved = rows.filter((r) => r.reviewedOn !== on)
  if (moved.some((r) => r.year !== year)) return gateClosed('review_other_year')
  for (const r of moved) {
    await tx
      .update(t.clientReview)
      .set({ reviewedOn: on, updatedAt: w.now })
      .where(eq(t.clientReview.id, r.id))
  }
  // The household's activity, as PAR-62 writes a review: dated, and signed by who changed it.
  const households = [...new Set(moved.map((r) => r.householdId))]
  for (const householdId of households) {
    const mine = moved.filter((r) => r.householdId === householdId)
    const first = mine[0] as (typeof mine)[number]
    await record(tx, w, {
      subjectType: 'household',
      subjectId: householdId,
      action: 'household.review_recorded',
      after: {
        year,
        reviewedOn: on,
        outcome: first.outcome,
        channel: first.channel,
        personIds: mine.map((r) => r.personId),
        report: first.reportDocumentId,
        meetingPackId: packId,
      },
    })
  }
  return ok(moved.length)
}

/** Whether a review recorded from the pack follows its date. */
async function followed(tx: Tx, packId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: t.clientReview.id })
    .from(t.clientReview)
    .where(and(eq(t.clientReview.meetingPackId, packId), eq(t.clientReview.followsMeeting, true)))
    .limit(1)
  return row !== undefined
}

/** The classes a pack presents, in order. */
async function fundIdsOf(db: Database | Tx, id: string) {
  const rows = await db
    .select({ id: t.meetingPackFund.shareClassId })
    .from(t.meetingPackFund)
    .where(eq(t.meetingPackFund.meetingPackId, id))
    .orderBy(asc(t.meetingPackFund.position))
  return rows.map((r) => r.id)
}

/**
 * `PATCH /v1/partner/meeting-packs/{id}`: the sections' order, ticks and texts, « Mot du
 * conseiller », and « Le rendez-vous »'s purpose and funds, never who it is for (400). A text
 * written is the adviser's, with the figures it was written with; an empty one leaves the
 * section with its figures only, proposed again at the next assembly (D2 v163, v164 state 2). A
 * change of the meeting after an assembly is dated: until a regeneration, the pack is not read,
 * exported or shared (D2 v164 state 3). Any change unticks « J'ai relu », but « Date du
 * rendez-vous » alone (D2 v182): no figure depends on it, so it neither unticks nor asks for a
 * regeneration; null gives back the day of the review, or none before it. The reviews recorded
 * from the pack follow it (`followReviews`); `reviewOn` says the date they moved to.
 */
export async function editPack(
  db: Database,
  w: Writer,
  id: string,
  input: EditInput,
): Promise<Outcome<{ id: string; reviewOn: string | null }>> {
  const found = await readable(db, w.rights, id)
  if (!found.ok) return found
  if (input.holderId !== undefined || input.householdId !== undefined) {
    return invalid({ for: 'fixed' })
  }
  const dated = input.meetingOn !== undefined
  const dateOnly =
    dated &&
    [input.sections, input.note, input.purpose, input.purposeText, input.fundIds].every(
      (v) => v === undefined,
    )
  const askedOn = dated ? meetingOnInput(input.meetingOn, w.now) : ok(null)
  if (!askedOn.ok) return askedOn
  if (
    (input.sections !== undefined || input.note !== undefined) &&
    found.value.pack.sections.length === 0
  ) {
    return wrongStatus('not_assembled')
  }
  // The assembly running writes the order and the texts it read: an edit now would be undone.
  // « Date du rendez-vous » is not among them: it changes at any time (D2 v182 14 b).
  if (!dateOnly && assemblyOf(found.value.pack, w.now) === 'running') {
    return gateClosed('assembling')
  }
  const was: Meeting = {
    purpose: found.value.pack.purpose as Purpose,
    purposeText: found.value.pack.purposeText,
    fundIds: await fundIdsOf(db, found.value.pack.id),
  }
  const touched =
    input.purpose !== undefined || input.purposeText !== undefined || input.fundIds !== undefined
  const meeting = touched
    ? await meetingInput(db, found.value.pack.adviserFirmId, w.now, input, was)
    : ok(was)
  if (!meeting.ok) return meeting
  const changed =
    meeting.value.purpose !== was.purpose ||
    meeting.value.purposeText !== was.purposeText ||
    meeting.value.fundIds.join() !== was.fundIds.join()
  type Line = { key: string; kept: boolean; text?: string | null }
  let lines: Line[] | null = null
  if (input.sections !== undefined) {
    if (!Array.isArray(input.sections)) return invalid({ sections: 'invalid' })
    lines = []
    for (const s of input.sections as unknown[]) {
      const l = s as Record<string, unknown>
      if (!l || typeof l.key !== 'string' || typeof l.kept !== 'boolean') {
        return invalid({ sections: 'invalid' })
      }
      if (l.text !== undefined && l.text !== null && typeof l.text !== 'string') {
        return invalid({ sections: 'invalid' })
      }
      const text = typeof l.text === 'string' ? l.text.trim() : l.text
      if (typeof text === 'string' && text.length > SECTION_TEXT_MAX) {
        return invalid({ sections: 'text_too_long' })
      }
      lines.push({ key: l.key, kept: l.kept, ...(text !== undefined ? { text } : {}) })
    }
  }
  let note: string | null | undefined
  if (input.note !== undefined) {
    if (input.note !== null && typeof input.note !== 'string') return invalid({ note: 'invalid' })
    note = typeof input.note === 'string' ? input.note.trim() || null : null
    if (note && note.length > NOTE_TEXT_MAX) return invalid({ note: 'too_long' })
  }
  return atomically(db, async (tx) => {
    const [pack] = await tx
      .select()
      .from(t.meetingPack)
      .where(eq(t.meetingPack.id, found.value.pack.id))
      .for('update')
    if (!pack) return notFound()
    if (!dateOnly && assemblyOf(pack, w.now) === 'running') return gateClosed('assembling')
    // Emptied: the day of the review, or none before it; but a review that follows the date
    // keeps it, so that a later « J'ai relu » never dates the pack apart from its review.
    const meetingOn = dated
      ? (askedOn.value ??
        (pack.validatedAt
          ? parisDay(pack.validatedAt)
          : (await followed(tx, pack.id))
            ? pack.meetingOn
            : null))
      : pack.meetingOn
    const redated = meetingOn !== pack.meetingOn
    let reviewOn: string | null = null
    if (redated && meetingOn) {
      const followed = await followReviews(tx, w, pack.id, meetingOn)
      if (!followed.ok) return followed
      if (followed.value > 0) reviewOn = meetingOn
    }
    if (dateOnly) {
      if (!redated) return ok({ id: pack.id, reviewOn: null })
      await tx
        .update(t.meetingPack)
        .set({ meetingOn, updatedAt: w.now })
        .where(eq(t.meetingPack.id, pack.id))
      await record(tx, w, {
        subjectType: 'meeting_pack',
        subjectId: pack.id,
        holderId: pack.holderId,
        action: 'meeting_pack.edited',
        after: { meetingOn },
        staffOnly: true,
      })
      return ok({ id: pack.id, reviewOn })
    }
    if (changed) {
      await tx.delete(t.meetingPackFund).where(eq(t.meetingPackFund.meetingPackId, pack.id))
      if (meeting.value.fundIds.length > 0) {
        await tx.insert(t.meetingPackFund).values(
          meeting.value.fundIds.map((shareClassId, position) => ({
            meetingPackId: pack.id,
            shareClassId,
            position,
          })),
        )
      }
    }
    const meetingChange = changed
      ? {
          purpose: meeting.value.purpose,
          purposeText: meeting.value.purposeText,
          ...(pack.assembledAt ? { meetingChangedAt: w.now } : {}),
        }
      : {}
    let sections = pack.sections
    const written: string[] = []
    if (lines) {
      const byKey = new Map(pack.sections.map((s) => [sectionKey(s), s]))
      const keys = lines.map((l) => l.key)
      if (
        keys.length !== byKey.size ||
        new Set(keys).size !== keys.length ||
        keys.some((k) => !byKey.has(k))
      ) {
        return invalid({ sections: 'not_the_packs' })
      }
      const on = parisDay(pack.assembledAt ?? w.now)
      sections = lines.map((l) => {
        const s = byKey.get(l.key) as PackSection
        if (l.text === undefined) return { ...s, kept: l.kept }
        // The same text sent back (« Enregistrer » with no change) keeps whose it is: an
        // assistant's text stays marked « IA … » (D2 v163, v164 item 2).
        if (l.text === s.text) return { ...s, kept: l.kept }
        written.push(l.key)
        return l.text
          ? {
              ...s,
              kept: l.kept,
              text: l.text,
              textByHand: true,
              textFacts: s.factsDigest,
              textFactsOn: on,
            }
          : {
              ...s,
              kept: l.kept,
              text: null,
              textByHand: false,
              textFacts: null,
              textFactsOn: null,
            }
      })
    }
    const noteChange =
      note === undefined || note === pack.note ? {} : { note, noteByHand: note !== null }
    await tx
      .update(t.meetingPack)
      .set({
        sections,
        ...noteChange,
        ...meetingChange,
        meetingOn,
        validatedAt: null,
        validatedBy: null,
        updatedAt: w.now,
      })
      .where(eq(t.meetingPack.id, pack.id))
    // The keys changed, never the adviser's words: the pack holds them.
    await record(tx, w, {
      subjectType: 'meeting_pack',
      subjectId: pack.id,
      holderId: pack.holderId,
      action: 'meeting_pack.edited',
      after: {
        order: sections.map(sectionKey),
        kept: sections.filter((s) => s.kept).map(sectionKey),
        texts: written,
        note: 'note' in noteChange ? (noteChange.note === null ? 'cleared' : 'written') : null,
        meeting: changed
          ? { purpose: meeting.value.purpose, fundIds: meeting.value.fundIds }
          : null,
        ...(redated ? { meetingOn } : {}),
      },
      staffOnly: true,
    })
    return ok({ id: pack.id, reviewOn })
  })
}

/**
 * `POST /v1/partner/meeting-packs/{id}/validate` `{ validated }`: « J'ai relu ce document »
 * (PAR-71, rule 4), ticked or unticked; an assembled pack only, not while it assembles.
 */
export async function validatePack(
  db: Database,
  w: Writer,
  id: string,
  /** `version`: the pack's `version` as the adviser read it, required to tick. */
  input: { validated?: unknown; version?: unknown },
): Promise<Outcome<{ id: string; validatedAt: string | null }>> {
  const found = await readable(db, w.rights, id)
  if (!found.ok) return found
  if (typeof input.validated !== 'boolean') return invalid({ validated: 'required' })
  if (input.validated && typeof input.version !== 'string') return invalid({ version: 'required' })
  const { pack } = found.value
  if (pack.sections.length === 0) return wrongStatus('not_assembled')
  if (assemblyOf(pack, w.now) === 'running') return gateClosed('assembling')
  if (input.validated && (await waitsForRegeneration(db, pack, found.value.target.holderIds))) {
    return gateClosed('needs_regeneration')
  }
  return atomically(db, async (tx) => {
    // « J'ai relu » covers the version read: one changed since by anyone (another adviser of the
    // firm, a regeneration) is read again first (PAR-71, rule 4).
    const [locked] = await tx
      .select({ updatedAt: t.meetingPack.updatedAt, meetingOn: t.meetingPack.meetingOn })
      .from(t.meetingPack)
      .where(eq(t.meetingPack.id, pack.id))
      .for('update')
    if (input.validated && locked?.updatedAt.toISOString() !== input.version) {
      return gateClosed('changed')
    }
    await tx
      .update(t.meetingPack)
      .set(
        input.validated
          ? {
              validatedAt: w.now,
              validatedBy: w.rights.userId,
              // « Date du rendez-vous » left empty takes the day of the review (D2 v182 14 b).
              meetingOn: locked?.meetingOn ?? parisDay(w.now),
              updatedAt: w.now,
            }
          : { validatedAt: null, validatedBy: null, updatedAt: w.now },
      )
      .where(eq(t.meetingPack.id, pack.id))
    await record(tx, w, {
      subjectType: 'meeting_pack',
      subjectId: pack.id,
      holderId: pack.holderId,
      action: input.validated ? 'meeting_pack.validated' : 'meeting_pack.unvalidated',
      staffOnly: true,
    })
    return ok({ id: pack.id, validatedAt: input.validated ? w.now.toISOString() : null })
  })
}

/** What the PDF draws: the pack, who it is for, the adviser and the firm. */
async function pdfFacts(
  db: Database,
  view: PackView,
  pack: Pack,
  storage: Storage | null = null,
): Promise<PackFacts> {
  const [firm] = await db
    .select({
      name: t.organisation.legalName,
      status: t.organisation.regulatedStatus,
      number: t.organisation.regulatoryNumber,
      association: t.organisation.professionalAssociation,
      address: t.organisation.contactAddress,
      phone: t.organisation.phone,
      branding: t.organisation.branding,
    })
    .from(t.organisation)
    .where(eq(t.organisation.id, pack.adviserFirmId))

  const [adviser] = await db
    .select({
      name: t.appUser.displayName,
      email: t.appUser.email,
      contactEmail: t.appUser.contactEmail,
      contactPhone: t.appUser.contactPhone,
    })
    .from(t.appUser)
    .where(eq(t.appUser.id, view.validatedBy?.id ?? pack.createdBy))
  return {
    view,
    firm: {
      name: firm?.name ?? '',
      status: firm?.status ?? null,
      number: firm?.number ?? null,
      association: firm?.association ?? null,
      address: firm?.address ?? null,
      phone: firm?.phone ?? null,
      color: firmColor(firm?.branding),
      logo: await printedLogo(firm?.branding, storage),
    },
    adviser: {
      name: adviser?.name ?? '',
      email: adviser?.contactEmail ?? adviser?.email ?? '',
      phone: adviser?.contactPhone ?? null,
    },
    at: pack.validatedAt ?? pack.assembledAt ?? pack.createdAt,
    preparedAt: pack.assembledAt ?? pack.validatedAt ?? pack.createdAt,
  }
}

/**
 * The key information documents a pack says are attached (« Joint : … »): each kept « Fonds
 * présenté »'s, read from the store whole. One that cannot be read stops the PDF: it never says
 * « Joint » without the document.
 */
async function attachedKids(db: Database, storage: Storage, view: PackView) {
  const ids = view.sections
    .filter((s) => s.kept && s.kind === 'fund_presented')
    .map((s) => (s.facts as { kid?: { id?: string } | null }).kid?.id)
    .filter((id): id is string => typeof id === 'string')
  const out: Uint8Array[] = []
  for (const id of ids) {
    const [doc] = await db
      .select({ key: t.document.storageKey })
      .from(t.document)
      .where(eq(t.document.id, id))
    const bytes = doc?.key ? await storage.read(doc.key) : null
    if (!bytes) throw new StorageUnavailable()
    out.push(new Uint8Array(bytes))
  }
  return out
}

/**
 * `GET /v1/partner/meeting-packs/{id}/pdf` (PAR-71, rule 4): once « J'ai relu ce document » is
 * ticked only (409 `not_validated`); the export is written to the timeline before the PDF goes.
 */
export async function exportPack(
  db: Database,
  w: Writer,
  storage: Storage,
  id: string,
): Promise<Outcome<{ bytes: Uint8Array; fileName: string }>> {
  const found = await readable(db, w.rights, id)
  if (!found.ok) return found
  const { pack, target } = found.value
  // « Le rendez-vous », or the holders, changed since the assembly: regenerate first.
  if (await waitsForRegeneration(db, pack, target.holderIds)) {
    return gateClosed('needs_regeneration')
  }
  if (!pack.validatedAt) return gateClosed('not_validated')
  const view = await packView(db, pack, target, w.now)
  const rendered = await renderPack(
    packDocument(await pdfFacts(db, view, pack, storage)),
    await attachedKids(db, storage, view),
  )
  const sha256 = createHash('sha256').update(rendered.bytes).digest('hex')
  const logged = await atomically(db, async (tx) => {
    await record(tx, w, {
      subjectType: 'meeting_pack',
      subjectId: pack.id,
      holderId: pack.holderId,
      action: 'meeting_pack.exported',
      after: { pages: rendered.pages, sha256 },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!logged.ok) return logged
  return ok({ bytes: rendered.bytes, fileName: packFileName(view) })
}

export type ShareAnswer = {
  /** One document per client it was filed for. */
  documents: { holderId: string; name: string; documentId: string }[]
  /** « Point annuel »: the review PAR-62 may record, offered on the screen (rule 6). */
  review: { householdId: string; personIds: string[] } | null
}

export type ShareMember = {
  personId: string
  name: string
  /** For a list of names that share their last name (« Antoine et Corentin Mercadier »). */
  firstNames: string
  lastName: string
  /** « Mme »: the feminine of a text (« Cliente par … seulement », D2 v167 11 c); else null. */
  civility: 'Mme' | 'M.' | null
  holderId: string | null
  companies: string[]
}

/** The companies among the holders a pack reads, by name: their figures are in it. */
async function packCompanies(db: Database | Tx, holderIds: string[]): Promise<string[]> {
  if (holderIds.length === 0) return []
  const rows = await db
    .select({ name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(and(inArray(t.holder.id, holderIds), eq(t.holder.type, 'legal_entity')))
    .orderBy(asc(t.organisation.legalName))
  return [...new Set(rows.map((r) => r.name ?? '').filter(Boolean))]
}

/**
 * The members of a household's pack the adviser may share it with, by the owner's decision of 2
 * December 2026 (#568, #437): a household does not make its members see each other's wealth, so
 * nothing is shared unless the adviser chooses, knowingly, with whom. Each current member who is
 * the firm's client: in their own name (`holderId`, choosable), through the household's companies
 * (`companies`, whose figures the pack shows too), or both. A member through companies only is
 * listed and never choosable: a household's pack never goes to a company's documents (#568 item
 * 10). A member who is not the firm's client is not listed.
 */
async function shareMembers(db: Database | Tx, pack: Pack, now: Date): Promise<ShareMember[]> {
  const householdId = pack.householdId as string
  const members = await currentMembers(db, householdId)
  const own = new Map((await sharedWith(db, pack)).map((h) => [h.personId, h.id] as const))
  const companies = await db
    .select({ personId: t.relationship.fromPersonId, name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .innerJoin(
      t.relationship,
      and(
        eq(t.relationship.toOrganisationId, t.holder.organisationId),
        eq(t.relationship.status, 'validated'),
        inArray(t.relationship.type, [
          'legal_representative',
          'authorised_signatory',
          'beneficial_owner',
        ]),
        // An ended link is no longer one, as the household file reads it.
        or(isNull(t.relationship.endsOn), sql`${t.relationship.endsOn} >= ${parisDay(now)}`),
      ),
    )
    .where(
      and(
        eq(t.holder.householdId, householdId),
        eq(t.holder.adviserFirmId, pack.adviserFirmId),
        eq(t.holder.type, 'legal_entity'),
      ),
    )
  const through = (personId: string) => [
    ...new Set(companies.filter((c) => c.personId === personId).map((c) => c.name ?? '')),
  ]
  return members
    .map((m) => ({
      personId: m.personId,
      name: m.name,
      firstNames: m.firstNames,
      lastName: m.lastName,
      civility: m.civility,
      holderId: own.get(m.personId) ?? null,
      companies: through(m.personId),
    }))
    .filter((m) => m.holderId !== null || m.companies.length > 0)
}

/**
 * The clients a pack may be filed for: the client, or each current member of the household with a
 * holder in their own name at the firm in that household, read now (PAR-71, rule 5; #558). A
 * company of the household, a former member, another household's client: none.
 */
async function sharedWith(tx: Database | Tx, pack: Pack) {
  if (pack.holderId) {
    const [h] = await tx
      .select({ id: t.holder.id, personId: t.holder.personId, householdId: t.holder.householdId })
      .from(t.holder)
      .where(eq(t.holder.id, pack.holderId))
    return h ? [h] : []
  }
  return tx
    .select({ id: t.holder.id, personId: t.holder.personId, householdId: t.holder.householdId })
    .from(t.holder)
    .innerJoin(
      t.householdMember,
      and(
        eq(t.householdMember.personId, t.holder.personId),
        eq(t.householdMember.householdId, pack.householdId as string),
        isNull(t.householdMember.endedOn),
      ),
    )
    .where(
      and(
        eq(t.holder.householdId, pack.householdId as string),
        eq(t.holder.adviserFirmId, pack.adviserFirmId),
        eq(t.holder.type, 'person'),
      ),
    )
    .orderBy(asc(t.householdMember.startedOn))
}

export type ShareInput = { holderIds?: unknown }

/**
 * `POST /v1/partner/meeting-packs/{id}/share`, « Partager dans l'espace du client » (PAR-71, rule
 * 5): once read only; the PDF rendered once and filed as a document in each chosen client's
 * documents, each told by N10 and its line in their history, in the adviser's name. A client's
 * pack goes to its client; a household's to the members the adviser chose (`holderIds`, 400
 * `recipients_required` without one, `not_a_member` for any holder that is not a current member's
 * own at the firm in the household).
 * Sharing again files new documents; a document shared before stays as it was.
 */
export async function sharePack(
  db: Database,
  w: Writer,
  storage: Storage,
  id: string,
  input: ShareInput = {},
): Promise<Outcome<ShareAnswer>> {
  const found = await readable(db, w.rights, id)
  if (!found.ok) return found
  const { pack, target } = found.value
  // A household's pack goes only to the members the adviser chose, none by default (#568, the
  // owner's decision of 2 December 2026); a client's pack goes to its client.
  const chosen = input.holderIds
  if (pack.householdId) {
    if (!Array.isArray(chosen) || chosen.length === 0) {
      return invalid({ holderIds: 'recipients_required' })
    }
    if (chosen.some((h) => typeof h !== 'string' || !ID.test(h))) {
      return invalid({ holderIds: 'not_a_member' })
    }
  } else if (chosen !== undefined) {
    return invalid({ holderIds: 'client_pack' })
  }
  // « Le rendez-vous », or the holders, changed since the assembly: regenerate first.
  if (await waitsForRegeneration(db, pack, target.holderIds)) {
    return gateClosed('needs_regeneration')
  }
  if (!pack.validatedAt) return gateClosed('not_validated')
  const view = await packView(db, pack, target, w.now)
  const doc = packDocument(await pdfFacts(db, view, pack, storage))
  const rendered = await renderPack(doc, await attachedKids(db, storage, view))
  const bytes = Buffer.from(rendered.bytes)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select({ validatedAt: t.meetingPack.validatedAt, updatedAt: t.meetingPack.updatedAt })
      .from(t.meetingPack)
      .where(eq(t.meetingPack.id, pack.id))
      .for('update')
    // Changed since it was rendered (an edit, then « J'ai relu » again): not the version read.
    if (!locked?.validatedAt || locked.updatedAt.getTime() !== pack.updatedAt.getTime()) {
      return gateClosed('not_validated')
    }
    // The holders as they are now, under the register's lock: a member who left since the render
    // would have their positions filed for the others.
    const holdersNow = pack.householdId
      ? await householdHolders(tx, pack.householdId, pack.adviserFirmId)
      : [pack.holderId as string]
    if (
      holdersChanged(
        (await assembledHolders(tx, [pack.id])).get(pack.id),
        await holderStates(tx, holdersNow),
      )
    ) {
      return gateClosed('needs_regeneration')
    }
    const choosable = [
      ...new Map((await sharedWith(tx, pack)).map((h) => [h.id, h] as const)).values(),
    ]
    if (choosable.length === 0) return wrongStatus('no_client')
    let holders = choosable
    if (pack.householdId) {
      const asked = new Set((chosen as string[]).map((h) => h.toLowerCase()))
      holders = choosable.filter((h) => asked.has(h.id))
      // Only members who hold in their own name, now: never a company, a former member, another
      // household's client.
      if (holders.length !== asked.size) return invalid({ holderIds: 'not_a_member' })
    }
    const names = await holderNames(
      tx,
      holders.map((h) => h.id),
    )
    const documents: ShareAnswer['documents'] = []
    for (const h of holders) {
      const documentId = randomUUID()
      const key = `holders/${h.id}/${documentId}`
      await storage.write(key, bytes)
      await tx.insert(t.document).values({
        id: documentId,
        class: 'personal',
        category: PACK_CATEGORY,
        title: doc.title,
        holderId: h.id,
        language: pack.language,
        visibility: 'holder',
        storageKey: key,
        mimeType: 'application/pdf',
        sizeBytes: bytes.length,
        sha256,
        pageCount: rendered.pages,
        source: 'generated',
        uploadedBy: w.rights.userId,
        publishedAt: w.now,
        createdAt: w.now,
      })
      await record(tx, w, {
        subjectType: 'document',
        subjectId: documentId,
        holderId: h.id,
        action: 'document.added',
        after: { category: PACK_CATEGORY, meetingPackId: pack.id },
      })
      const name = names.get(h.id) ?? ''
      await record(tx, w, {
        subjectType: 'meeting_pack',
        subjectId: pack.id,
        holderId: h.id,
        action: 'meeting_pack.shared',
        // Who it is filed for, and with whom it was shared at once: the adviser's choice
        // (#568), in their name (the line's actor).
        after: { documentId, name, with: holders.map((x) => names.get(x.id) ?? '') },
      })
      // N10: "a new document is available", never its name (foundations 10, 12).
      await notify(tx, w, await clientUsers(tx, await holderPlace(tx, h.id)), {
        code: 'N10',
        subjectType: 'document',
        subjectId: documentId,
        target: '/documents',
      })
      documents.push({ holderId: h.id, name, documentId })
    }
    // « Point annuel » (rule 6): the review of the meeting, of every member it was for who holds
    // in their own name, whoever the adviser chose to share it with.
    // Once per person, who may hold twice in the household.
    const people = [...new Set(choosable.flatMap((h) => (h.personId ? [h.personId] : [])))]
    const householdId = pack.householdId ?? holders[0]?.householdId ?? null
    return ok({
      documents,
      review:
        pack.purpose === 'annual_review' && householdId && people.length > 0
          ? { householdId, personIds: people }
          : null,
    })
  })
}
