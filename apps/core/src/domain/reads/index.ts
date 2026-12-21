import { catalogue, type MessageKey } from '@1vest/i18n'
import {
  and,
  asc,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  max,
  ne,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import {
  authorize,
  holderScope,
  type Rights,
  readsBlock,
  readsSensitive,
  redactFile,
} from '../access/authorize'
import { agreedClasses } from '../access/firm-classes'
import { STAFF_RIGHTS } from '../access/policy'
import { openContactRequest } from '../assisted/service'
import { reachesHolder } from '../contact/adviser'
import { representedBy } from '../contact/entity'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleHolder, visibleSubject, visibleTask } from '../demo/visitors'
import { awaitsCode } from '../files/awaits-code'
import { plannedDebit } from '../files/bank-account'
import { staffEnters } from '../files/blocks'
import { cancelRefused, changesOf, keptOf } from '../files/cancel-update'
import { categoryOf, categoryOpen, reviewHeadOf } from '../files/category'
import { fileCompleteness } from '../files/completeness'
import { type PersonBlockKind, parisDay } from '../files/fields'
import { nextUpdate, standingSuitability, testsByProfile } from '../files/file-facts'
import { nextReview, reviewPeriods } from '../files/next-review'
import { ownershipOf, ownershipOpen } from '../files/ownership'
import { fileSettings } from '../files/parameters'
import { staffItems } from '../files/piece-reading'
import { acceptedPeople, powersOf, powersOpen } from '../files/powers'
import { registersOf } from '../files/registers'
import { fundsOriginThreshold, shownRequirement } from '../files/requirements'
import { rejectedSince, submittedSince } from '../files/restricted'
import { ESCALATION_DEFAULT, ESCALATION_PARAMETER } from '../files/reviews'
import { owedScreening } from '../files/screening'
import {
  ACCOUNT_TASK,
  approvalBefore,
  CHANGE_ANSWER_DAYS,
  holderInPerson,
  openUpdate,
  sentUpdate,
} from '../files/update'
import { debitOffered } from '../funds/as-of'
import {
  FUNDS_SECTION_KINDS,
  fundsHeldItems,
  fundsReturnedAt,
} from '../institutional/funds-pending'
import { cardContact } from '../institutional/onevest-contact'
import { keptPieces, reportCards } from '../institutional/person-report-card'
import { registryReportsOf } from '../institutional/registry-reports'
import { latestRequestOf } from '../introductions/reads'
import { insideDemoMailbox, shownAddress } from '../outbox/mailbox'
import { heldByCreatedAccount } from '../outbox/outside'
import { notFound, type Outcome, ok } from '../outcome'
import {
  debitAllowed,
  debitThreshold,
  latestDebitException,
  limitWith,
  methodOf,
} from '../payments/debit'
import { shownException } from '../payments/exception'
import { orderMethod } from '../payments/expected'
import { fundsFrom } from '../payments/funds'
import { accountOf, mandateInForce } from '../payments/mandate'
import { METHOD_OPEN, RECEIVED } from '../payments/service'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { shownConcentration } from '../subscriptions/concentration'
import { fundDealing } from '../subscriptions/dealing'
import { type HolderCase, heldOnline, holderCases } from '../subscriptions/holder-case'
import { TERMINAL } from '../subscriptions/machine'
import { paperWaiting, REQUEST_CLOSED } from '../subscriptions/paper'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { availableActions, gatePassed, type Subscription } from '../subscriptions/service'
import { eltifAssessment } from '../suitability/preferences'
import { alertAtOf, taskDelays } from '../work/delays'
import { requestSchedule } from '../work/reminders'
import { firstDeciders, taskLabels } from '../work/tasks'
import type { Tx } from '../write'
import { notificationLabels } from './notification-labels'
import { remindedInUpdate, residenceProofReview } from './residence-proof-review'
import { joinedFirmAt } from './switch'

/**
 * The reads of the domain API (domain API ADR, "Reads are resources"). Each read starts from the
 * same refusal as `authorize`: what the session cannot read is not found. A list narrows with
 * SQL, then checks every row with `authorize`, so a list never shows what a read would refuse.
 */

export const MAX_PAGE = 100
export type Page<T> = { items: T[]; next: string | null }
export type PageInput = { cursor?: string | null; limit?: number | null }

export const limitOf = (input: PageInput) =>
  Math.min(Math.max(1, Math.trunc(Number(input.limit) || 50)), MAX_PAGE)

/** A cursor is the creation time and id of the last row, opaque to the caller. */
export const encode = (at: Date, id: string) =>
  Buffer.from(`${at.toISOString()}|${id}`).toString('base64url')
export function decode(cursor: string | null | undefined): { at: Date; id: string } | null {
  if (!cursor) return null
  const [at, id] = Buffer.from(cursor, 'base64url').toString().split('|')
  const date = new Date(at ?? '')
  if (!id || Number.isNaN(date.getTime()) || !/^[0-9a-f-]{36}$/.test(id)) return null
  return { at: date, id }
}

/** The status's text key for this audience, when that audience has a label for it (7.1, 7.2). */
export function statusKey(rights: Rights, status: string): MessageKey | null {
  const key = `status.${rights.audience}.${status}`
  return key in catalogue('fr') ? (key as MessageKey) : null
}

const STAFF_ONLY_SUBSCRIPTION_FIELDS = ['rejectionReasonInternal', 'salesforceId'] as const

/**
 * The row of a subscription as this audience reads it: the internal reason of a refusal and the
 * CRM id stay in the back office (foundations 7.1). What a write answers with.
 */
export function shownSubscription(rights: Rights, sub: Subscription): Partial<Subscription> {
  const copy: Partial<Subscription> = { ...sub }
  if (rights.audience !== 'backoffice') {
    for (const field of STAFF_ONLY_SUBSCRIPTION_FIELDS) delete copy[field]
  }
  return copy
}

/** The statuses an order ends at without units: its payments are returned (6.1). */
const ENDED: readonly string[] = ['rejected', 'cancelled']

/** Who reads `sourceOfFundsEvidence`: the staff read the order's items themselves. */
const SEES_FUNDS_EVIDENCE: readonly Rights['audience'][] = ['partner', 'investor']

/** A subscription as this audience reads it, with its status text and the actions open now. */
export async function subscriptionView(
  db: Database,
  rights: Rights,
  sub: Subscription,
  /** The debit threshold, when the caller read it once for a page of orders. */
  debitUpTo?: number,
  /** The threshold of the origin of the funds, likewise. */
  fundsUpTo?: number,
) {
  const copy = shownSubscription(rights, sub)
  const evidence = SEES_FUNDS_EVIDENCE.includes(rights.audience)
    ? await fundsEvidence(db, rights, sub, fundsUpTo)
    : undefined
  // The order is paid by the sum of its payments (foundations 9). `payment` is the one to act
  // on: the payment expected now, or else the latest transfer received (a payment `cancelled`
  // was never one); `funds` is where the sum stands
  // while the order lives: none before a payment is expected, none once the order has ended
  // without units (its lines say what was returned, and nothing is still to be paid).
  const rows = await db
    .select()
    .from(t.payment)
    .where(eq(t.payment.subscriptionId, sub.id))
    .orderBy(desc(t.payment.createdAt), desc(t.payment.reference))
  const incoming = rows.filter((p) => p.direction === 'incoming')
  const latest =
    incoming.find((p) => p.status === 'expected') ?? incoming.find((p) => p.status !== 'cancelled')
  const payment = latest && {
    id: latest.id,
    status: latest.status,
    method: latest.method,
    reference: latest.reference,
    expectedAmount: latest.expectedAmount,
    receivedAmount: latest.receivedAmount,
    currency: latest.currency,
    dedicatedIban: latest.dedicatedIban,
    // A direct debit (INV-57): its mandate, the day it is planned, the day it counts as
    // received once collected. A payment sent back is read in the order's lines, with which
    // of the two it was (6.4): the one shown here is the one expected after it.
    mandate: latest.mandate,
    plannedOn: latest.plannedOn,
    clearsOn: latest.clearsOn,
    receivedAt: latest.receivedAt,
    matchedAt: latest.matchedAt,
  }
  const { asked, matched, toCheck, clearing, refunded, remainder, surplus } = fundsFrom(sub, rows)
  // The method to pay (INV-52, INV-57): the one of the order as it stands, and whether the
  // direct debit is offered, with the threshold the screen explains it by. Before the
  // signature the method is an answer; after it the debit is offered while the order is not
  // funded, nothing was received, no mandate is in force and the account of the file is
  // reviewed (« Régler par prélèvement » is not offered while a change of account waits for
  // its review). `mandate` is the one in force, the account it names shown by its holder and
  // its last four characters; `mandateToSign` says the order pays by debit and waits for a
  // mandate (the account of the file changed).
  // A debit above the threshold (the owner, 2026-11-28): an approved exception raises the limit
  // of this order to the total it names; the back office reads where the latest one stands
  // (asked, approved, or refused until asked again).
  const threshold = debitUpTo ?? (await debitThreshold(db))
  const exception = sub.channel === 'institutional' ? null : await latestDebitException(db, sub.id)
  // A class that did not offer the debit when the order was opened offers none (BO-61).
  const limit = (await debitOffered(db, sub)) ? limitWith(threshold, exception) : -1
  const method = sub.signedAt === null ? methodOf(sub, limit) : orderMethod(sub)
  const mandate = await mandateInForce(db, sub.id)
  const open = sub.signedAt !== null && METHOD_OPEN.includes(sub.status)
  const received = incoming.some((p) => RECEIVED.includes(p.status))
  // The account is read only where the answer hangs on it: an order the debit could come to.
  const debitCould =
    open && !received && !mandate && debitAllowed(sub, limit) && sub.holderId !== null
  const account = debitCould ? await accountOf(db, sub.holderId as string) : null
  const offeredAfter = account?.reviewed ?? false
  // Why the debit waits on the account (#897, D1 suite v10 `ReglementPrelevementEtats`), as
  // `payByDebit` refuses it: none in the file, or one 1vest has not reviewed yet. Under review
  // since its task opened; with no task open, it is reviewed with the file's update.
  const reviewSince =
    debitCould && account && !account.reviewed
      ? await accountReviewSince(db, sub.holderId as string)
      : null
  const debitWaits =
    debitCould && !offeredAfter
      ? !account
        ? { reason: 'no_bank_account' as const }
        : reviewSince
          ? { reason: 'account_in_review' as const, since: reviewSince.toISOString() }
          : { reason: 'account_with_update' as const }
      : null
  // The order's next dealing (INV-52, `order.cut_off`; INV-34, INV-57): from its fund's rule,
  // while the order lives; none for a fund closed, past its period or with no rule (line 3's).
  const [fund] = TERMINAL.includes(sub.status)
    ? []
    : await db
        .select({
          dealingCalendar: t.fund.dealingCalendar,
          status: t.fund.status,
          openForSubscription: t.fund.openForSubscription,
        })
        .from(t.fund)
        .where(eq(t.fund.id, sub.fundId))
  return {
    ...copy,
    // #910: an order the client's team started reads « Lancée par le client » in the back office.
    statusKey: statusKey(
      rights,
      rights.audience === 'backoffice' &&
        sub.status === 'invited' &&
        (await startedByClient(db, sub))
        ? 'lp_started'
        : sub.status,
    ),
    actions: await availableActions(db, rights, sub),
    dealing: fund ? fundDealing(fund, new Date()) : null,
    // INV-52, rule 7 (and PAR-31): the alert of a retail order, and whether the holder accepted
    // it for the amount as it stands; the gauge's band, its top and its date to a file reader.
    concentration: await shownConcentration(db, rights, sub),
    // D2 PAR-33 state 4 « Signature papier à enregistrer », D1 6.94 « Bulletin papier reçu », D3
    // BO-21 (#243): the form the adviser filed, waiting for the middle office, with its paper
    // mandate and the day it arrived, recorded without a new scan.
    paperSignature: await paperWaiting(db, sub),
    // INV-53, rule 2 (#183, PAR-33; #240): to the adviser and the client, whether the evidence
    // of the origin of the funds will be asked, and the threshold the screens write.
    ...(evidence !== undefined ? { sourceOfFundsEvidence: evidence } : {}),
    payment: payment ?? null,
    paymentMethod: {
      method,
      directDebitOffered: debitAllowed(sub, limit) && (sub.signedAt === null || offeredAfter),
      threshold,
      exception: rights.audience === 'backoffice' && exception ? shownException(exception) : null,
      mandate: mandate && {
        reference: mandate.reference,
        signedAt: mandate.signedAt,
        creditorId: mandate.creditorId,
        accountHolder: mandate.accountHolder,
        ibanLast4: mandate.accountIban.replace(/\s+/g, '').slice(-4),
      },
      mandateToSign: open && method === 'direct_debit' && !mandate,
      debitWaits,
    },
    funds:
      incoming.length > 0 && !ENDED.includes(sub.status)
        ? { asked, matched, toCheck, clearing, refunded, remainder, surplus }
        : null,
  }
}

/** The name a holder goes by: a person's first names and last name, or a legal name. */
export async function holderNames(db: Database, ids: string[]) {
  const names = new Map<string, string>()
  if (ids.length === 0) return names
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
  for (const r of rows) {
    names.set(r.id, r.legalName ?? [r.firstNames, r.lastName].filter(Boolean).join(' '))
  }
  return names
}

/**
 * The names a list of orders is read by (PAR-30, BO-20, INV-33): the holder, the fund and its
 * class, the adviser and the firm, one query each for a page, so that a screen needs no call per
 * row. Shown only on orders the session reads; the adviser and the firm name who advises, which
 * every party of the order knows.
 */
export async function orderLabels(
  db: Database,
  subs: Subscription[],
  /** The back office alone reads who sent an invitation (D3 v208 « Par Grégoire A. le … »). */
  audience?: Rights['audience'],
) {
  const unique = (ids: (string | null)[]) => [...new Set(ids.filter((x): x is string => !!x))]
  const holders = await holderNames(db, unique(subs.map((s) => s.holderId)))
  const fundIds = unique(subs.map((s) => s.fundId))
  const classIds = unique(subs.map((s) => s.shareClassId))
  const userIds = unique(subs.map((s) => s.adviserUserId))
  // Who started an institutional order before its entity is chosen (#910, D1 suite v11, D3 v208):
  // a member of the client's team (an investor user) or 1vest.
  const starterIds = unique(
    subs.filter((s) => s.channel === 'institutional').map((s) => s.initiatorUserId),
  )
  const starters = new Map(
    (starterIds.length === 0
      ? []
      : await db
          .select({
            id: t.appUser.id,
            name: t.appUser.displayName,
            audience: t.appUser.audience,
          })
          .from(t.appUser)
          .where(inArray(t.appUser.id, starterIds))
    ).map((u) => [u.id, u]),
  )
  // Who sent the invitation of an institutional order 1vest started, and when: the timeline row
  // that moved it to `invited` (BO-23 « Envoyer l'invitation »), for the back office only.
  const invitedIds =
    audience === 'backoffice'
      ? subs
          .filter(
            (s) =>
              s.channel === 'institutional' &&
              s.status === 'invited' &&
              starters.get(s.initiatorUserId ?? '')?.audience !== 'investor',
          )
          .map((s) => s.id)
      : []
  const invitations = new Map<string, { name: string; at: string }>()
  if (invitedIds.length > 0) {
    const rows = await db
      .select({
        subjectId: t.timelineEvent.subjectId,
        name: t.appUser.displayName,
        at: t.timelineEvent.occurredAt,
      })
      .from(t.timelineEvent)
      .innerJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
      .where(
        and(
          eq(t.timelineEvent.subjectType, 'subscription'),
          inArray(t.timelineEvent.subjectId, invitedIds),
          sql`${t.timelineEvent.after}->>'status' = 'invited'`,
        ),
      )
      .orderBy(desc(t.timelineEvent.occurredAt))
    for (const r of rows) {
      if (!invitations.has(r.subjectId))
        invitations.set(r.subjectId, { name: r.name, at: new Date(r.at).toISOString() })
    }
  }
  const orgIds = unique(subs.map((s) => s.adviserFirmId))
  // An LP order's client group (BO-22 « Groupe client », #721 point 29): the group it was born
  // on, else its entity's.
  const institutional = subs.filter((s) => s.channel === 'institutional')
  const entityGroups = new Map(
    institutional.some((s) => !s.clientGroupId && s.holderId)
      ? (
          await db
            .select({ id: t.holder.id, group: t.holder.clientGroupId })
            .from(t.holder)
            .where(
              inArray(
                t.holder.id,
                unique(institutional.filter((s) => !s.clientGroupId).map((s) => s.holderId)),
              ),
            )
        ).map((h) => [h.id, h.group])
      : [],
  )
  const groupOf = (s: Subscription) =>
    s.channel !== 'institutional'
      ? null
      : (s.clientGroupId ?? (s.holderId ? (entityGroups.get(s.holderId) ?? null) : null))
  const groupIds = unique(institutional.map(groupOf))
  const groups = new Map(
    (groupIds.length === 0
      ? []
      : await db
          .select({ id: t.organisation.id, name: t.organisation.legalName })
          .from(t.organisation)
          .where(inArray(t.organisation.id, groupIds))
    ).map((o) => [o.id, o.name]),
  )
  const funds = new Map(
    (fundIds.length === 0
      ? []
      : await db
          .select({ id: t.fund.id, name: t.fund.name, shortName: t.fund.shortName })
          .from(t.fund)
          .where(inArray(t.fund.id, fundIds))
    ).map((f) => [f.id, f]),
  )
  const classes = new Map(
    (classIds.length === 0
      ? []
      : await db
          .select({ id: t.shareClass.id, code: t.shareClass.code, isin: t.shareClass.isin })
          .from(t.shareClass)
          .where(inArray(t.shareClass.id, classIds))
    ).map((c) => [c.id, c]),
  )
  const users = new Map(
    (userIds.length === 0
      ? []
      : await db
          .select({ id: t.appUser.id, name: t.appUser.displayName })
          .from(t.appUser)
          .where(inArray(t.appUser.id, userIds))
    ).map((u) => [u.id, u.name]),
  )
  const firms = new Map(
    (orgIds.length === 0
      ? []
      : await db
          .select({ id: t.organisation.id, name: t.organisation.legalName })
          .from(t.organisation)
          .where(inArray(t.organisation.id, orgIds))
    ).map((o) => [o.id, o.name]),
  )
  return (sub: Subscription) => ({
    holderName: sub.holderId ? (holders.get(sub.holderId) ?? null) : null,
    fund: funds.get(sub.fundId) ?? null,
    shareClass: sub.shareClassId ? (classes.get(sub.shareClassId) ?? null) : null,
    adviser:
      sub.adviserUserId && users.has(sub.adviserUserId)
        ? { id: sub.adviserUserId, name: users.get(sub.adviserUserId) as string }
        : null,
    firm:
      sub.adviserFirmId && firms.has(sub.adviserFirmId)
        ? { id: sub.adviserFirmId, name: firms.get(sub.adviserFirmId) as string }
        : null,
    startedBy: startedByOf(sub, starters.get(sub.initiatorUserId ?? '')),
    ...(audience === 'backoffice' ? { invitedBy: invitations.get(sub.id) ?? null } : {}),
    ...(audience === 'backoffice' && groupOf(sub)
      ? {
          clientGroup: {
            id: groupOf(sub) as string,
            name: groups.get(groupOf(sub) as string) ?? null,
          },
        }
      : {}),
  })
}

/**
 * The origin of an institutional order: started by a member of the client's team from their space
 * (« Lancée par le client », D3 v208; « lancée par vous », D1 suite v11), with who and when, or
 * proposed by 1vest (no staff name: the client reads « proposée par 1vest »). Null for any
 * other channel.
 */
export type StartedBy =
  | { by: 'client'; userId: string; name: string; at: string }
  | { by: 'onevest' }
  | null

/** An institutional order whose initiator is an investor user: a member of the client's team. */
async function startedByClient(db: Database, sub: Subscription) {
  if (sub.channel !== 'institutional' || !sub.initiatorUserId) return false
  const [u] = await db
    .select({ audience: t.appUser.audience })
    .from(t.appUser)
    .where(eq(t.appUser.id, sub.initiatorUserId))
  return u?.audience === 'investor'
}

export const startedByOf = (
  sub: Pick<Subscription, 'channel' | 'initiatorUserId' | 'createdAt'>,
  starter: { id: string; name: string; audience: string } | undefined,
): StartedBy => {
  if (sub.channel !== 'institutional') return null
  if (starter?.audience !== 'investor') return { by: 'onevest' }
  return {
    by: 'client',
    userId: starter.id,
    name: starter.name,
    at: new Date(sub.createdAt).toISOString(),
  }
}

export async function getSubscription(db: Database, rights: Rights, id: string) {
  const decision = await authorize(db, rights, 'subscription.read', { kind: 'subscription', id })
  if (!decision.allowed) return notFound()
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) return notFound()
  const label = await orderLabels(db, [sub], rights.audience)
  const view = { ...(await subscriptionView(db, rights, sub)), ...label(sub) }
  // An order its holder may not make online: why, for the investor's screen to read rather than
  // derive, and only to a session that reads the holder's file (her own; never a viewer).
  if (rights.audience === 'investor') {
    const blockedBy = await blockedByOf(db, rights, sub)
    const firmShare = await firmShareOf(db, sub)
    return ok({ ...view, ...(blockedBy ? { blockedBy } : {}), ...(firmShare ? { firmShare } : {}) })
  }
  // BO-21's header: the state of the « Dossier investisseur » gate, for the back office only, and
  // only to a session that reads the holder's file (`file.read`, which traces the read). It tells
  // a possible match still to decide without naming it, so that the middle office never reads an
  // approved file with a match pending as « Validé »; outside the house it is left out (no
  // tipping-off, foundations 8.2).
  if (rights.audience !== 'backoffice') return ok(view)
  const gate = await fileGateOf(db, rights, sub)
  return ok(gate ? { ...view, fileGate: gate } : view)
}

/**
 * INV-54, advised channel (D1 suite v36 `SignatureRemuneration`, #148): the yearly share of the
 * management fee the adviser's firm receives on this class, in basis points of the units' value,
 * as its agreement in force on the signing day sets it (today before she signs); `bp` null when
 * the agreement sets none. The client reads what the adviser read (PAR-31, rule 6). Null for any
 * other channel, or an order with no firm or class yet.
 */
async function firmShareOf(
  db: Database,
  sub: typeof t.subscription.$inferSelect,
): Promise<{ bp: number | null } | null> {
  if (sub.channel !== 'advised' || !sub.adviserFirmId || !sub.shareClassId) return null
  const rates = await agreedClasses(db, [sub.adviserFirmId], sub.signedAt ?? new Date())
  return { bp: rates.get(sub.shareClassId) ?? null }
}

/**
 * The cases that hold the investor's online writes on a live retail order (`holder-case.ts`), or
 * null when her session does not read the file, or the order is not one the cases hold.
 */
async function blockedByOf(
  db: Database,
  rights: Rights,
  sub: typeof t.subscription.$inferSelect,
): Promise<HolderCase[] | null> {
  if (!heldOnline(rights.audience, sub) || !sub.holderId) return null
  if ((TERMINAL as readonly string[]).includes(sub.status)) return []
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, sub.holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) return []
  const decision = await authorize(db, rights, 'file.read', { kind: 'investor_file', id: file.id })
  if (!decision.allowed) return null
  return holderCases(db, sub.holderId, new Date())
}

/**
 * « À faire », « En cours », « Validé » or « Refusé » (BO-21), or null when the session does not
 * read the file. A restricted file, or one whose update is due, that the gate does not pass reads
 * « En cours », as a file in review does.
 */
export async function fileGateOf(
  db: Database,
  rights: Rights,
  sub: typeof t.subscription.$inferSelect,
): Promise<'to_do' | 'in_progress' | 'passed' | 'refused' | null> {
  const readsFiles = rights.staffRoles.some((role) => STAFF_RIGHTS[role].includes('file.read'))
  if (!readsFiles) return null
  if (!sub.holderId) return 'to_do'
  const [file] = await db
    .select({ id: t.investorFile.id, status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, sub.holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!file) return 'to_do'
  const decision = await authorize(db, rights, 'file.read', { kind: 'investor_file', id: file.id })
  if (!decision.allowed) return null
  if (file.status === 'draft' || file.status === 'submitted') return 'to_do'
  if (await gatePassed(db as unknown as Tx, sub, 'investor_file')) return 'passed'
  return file.status === 'rejected' ? 'refused' : 'in_progress'
}

/**
 * What the session reads; `owned` keeps what it owns now (the investor home, the partner
 * dashboard, the back-office queue). A draft is listed to its initiator only, and to staff when
 * staff started it (7.1): `authorize` holds the rule, for the list as for the read.
 */
export async function listSubscriptions(
  db: Database,
  rights: Rights,
  input: PageInput & {
    owned?: boolean
    holderId?: string | null
    /** BO-11, BO-20: the orders whose reference starts with it (« SOUS-2026-0003 »), any case. */
    reference?: string | null
  } = {},
): Promise<
  Outcome<
    Page<
      Awaited<ReturnType<typeof subscriptionView>> &
        ReturnType<Awaited<ReturnType<typeof orderLabels>>>
    >
  >
> {
  const limit = limitOf(input)
  const after = decode(input.cursor)
  const holders = db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(holderScope(rights, 'subscription.read'))
  const grantIds = rights.grants.filter((g) => g.scope === 'subscription').map((g) => g.targetId)
  const groupIds = rights.grants.filter((g) => g.scope === 'client_group').map((g) => g.targetId)
  const scope: SQL[] = [inArray(t.subscription.holderId, holders) as SQL]
  if (grantIds.length > 0) scope.push(inArray(t.subscription.id, grantIds) as SQL)
  if (groupIds.length > 0) {
    scope.push(
      and(isNull(t.subscription.holderId), inArray(t.subscription.clientGroupId, groupIds)) as SQL,
    )
  }
  if (rights.audience === 'backoffice') scope.push(sql`true`)
  const where: SQL[] = [or(...scope) as SQL]
  // The display filter of the guided journeys (PRD 50, 6.2): another visitor's orders, or the
  // orders of a client another visitor created, are hidden unless the switch is on. The orders of
  // one holder are part of that holder's page, a detail: never filtered.
  const shown = input.holderId
    ? undefined
    : and(visible([t.subscription.visitorId]), visibleHolder(t.subscription.holderId))
  if (shown) where.push(shown)
  // PAR-21 « Souscriptions », INV-33: the orders of one holder.
  if (input.holderId) where.push(eq(t.subscription.holderId, input.holderId))
  const reference = input.reference?.trim().replace(/[\\%_]/g, (c) => `\\${c}`)
  if (reference) where.push(ilike(t.subscription.reference, `${reference}%`))
  // A direct order is the firm's to read only while she shows it her direct orders (#253;
  // `authorize` holds it): the others are left out before the page is cut, so that a page is
  // not short of them.
  if (rights.audience === 'partner') {
    where.push(
      or(
        ne(t.subscription.channel, 'direct'),
        sql`EXISTS (SELECT 1 FROM app.holder h WHERE h.id = ${t.subscription.holderId}
          AND h.direct_orders_shown)`,
      ) as SQL,
    )
  }
  if (after) {
    where.push(
      or(
        lt(t.subscription.createdAt, after.at),
        and(eq(t.subscription.createdAt, after.at), lt(t.subscription.id, after.id)),
      ) as SQL,
    )
  }
  const rows = await db
    .select()
    .from(t.subscription)
    .where(and(...where))
    .orderBy(desc(t.subscription.createdAt), desc(t.subscription.id))
    .limit(limit + 1)
  const page = rows.slice(0, limit)
  const items = []
  const threshold = await debitThreshold(db)
  const fundsUpTo = SEES_FUNDS_EVIDENCE.includes(rights.audience)
    ? await fundsOriginThreshold(db)
    : undefined
  const label = await orderLabels(db, page, rights.audience)
  for (const sub of page) {
    const decision = await authorize(db, rights, 'subscription.read', {
      kind: 'subscription',
      id: sub.id,
    })
    if (!decision.allowed) continue
    const view = await subscriptionView(db, rights, sub, threshold, fundsUpTo)
    if (input.owned && !(await owns(db, rights, sub))) continue
    items.push({ ...view, ...label(sub) })
  }
  const last = page.at(-1)
  return ok({ items, next: rows.length > limit && last ? encode(last.createdAt, last.id) : null })
}

/** Whether the session owns the subscription's status now (7.1, 7.2). */
export async function owns(db: Database, rights: Rights, sub: Subscription): Promise<boolean> {
  if (sub.ownerUserId) return sub.ownerUserId === rights.userId
  switch (sub.ownerRole) {
    case 'initiator':
      return sub.initiatorUserId === rights.userId
    case 'investor':
    case 'lp_contact':
    case 'lp_preparer':
    case 'lp_signatory':
      return rights.audience === 'investor'
    case 'adviser':
      return rights.audience === 'partner'
    case 'middle_office':
    case 'compliance':
    case 'sales':
      return rights.staffRoles.includes(sub.ownerRole)
    default: {
      const [task] = await db
        .select({ role: t.task.role })
        .from(t.task)
        .where(and(eq(t.task.subscriptionId, sub.id), eq(t.task.status, 'open')))
      return Boolean(task?.role && rights.staffRoles.includes(task.role))
    }
  }
}

/**
 * The timeline of a subscription or a file: staff see every line; the others the lines visible
 * to the client, and a reason only where it is the one that can be shared (a refusal, a
 * cancellation). Of a file's history, the lines that tell its screening or its vigilance level
 * are compliance reading (back-office PRD, client page): the rest of the staff reads the file's
 * status and its other lines.
 */
// The adviser's comment on a send back is written for the client (7.1), and the client's
// message with a change asked for the adviser (INV-52).
const SHARED_REASON_ACTIONS = [
  'subscription.rejected',
  'subscription.cancelled',
  'subscription.send_back',
  'subscription.ask_change',
  'file.rejected',
  // D3 BO-41-compte-refus: the reason shown to the holder and her adviser.
  'file.bank_account_refused',
]
/**
 * The lines only compliance reads, with every `screening.` action. A review is reopened by a
 * confirmed match or by a request on an approved file, and a first approval exists only at the enhanced level. A new line that
 * tells a screening result or the vigilance level is added here when it is written: a line not
 * named here is read by the staff, so review holds the list (auth ADR).
 */
export const COMPLIANCE_ONLY_LINES: readonly string[] = [
  'file.screened',
  'file.vigilance_raised',
  'file.first_approval',
  'file.review_reopened',
  // BO-41's grid (#574): the level kept beside the grid's, and the escalation after a match.
  'file.vigilance_kept',
  'file.escalated',
  // BO-42 « 3. Registres »: the consultation and the points closed (lot 6, #146).
  'file.registers_consulted',
  'file.register_gap_closed',
  // BO-42 « 5. Catégorie d'investisseur » (#889): compliance's decisions and their reasons.
  'file.category_retained',
  'file.regulated_status_confirmed',
  'file.regulated_status_set_aside',
  // BO-42 « 1. Détention et contrôle », « 2. Bénéficiaires effectifs » (#889).
  'file.link_validated',
  'file.link_corrected',
  'file.link_set_aside',
  'file.link_removed',
  'file.link_accepted',
  'file.link_refused',
  'file.link_added',
  'file.beneficial_owner_confirmed',
  'file.beneficial_owner_set_aside',
  'file.beneficial_owner_cancelled',
  'file.other_means_control_added',
  // BO-42 « 4. Pouvoirs » (#889 point 3).
  'file.power_accepted',
  'file.power_refused',
  'file.power_decision_cancelled',
]
const complianceOnly = (action: string) =>
  action.startsWith('screening.') || COMPLIANCE_ONLY_LINES.includes(action)
/**
 * Which side the author of a line acts from (#235): the investor, an adviser's firm (the order's
 * adviser, a colleague or the firm's administrator alike), or the fund manager's staff, from the
 * audience a user belongs to. Null for a line no user wrote (a service, a job).
 */
const SIDE = { investor: 'investor', partner: 'partner', backoffice: 'staff' } as const
export type ActorSide = (typeof SIDE)[keyof typeof SIDE]
/** The side a session acts from, as its lines and its pieces read. */
export const sideOf = (audience: keyof typeof SIDE): ActorSide => SIDE[audience]

export async function timeline(
  db: Database,
  rights: Rights,
  subject: { kind: 'subscription' | 'investor_file'; id: string },
) {
  const read = subject.kind === 'subscription' ? 'subscription.read' : 'file.read'
  const decision = await authorize(db, rights, read, subject)
  if (!decision.allowed) return notFound()
  // BO-41 « Historique » (D3 v210 `BO-42-dispense-etats` 6, #1000): to the back office, a file's
  // story also says the waivers its items were asked, given or refused.
  const also =
    subject.kind === 'investor_file' && rights.audience === 'backoffice'
      ? and(
          eq(t.timelineEvent.subjectType, 'requirement'),
          inArray(t.timelineEvent.action, [...FILE_WAIVER_LINES]),
          inArray(
            t.timelineEvent.subjectId,
            db
              .select({ id: t.requirement.id })
              .from(t.requirement)
              .where(eq(t.requirement.investorFileId, subject.id)),
          ),
        )
      : undefined
  return ok(await linesOf(db, rights, subject.id, also))
}

/** `REPORT_ANSWERED` of `institutional/company-review`, named here: `reads` imports no workflow. */
const ANSWER_KEPT = 'company_file.report_answered'

/** The lines of a file's items its history tells (#1000). */
export const FILE_WAIVER_LINES = [
  'requirement.waiver_requested',
  'requirement.waived',
  'requirement.waiver_refused',
] as const

/**
 * The lines of a subject as the session reads them, once its right on the subject is checked:
 * the client and the firm read the lines shown to the client, staff all but compliance's.
 */
export async function linesOf(
  db: Database,
  rights: Rights,
  subjectId: string,
  /** Other lines told with the subject's own (a file's waivers). */
  also?: SQL,
) {
  const staff = rights.audience === 'backoffice'
  const query = db
    .select({
      id: t.timelineEvent.id,
      action: t.timelineEvent.action,
      actorUserId: t.timelineEvent.actorUserId,
      actorName: t.appUser.displayName,
      actorAudience: t.appUser.audience,
      onBehalfOfHolderId: t.timelineEvent.onBehalfOfHolderId,
      source: t.timelineEvent.source,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
      reason: t.timelineEvent.reason,
      occurredAt: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        also
          ? or(eq(t.timelineEvent.subjectId, subjectId), also)
          : eq(t.timelineEvent.subjectId, subjectId),
        staff ? undefined : eq(t.timelineEvent.visibleToClient, 'yes'),
      ),
    )
    .orderBy(t.timelineEvent.occurredAt, t.timelineEvent.id)
  // A line's `basis` (a « vu » of BO-21, an acceptance of the alert) is core's own: a hash of
  // what was shown, few enough values to be tried back, so it is never served.
  const rows = (await query).map(({ actorAudience, ...r }) => ({
    ...r,
    actorSide: actorAudience ? SIDE[actorAudience] : null,
    after: withoutBasis(r.after),
  }))
  if (!staff) {
    return rows.map((r) => ({
      ...r,
      // An adviser's answer to a company report is his draft until « Renvoyer » (D2 v219 1): its
      // representative reads that it was answered, never its text, edited or withdrawn.
      after:
        rights.audience === 'investor' && r.action === ANSWER_KEPT
          ? { section: (r.after as { section?: unknown } | null)?.section ?? null }
          : r.after,
      reason: SHARED_REASON_ACTIONS.includes(r.action) ? r.reason : null,
    }))
  }
  if (readsSensitive(rights)) return rows
  // A line naming a block the session does not read (the PEP block, BO-31) is not served
  // either: who saved it, and when, would tell a « oui » from a « non ».
  return rows.filter(
    (r) =>
      !complianceOnly(r.action) &&
      (typeof r.after?.kind !== 'string' || readsBlock(rights, r.after.kind)),
  )
}

function withoutBasis(after: Record<string, unknown> | null) {
  if (!after || !('basis' in after)) return after
  const { basis: _, ...rest } = after
  return rest
}

/**
 * The investor file as this session may see it: redacted fields (auth ADR), the current blocks,
 * the requirements and the requests; the screening runs and hits for compliance only.
 */
/**
 * The contact block as staff may read it (issue #160, point 8): an address outside the demo
 * mailbox is a real one, and a created account's details are its owner's, whatever address the
 * block holds, so nothing before the « @ » is shown, nor the phone but its last two digits. The
 * demo's own personas, whose details are invented, stay in clear.
 */
function shownBlock(
  rights: Rights,
  block: typeof t.fileBlock.$inferSelect,
  mailbox: string | undefined,
  created: boolean,
): typeof t.fileBlock.$inferSelect {
  if (rights.audience !== 'backoffice' || block.kind !== 'contact') return block
  const data = (block.data ?? {}) as Record<string, unknown>
  const email = typeof data.email === 'string' ? data.email : ''
  if (!created && email && mailbox && insideDemoMailbox(email, mailbox)) return block
  const phone = typeof data.phone === 'string' ? data.phone : null
  return {
    ...block,
    data: {
      ...data,
      ...(email ? { email: shownAddress(email, mailbox) } : {}),
      ...(phone ? { phone: `•••${phone.replace(/\s/g, '').slice(-2)}` } : {}),
    },
  }
}

/**
 * A block just written, answered as the read shows it (domain API: a write never answers with a
 * field the read hides): the contact block masked for staff.
 */
export async function shownSavedBlock(
  db: Database,
  rights: Rights,
  block: typeof t.fileBlock.$inferSelect,
  mailbox?: string,
): Promise<typeof t.fileBlock.$inferSelect> {
  if (rights.audience !== 'backoffice' || block.kind !== 'contact') return block
  const [file] = await db
    .select({ holderId: t.investorFile.holderId })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, block.investorFileId))
  const created = file ? await heldByCreatedAccount(db, file.holderId) : true
  return shownBlock(rights, block, mailbox, created)
}

export async function getFile(
  db: Database,
  rights: Rights,
  id: string,
  /** `DEMO_MAILBOX`: what staff may read of a contact in clear. */
  mailbox?: string,
) {
  const decision = await authorize(db, rights, 'file.read', { kind: 'investor_file', id })
  if (!decision.allowed) return notFound()
  const [file] = await db.select().from(t.investorFile).where(eq(t.investorFile.id, id))
  if (!file) return notFound()
  const rows = await db
    .select({ block: t.fileBlock, enteredByName: t.appUser.displayName })
    .from(t.fileBlock)
    .leftJoin(t.appUser, eq(t.appUser.id, t.fileBlock.enteredBy))
    .where(and(eq(t.fileBlock.investorFileId, id), isNull(t.fileBlock.supersededAt)))
    .orderBy(t.fileBlock.kind)
  // BO-31: the PEP block is compliance's among staff. Its absence stays said, so that the middle
  // office asks the holder for it; never its answers.
  const blocks = rows.filter((r) => readsBlock(rights, r.block.kind))
  const [holder] = await db
    .select({ type: t.holder.type })
    .from(t.holder)
    .where(eq(t.holder.id, file.holderId))
  // What a person's file lacks and its points (`files/fields.ts`), on every block, so that a block
  // left out of the read (the PEP block for the middle office) is not said absent.
  const completeness =
    holder?.type === 'person'
      ? fileCompleteness(
          rows.map((r) => r.block),
          { status: file.status, now: new Date(), ...(await fileSettings(db)) },
        )
      : null
  const requirements = await db
    .select()
    .from(t.requirement)
    .where(eq(t.requirement.investorFileId, id))
    .orderBy(t.requirement.createdAt)
  // The reason compliance gave the addressee of an item it asked itself (PRD 10.2, `reason` of
  // its line `requirement.added`); an item a rule asks has none, its kind says what it is (the
  // vigilance level is never shown outside the back office, investor PRD 1.8).
  const reasons = new Map(
    requirements.length === 0
      ? []
      : (
          await db
            .select({ id: t.timelineEvent.subjectId, reason: t.timelineEvent.reason })
            .from(t.timelineEvent)
            .where(
              and(
                eq(t.timelineEvent.subjectType, 'requirement'),
                eq(t.timelineEvent.action, 'requirement.added'),
                inArray(
                  t.timelineEvent.subjectId,
                  requirements.map((r) => r.id),
                ),
              ),
            )
        ).map((r) => [r.id, r.reason]),
  )
  const requests = await db
    .select()
    .from(t.request)
    .where(eq(t.request.investorFileId, id))
    .orderBy(t.request.createdAt)
  const compliance = (
    await authorize(db, rights, 'screening.decide', { kind: 'investor_file', id })
  ).allowed
  const screening = compliance
    ? await db
        .select({
          runId: t.screeningRun.id,
          provider: t.screeningRun.provider,
          trigger: t.screeningRun.trigger,
          ranAt: t.screeningRun.ranAt,
          // Which subject the run screened: the file's own, or one of an entity's owners.
          personId: t.screeningRun.personId,
          organisationId: t.screeningRun.organisationId,
          hitId: t.screeningHit.id,
          // The entry at the provider, for BO-43's « Voir l'entrée chez OpenSanctions ».
          providerEntityId: t.screeningHit.providerEntityId,
          name: t.screeningHit.name,
          scoreBp: t.screeningHit.scoreBp,
          topics: t.screeningHit.topics,
          details: t.screeningHit.details,
          decision: t.screeningHit.decision,
          reason: t.screeningHit.reason,
          // When it was decided: BO-41's « Pièces et criblage » dates a cleared match (D3 v145, #559).
          decidedAt: t.screeningHit.decidedAt,
          // Who was screened, as the demo names them: « une correspondance possible sur Bastien
          // Montclar » (D3 v187 `BO-44-direct-etats` state 4), an owner of the entity's file.
          subjectFirstNames: t.person.firstNames,
          subjectLastName: t.person.lastName,
          subjectLegalName: t.organisation.legalName,
        })
        .from(t.screeningRun)
        .leftJoin(t.screeningHit, eq(t.screeningHit.runId, t.screeningRun.id))
        .leftJoin(t.person, eq(t.person.id, t.screeningRun.personId))
        .leftJoin(t.organisation, eq(t.organisation.id, t.screeningRun.organisationId))
        .where(eq(t.screeningRun.investorFileId, id))
        .orderBy(t.screeningRun.ranAt)
    : null
  // BO-41's « Criblage » line: the screening owed since the last one failed (D3 v187), for
  // compliance, which alone reads the screening.
  const owed = compliance ? await owedScreening(db, file) : null
  // BO-42 « 3. Registres »: the latest consultation, its rows and its points, or before the
  // sending what the entity declares, for compliance.
  const registers = compliance ? await registersOf(db, file, new Date()) : null
  // Its reports of an error of the register, from INV-62 (D3 v219), each a point of block 3.
  const reported = compliance ? await registryReportsOf(db, file.id) : null
  // A report on a person's card (#1095, D3 v221) with the card beside it: « Sur la fiche ».
  const cards = reported ? await reportCards(db, file, reported, new Date()) : null
  // And once corrected, the piece it was corrected on: « sur sa carte d'identité acceptée le … ».
  const kept = reported ? await keptPieces(db, file.id, reported) : null
  const registryReports =
    reported?.map((r) => ({
      ...r,
      ...(cards?.has(r.id) ? { card: cards.get(r.id) } : {}),
      ...(kept?.has(r.id) ? { keptPiece: kept.get(r.id) } : {}),
    })) ?? null
  // BO-42's head and « 5. Catégorie d'investisseur » (#889), for compliance, on an entity's file.
  const category = compliance ? await categoryOf(db, file) : null
  const head = compliance ? await reviewHeadOf(db, file, new Date()) : null
  // Blocks 1 and 2 (#889): what is left to do there, added to the tab's count.
  const ownership = compliance && head ? await ownershipOf(db, file, new Date()) : null
  const powers = compliance && head ? await powersOf(db, file, new Date()) : null
  const created =
    rights.audience === 'backoffice' && (await heldByCreatedAccount(db, file.holderId))
  const pendingAccount = blocks.find(
    (r) => r.block.kind === 'bank_details' && r.block.status === 'pending_validation',
  )?.block
  const [before] = pendingAccount
    ? await db
        .select({ data: t.fileBlock.data })
        .from(t.fileBlock)
        .where(
          and(
            eq(t.fileBlock.investorFileId, id),
            eq(t.fileBlock.kind, 'bank_details'),
            lt(t.fileBlock.version, pendingAccount.version),
            ne(t.fileBlock.status, 'pending_validation'),
          ),
        )
        .orderBy(desc(t.fileBlock.version))
        .limit(1)
    : []
  const replacedIban = (before?.data as Record<string, unknown> | undefined)?.iban
  const replaced = typeof replacedIban === 'string' ? replacedIban : null
  const staff = await staffItems(db, rights.audience, requirements, file.holderId)
  // INV-66's section « à revoir »: its pieces are not the back office's to decide until sent again.
  const held =
    rights.audience === 'backoffice' ? await fundsHeldItems(db, file, new Date()) : new Map()
  // Sent again after that: its pieces in review say since when (D3 v227 4).
  const returnedAt =
    rights.audience === 'backoffice' && held.size === 0 ? await fundsReturnedAt(db, file) : null
  const returned = (r: (typeof requirements)[number]) =>
    returnedAt !== null &&
    r.status === 'in_review' &&
    (FUNDS_SECTION_KINDS as readonly string[]).includes(r.kind)
  const update =
    file.isCurrent === 'yes'
      ? await updateRead(
          db,
          file,
          rights.audience === 'backoffice',
          // Only the holder in person may cancel her update: no one else reads it as possible.
          rights.audience === 'investor' && (await holderInPerson(db, file.id, rights.userId)),
        )
      : null
  const validated = await validatedBefore(
    db,
    id,
    blocks.map((r) => r.block),
    rights.audience === 'backoffice' ? { since: update ? new Date(update.since) : null } : null,
  )
  // « Lu sur le document déposé » (D2 v208 `PAR-23-situation-etats` state 3): by kind and
  // version, every value a reading gave (`all`), or the names of those accepted as read.
  const readLines = await db
    .select({ after: t.timelineEvent.after, source: t.timelineEvent.source })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, id),
        eq(t.timelineEvent.action, 'file.block_saved'),
      ),
    )
  const fromReading = new Map<string, 'all' | string[]>()
  for (const { after, source } of readLines) {
    const at = `${after?.kind}:${after?.version}`
    if (source === 'ai_proposal_accepted') fromReading.set(at, 'all')
    else if (Array.isArray(after?.readFields)) {
      fromReading.set(
        at,
        after.readFields.filter((f): f is string => typeof f === 'string'),
      )
    }
  }
  // An account the back office entered on her approved file waits for her code (D3 v133).
  const awaiting = new Set(
    (
      await db
        .select({ id: t.fileBlock.id })
        .from(t.fileBlock)
        .where(and(eq(t.fileBlock.investorFileId, id), awaitsCode()))
    ).map((r) => r.id),
  )
  // « En cours de revue par 1vest depuis le … » (D2 v197 PAR-avant-clic 2 a, #897): when the
  // file sent for review was sent, while it is there.
  const sent =
    file.status === 'submitted' || file.status === 'in_review'
      ? (await submittedSince(db, [id])).get(id)
      : undefined
  // « Non validé, décision de 1vest du … » (D1 suite v11 `DossierEnRevue`, #938).
  const refused = file.status === 'rejected' ? (await rejectedSince(db, [id])).get(id) : undefined
  return ok({
    ...redactFile(rights, file),
    submittedAt: sent ?? null,
    rejectedAt: refused ?? null,
    blocks: blocks.map(({ block, enteredByName }) => ({
      ...shownBlock(rights, block, mailbox, created),
      // What the back office entered is 1vest's to an adviser or a holder: its staff are not
      // named outside it (D2 v173 `PAR-26-suite` state 3, « Saisi par … »).
      ...(rights.audience !== 'backoffice' && block.source.startsWith('backoffice')
        ? { enteredBy: null, enteredByName: null }
        : { enteredByName }),
      awaitsCode: awaiting.has(block.id),
      ...((read) =>
        read === 'all'
          ? { fromReading: true }
          : { fromReading: false, ...(read ? { readFields: read } : {}) })(
        fromReading.get(`${block.kind}:${block.version}`),
      ),
      // D1 DossierCompteEnvoye « remplace FR76 … 017 »: the account a change awaiting its
      // validation replaces: the latest version before it that was not itself awaiting one.
      ...(block.kind === 'bank_details' && block.status === 'pending_validation'
        ? { replacesIban: replaced }
        : {}),
      ...(completeness?.checks[block.kind as PersonBlockKind] ?? {}),
      // « Modifié par vous », « Avant » (D2 v173 `PAR-26-suite` state 3): what 1vest held
      // validated before a block entered for the holder and not confirmed by them yet.
      ...(validated.has(block.kind)
        ? {
            previous: shownBlock(
              rights,
              { ...block, data: validated.get(block.kind) ?? {} },
              mailbox,
              created,
            ).data,
            // Staff read the contact masked: which fields changed is said from the data in
            // clear, so that a masked phone or e-mail that changed is never said unchanged.
            ...(rights.audience === 'backoffice'
              ? { changedKeys: changedKeys(validated.get(block.kind) ?? {}, block.data) }
              : {}),
          }
        : {}),
    })),
    absentBlocks: completeness ? completeness.absent : [],
    staffEnters: staffEnters(rights, file, holder?.type),
    requirements: requirements.map((r) => ({
      ...shownRequirement(rights, r),
      reason: reasons.get(r.id) ?? null,
      // D3 v123, to the back office: the latest automatic reading of the item's piece and
      // what it proposes, and to whom a refusal would go (the panel's wording differs).
      ...(staff.get(r.id) ?? {}),
      ...(held.has(r.id)
        ? { held: 'section_to_review' as const, heldReason: held.get(r.id) ?? null }
        : {}),
      ...(returned(r) ? { returnedAt } : {}),
    })),
    requests,
    screening:
      screening?.map(({ subjectFirstNames, subjectLastName, subjectLegalName, ...line }) => ({
        ...line,
        subjectName:
          subjectLegalName ??
          (subjectLastName ? `${subjectFirstNames ?? ''} ${subjectLastName}`.trim() : null),
      })) ?? null,
    screeningOwed: owed,
    // Left out for anyone else, so that a page tells « not yours » from « not consulted yet ».
    ...(compliance ? { registers, registryReports } : {}),
    // The counts BO-42's tab adds up (« Détention et contrôle n à faire »): computed, never stored.
    ...(compliance
      ? {
          review: head
            ? {
                ...head,
                category,
                open: {
                  registers:
                    (registers?.open ?? 0) +
                    // A report on a link of the graph is block 1's (D3 v232 2).
                    (registryReports?.filter((r) => r.state === 'open' && !r.link).length ?? 0),
                  category: categoryOpen(category),
                  ownership: ownershipOpen(ownership),
                  powers: powersOpen(powers),
                },
                // Block 4's sentence before the decision (D3 v216 state 8): the rule, the powers
                // accepted and still to decide, whether the rule is met.
                signature: powers
                  ? {
                      rule: powers.rule,
                      accepted: acceptedPeople(powers.signatories),
                      toDecide: powers.signatories.filter((s) => s.decision === 'to_decide').length,
                      met: powers.ruleMet,
                    }
                  : null,
              }
            : null,
        }
      : {}),
    // INV-101: the next debit planned on her orders, warned of before the account changes.
    plannedDebit: file.isCurrent === 'yes' ? await plannedDebit(db, rights, file.holderId) : null,
    // INV-101: when the file is next updated and why, and the suitability that stands.
    nextUpdate:
      file.isCurrent === 'yes'
        ? nextUpdate(
            file.nextReviewAt,
            blocks.map((r) => r.block),
            (await testsByProfile(db, file.holderId)).map((x) => x.validUntil),
          )
        : null,
    suitability:
      file.isCurrent === 'yes' ? await standingSuitability(db, rights, file.holderId) : null,
    // #1110: her ELTIF assessment and her sustainability preferences, for her own file (D1
    // (suite) v37 `DurabiliteSuite`, B1); drawn nowhere else.
    eltif:
      file.isCurrent === 'yes' && rights.audience === 'investor'
        ? await eltifAssessment(db, rights, file.holderId, new Date().toISOString().slice(0, 10))
        : null,
    // INV-106: the update the file is in, when it opened, the change declared and the day the
    // answer is expected by (the escalation's restriction delay after its start, 8.4); or the
    // update she sent, in review, and the day she sent it.
    update,
    // BO-41 (D3 v196 `BO-41-mise-a-jour-justificatif-etats`): the proof of her new tax residence
    // the adviser joined in this update, read beside her declaration; staff's only.
    ...(rights.audience === 'backoffice' && update
      ? {
          residenceProof: await residenceProofReview(
            db,
            id,
            new Date(update.since),
            update.change?.kind === 'country' ? update.change.residenceCountry : null,
          ),
          reminded: await remindedInUpdate(db, id, new Date(update.since)),
        }
      : {}),
    // BO-41 « Valider la mise à jour » (D3 v172): the review date an approval now would set, by
    // the level the file holds, and the periods by level. They tell the level: compliance's only.
    ...(readsSensitive(rights) && ['submitted', 'in_review', 'info_requested'].includes(file.status)
      ? {
          nextReviewOnApproval: await nextReview(db, file, new Date()),
          reviewPeriods: await reviewPeriods(db),
        }
      : {}),
  })
}

/**
 * The data 1vest last validated of each block entered for the holder (by the adviser or the
 * back office) and not confirmed by them since: what the block replaces, shown beside it until
 * the holder confirms. None for a block with no validated version before it (a new file's).
 */
/** A value in a stable form: the same data, whatever the order of its keys. */
const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v as object)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
          .join(',')}}`
      : JSON.stringify(v ?? null)

/** The top-level fields of a block that differ between two versions of its data. */
export function changedKeys(before: Record<string, unknown>, after: Record<string, unknown>) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((k) => stable(before[k]) !== stable(after[k]))
    .sort()
}

async function validatedBefore(
  db: Database,
  fileId: string,
  current: readonly (typeof t.fileBlock.$inferSelect)[],
  staff: { since: Date | null } | null,
): Promise<Map<string, Record<string, unknown>>> {
  // For staff, also what waits for their validation, whoever entered it, and what changed since
  // the update opened, validated or not: BO-41 on an update shows each changed block before and
  // after (D3 v172 `BO-41-mise-a-jour`, `-decision`: « Les 2 blocs modifiés sont validés »).
  const entered = current.filter(
    (b) =>
      (b.source !== 'holder' && !b.confirmedByHolderAt) ||
      (staff !== null &&
        (b.status === 'pending_validation' ||
          (staff.since !== null && b.createdAt.getTime() >= staff.since.getTime()))),
  )
  if (entered.length === 0) return new Map()
  const rows = await db
    .select({
      kind: t.fileBlock.kind,
      version: t.fileBlock.version,
      data: t.fileBlock.data,
      validatedAt: t.fileBlock.validatedAt,
    })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        inArray(
          t.fileBlock.kind,
          entered.map((b) => b.kind),
        ),
        isNotNull(t.fileBlock.validatedAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
  // During an update, « Avant » is what the approved file held: a version validated during the
  // review (« Valider le bloc ») is never its own « Avant ».
  const since = staff?.since?.getTime() ?? null
  const found = new Map<string, Record<string, unknown>>()
  for (const b of entered) {
    const row = rows.find(
      (r) =>
        r.kind === b.kind &&
        r.version < b.version &&
        (since === null || (r.validatedAt?.getTime() ?? since) < since),
    )
    if (row) found.set(b.kind, row.data)
  }
  return found
}

/** INV-106, PAR-26, BO-45: the update a current file is in, or the one its holder sent. */
export async function updateRead(
  db: Database,
  file: Pick<typeof t.investorFile.$inferSelect, 'id' | 'status' | 'nextReviewAt'>,
  /** Staff's BO-41: the update sent stays read while an item it asked is awaited. */
  asked = false,
  /** INV-106's: whether `cancel_update` would be taken (#974), read for the investor portal only. */
  holder = false,
) {
  // Sent with her code and in review (D1 v228 `MiseAJourEnvoyee`): its change and the day.
  const sent = await sentUpdate(
    db,
    file,
    asked ? ['submitted', 'in_review', 'info_requested'] : undefined,
  )
  if (sent) {
    return {
      since: sent.since.toISOString(),
      change: sent.change,
      edit: sent.edit,
      answerBy: null,
      sentAt: sent.sentAt.toISOString(),
      // Staff's BO-41 « Dossier validé le » (D3 v172): the submission cleared the approval's
      // columns, the history keeps its date.
      ...(asked
        ? { approvedAt: (await approvalBefore(db, file.id, sent.sentAt))?.toISOString() ?? null }
        : {}),
    }
  }
  const open = await openUpdate(db, file)
  if (!open) return null
  const [row] = await db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, ESCALATION_PARAMETER))
  const steps = (row?.value as typeof ESCALATION_DEFAULT | undefined) ?? ESCALATION_DEFAULT
  const after = (start: string, days: number) =>
    new Date(Date.parse(`${start}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
  const byReview = file.nextReviewAt ? after(file.nextReviewAt, steps.restrict) : null
  // A declared change of country leaves the holder 60 days, however late the update already
  // was (8.4, rule 3: a new tax residence).
  const byChange =
    open.change?.kind === 'country' ? after(open.change.declaredOn, CHANGE_ANSWER_DAYS) : null
  const answerBy =
    [byReview, byChange]
      .filter((d) => d !== null)
      .sort()
      .at(-1) ?? null
  // An update the holder opened to change a block owes nothing by a date: its review day may be
  // months away (#958, D1 suite v12 `MiseAJourSituation`). Once that day has come, it is the
  // file's review, owed by the review's answer date (#974, D1 suite v16); restricted, likewise.
  // A change declared in it keeps its own date (8.4, rule 3).
  const today = parisDay(new Date())
  const owed =
    !open.edit ||
    open.change !== null ||
    file.status === 'restricted' ||
    (file.nextReviewAt !== null && file.nextReviewAt <= today)
  return {
    since: open.since.toISOString(),
    change: open.change,
    edit: open.edit,
    answerBy: owed ? answerBy : null,
    // INV-106 offers « Annuler la modification » only when core would take it (#974), and names
    // what she changed in it (« Modifiée », the home's parts).
    ...(holder
      ? {
          cancellable: (await cancelRefused(db, file, open, new Date())) === null,
          // Why it no longer cancels, said before any click (#1003, D1 suite v19).
          kept: await keptOf(db, file, open, new Date()),
          changes: await changesOf(db, file.id, open.since),
        }
      : {}),
    sentAt: null,
  }
}

/** The current file of a holder, for a portal that knows the holder only. */
export async function currentFileId(db: Database, rights: Rights, holderId: string) {
  const decision = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!decision.allowed) return notFound()
  const [file] = await db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return file ? ok(file.id) : notFound()
}

/** A holder as this session reads it: who it is, its current file's status and its channel. */
export async function getHolder(db: Database, rights: Rights, id: string) {
  const decision = await authorize(db, rights, 'holder.read', { kind: 'holder', id })
  if (!decision.allowed) return notFound()
  const [row] = await db
    .select({
      holder: t.holder,
      person: {
        id: t.person.id,
        civility: t.person.civility,
        firstNames: t.person.firstNames,
        lastName: t.person.lastName,
        email: t.person.email,
        phone: t.person.phone,
      },
      organisation: {
        id: t.organisation.id,
        legalName: t.organisation.legalName,
        legalForm: t.organisation.legalForm,
        registrationNumber: t.organisation.registrationNumber,
        jurisdiction: t.organisation.jurisdiction,
      },
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, id))
  if (!row) return notFound()
  const [file] = await db
    .select({ id: t.investorFile.id, status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, id), eq(t.investorFile.isCurrent, 'yes')))
  const readsFile =
    file &&
    (await authorize(db, rights, 'file.read', { kind: 'investor_file', id: file.id })).allowed
  // INV-10, INV-34: who advises the holder and their firm (D1 « Votre conseiller »): the name,
  // the address the adviser signs in with (in the demo an alias of the demo mailbox, rule 9),
  // and the firm's town; the phone and the firm's address they show their clients when they set
  // them (PAR-80 « Coordonnées vues par vos clients »), the address in place of the sign-in one.
  // Staff read the sign-in address as before, and no phone: what an adviser types for clients
  // may be an outside address, never shown to the back office in clear (demo guards).
  // No title or colour is held for them (#176 holds what is owed).
  const forClients = rights.audience !== 'backoffice'
  const [found] = row.holder.referentAdviserId
    ? await db
        .select({
          id: t.appUser.id,
          name: t.appUser.displayName,
          email: forClients
            ? sql<string>`coalesce(${t.appUser.contactEmail}, ${t.appUser.email})`
            : t.appUser.email,
          phone: t.appUser.contactPhone,
        })
        .from(t.appUser)
        .where(eq(t.appUser.id, row.holder.referentAdviserId))
    : []
  const referent =
    found && !forClients ? { id: found.id, name: found.name, email: found.email } : found
  // BO-26 « Conseiller référent depuis le » (D3 v113): its gender for the agreement, and since
  // when: the day she joined its firm (« Être mis en relation »), else the start of her first
  // access, her account opened with the firm that named it.
  const staffReads = referent !== undefined && rights.audience === 'backoffice'
  const [granted] = staffReads
    ? await db
        .select({ at: sql<Date>`min(${t.accessGrant.startsAt})` })
        .from(t.accessGrant)
        .where(eq(t.accessGrant.holderId, id))
    : []
  const civility = referent ? ADVISER_CIVILITY.get(referent.id) : undefined
  const referentSince = staffReads
    ? ((await joinedFirmAt(db, id)) ?? (granted?.at ? new Date(granted.at) : null))
    : null
  const [firm] = row.holder.adviserFirmId
    ? await db
        .select({
          id: t.organisation.id,
          name: t.organisation.legalName,
          address: t.organisation.address,
          // PAR-61: the firm's colour tints the band of « Votre conseiller », already readable.
          accent: sql<string | null>`${t.organisation.branding} -> 'colors' ->> 'accent'`,
        })
        .from(t.organisation)
        .where(eq(t.organisation.id, row.holder.adviserFirmId))
    : []
  // INV-102 « depuis le »: when she joined the firm that advises her, by accepting the invitation
  // that answered her « Être mis en relation ». A client the firm created has no such date here.
  const joined = row.holder.adviserFirmId ? await joinedFirmAt(db, id) : null
  // The signature rule's justification is compliance's reading (BO-42 block 4), staff only.
  const {
    salesforceId,
    signatureRuleDocumentId,
    signatureRuleReference,
    signatureRulePeople,
    signatureRule,
    signatureLimit,
    mifidCategory,
    mifidClass,
    ...holder
  } = row.holder
  // The signature rule and the investor category are the file's (BO-42 blocks 4 and 5): a staff
  // role that does not read files (sales, administrators) reads neither, as BO-33's record
  // (`docs/adr/2026-12-15-entity-record-reads.md`, #1287). Clients and advisers read their own.
  const fileFacts =
    rights.audience !== 'backoffice' ||
    rights.staffRoles.some((role) => STAFF_RIGHTS[role].includes('file.read'))
  // PAR-24 « Coordonnées »: the adviser reads the e-mail and the mobile they typed at the
  // client's creation (PAR-22). Staff read them through the contact block, masked (demo guards).
  const { email, phone, ...who } = row.person ?? { email: null, phone: null }
  // INV-42 « Coordonnées »: the person herself reads her account's e-mail and the mobile of her
  // sign-up, before her contact block is first saved. Another investor session does not.
  const [herself] =
    rights.audience === 'investor' && row.holder.personId
      ? await db
          .select({ email: t.appUser.email })
          .from(t.appUser)
          .where(and(eq(t.appUser.id, rights.userId), eq(t.appUser.personId, row.holder.personId)))
      : []
  // D2 v133, PAR-21 « Montrées par la cliente » and the date of her consent: the latest time she
  // turned her switch on, while it is on.
  const [consent] = row.holder.directOrdersShown
    ? await db
        .select({ at: t.timelineEvent.occurredAt })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, id),
            eq(t.timelineEvent.action, 'holder.direct_orders_shown'),
          ),
        )
        .orderBy(desc(t.timelineEvent.occurredAt))
        .limit(1)
    : []
  // BO-31's header « Conseiller » (D3 v137): her latest request « Être mis en relation », staff's,
  // as her history's lines are.
  const introduction = rights.audience === 'backoffice' ? await latestRequestOf(db, id) : null
  // INV-25, INV-27 for an LP team (D1 v236 `CalendrierInstit`, v239 `EcheanceAppel*`, #471):
  // « Votre contact 1vest », the sales user who owns the holder's client group (foundations 16,
  // point 7), with the address and phone shown to clients. The investor audience only.
  const contact =
    rights.audience === 'investor' ? await cardContact(db, row.holder.clientGroupId) : null
  return ok({
    ...holder,
    ...(fileFacts ? { signatureRule, signatureLimit, mifidCategory, mifidClass } : {}),
    directOrdersShownAt: consent?.at ?? null,
    ...(rights.audience === 'backoffice' ? { adviserRequest: introduction } : {}),
    ...(rights.audience === 'backoffice' ? { salesforceId } : {}),
    ...(rights.audience === 'backoffice' && fileFacts
      ? { signatureRuleDocumentId, signatureRuleReference, signatureRulePeople }
      : {}),
    person: row.holder.personId
      ? {
          ...who,
          ...(rights.audience === 'partner' ? { email, phone } : {}),
          // Her account's address, the one she signs in with, and her sign-up's mobile.
          ...(herself ? { email: herself.email, phone } : {}),
        }
      : null,
    organisation: row.holder.organisationId ? row.organisation : null,
    file: readsFile ? { id: file.id, status: file.status } : null,
    // BO-26's « Conseiller référent depuis le » is staff's: the other audiences read the referent
    // as before.
    referent: referent
      ? {
          ...referent,
          ...(rights.audience === 'backoffice'
            ? {
                gender: civility === 'Mme' ? 'female' : civility === 'M.' ? 'male' : null,
                since: referentSince,
              }
            : {}),
        }
      : null,
    adviserFirm: firm
      ? {
          id: firm.id,
          name: firm.name,
          city: firm.address?.city ?? null,
          color:
            firm.accent && /^#[0-9a-f]{6}$/i.test(firm.accent) ? firm.accent.toLowerCase() : null,
        }
      : null,
    adviserSince: joined,
    // D1 v211 ContactEtats: her own request while its task is open, for her alone.
    ...(herself ? { contactRequest: await openContactRequest(db, id) } : {}),
    ...(rights.audience === 'investor' ? { onevestContact: contact ?? null } : {}),
    // D1 v69 1 a (#1307): an entity's team writes to the adviser who follows it, whoever
    // represents it; its message is filed with the entity.
    ...(rights.audience === 'investor' && firm && row.holder.type !== 'person'
      ? { writesToAdviser: true }
      : {}),
    // D1 v69 3 a: the companies she represents that her adviser follows too, « Au nom de » in
    // her own form; for her alone.
    ...(herself && firm && row.holder.personId
      ? {
          writesFor: await writesFor(db, rights, row.holder.personId, {
            firmId: firm.id,
            referentId: row.holder.referentAdviserId,
          }),
        }
      : {}),
  })
}

/**
 * The companies a retail client writes for to her adviser (D1 v69 3 a): those she represents
 * (`representedBy`), followed by the same firm and the same referent as her own holder, that her
 * session reaches (`reachesHolder`, the early grant of #1245 included). Oldest first.
 */
async function writesFor(
  db: Database,
  rights: Rights,
  personId: string,
  own: { firmId: string; referentId: string | null },
) {
  const out: { holderId: string; name: string; legalForm: string | null }[] = []
  for (const c of await representedBy(db, personId)) {
    if (c.firmId !== own.firmId) continue
    const [h] = await db
      .select({ referent: t.holder.referentAdviserId })
      .from(t.holder)
      .where(eq(t.holder.id, c.holderId))
    if ((h?.referent ?? null) !== own.referentId) continue
    if (!(await reachesHolder(db, rights, c.holderId))) continue
    out.push({ holderId: c.holderId, name: c.name, legalForm: c.legalForm })
  }
  return out
}

/** Reads the subject of a request: its subscription, or its file. */
export async function readsRequestSubject(
  db: Database,
  rights: Rights,
  req: { subscriptionId: string | null; investorFileId: string | null },
) {
  if (req.subscriptionId) {
    return (
      await authorize(db, rights, 'subscription.read', {
        kind: 'subscription',
        id: req.subscriptionId,
      })
    ).allowed
  }
  if (req.investorFileId) {
    return (
      await authorize(db, rights, 'file.read', { kind: 'investor_file', id: req.investorFileId })
    ).allowed
  }
  return false
}

/** The requests of a subscription, open ones first, for whoever reads it (7.1, `info_requested`). */
export async function listSubscriptionRequests(db: Database, rights: Rights, id: string) {
  const decision = await authorize(db, rights, 'subscription.read', { kind: 'subscription', id })
  if (!decision.allowed) return notFound()
  const rows = await db
    .select()
    .from(t.request)
    .where(eq(t.request.subscriptionId, id))
    .orderBy(desc(t.request.createdAt))
  return ok(rows.sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open')))
}

/** One request with its thread of messages. */
export async function getRequest(db: Database, rights: Rights, id: string) {
  const [req] = await db.select().from(t.request).where(eq(t.request.id, id))
  if (!req || !(await readsRequestSubject(db, rights, req))) return notFound()
  const messages = await db
    .select({
      id: t.requestMessage.id,
      authorUserId: t.requestMessage.authorUserId,
      authorName: t.appUser.displayName,
      onBehalfOfHolderId: t.requestMessage.onBehalfOfHolderId,
      body: t.requestMessage.body,
      documentIds: t.requestMessage.documentIds,
      createdAt: t.requestMessage.createdAt,
    })
    .from(t.requestMessage)
    .leftJoin(t.appUser, eq(t.appUser.id, t.requestMessage.authorUserId))
    .where(eq(t.requestMessage.requestId, id))
    .orderBy(t.requestMessage.createdAt)
  // BO-24's item (#969): the piece asked, so that the holder's screens say what is asked and
  // mark its block « Demandé »; null for a free subject.
  const [requirement] = req.requirementId
    ? await db
        .select({
          id: t.requirement.id,
          kind: t.requirement.kind,
          status: t.requirement.status,
        })
        .from(t.requirement)
        .where(eq(t.requirement.id, req.requirementId))
    : []
  return ok({
    ...req,
    requirement: requirement ?? null,
    ...(await requestEnd(db, req)),
    addressee: await addressee(db, req, rights.audience === 'backoffice'),
    /**
     * BO-21 « Demandes », to the back office only: when it is reminded, then escalated, and what
     * was already sent (the middle office's task included).
     */
    ...(rights.audience === 'backoffice'
      ? { reminders: await requestSchedule(db as unknown as Tx, req) }
      : {}),
    messages,
  })
}

/**
 * Who the request waits on, named (D3 BO-21, « À Julien Abadie, Hélianthe Patrimoine »): the
 * addressee's name, and the firm it is a live member of, if any. `null` while the request names
 * only a role.
 */
async function addressee(
  db: Database,
  req: typeof t.request.$inferSelect,
  staff = false,
): Promise<{
  userId: string
  name: string
  firm: string | null
  /**
   * What the addressee does for the file's holder (D3 v187 `BO-42-registres-etats` 5, « Paul
   * Estève, préparateur »): a file's request sent to one of an entity's people, by their live
   * grant, to the back office only; absent otherwise.
   */
  role?: 'preparer' | 'signatory'
} | null> {
  if (!req.addresseeUserId) return null
  const role = staff ? await holderRole(db, req, req.addresseeUserId) : null
  const [row] = await db
    .select({ name: t.appUser.displayName, firm: t.organisation.legalName })
    .from(t.appUser)
    .leftJoin(
      t.firmMembership,
      and(eq(t.firmMembership.userId, t.appUser.id), isNull(t.firmMembership.revokedAt)),
    )
    .leftJoin(t.organisation, eq(t.organisation.id, t.firmMembership.adviserFirmId))
    .where(eq(t.appUser.id, req.addresseeUserId))
    .orderBy(t.firmMembership.createdAt)
    .limit(1)
  return row
    ? {
        userId: req.addresseeUserId,
        name: row.name,
        firm: row.firm ?? null,
        ...(role ? { role } : {}),
      }
    : null
}

/** The addressee's grant on the file's holder: preparing it first, else signing. */
async function holderRole(
  db: Database,
  req: typeof t.request.$inferSelect,
  userId: string,
): Promise<'preparer' | 'signatory' | null> {
  if (!req.investorFileId || req.addresseeRole !== 'investor') return null
  const [file] = await db
    .select({ holderId: t.investorFile.holderId })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, req.investorFileId))
  if (!file) return null
  const tx = db as unknown as Tx
  const place = await holderPlace(tx, file.holderId)
  for (const role of ['preparer', 'signatory'] as const) {
    if ((await clientUsers(tx, place, [role])).includes(userId)) return role
  }
  return null
}

/**
 * When a request stopped waiting, and why (D3 v112 BO-21-papier-demande-close): answered, at its
 * answer; cancelled, at its line, with the cause it says (`REQUEST_END_CAUSES`: the paper form's
 * signature recorded, the order moved, the filing voided). An order that moved ends its requests
 * in the write that records the order's status line, at the same instant and after them, so that
 * line says the status it moved to (`movedTo`, D3 v121 BO-21-demande-ordre-change), or that it was the
 * paper signature (a line written before 30 November says `order_moved` for it). No such line:
 * `movedTo` stays `null`. Open: all `null`.
 */
async function requestEnd(
  db: Database,
  req: typeof t.request.$inferSelect,
): Promise<{ closedAt: Date | null; cause: string | null; movedTo: string | null }> {
  if (req.status === 'answered')
    return { closedAt: req.answeredAt, cause: 'answered', movedTo: null }
  if (req.status === 'open') return { closedAt: null, cause: null, movedTo: null }
  const [line] = await db
    .select({
      at: t.timelineEvent.occurredAt,
      seq: t.timelineEvent.seq,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'request'),
        eq(t.timelineEvent.subjectId, req.id),
        eq(t.timelineEvent.action, `request.${req.status}`),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  const after = line?.after as { cause?: unknown; subscriptionId?: unknown } | null | undefined
  const cause = typeof after?.cause === 'string' ? after.cause : null
  const closedAt = line?.at ?? null
  if (!line || cause !== 'order_moved' || typeof after?.subscriptionId !== 'string')
    return { closedAt, cause, movedTo: null }
  // The order's first status line written with it, in the same transaction.
  const moves = await db
    .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'subscription'),
        eq(t.timelineEvent.subjectId, after.subscriptionId),
        eq(t.timelineEvent.occurredAt, line.at),
        gt(t.timelineEvent.seq, line.seq),
        // The order's own record of the request's end is not a move.
        ne(t.timelineEvent.action, REQUEST_CLOSED),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
  const moved = moves.find(
    (m) => typeof (m.after as { status?: unknown } | null)?.status === 'string',
  )
  if (!moved) return { closedAt, cause, movedTo: null }
  if (moved.action === 'subscription.signed_offline')
    return { closedAt, cause: 'signature_recorded', movedTo: null }
  return { closedAt, cause, movedTo: (moved.after as { status: string }).status }
}

/** A payment of a subscription this session reads (foundations 9). */
export async function getPayment(db: Database, rights: Rights, id: string) {
  const [payment] = await db.select().from(t.payment).where(eq(t.payment.id, id))
  if (!payment?.subscriptionId) return notFound()
  const decision = await authorize(db, rights, 'subscription.read', {
    kind: 'subscription',
    id: payment.subscriptionId,
  })
  if (!decision.allowed) return notFound()
  const { matchedBy, ...shown } = payment
  return ok(rights.audience === 'backoffice' ? payment : shown)
}

/**
 * The payment lines of a subscription, newest first: the transfers received, one sent back and
 * the one expected after it, the refunds sent (`direction: 'outgoing'`).
 */
export async function listPayments(db: Database, rights: Rights, subscriptionId: string) {
  const decision = await authorize(db, rights, 'subscription.read', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return notFound()
  const rows = await db
    .select()
    .from(t.payment)
    .where(eq(t.payment.subscriptionId, subscriptionId))
    .orderBy(desc(t.payment.createdAt), desc(t.payment.reference))
  if (rights.audience !== 'backoffice') return ok(rows.map(({ matchedBy, ...shown }) => shown))
  // BO-80 (D3 v205): compliance's decision on another payer, said to both its roles, with its
  // reason, which is staff only.
  const decided = await payerDecisions(
    db,
    rows.filter((p) => p.mismatchReason === 'payer' || p.status === 'matched').map((p) => p.id),
  )
  return ok(rows.map((p) => ({ ...p, payerDecision: decided.get(p.id) ?? null })))
}

/** Compliance's last decision on the payer of each of these payments, by payment. */
async function payerDecisions(db: Database, ids: string[]) {
  const decided = new Map<
    string,
    { decision: 'accepted' | 'refused'; at: Date; by: string | null; reason: string | null }
  >()
  if (ids.length === 0) return decided
  const lines = await db
    .select({
      paymentId: t.timelineEvent.subjectId,
      action: t.timelineEvent.action,
      at: t.timelineEvent.occurredAt,
      by: t.appUser.displayName,
      reason: t.timelineEvent.reason,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'payment'),
        inArray(t.timelineEvent.subjectId, ids),
        inArray(t.timelineEvent.action, ['payment.payer_accepted', 'payment.payer_refused']),
      ),
    )
    .orderBy(t.timelineEvent.occurredAt)
  for (const line of lines) {
    decided.set(line.paymentId, {
      decision: line.action === 'payment.payer_refused' ? 'refused' : 'accepted',
      at: line.at,
      by: line.by,
      reason: line.reason,
    })
  }
  return decided
}

/** The session's own notifications, newest first. */
export async function listNotifications(db: Database, rights: Rights, input: PageInput = {}) {
  const limit = limitOf(input)
  const after = decode(input.cursor)
  const rows = await db
    .select()
    .from(t.notification)
    .where(
      and(
        eq(t.notification.recipientUserId, rights.userId),
        // A demo profile is shared: another visitor's orders do not ring its bell (PRD 50, 6.2).
        visibleSubject(t.notification.subjectType, t.notification.subjectId),
        after
          ? or(
              lt(t.notification.createdAt, after.at),
              and(eq(t.notification.createdAt, after.at), lt(t.notification.id, after.id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(t.notification.createdAt), desc(t.notification.id))
    .limit(limit + 1)
  const items = rows.slice(0, limit)
  const last = items.at(-1)
  // PAR-11, BO-10: an adviser's or a staff member's line names its category, the client and the
  // fund.
  const label = await notificationLabels(db, rights, items)
  return ok({
    items: rights.audience === 'investor' ? items : items.map((n) => ({ ...n, ...label(n) })),
    next: rows.length > limit && last ? encode(last.createdAt, last.id) : null,
  })
}

/** The back office's open tasks for the session's roles, oldest first: the work queue. */
export async function listTasks(db: Database, rights: Rights) {
  if (rights.audience !== 'backoffice' || rights.staffRoles.length === 0) return ok([])
  const rows = await db
    .select()
    .from(t.task)
    .where(
      and(
        eq(t.task.status, 'open'),
        // The display filter of the guided journeys (PRD 50, 6.2), as the menu counts it.
        visibleTask(t.task),
        // The team reads its tasks; a task given to a member is read while they are of the
        // team, so a revoked role stops it at the next request (foundations 5). A task of no
        // team, given to a person (`task_has_target`), is read by that person.
        or(
          inArray(t.task.role, rights.staffRoles),
          and(isNull(t.task.role), eq(t.task.assigneeUserId, rights.userId)),
        ),
      ),
    )
    .orderBy(t.task.createdAt)
  // Who holds each task and what it is about (BO-10), read once for the list.
  const label = await taskLabels(db, rows)
  // When its age turns amber, from BO-94's alert of its kind (#253); null without a due date.
  const delays = await taskDelays(db)
  // A second look is not for who took the first decision (BO-41, #897 D3 v205): said on its line.
  const decided = await firstDeciders(db, rows)
  return ok(
    rows.map((row) => ({
      ...row,
      ...label(row),
      alertAt: row.dueAt ? alertAtOf(row.dueAt, delays[row.kind]?.alert ?? 0) : null,
      notFor: decided.get(row.id) ?? null,
    })),
  )
}

/**
 * A document as its readers see it: what the list shows. Where it is stored, its digest, who
 * uploaded it and its visibility stay in `core`; a holder's document says from which side it
 * was filed, never who. What an upload answers with.
 */
export function shownDocument(
  doc: typeof t.document.$inferSelect,
  receivedAt: string | null = null,
  /** A holder's document only: a fund's documents carry no such field. */
  uploadedBySide?: ActorSide | null,
  /** The session's own last opening of it (`openedAtOf`), on the reads that list documents. */
  openedAt?: Date | null,
) {
  return {
    id: doc.id,
    class: doc.class,
    category: doc.category,
    title: doc.title,
    subscriptionId: doc.subscriptionId,
    investorFileId: doc.investorFileId,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    /** How many pages it has (BO-21): a PDF's count, 1 for an image, null when not counted. */
    pageCount: doc.pageCount,
    source: doc.source,
    /** The day a piece given outside the app arrived (#183), from its `document.added` line. */
    receivedAt,
    /**
     * The side of who filed it, as a timeline line's `actorSide` (#240, D1 group 5: « Déposée
     * par votre conseiller »): a side only, never who; none when no account filed it.
     */
    ...(uploadedBySide !== undefined ? { uploadedBySide } : {}),
    publishedAt: doc.publishedAt,
    /** INV-81 « Ajouté à votre espace »: the day it was filed, a fund's or a holder's. */
    addedAt: doc.createdAt,
    /**
     * INV-81 « Lecture : Ouvert par vous le … »: the last time this user opened it (a link to
     * read it was issued, `document_access`) before this session began, null if never.
     */
    ...(openedAt !== undefined ? { openedAt } : {}),
    /** The last day a report covers (« Exercice clos le 30/06/2026 »), where it is known. */
    periodEnd: doc.periodEnd,
  }
}

/**
 * As `ensureOrderRequirements` asks it at the signature: a retail order whose amount reaches the
 * threshold, or whose holder's file is at enhanced vigilance. Once the order holds the item, the
 * item tells, a waived one as not asked; once signed without it, nothing is asked: a level raised
 * after the signature is not told (foundations 8.2). The level is the file's: on the investor
 * side, a reader who does not read the file (a viewer, an outside adviser on one order) gets no
 * answer (`undefined`). The adviser and the client read the item it opens, though it tells the
 * level (auth ADR, owner #20), so this tells them nothing more.
 */
async function fundsEvidence(db: Database, rights: Rights, sub: Subscription, upTo?: number) {
  if (sub.channel === 'institutional') return null
  const [file] = sub.holderId
    ? await db
        .select({ id: t.investorFile.id, vigilance: t.investorFile.vigilanceLevel })
        .from(t.investorFile)
        .where(and(eq(t.investorFile.holderId, sub.holderId), eq(t.investorFile.isCurrent, 'yes')))
    : []
  if (
    rights.audience === 'investor' &&
    file &&
    !(await authorize(db, rights, 'file.read', { kind: 'investor_file', id: file.id })).allowed
  )
    return undefined
  const threshold = upTo ?? (await fundsOriginThreshold(db))
  const [item] = await db
    .select({ status: t.requirement.status })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.subscriptionId, sub.id),
        eq(t.requirement.kind, 'funds_origin_evidence'),
      ),
    )
    .limit(1)
  if (item) return { asked: item.status !== 'waived', threshold }
  if (sub.signedAt) return { asked: false, threshold }
  if ((sub.amount ?? 0) >= threshold) return { asked: true, threshold }
  return { asked: file?.vigilance === 'enhanced', threshold }
}

/**
 * The day each piece received outside the app arrived, as its `document.added` line keeps it,
 * or the `document.origin_given` line of an evidence given its origin later (#239).
 */
async function receivedDays(db: Database, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const lines = await db
    .select({ id: t.timelineEvent.subjectId, after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'document'),
        inArray(t.timelineEvent.action, ['document.added', 'document.origin_given']),
        inArray(t.timelineEvent.subjectId, ids),
      ),
    )
    .orderBy(t.timelineEvent.seq)
  const out = new Map<string, string>()
  for (const l of lines) {
    const day = l.after?.receivedAt
    if (typeof day === 'string') out.set(l.id, day)
  }
  return out
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The last time this user opened each of these documents (INV-81), by `document_access`. */
export async function openedAtOf(
  db: Pick<Database, 'select'>,
  rights: Pick<Rights, 'userId' | 'sessionId'>,
  ids: string[],
): Promise<Map<string, Date>> {
  if (ids.length === 0) return new Map()
  // INV-81: an opening before this visit, the session's start; the visit's own come after it.
  // A caller with no stored session (a script) has no visit to leave out.
  const [visit] = UUID.test(rights.sessionId)
    ? await db
        .select({ at: t.session.createdAt })
        .from(t.session)
        .where(and(eq(t.session.id, rights.sessionId), eq(t.session.userId, rights.userId)))
    : []
  const rows = await db
    .select({ id: t.documentAccess.documentId, at: max(t.documentAccess.createdAt) })
    .from(t.documentAccess)
    .where(
      and(
        eq(t.documentAccess.userId, rights.userId),
        inArray(t.documentAccess.documentId, ids),
        ...(visit ? [lt(t.documentAccess.createdAt, visit.at)] : []),
      ),
    )
    .groupBy(t.documentAccess.documentId)
  return new Map(rows.flatMap((r) => (r.at ? [[r.id, r.at] as const] : [])))
}

/**
 * A notice's request: its centralisation, and whether her firm reads it (staff only), as
 * `authorize` lets it: the firm that prepared it, still hers, and no direct units it hides.
 */
function redemptionOf(
  doc: { redemptionRequestId: string | null; holdsHiddenUnits: boolean },
  requests: Map<
    string,
    {
      centralisation: string
      firmId: string | null
      holderFirmId: string | null
      shown: boolean
    }
  >,
  rights: Rights,
) {
  const r = doc.redemptionRequestId ? requests.get(doc.redemptionRequestId) : undefined
  if (!r) return {}
  return {
    redemption: {
      centralisation: r.centralisation,
      ...(rights.audience === 'backoffice'
        ? {
            firmReads:
              r.firmId !== null &&
              r.firmId === r.holderFirmId &&
              (!doc.holdsHiddenUnits || r.shown),
          }
        : {}),
    },
  }
}

/** A holder's documents that the session may read: each checked by `authorize`. */
export async function listDocuments(db: Database, rights: Rights, holderId: string) {
  const decision = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!decision.allowed) return notFound()
  const joined = await db
    .select({ doc: t.document, audience: t.appUser.audience })
    .from(t.document)
    .leftJoin(t.appUser, eq(t.appUser.id, t.document.uploadedBy))
    .where(and(eq(t.document.holderId, holderId), isNull(t.document.deletedAt)))
    .orderBy(desc(t.document.publishedAt))
  const rows = joined.map((r) => r.doc)
  const sides = new Map(joined.map((r) => [r.doc.id, r.audience ? SIDE[r.audience] : null]))
  // A piece sent in the app arrived as it was filed: it has no day of its own.
  const days = await receivedDays(
    db,
    rows.filter((d) => d.source !== 'in_app').map((d) => d.id),
  )
  const opened = await openedAtOf(
    db,
    rights,
    rows.map((d) => d.id),
  )
  // A redemption's notice (#841): the centralisation it names, for its title in the reader's
  // language, and, for the back office, whether her firm reads it (it prepared the request).
  const noticed = rows.flatMap((d) => (d.redemptionRequestId ? [d.redemptionRequestId] : []))
  const requests = new Map(
    (noticed.length > 0
      ? await db
          .select({
            id: t.redemptionRequest.id,
            centralisation: t.redemptionRun.centralisationDate,
            firmId: t.redemptionRequest.adviserFirmId,
            holderFirmId: t.holder.adviserFirmId,
            shown: t.holder.directOrdersShown,
          })
          .from(t.redemptionRequest)
          .innerJoin(t.redemptionRun, eq(t.redemptionRun.id, t.redemptionRequest.runId))
          .innerJoin(t.holder, eq(t.holder.id, t.redemptionRequest.holderId))
          .where(inArray(t.redemptionRequest.id, noticed))
      : []
    ).map((r) => [r.id, r] as const),
  )
  // A subscription's notice (#919): the fund it names, for its title in the reader's language,
  // and, for the back office, whether her firm reads it as `authorize` lets it: the firm of an
  // advised order still hers, or a direct one she shows it, and no direct units it hides.
  const ordered = rows.flatMap((d) =>
    d.category === 'contract_note' && d.subscriptionId ? [d.subscriptionId] : [],
  )
  const orders = new Map(
    (ordered.length > 0
      ? await db
          .select({
            id: t.subscription.id,
            fund: t.fund.name,
            channel: t.subscription.channel,
            firmId: t.subscription.adviserFirmId,
            holderFirmId: t.holder.adviserFirmId,
            shown: t.holder.directOrdersShown,
          })
          .from(t.subscription)
          .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
          .innerJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
          .where(inArray(t.subscription.id, ordered))
      : []
    ).map((o) => [o.id, o] as const),
  )
  const subscriptionNoticeOf = (doc: (typeof rows)[number]) => {
    const o =
      doc.category === 'contract_note' && doc.subscriptionId && orders.get(doc.subscriptionId)
    if (!o) return {}
    const firmReads =
      o.holderFirmId !== null &&
      (o.channel === 'direct' ? o.shown === true : o.firmId === o.holderFirmId) &&
      (!doc.holdsHiddenUnits || o.shown === true)
    return {
      subscriptionNotice: {
        fund: o.fund,
        ...(rights.audience === 'backoffice' ? { firmReads } : {}),
      },
    }
  }
  const items = []
  for (const doc of rows) {
    if ((await authorize(db, rights, 'document.read', { kind: 'document', id: doc.id })).allowed) {
      items.push({
        ...shownDocument(
          doc,
          days.get(doc.id) ?? null,
          sides.get(doc.id) ?? null,
          opened.get(doc.id) ?? null,
        ),
        // The fund a document without a subscription belongs to: a redemption's notice (#841).
        fundId: doc.fundId,
        ...redemptionOf(doc, requests, rights),
        ...subscriptionNoticeOf(doc),
        // The fund event a notice notifies (#660), for its call's tranche and amount: the
        // holder's side and the back office, never a firm's.
        ...(rights.audience === 'investor' || rights.audience === 'backoffice'
          ? { fundEventId: doc.fundEventId }
          : {}),
      })
    }
  }
  return ok(items)
}

/**
 * Since when the middle office reviews the account of the holder's current file: its open
 * review task's day (`validate_bank_account`). None when no task is open, the account then being
 * reviewed with the file's update (`files/update.ts`).
 */
async function accountReviewSince(db: Database, holderId: string): Promise<Date | null> {
  const [task] = await db
    .select({ at: t.task.createdAt })
    .from(t.task)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.task.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.task.kind, ACCOUNT_TASK),
        eq(t.task.status, 'open'),
      ),
    )
    .orderBy(desc(t.task.createdAt))
    .limit(1)
  return task?.at ?? null
}
