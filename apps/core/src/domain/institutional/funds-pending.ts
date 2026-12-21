import { and, desc, eq, gt, gte, inArray, isNull, or, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { bicOf, compactIban, EEA, ibanValid, isFictitiousIban } from '../files/fields'
import { loadGraph } from '../ownership/graph'
import { GRAPH_TYPES } from '../ownership/rules'
import { payerTolerance, samePayer } from '../payments/payer'
import { record, type Tx, type Writer } from '../write'
import { TEAM_OPEN } from './entity-update'
import { SECTION_SENT } from './identity-pending'

/**
 * INV-66's state, read by its section (`entity-funds.ts`), by INV-61's file (`entity-file.ts`) and
 * by the payment's payer check (`payments/service.ts`), without importing either: the answers of
 * this commitment, the entity's account and its RIB, the evidence, the entity that pays.
 */

/** The six origins of the funds (PRD 10, `funds.origin`), in the cards' order (D1 v269). */
export const ORIGINS = [
  'operating_cash',
  'asset_sale',
  'partner_contribution',
  'subsidiary_dividends',
  'loan',
  'other',
] as const
export type Origin = (typeof ORIGINS)[number]

/** The section's items: the evidence of this commitment, and the entity's RIB. */
export const FUNDS_EVIDENCE = 'source_of_funds_statement'
export const FUNDS_RIB = 'bank_statement_header'
/** The timeline line of a save of the answers of this commitment. */
export const FUNDS_SAVED = 'entity_file.funds_saved'
export const ACCOUNT_SAVED = 'entity_file.funds_account_saved'
/**
 * BO-41 « Historique » (D3 v227 4, #1192): the section went back « à revoir », its review withdrawn
 * (when and why, and how many pieces); then the client sent it again, its pieces back to review.
 */
export const FUNDS_WITHDRAWN = 'entity_file.funds_section_withdrawn'
export const FUNDS_RETURNED = 'entity_file.funds_section_returned'
/** `subscription.answers`' key that holds INV-66's answers for this commitment. */
export const FUNDS_KEY = 'funds'
/** The bound of a typed text (« Précisions », « Pourquoi ? »). */
export const FUNDS_TEXT_MAX = 2000

export type FundsAnswers = {
  origin: Origin | null
  explanation: string | null
  /** « Les fonds viendront d'une autre entité du groupe »: null, unchecked. */
  otherPayer: { entityId: string | null; reason: string | null } | null
}

export type StoredFunds = FundsAnswers & { by?: string; at?: string }

export function fundsAnswersOf(answers: unknown): StoredFunds {
  const raw = ((answers as Record<string, unknown> | null)?.[FUNDS_KEY] ?? {}) as Record<
    string,
    unknown
  >
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)
  const payer = raw.otherPayer as Record<string, unknown> | null | undefined
  return {
    origin: (ORIGINS as readonly unknown[]).includes(raw.origin) ? (raw.origin as Origin) : null,
    explanation: str(raw.explanation),
    otherPayer:
      payer && typeof payer === 'object'
        ? { entityId: str(payer.entityId), reason: str(payer.reason) }
        : null,
    ...(typeof raw.by === 'string' ? { by: raw.by } : {}),
    ...(typeof raw.at === 'string' ? { at: raw.at } : {}),
  }
}

/**
 * The entity's account as its file keeps it (`bank_details`, its fields as INV-45's), RIB first
 * (D1 v269, (suite) v29 22 and 23): the RIB, and the values accepted from its reading or typed.
 * What the reading proposed is the RIB's own (`document.ribRead`, `files/bank-reading.ts`).
 */
export type AccountData = {
  documentId?: string
  source?: string
  receivedOn?: string
  iban?: string
  bic?: string
  accountHolder?: string
}

export type Proposed = { iban: string | null; bic: string | null; accountHolder: string | null }

export type Account = {
  documentId: string | null
  /** `none` before the RIB; `read`, its reading proposed fields; `unread`, typed (23 a). */
  mode: 'none' | 'read' | 'unread'
  proposed: Proposed | null
  iban: string | null
  accountHolder: string | null
  /** As the block keeps it, else deduced from the IBAN (« Déduit de l'IBAN »). */
  bic: string | null
  accepted: { iban: boolean; accountHolder: boolean }
  /** The account's country when outside the EU and the EEA (23 b), from the IBAN. */
  outside: string | null
  /** The demonstration's own fictitious account (« Banque de démonstration, France. IBAN fictif. »). */
  fictitious: boolean
  /** The name on the account, when it is not the entity's (23 c). */
  otherHolder: string | null
  /** An IBAN, a holder, both accepted or typed, the holder the entity's. */
  complete: boolean
}

/** What a reading of the RIB proposed, if it read anything (`document.ribRead`). */
export function proposedOf(ribRead: unknown): Proposed | null {
  const r = (ribRead ?? {}) as Record<string, unknown>
  const iban = typeof r.iban === 'string' && r.iban ? compactIban(r.iban) : null
  const accountHolder =
    typeof r.accountHolder === 'string' && r.accountHolder.trim() ? r.accountHolder.trim() : null
  if (!iban && !accountHolder) return null
  return { iban, bic: iban && ibanValid(iban) ? bicOf(iban) : null, accountHolder }
}

export function accountOf(
  data: AccountData,
  rib: { ribRead: unknown } | null,
  legalName: string,
  tolerance: Parameters<typeof samePayer>[2],
): Account {
  const documentId = rib && typeof data.documentId === 'string' ? data.documentId : null
  const proposed = documentId ? proposedOf(rib?.ribRead) : null
  const mode = !documentId ? 'none' : proposed ? 'read' : 'unread'
  // The values kept stand with or without their RIB (an account given before INV-66, the seed's);
  // a new RIB, or one withdrawn, writes the block without them.
  const iban = typeof data.iban === 'string' && data.iban ? compactIban(data.iban) : null
  const holder =
    typeof data.accountHolder === 'string' && data.accountHolder.trim() ? data.accountHolder : null
  const accepted = {
    iban: Boolean(iban && ibanValid(iban)),
    accountHolder: Boolean(holder?.trim()),
  }
  // The name read, or typed: another's is shown, never accepted (23 c).
  const name = holder ?? proposed?.accountHolder ?? null
  const otherHolder = name && !samePayer(name, legalName, tolerance) ? name : null
  const shown = iban ?? proposed?.iban ?? null
  const country = shown && ibanValid(shown) ? shown.slice(0, 2) : null
  return {
    documentId,
    mode,
    proposed,
    iban,
    accountHolder: holder,
    bic:
      (typeof data.bic === 'string' && data.bic ? data.bic : null) ??
      (shown && ibanValid(shown) ? bicOf(shown) : null),
    accepted,
    outside: country && !EEA.has(country) ? country : null,
    fictitious: Boolean(shown && isFictitiousIban(shown)),
    otherHolder,
    complete: accepted.iban && accepted.accountHolder && !otherHolder,
  }
}

/** An entity of the group that may pay, as « Quelle entité paiera ? » lists it (v269, v46 2 b). */
export type Payer = { id: string; name: string; validated: boolean }

/**
 * The entities of the ownership graph above the subject: `validated` when every link of one path
 * down to it is validated (« Les entités du graphe de détention aux liens validés », v46 2 b);
 * else in the graph, its link to validate again. `state` names 24 a (none) and 24 b (none yet
 * validated).
 */
export async function payersOf(db: Database | Tx, organisationId: string, now: Date) {
  const graph = await loadGraph(db, organisationId, now)
  // The ownership graph proper: a legal representative (a management company as Président) is
  // no entity of the group, nor are the holders above it.
  const links = graph.links.filter((l) => (GRAPH_TYPES as readonly string[]).includes(l.type))
  const above = (counts: (l: (typeof links)[number]) => boolean) => {
    const seen = new Set<string>()
    let level = [organisationId]
    while (level.length > 0) {
      const next: string[] = []
      for (const l of links) {
        const from = l.fromOrganisationId
        if (!from || !counts(l) || !level.includes(l.toOrganisationId as string)) continue
        if (from === organisationId || seen.has(from)) continue
        seen.add(from)
        next.push(from)
      }
      level = next
    }
    return seen
  }
  const inGraph = above(() => true)
  const validated = above((l) => l.status === 'validated')
  const payers: Payer[] = graph.nodes
    .filter((n) => n.kind === 'organisation' && inGraph.has(n.id))
    .map((n) => ({ id: n.id, name: n.name, validated: validated.has(n.id) }))
  const state: 'none' | 'not_validated' | 'listed' =
    payers.length === 0 ? 'none' : payers.some((p) => p.validated) ? 'listed' : 'not_validated'
  return { payers, state }
}

/** The declared payer's standing: `left` the graph (v46 2 a), its link `unvalidated` (2 b). */
export type PayerProblem = {
  kind: 'left' | 'unvalidated'
  entityId: string
  name: string
  at: Date
}

export type FundsMissing =
  | 'origin'
  | 'explanation'
  | 'evidence'
  | 'rib'
  | 'rib_replace'
  | 'payer'
  | 'payer_reason'

export type FundsState = {
  answers: StoredFunds
  account: Account
  evidence: { status: string; documentId: string | null } | null
  rib: { status: string } | null
  payers: Payer[]
  payersState: 'none' | 'not_validated' | 'listed'
  payerProblem: PayerProblem | null
  missing: FundsMissing[]
  legalName: string
  organisationId: string
}

const OWED_ITEM = ['requested', 'rejected', 'expired']
export const DECIDED = ['accepted', 'waived']

/**
 * INV-66 as it stands, for one commitment and the entity's current file; with no commitment (an
 * entity's file outside any order, #1176), the account alone: no answer, no statement of origin.
 */
export async function fundsStateOf(
  db: Database | Tx,
  file: { id: string; holderId: string },
  subscriptionId: string | null,
  now: Date,
): Promise<FundsState> {
  const [sub] = subscriptionId
    ? await db
        .select({ answers: t.subscription.answers })
        .from(t.subscription)
        .where(eq(t.subscription.id, subscriptionId))
    : []
  const answers = fundsAnswersOf(sub?.answers)
  const [org] = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, file.holderId))
  const [block] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const data = (block?.data ?? {}) as AccountData
  const items = await db
    .select({
      kind: t.requirement.kind,
      status: t.requirement.status,
      documentId: t.requirement.documentId,
    })
    .from(t.requirement)
    .where(
      subscriptionId
        ? and(
            inArray(t.requirement.kind, [FUNDS_EVIDENCE, FUNDS_RIB]),
            or(
              eq(t.requirement.subscriptionId, subscriptionId),
              eq(t.requirement.investorFileId, file.id),
            ),
          )
        : and(eq(t.requirement.kind, FUNDS_RIB), eq(t.requirement.investorFileId, file.id)),
    )
    .orderBy(desc(t.requirement.createdAt))
  const evidence = items.find((i) => i.kind === FUNDS_EVIDENCE) ?? null
  const rib = items.find((i) => i.kind === FUNDS_RIB) ?? null
  // The reading is the RIB item's own document's: a block naming another is read as none.
  const [rib0] =
    typeof data.documentId === 'string' && rib?.documentId === data.documentId
      ? await db
          .select({ ribRead: t.document.ribRead })
          .from(t.document)
          .where(and(eq(t.document.id, data.documentId), isNull(t.document.deletedAt)))
      : []
  const legalName = org?.name ?? ''
  const account = accountOf(data, rib0 ?? null, legalName, await payerTolerance(db))
  const { payers, state } = org
    ? await payersOf(db, org.id, now)
    : { payers: [], state: 'none' as const }
  let payerProblem: PayerProblem | null = null
  const declared = answers.otherPayer?.entityId
  if (declared && !payers.some((p) => p.id === declared && p.validated)) {
    const inGraph = payers.find((p) => p.id === declared)
    const [named] = await db
      .select({ name: t.organisation.legalName })
      .from(t.organisation)
      .where(eq(t.organisation.id, declared))
    payerProblem = {
      kind: inGraph ? 'unvalidated' : 'left',
      entityId: declared,
      name: named?.name ?? '',
      at: await changedAt(db, file, declared, answers.at),
    }
  }
  const missing: FundsMissing[] = []
  if (subscriptionId) {
    if (!answers.origin) missing.push('origin')
    if (!answers.explanation) missing.push('explanation')
    if (!evidence || OWED_ITEM.includes(evidence.status)) missing.push('evidence')
  }
  if (account.otherHolder) missing.push('rib_replace')
  else if (!rib || OWED_ITEM.includes(rib.status) || !account.complete) missing.push('rib')
  if (answers.otherPayer) {
    if (!answers.otherPayer.entityId) missing.push('payer')
    if (!answers.otherPayer.reason) missing.push('payer_reason')
  }
  return {
    answers,
    account,
    evidence: evidence ? { status: evidence.status, documentId: evidence.documentId } : null,
    rib: rib ? { status: rib.status } : null,
    payers,
    payersState: state,
    payerProblem,
    missing,
    legalName,
    organisationId: org?.id ?? '',
  }
}

/**
 * When the declared payer stopped standing (« depuis le 14/12/2026 »): the latest change of a link
 * it holds, else the latest change of a link of the entity's graph since the answer was saved,
 * else that save.
 */
async function changedAt(
  db: Database | Tx,
  file: { id: string; holderId: string },
  entityId: string,
  savedAt: string | undefined,
): Promise<Date> {
  const since = savedAt ? new Date(savedAt) : new Date(0)
  const linkEvent = sql`${t.timelineEvent.action} LIKE 'file.link_%'`
  const [own] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, file.holderId),
        linkEvent,
        sql`(${t.timelineEvent.before}->>'from' = ${entityId} OR ${t.timelineEvent.after}->>'from' = ${entityId})`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (own && own.at >= since) return own.at
  const [any] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.holderId, file.holderId), linkEvent))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return any && any.at >= since ? any.at : since
}

/**
 * Whether INV-66 holds its section, or the file's send (`entity-file.ts`): an answer or the
 * account owed, or a declared payer no longer standing, which sends a section already in review
 * back « à revoir » (v46 2, core's point); `unsent`, its answers or account changed since the
 * section was last sent; `sent`, the section was sent at least once. With no commitment (an
 * entity's file outside any order, #1176), the account alone.
 */
export async function fundsPending(
  db: Database | Tx,
  file: { id: string; holderId: string; status: string },
  subscriptionId: string | null,
  now: Date,
): Promise<{ owed: boolean; unsent: boolean; toReview: boolean; sent: boolean }> {
  const none = { owed: false, unsent: false, toReview: false, sent: false }
  if (!TEAM_OPEN.includes(file.status)) return none
  if (!subscriptionId) return accountPending(db, file, now)
  // INV-66's answers are an LP entity's commitment's (INV-61): an institutional order.
  const [order] = await db
    .select({ channel: t.subscription.channel })
    .from(t.subscription)
    .where(and(eq(t.subscription.id, subscriptionId), eq(t.subscription.holderId, file.holderId)))
  if (order?.channel !== 'institutional') return none
  const s = await fundsStateOf(db, file, subscriptionId, now)
  // 1vest decided the section (its pieces accepted or waived): it takes no change, so nothing
  // from elsewhere (a link, a payer) may hold a file it cannot reopen.
  const decided = [s.evidence, s.rib].every((i) => i && DECIDED.includes(i.status))
  if (decided) return none
  // A section sent before INV-66 answered anything (its evidence with 1vest, nothing typed
  // since): its items say it, as INV-61 always did, and it keeps no file it cannot reopen.
  if (!s.answers.at && s.evidence && ['in_review', ...DECIDED].includes(s.evidence.status))
    return none
  // The pieces owed are their items' (`sendRefusalOf`); a RIB received whose account is not yet
  // accepted, or not the entity's, holds the section as an answer does.
  const toReview = s.payerProblem !== null
  const ribHeld = s.missing.includes('rib') && s.rib !== null && !OWED_ITEM.includes(s.rib.status)
  const owed = s.missing.some((m) => m !== 'evidence' && m !== 'rib') || ribHeld || toReview
  const [sent] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectId, subscriptionId),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' = 'funds_and_account'`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (!sent) return { owed, unsent: true, toReview, sent: false }
  const [saved] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        or(eq(t.timelineEvent.subjectId, subscriptionId), eq(t.timelineEvent.subjectId, file.id)),
        inArray(t.timelineEvent.action, [FUNDS_SAVED, ACCOUNT_SAVED]),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return { owed, unsent: Boolean(saved && saved.seq > sent.seq), toReview, sent: true }
}

/**
 * INV-66 outside any order: the account owed (a RIB received whose account is not complete, or not
 * the entity's), and whether it changed since the section was last sent on the entity's file.
 */
async function accountPending(
  db: Database | Tx,
  file: { id: string; holderId: string },
  now: Date,
): Promise<{ owed: boolean; unsent: boolean; toReview: boolean; sent: boolean }> {
  const s = await fundsStateOf(db, file, null, now)
  if (s.rib && DECIDED.includes(s.rib.status)) {
    return { owed: false, unsent: false, toReview: false, sent: false }
  }
  const owed =
    s.missing.includes('rib_replace') ||
    (s.missing.includes('rib') && s.rib !== null && !OWED_ITEM.includes(s.rib.status))
  const [own] = await db
    .select({ createdAt: t.investorFile.createdAt })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, file.id))
  const [sent] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, file.holderId),
        eq(t.timelineEvent.action, SECTION_SENT),
        gte(t.timelineEvent.occurredAt, own?.createdAt ?? new Date(0)),
        sql`${t.timelineEvent.after}->>'section' = 'funds_and_account'`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (!sent) return { owed, unsent: true, toReview: false, sent: false }
  const [saved] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, file.id), eq(t.timelineEvent.action, ACCOUNT_SAVED)))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return { owed, unsent: Boolean(saved && saved.seq > sent.seq), toReview: false, sent: true }
}

/**
 * Whether INV-66 still holds an entity's file submitted as a whole (`submitFile`): an answer or
 * the account owed for one of its institutional orders being prepared.
 */
export async function fundsOwedOfFile(
  db: Database | Tx,
  file: { id: string; holderId: string; status: string },
  now: Date,
): Promise<boolean> {
  const orders = await db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(
      and(
        eq(t.subscription.holderId, file.holderId),
        eq(t.subscription.channel, 'institutional'),
        inArray(t.subscription.status, ['vehicle_selected', 'kyb_in_progress']),
      ),
    )
  for (const o of orders) if ((await fundsPending(db, file, o.id, now)).owed) return true
  return false
}

/**
 * The statuses of the section's pieces whose review is withdrawn while it is « à revoir », and
 * which its next send puts back to check (D3 v227 4, core's [P]): received, in review, accepted.
 * A piece owed is the client's already; a waiver, asked or given, is a decision with no piece.
 */
export const FUNDS_RETURNING = ['received', 'in_review', 'accepted'] as const

/** The items of INV-66's section (`SECTION_OF` in `entity-file.ts`, which reads this module). */
export const FUNDS_SECTION_KINDS = [
  FUNDS_EVIDENCE,
  FUNDS_RIB,
  'beneficial_owners_wealth_origin_evidence',
  'funds_origin_evidence',
] as const

/**
 * The section's items whose review is withdrawn: a section sent whose declared payer no longer
 * stands is « à revoir » (v46 2, core's point), its review waiting for the next send; so is a
 * section sent whose answers or account changed since (the payer corrected, not yet sent again).
 * Derived on read; compliance decides none of them meanwhile (`decideRequirement`).
 */
export async function fundsHeldItems(
  db: Database | Tx,
  file: { id: string; holderId: string; status: string },
  now: Date,
): Promise<Map<string, HeldReason>> {
  const held = new Map<string, HeldReason>()
  if (!TEAM_OPEN.includes(file.status)) return held
  const orders = await db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(
      and(
        eq(t.subscription.holderId, file.holderId),
        eq(t.subscription.channel, 'institutional'),
        inArray(t.subscription.status, ['vehicle_selected', 'kyb_in_progress']),
      ),
    )
  let toReview = false
  let reason: HeldReason = null
  for (const o of orders) {
    const p = await fundsPending(db, file, o.id, now)
    if (p.toReview || (p.sent && p.unsent)) toReview = true
    // BO-41 « Motif : … » (D3 v227, #1192): the declared payer that no longer stands, if any.
    if (p.toReview && !reason) {
      const s = await fundsStateOf(db, file, o.id, now)
      if (s.payerProblem) {
        reason = {
          kind: s.payerProblem.kind,
          payer: s.payerProblem.name,
          entity: s.legalName,
          at: s.payerProblem.at,
        }
      }
    }
  }
  if (!toReview) return held
  const items = await db
    .select({ id: t.requirement.id })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        inArray(t.requirement.kind, [...FUNDS_SECTION_KINDS]),
        inArray(t.requirement.status, [...FUNDS_RETURNING]),
      ),
    )
  for (const i of items) held.set(i.id, reason)
  return held
}

/**
 * Why INV-66's section went back « à revoir », as BO-41 says it (D3 v227): its declared payer
 * left the validated graph, or its link is no longer validated, since `at`; null when the section
 * is only waiting for a change not sent yet.
 */
export type HeldReason = {
  kind: 'left' | 'unvalidated'
  payer: string
  entity: string
  at: Date
} | null

/** The latest send of INV-66's section for this commitment (its timeline line's `seq`). */
async function lastFundsSend(db: Database | Tx, subscriptionId: string) {
  const [sent] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectId, subscriptionId),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' = 'funds_and_account'`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return sent?.seq ?? null
}

/**
 * « Section … repassée à revoir » (D3 v227 4, #1192), once per send: written by the first save of
 * the section while its declared payer no longer stands, before the save can correct the payer
 * and with it the reason, which is derived. Its day is the reason's (`since`), its author none
 * (« automatique »); staff's only.
 */
export async function noteFundsWithdrawn(
  tx: Tx,
  w: Writer,
  file: { id: string; holderId: string; status: string },
  subscriptionId: string,
  s: FundsState,
): Promise<void> {
  const problem = s.payerProblem
  if (!problem) return
  const sent = await lastFundsSend(tx, subscriptionId)
  if (sent === null) return
  const [noted] = await tx
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectId, file.id),
        eq(t.timelineEvent.action, FUNDS_WITHDRAWN),
        sql`${t.timelineEvent.after}->>'order' = ${subscriptionId}`,
        gt(t.timelineEvent.seq, sent),
      ),
    )
    .limit(1)
  if (noted) return
  const items = (await fundsHeldItems(tx, file, w.now)).size
  if (items === 0) return
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: FUNDS_WITHDRAWN,
    after: {
      section: 'funds_and_account',
      order: subscriptionId,
      kind: problem.kind,
      payer: problem.name,
      entity: s.legalName,
      since: problem.at.toISOString(),
      items,
    },
    staffOnly: true,
  })
}

/**
 * When the client sent INV-66's section back after its review was withdrawn, if that send is the
 * entity's latest of the section: its pieces still in review read « À contrôler · renvoyée le … »
 * (D3 v227 4, #1192).
 */
export async function fundsReturnedAt(
  db: Database | Tx,
  file: { id: string; holderId: string },
): Promise<Date | null> {
  const { id: fileId, holderId } = file
  const [back] = await db
    .select({
      seq: t.timelineEvent.seq,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, FUNDS_RETURNED)))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  if (!back) return null
  // Any later send of the section, by any of the entity's orders (its pieces are the file's).
  const [later] = await db
    .select({ seq: t.timelineEvent.seq })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.holderId, holderId),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' = 'funds_and_account'`,
        gt(t.timelineEvent.seq, back.seq),
      ),
    )
    .limit(1)
  return later ? null : back.at
}
