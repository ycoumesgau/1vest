import { and, asc, desc, eq, gte, inArray, isNull, ne, notInArray, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { residenceOf } from '../files/update'
import { commitmentMissingOf } from '../institutional/commitment'
import { SECTIONS, sentAtOf } from '../institutional/entity-file'
import { entityPersons } from '../institutional/entity-persons'
import { controllingOf } from '../institutional/tax-pending'
import { loadGraph } from '../ownership/graph'
import { SHARE_TYPES } from '../ownership/rules'
import { lockRegister } from '../register/lock'
import { FICTITIOUS_IBAN } from '../seed/people'
import { blocksOf, type ExamplePerson, phoneOf, pieceClient, runPerson } from './example'
import { movedAddress, movedTin } from './moved'
import { type PieceClient, renewedPiece } from './pieces'
import { J1_ORDER } from './prepare'
import { LOOKALIKES, RESERVE } from './reserve'
import type { RunGroup } from './run-group'
import type { FileCheck, JourneyStep } from './steps'

/**
 * The file of a journey to play as its guide reads it (PRD 50, 4.1 rule 3 and 6.4): the run's
 * client, their account, their latest order and the possible match of their screening. A step of
 * the journey is validated on this state, whatever path led there, never on the screen.
 */
export type RunFile = {
  holderId: string
  /** The client's account, which signs (« Client du dossier »). */
  userId: string | null
  /** « Hortense Vallauri ». */
  name: string
  firstNames: string
  lastName: string
  /**
   * Whether the client was handed their file: sent to them by the adviser (PAR-24, which invites
   * them), or theirs already (an account that signs for it).
   */
  sentToHolder: boolean
  /** `Mme` or `M.`, as the file's identity says. */
  civility: string
  order: {
    id: string
    status: string
    /** Its share class, which BO-81's example chooses (`:class`). */
    classId: string | null
    attested: boolean
    /** The client's test for it lets the order go on (INV-46, INV-47). */
    tested: boolean
    checked: boolean
    /** An LP team's sections sent but its tax (INV-61, J7's step 1), or the order past them. */
    sectionsSent: boolean
    /** Its graph validated by compliance (BO-42): the persons the tax form names listed (J7). */
    graphValidated: boolean
    /** An LP team's commitment (INV-67, J7): its amount, documents and declarations done. */
    committed: boolean
    /** The signatures given on its subscription form (INV-68, J7's two signatories). */
    signatures: number
  } | null
  /** The match to clear (BO-43): the pending one first, else the last decided. */
  hit: { id: string; pending: boolean } | null
  /**
   * The client's current file and its update (J10, foundations 8.4): since the update last opened,
   * whether the client was reminded and whether they sent it with their code.
   */
  review: {
    id: string
    status: string
    sentToHolder: boolean
    reminded: boolean
    sent: boolean
    /**
     * The new country the client declared in this update (J6, S-E step 1; `openChange`), and
     * whether the contact block already says it (the proof of the new address saved).
     */
    moved: { country: string; saved: boolean } | null
    /** Whether the client declared any change in this update (a new address at home as well). */
    changed: boolean
  } | null
  /**
   * J4 (INV-102, BO-25, PAR-20): the client's latest request to be put in touch with a firm, and
   * whether, now a client of a firm, she shows it her direct orders.
   */
  introduction: { id: string; status: string } | null
  ordersShown: boolean
  /** J5 (INV-26, PAR-21, BO-83): the client's latest redemption request. */
  redemption: { id: string; status: string } | null
}

/** An LP team's order past its KYB, whose commitment the gate held complete (J7). */
const INSTITUTIONAL_PAST: readonly string[] = [
  'compliance_approved',
  'signed',
  'commitment_confirmed',
]
/** An LP team's order signed by as many as its rule asks (INV-68). */
const INSTITUTIONAL_SIGNED: readonly string[] = ['signed', 'commitment_confirmed']

/** A retail order's way, in order: a step past one is past those before it. */
const WAY = [
  'draft',
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
  'units_issued',
] as const
const rank = (status: string) => (WAY as readonly string[]).indexOf(status)
const atLeast = (status: string, from: (typeof WAY)[number]) => rank(status) >= rank(from)

/** The journeys whose client the visitor creates during the run (J2 by PAR-22, J3 by INV-05). */
export const CREATED_IN_RUN: ReadonlySet<string> = new Set(['J2', 'J3'])

/**
 * The run's client: the one its start made, or, on a journey whose client the visitor creates
 * (`CREATED_IN_RUN`), the client its visitor created at the run's address since it started, kept on the run
 * once found (its count of the day's files, `start-cap.ts`, and its pieces read it).
 */
export async function holderOfRun(
  db: Database,
  run: {
    id: string
    journey: string
    holderId: string | null
    clientEmail: string | null
    startedAt: Date
  },
): Promise<string | null> {
  if (run.holderId) return run.holderId
  if (!CREATED_IN_RUN.has(run.journey) || !run.clientEmail) return null
  // The client, if made yet: most reads of a run find none and take no lock.
  const candidate = async (q: Database) => {
    const [found] = await q
      .select({ id: t.holder.id })
      .from(t.holder)
      .innerJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(
        and(
          // J3 is played at the run's address or at the visitor's own (PRD 50, 5.7), never at
          // another run's, and its client is born of a sign-up (INV-05), never typed by an
          // adviser.
          run.journey === 'J3'
            ? sql`${t.holder.channelOfOrigin} = 'direct' AND (lower(${t.person.email}) = lower(${run.clientEmail}) OR NOT EXISTS (SELECT 1 FROM ${t.journeyRun} WHERE lower(${t.journeyRun.clientEmail}) = lower(${t.person.email})))`
            : sql`lower(${t.person.email}) = lower(${run.clientEmail})`,
          gte(t.holder.createdAt, run.startedAt),
          // No other run's client.
          sql`NOT EXISTS (SELECT 1 FROM ${t.journeyRun} WHERE ${t.journeyRun.holderId} = ${t.holder.id})`,
          // Created by the run's visitor or a companion: an address alone adopts no one else's.
          sql`${t.holder.visitorId} IN (SELECT ${t.journeyRun.visitorId} FROM ${t.journeyRun} WHERE ${t.journeyRun.id} = ${run.id} UNION SELECT ${t.journeyRunMember.visitorId} FROM ${t.journeyRunMember} WHERE ${t.journeyRunMember.runId} = ${run.id})`,
        ),
      )
      .orderBy(asc(t.holder.createdAt))
      .limit(1)
    return found?.id ?? null
  }
  if (!(await candidate(db))) return null
  // Then one adoption at a time, under the chain's lock: two runs, or two reads of one, never
  // take the same client.
  return db.transaction(async (tx) => {
    await lockRegister(tx)
    const q = tx as unknown as Database
    const [held] = await q
      .select({ holderId: t.journeyRun.holderId })
      .from(t.journeyRun)
      .where(eq(t.journeyRun.id, run.id))
    if (held?.holderId) return held.holderId
    const found = await candidate(q)
    if (!found) return null
    await q
      .update(t.journeyRun)
      .set({ holderId: found })
      .where(and(eq(t.journeyRun.id, run.id), isNull(t.journeyRun.holderId)))
    return found
  })
}

/** The file of a run, or null when it has none (an exploration, J8 and J9). */
export async function runFileOf(
  db: Database,
  run: { holderId: string | null },
): Promise<RunFile | null> {
  if (!run.holderId) return null
  const holderId = run.holderId
  const [person] = await db
    .select({
      firstNames: t.person.firstNames,
      lastName: t.person.lastName,
      civility: t.person.civility,
    })
    .from(t.holder)
    .innerJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(eq(t.holder.id, holderId))
  const [grant] = await db
    .select({ userId: t.accessGrant.userId })
    .from(t.accessGrant)
    .where(
      and(
        eq(t.accessGrant.holderId, holderId),
        eq(t.accessGrant.role, 'signatory'),
        isNull(t.accessGrant.revokedAt),
      ),
    )
    .limit(1)
  // The order the journey follows: the latest of the client's not cancelled.
  const [order] = await db
    .select({
      id: t.subscription.id,
      status: t.subscription.status,
      classId: t.subscription.shareClassId,
      checkedAt: t.subscription.middleOfficeCheckedAt,
    })
    .from(t.subscription)
    .where(and(eq(t.subscription.holderId, holderId), ne(t.subscription.status, 'cancelled')))
    .orderBy(desc(t.subscription.createdAt))
    .limit(1)
  // The order's suitability: the adviser's attestation (J1), or the client's test (J3, INV-46).
  const suited = order
    ? await db
        .select({
          type: t.suitability.type,
          result: t.suitability.result,
          acknowledged: t.suitability.warningAcknowledgedAt,
        })
        .from(t.suitability)
        .where(eq(t.suitability.subscriptionId, order.id))
    : []
  const attested = suited.some((s) => s.type === 'adviser_attestation')
  // A result that lets the order go on (INV-47): appropriate, or a warning she acknowledged.
  const tested = suited.some(
    (s) =>
      s.type === 'appropriateness_test' &&
      (s.result === 'appropriate' || (s.result === 'warning' && s.acknowledged !== null)),
  )
  // An LP team's order (J7): its commitment complete, and the signatures given.
  const [institutional] = order
    ? await db
        .select()
        .from(t.subscription)
        .where(and(eq(t.subscription.id, order.id), eq(t.subscription.channel, 'institutional')))
    : []
  const committed = institutional
    ? INSTITUTIONAL_PAST.includes(institutional.status) ||
      (institutional.status === 'kyb_in_progress' &&
        (await commitmentMissingOf(db, institutional)).length === 0)
    : false
  // J7's first steps: the sections the visitor sends before the tax (« Détention et contrôle »
  // the start's), then the graph compliance validates, which INV-65 waits on (`controllingOf`).
  const sent = institutional ? await sentAtOf(db, institutional.id) : new Map()
  const sectionsSent =
    institutional !== undefined &&
    (institutional.status !== 'kyb_in_progress' ||
      SECTIONS.every((s) => s === 'tax' || sent.has(s)))
  const [current] = institutional
    ? await db
        .select({ id: t.investorFile.id })
        .from(t.investorFile)
        .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
    : []
  // Validated as the step asks: INV-65's persons listed, and no holding the team declared or the
  // reading proposed left undecided (one link accepted is enough for INV-65, not for the step:
  // the replay after #1255).
  const graphValidated =
    institutional !== undefined &&
    (institutional.status !== 'kyb_in_progress' ||
      (current !== undefined &&
        (await controllingOf(db, holderId, current.id, new Date())).state === 'list' &&
        (await sharesDecided(db, holderId))))
  const signatures = institutional
    ? (
        await db
          .select({ id: t.signature.id })
          .from(t.signature)
          .where(
            and(
              eq(t.signature.subscriptionId, institutional.id),
              eq(t.signature.subject, 'subscription_form'),
            ),
          )
      ).length
    : 0
  const hits = await db
    .select({ id: t.screeningHit.id, decision: t.screeningHit.decision })
    .from(t.screeningHit)
    .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.screeningRun.investorFileId))
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
    .orderBy(desc(t.screeningHit.createdAt))
  const hit = hits.find((h) => h.decision === 'pending') ?? hits[0]
  const review = await reviewOf(db, holderId)
  const [introduction] = await db
    .select({ id: t.adviserIntroduction.id, status: t.adviserIntroduction.status })
    .from(t.adviserIntroduction)
    .where(eq(t.adviserIntroduction.holderId, holderId))
    .orderBy(desc(t.adviserIntroduction.requestedAt))
    .limit(1)
  const [place] = await db
    .select({ firm: t.holder.adviserFirmId, shown: t.holder.directOrdersShown })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  const [redemption] = await db
    .select({ id: t.redemptionRequest.id, status: t.redemptionRequest.status })
    .from(t.redemptionRequest)
    .where(
      and(eq(t.redemptionRequest.holderId, holderId), ne(t.redemptionRequest.status, 'cancelled')),
    )
    .orderBy(desc(t.redemptionRequest.createdAt))
    .limit(1)
  return {
    review,
    redemption: redemption ?? null,
    introduction: introduction ?? null,
    ordersShown: Boolean(place?.firm) && Boolean(place?.shown),
    holderId,
    userId: grant?.userId ?? null,
    name: person ? `${person.firstNames} ${person.lastName}` : '',
    firstNames: person?.firstNames ?? '',
    lastName: person?.lastName ?? '',
    sentToHolder: Boolean(grant) || Boolean(review?.sentToHolder),
    civility: person?.civility ?? '',
    order: order
      ? {
          id: order.id,
          status: order.status,
          classId: order.classId,
          attested,
          tested,
          checked: order.checkedAt !== null,
          sectionsSent,
          graphValidated,
          committed,
          signatures,
        }
      : null,
    hit: hit ? { id: hit.id, pending: hit.decision === 'pending' } : null,
  }
}

/**
 * The client's current file, read on its lines since its update last opened: at its review date
 * or a document's end (`file.update_due`, J10), or by a change the client declared on an approved
 * file (`file.change_declared` from `approved`, J6).
 */
async function reviewOf(db: Database, holderId: string): Promise<RunFile['review']> {
  const [file] = await db
    .select({
      id: t.investorFile.id,
      status: t.investorFile.status,
      sentToHolderAt: t.investorFile.sentToHolderAt,
    })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) return null
  const lines = await db
    .select({
      action: t.timelineEvent.action,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, file.id),
        inArray(t.timelineEvent.action, [
          'file.update_due',
          'file.change_declared',
          'file.reminded',
          'file.confirmed_by_holder',
        ]),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
  const opened = lines.findIndex(
    (l) =>
      l.action === 'file.update_due' ||
      (l.action === 'file.change_declared' && statusOf(l.before) === 'approved'),
  )
  const since = opened < 0 ? [] : lines.slice(0, opened + 1)
  // The latest country declared in this update (a new address in the same country is no move).
  const declared = since.find(
    (l) =>
      l.action === 'file.change_declared' &&
      (l.after as { change?: unknown })?.change !== 'address',
  )
  const country = (declared?.after as { residenceCountry?: unknown } | undefined)?.residenceCountry
  return {
    id: file.id,
    status: file.status,
    sentToHolder: file.sentToHolderAt !== null,
    reminded: opened >= 0 && since.some((l) => l.action === 'file.reminded'),
    sent: opened >= 0 && since.some((l) => l.action === 'file.confirmed_by_holder'),
    moved:
      typeof country === 'string'
        ? { country, saved: (await residenceOfFile(db, file.id)) === country }
        : null,
    changed: since.some((l) => l.action === 'file.change_declared'),
  }
}

const statusOf = (v: unknown) => (v as { status?: unknown } | null)?.status

/** The country of the file's contact block as it stands. */
async function residenceOfFile(db: Database, fileId: string) {
  const [contact] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'contact'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return residenceOf(contact?.data)
}

/** A file sent by its client with their code, whatever compliance made of it since (J2, J3). */
const SUBMITTED: readonly string[] = [
  'submitted',
  'in_review',
  'info_requested',
  'approved',
  'restricted',
  'rejected',
]
/** A file compliance decided on (BO-41): approved, refused, or sent back with a question. */
const DECIDED: readonly string[] = ['approved', 'rejected', 'info_requested']

/** A request sales proposed a firm for (BO-25), whatever came of it since. */
const PROPOSED: readonly string[] = ['proposed', 'invited', 'accepted']

/** A redemption confirmed by the client (« Demande reçue »), whatever its run made of it. */
const RECEIVED: readonly string[] = [
  'requested',
  'centralised',
  'executed',
  'partly_executed',
  'not_executed',
]
/** A redemption whose run is executed at the NAV (BO-83), in full, in part or not at all. */
const EXECUTED: readonly string[] = ['executed', 'partly_executed', 'not_executed']

/** Whether the file has reached what a step waits for. */
export function fileDone(check: FileCheck, file: RunFile | null): boolean {
  const review = file?.review
  switch (check) {
    case 'created':
      return file !== null
    case 'invited':
      return Boolean(file?.sentToHolder)
    case 'entered':
      return Boolean(file?.userId)
    case 'submitted':
      return Boolean(review && SUBMITTED.includes(review.status))
    case 'decided':
      return Boolean(review && DECIDED.includes(review.status))
    case 'declared':
      return Boolean(review?.changed || review?.sent)
    case 'reminded':
      return Boolean(review?.reminded || review?.sent)
    case 'updated':
      return Boolean(review?.sent)
    case 'renewed':
      return Boolean(review?.sent) && review?.status === 'approved'
    case 'asked':
      return Boolean(file?.introduction)
    case 'proposed':
      return PROPOSED.includes(file?.introduction?.status ?? '')
    case 'welcomed':
      return ['invited', 'accepted'].includes(file?.introduction?.status ?? '')
    case 'shown':
      return Boolean(file?.ordersShown)
    case 'prepared':
      return ['awaiting_confirmation', ...RECEIVED].includes(file?.redemption?.status ?? '')
    case 'received':
      return RECEIVED.includes(file?.redemption?.status ?? '')
    case 'executed':
      return EXECUTED.includes(file?.redemption?.status ?? '')
    // J8 and J9 have no file: their steps are done on the group (`run-group.ts`).
    case 'confirmed':
    case 'distributed':
    case 'launched':
    case 'validated':
    case 'settled':
      return false
  }
  const order = file?.order
  if (!order || order.status === 'rejected') return false
  const { status } = order
  switch (check) {
    case 'ordered':
      return true
    case 'attested':
      return order.attested || atLeast(status, 'awaiting_signature')
    case 'tested':
      return order.tested || atLeast(status, 'under_review')
    case 'sent':
      return atLeast(status, 'awaiting_signature')
    case 'signed':
      return atLeast(status, 'under_review')
    case 'checked':
      return order.checked || atLeast(status, 'approved')
    case 'cleared':
      return (file?.hit !== null && file?.hit?.pending === false) || atLeast(status, 'approved')
    case 'issued':
      return status === 'units_issued'
    // J7, an LP team's order (INV-61, BO-42, INV-67, INV-68, BO-22).
    case 'sections_sent':
      return order.sectionsSent
    case 'graph_validated':
      return order.graphValidated
    case 'committed':
      return order.committed
    case 'first_signed':
      return order.signatures >= 1 || INSTITUTIONAL_SIGNED.includes(status)
    case 'cosigned':
      return INSTITUTIONAL_SIGNED.includes(status)
    case 'accepted':
      return status === 'commitment_confirmed'
  }
}

type Ids = {
  holder?: string
  order?: string
  hit?: string
  file?: string
  intro?: string
  redemption?: string
  event?: string
  statement?: string
}

const NAMES = /:(holder|order|hit|file|intro|redemption|event|statement)\b/

/** A step's path with the file's ids in place of `:holder`, `:order`, `:hit`, `:file`, … */
export function fillIn(path: string, ids: Ids) {
  return path.replace(new RegExp(NAMES.source, 'g'), (whole, name: keyof Ids) => {
    return ids[name] ?? whole
  })
}

/**
 * The run's steps as the guide plays them: the file's ids in their pages. A page that names an
 * id the file has not yet (the order before step 1, the match before the signature) opens the
 * space's home instead, and validates nothing by its address.
 */
export function stepsFor(
  steps: readonly JourneyStep[],
  file: RunFile | null,
  run: { clientEmail: string | null } = { clientEmail: null },
  now = new Date(),
  example: Example | null = null,
  /** J8 and J9: the event and the statement the group reached (`run-group.ts`). */
  group: RunGroup | null = null,
): JourneyStep[] {
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  // A date field's day in thirty days (`dd/mm/yyyy`), the day of an event announced (J8).
  const in30 = new Date(now.getTime() + 30 * 86_400_000)
    .toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
    .split('-')
    .reverse()
    .join('/')
  const ids = {
    ...(file ? { holder: file.holderId } : {}),
    ...(file?.order ? { order: file.order.id } : {}),
    ...(file?.order?.classId ? { class: file.order.classId } : {}),
    ...(file?.hit ? { hit: file.hit.id } : {}),
    ...(file?.review ? { file: file.review.id } : {}),
    ...(file?.introduction ? { intro: file.introduction.id } : {}),
    ...(file?.redemption ? { redemption: file.redemption.id } : {}),
    ...(group?.event ? { event: group.event.id } : {}),
    ...(group?.statement ? { statement: group.statement.id } : {}),
  }
  const value = (v: string | boolean) =>
    typeof v === 'string' && v.startsWith(':') && Object.hasOwn(ids, v.slice(1))
      ? (ids[v.slice(1) as keyof typeof ids] ?? '')
      : v === ':email'
        ? (run.clientEmail ?? '')
        : v === ':today'
          ? today
          : v === ':day'
            ? frenchDay(today)
            : v === ':in30'
              ? in30
              : typeof v === 'string' && example && Object.hasOwn(example.values, v)
                ? (example.values[v] as string)
                : v
  const open = NAMES
  return steps.map((s) => {
    const at = fillIn(s.at, ids)
    const reach = fillIn(s.reach, ids)
    const examples = s.examples
      ?.map((e) => ({
        ...e,
        page: fillIn(e.page, ids),
        ...(e.fields
          ? {
              fields: Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, value(v)])),
            }
          : {}),
        ...(e.blocks
          ? {
              blocks: e.blocks.flatMap((b) => {
                // The step's own values (the test's answers), else the run's client's.
                const data = b.data ?? example?.blocks[b.kind]
                return data ? [{ kind: b.kind, data }] : []
              }),
            }
          : {}),
      }))
      .filter((e) => !open.test(e.page))
    // A selector names the run's file too (J10: the row of its client, `[data-remind=":holder"]`).
    const selectors = Object.fromEntries(
      (['shows', 'clicks', 'points'] as const).flatMap((k) =>
        s[k] ? [[k, fillIn(s[k], ids)] as const] : [],
      ),
    )
    return {
      ...s,
      ...selectors,
      at: open.test(at) ? '/' : at,
      reach: open.test(reach) ? '^$' : reach,
      ...(examples ? { examples } : {}),
    }
  })
}

/**
 * What the guide's sample pieces say of the run's client (« Déposer l'exemple », D0 v120): their
 * file's identity and address as they stand, the fictitious IBAN, and for the suitability report
 * the order of J1; an identity document ended, its renewal (J10). A client the visitor created
 * (J2, J3), their file not filled yet: the name they were given, the rest the run's example
 * (`runPerson`). Null when the run has no file.
 */
export async function pieceClientOf(
  db: Database,
  run: { id: string; holderId: string | null },
  now = new Date(),
): Promise<PieceClient | null> {
  if (!run.holderId) return null
  const holderId = run.holderId
  const blocks = await db
    .select({ kind: t.fileBlock.kind, data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
  const data = (kind: string) =>
    (blocks.find((b) => b.kind === kind)?.data ?? null) as Record<string, unknown> | null
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const example = pieceClient(runPerson(run.id), now)
  const identity = data('identity')
  const address = data('contact')?.address as Record<string, string> | undefined
  const review = await reviewOf(db, holderId)
  const moved = review?.moved && !review.moved.saved ? review.moved : null
  const [person] = identity
    ? []
    : await db
        .select({
          firstNames: t.person.firstNames,
          lastName: t.person.lastName,
          civility: t.person.civility,
        })
        .from(t.holder)
        .innerJoin(t.person, eq(t.person.id, t.holder.personId))
        .where(eq(t.holder.id, holderId))
  const id = (identity?.idDocument ?? {}) as Record<string, string>
  const named = identity ?? person ?? {}
  return renewedPiece(
    {
      civility:
        named.civility === 'Mme'
          ? 'Mme'
          : named.civility === 'M.' || named.civility === 'M'
            ? 'M.'
            : example.civility,
      firstNames: str(named.firstNames) || example.firstNames,
      lastName: str(named.lastName) || example.lastName,
      birthDate: identity ? str(identity.birthDate) : example.birthDate,
      birthPlace: identity ? str(identity.birthPlace) : example.birthPlace,
      // A move declared and not saved yet (J6): the proof of the new address, in the new country.
      address: moved
        ? movedAddress(moved.country)
        : address
          ? {
              line1: str(address.line1),
              postalCode: str(address.postalCode),
              city: str(address.city),
              ...(str(address.country) ? { country: str(address.country) } : {}),
            }
          : example.address,
      idNumber: identity ? str(id.number) : example.idNumber,
      idIssuedOn: identity ? str(id.issuedOn) : example.idIssuedOn,
      idExpiresOn: identity ? str(id.expiresOn) : example.idExpiresOn,
      iban: FICTITIOUS_IBAN,
      bic: 'DEMOFRPP',
      order: await orderPiece(db, holderId),
    },
    now,
  )
}

/** What « Remplir avec un exemple » gives a run's pages (DL-08): values by token, blocks by kind. */
export type Example = {
  values: Readonly<Record<string, string>>
  blocks: Readonly<Record<string, Record<string, unknown>>>
}

/**
 * The example of a run whose client declared a move (J6, INV-106): the tax block's residence in
 * the new country, with a visibly fictitious number. The certification stays the client's own
 * box to tick, as a signature would; the address comes from the proof (`movedAddress`).
 */
export const moveExample = (moved: { country: string }): Example => ({
  values: {},
  blocks: {
    tax_residence: { residences: [{ country: moved.country, tin: movedTin(moved.country) }] },
  },
})

/** « 2026-11-25 » as a form of the partner portal takes a day: « 25/11/2026 ». */
const frenchDay = (day: string) => day.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1')

/**
 * The examples of a run whose client the visitor creates (J2, J3): the run's own person
 * (`runPerson`) before the client exists, then the client as their file says them, so that what
 * the guide types agrees with the pieces it hands. Their other answers (situation, tax) are the
 * reserve's for that name.
 */
export async function exampleOf(
  db: Database,
  run: { id: string; holderId: string | null },
  now = new Date(),
): Promise<Example> {
  const own = runPerson(run.id)
  const piece = (await pieceClientOf(db, run, now)) ?? pieceClient(own, now)
  const same = (p: { firstNames: string; lastName: string }) =>
    p.firstNames === piece.firstNames && p.lastName === piece.lastName
  const person = [...RESERVE, ...LOOKALIKES].find(same) ?? own.person
  const c: ExamplePerson = { person, birthDate: piece.birthDate, n: own.n }
  const blocks: Record<string, Record<string, unknown>> = {}
  // No piece filed: the blocks name none, the page's own upload does (`blocksOf`).
  for (const block of blocksOf(c, { client: piece }, now)) {
    const data: Record<string, unknown> = { ...block.data }
    if (block.kind === 'identity') {
      // INV-41 offers « M. » and « Mme », the choices `core` keeps (J3, refused as « M » until
      // the replay of 8 December after #1019).
      data.civility = piece.civility === 'Mme' ? 'Mme' : 'M.'
      const { effectiveExpiresOn: _, ...doc } = data.idDocument as Record<string, unknown>
      data.idDocument = doc
    }
    blocks[block.kind] = data
  }
  return {
    values: {
      ':civility': piece.civility,
      ':firstNames': piece.firstNames,
      ':lastName': piece.lastName,
      ':phone': phoneOf(own.n),
      ':birthDate': frenchDay(piece.birthDate),
      ':idNumber': piece.idNumber,
      ':idIssuedOn': frenchDay(piece.idIssuedOn),
      ':idExpiresOn': frenchDay(piece.idExpiresOn),
      ':birthPlace': JSON.stringify({
        country: 'FR',
        commune: person.birthCommune,
        department: person.birthDepartment,
        city: '',
      }),
    },
    blocks,
  }
}

/**
 * The order the suitability report speaks of: the holder's latest live one, as the adviser filled
 * it (fund, class, amount, entry fee); J1's when nothing is filled yet.
 */
async function orderPiece(db: Database, holderId: string) {
  const [order] = await db
    .select({
      fund: t.fund.name,
      share: t.shareClass.code,
      amount: t.subscription.amount,
      fee: t.subscription.entryFeeBp,
    })
    .from(t.subscription)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(
      and(
        eq(t.subscription.holderId, holderId),
        notInArray(t.subscription.status, ['cancelled', 'rejected']),
      ),
    )
    .orderBy(desc(t.subscription.createdAt))
    .limit(1)
  // Plain spaces: the piece's font draws no narrow no-break space; cents only when there are.
  const french = (n: number, cents = false) =>
    new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: cents ? 2 : 0,
      maximumFractionDigits: 2,
    })
      .format(n)
      .replace(/\s/g, ' ')
  const euros = (amount: number) => `${french(amount / 100, amount % 100 !== 0)} €`
  const percent = (bp: number) => `${french(bp / 100)} %`
  if (!order)
    return {
      fund: J1_ORDER.fund,
      amount: euros(J1_ORDER.amount),
      fee: percent(J1_ORDER.entryFeeBp),
    }
  return {
    fund: `${order.fund}, part ${order.share}`,
    amount: euros(order.amount ?? J1_ORDER.amount),
    fee: percent(order.fee ?? J1_ORDER.entryFeeBp),
  }
}

/** Whether every holding of the entity's graph is decided: none still declared or proposed. */
async function sharesDecided(db: Database, holderId: string) {
  const now = new Date()
  const { organisationId } = await entityPersons(db, holderId, now)
  if (!organisationId) return false
  const graph = await loadGraph(db, organisationId, now)
  return !graph.links.some(
    (l) =>
      (SHARE_TYPES as readonly string[]).includes(l.type) &&
      (l.status === 'declared' || l.status === 'proposed'),
  )
}
