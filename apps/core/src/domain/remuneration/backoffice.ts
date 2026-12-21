import { and, asc, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { compactIban, EEA, ibanValid } from '../files/fields'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { notify, record, type Tx, type Writer } from '../write'
import { FIRM_FILE_READ } from './billing'
import { statementHolds } from './holds'
import { ACCOUNT_REFUSED, accountRefusal, INVOICE_REFUSED } from './refusals'
import {
  type StatementRow,
  type StatementView,
  statementRow,
  statementView,
  termsOf,
} from './service'

/**
 * 1vest's side of a statement (back-office PRD, BO-84; D3 « Un relevé et ses lignes,
 * « Approuver » »): the middle office reads it with what can hold its payment, checks the firm's
 * new billing account against its RIB, approves the statement once its invoice is received (a
 * second person above the threshold) and pays it, a simulated outgoing transfer. Each act is a
 * line of the statement's or the firm's timeline, by its author.
 */

/** BO-94, family « Rémunération »: above this amount before tax, a second person approves. */
export const SECOND_APPROVAL_PARAMETER = 'remuneration.second_approval_threshold'
/** 5 000,00 € before tax (D3 BO-84: « Au-dessus de 5 000,00 € hors taxe »). */
export const SECOND_APPROVAL_DEFAULT = 5_000_00

export async function secondApprovalThreshold(db: Database | Tx): Promise<number> {
  const [param] = await db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, SECOND_APPROVAL_PARAMETER))
  return typeof param?.value === 'number' ? param.value : SECOND_APPROVAL_DEFAULT
}

async function mayRun(db: Database | Tx, rights: Rights) {
  const decision = await authorize(db, rights, 'retrocession.run', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

/** The firm's heads: who reads its statements, its account and what 1vest decides on them. */
async function headsOf(tx: Tx, firmId: string) {
  const rows = await tx
    .select({ userId: t.firmMembership.userId })
    .from(t.firmMembership)
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, firmId),
        eq(t.firmMembership.role, 'firm_admin'),
        // A head who left the firm reads nothing of it any more.
        isNull(t.firmMembership.revokedAt),
      ),
    )
  return rows.map((r) => r.userId)
}

/** The longest reason of a refusal, as its field says (D3 v142 BO-51-compte-verifier). */
export const REFUSAL_MAX = 300

export type Act = { userId: string; name: string | null; at: Date }

/** A deposited invoice's control that blocks its approval: an amount read that is not the
 * statement's, a number another statement of the firm carries. */
export type InvoiceBlock = 'amount_read' | 'number_seen'

/**
 * The firm's invoice, its number seen on another statement of the firm before it: received
 * earlier, or already approved or paid. Never the other way: a later duplicate blocks itself,
 * not the invoice it copies.
 */
async function numberSeenOf(db: Database | Tx, s: typeof t.retroStatement.$inferSelect) {
  if (s.invoiceIssuer !== 'firm' || !s.invoiceNumber) return null
  const [seen] = await db
    .select({
      start: t.retroStatement.periodStart,
      end: t.retroStatement.periodEnd,
      receivedAt: t.retroStatement.invoiceReceivedAt,
    })
    .from(t.retroStatement)
    .where(
      and(
        eq(t.retroStatement.adviserFirmId, s.adviserFirmId),
        ne(t.retroStatement.id, s.id),
        sql`upper(${t.retroStatement.invoiceNumber}) = upper(${s.invoiceNumber})`,
        or(
          inArray(t.retroStatement.status, ['approved', 'paid']),
          s.invoiceReceivedAt
            ? lt(t.retroStatement.invoiceReceivedAt, s.invoiceReceivedAt)
            : isNotNull(t.retroStatement.invoiceReceivedAt),
        ),
      ),
    )
    .orderBy(t.retroStatement.invoiceReceivedAt)
    .limit(1)
  return seen ? { period: { start: seen.start, end: seen.end }, receivedAt: seen.receivedAt } : null
}

/** The blocking controls of the firm's deposited invoice (none for 1vest's own). */
async function invoiceBlocks(
  db: Database | Tx,
  s: typeof t.retroStatement.$inferSelect,
): Promise<InvoiceBlock[]> {
  if (s.invoiceIssuer !== 'firm') return []
  const read = await reading(db, s.adviserFirmId, s.invoiceDocumentId)
  const amount = int(read?.amount)
  return [
    ...(amount !== null && amount !== s.amountWithTax ? (['amount_read'] as const) : []),
    ...((await numberSeenOf(db, s)) ? (['number_seen'] as const) : []),
  ]
}

/** The account 1vest pays the firm's statements to, and its check (« Compte de facturation »). */
export type BillingView = {
  /**
   * `verified`; `to_check` once the firm changed it; `refused` once 1vest refused that change
   * (the firm drops another RIB); `missing` with no account.
   */
  state: 'verified' | 'to_check' | 'refused' | 'missing'
  country: string | null
  ibanEnd: string | null
  /**
   * The account whole, for the staff who check it against its RIB (BO-84-releve-compte-verifier
   * « Les deux comptes »): visibly fictitious in the demo (rule 9), never sent to the firm's
   * people nor in a message.
   */
  iban: string | null
  /** Its check digits hold (« IBAN valide »). */
  ibanValid: boolean | null
  /** In the EU or the EEA, as BO-41-compte's check « Compte dans la zone SEPA ». */
  sepa: boolean | null
  /** Another firm's account or a holder's current account carries the same IBAN. */
  elsewhere: boolean
  changedOn: string | null
  verified: { on: string; userId: string | null; name: string | null } | null
  /** The firm's last change: its RIB, what the engine read on it, how the head confirmed it. */
  change: {
    at: Date
    userId: string | null
    name: string | null
    /** Her or his civility (« la dirigeante », « le dirigeant »); null when unknown. */
    civility: 'Mme' | 'M.' | null
    documentId: string | null
    method: string | null
    /** The IBAN given is the one read on the RIB; null where nothing was read. */
    asRead: boolean | null
    read: { accountHolder: string | null; ibanEnd: string | null } | null
    /** The account it replaced: its end, its country, and when 1vest had checked it. */
    previous: { ibanEnd: string | null; country: string | null; verifiedOn: string | null } | null
  } | null
  refused: { at: Date; userId: string | null; name: string | null; reason: string } | null
}

export type StaffStatementView = StatementView & {
  /** The firm's legal name, what its RIB's holder is compared with. */
  firmName: string
  /** Who launched its quarter (« Émis le …, par Sarah B. »). */
  issuedBy: string | null
  threshold: number
  /** Its amount before tax is above the threshold: two people approve it. */
  secondNeeded: boolean
  approvals: { first: Act | null; second: Act | null }
  /**
   * BO-84's second approval as a right (D3 v169 state 7): whether the caller holds it, and the
   * other accounts that hold it now, by name, neither the caller nor the first approver.
   */
  secondRight: { yours: boolean; holders: string[] }
  paid: Act | null
  /** The invoice the firm deposited: what the engine read on it, and what the head kept. */
  deposit: {
    read: {
      number: string | null
      amount: number | null
      vat: number | null
      issuer: string | null
      addressee: string | null
    } | null
    asRead: { number: boolean; amount: boolean } | null
    /**
     * Another statement of the firm carries the same invoice number (« Numéro jamais reçu »,
     * D3 v144: « porte déjà la facture du 2e trimestre, reçue le … »).
     */
    numberSeen: { period: { start: string; end: string }; receivedAt: Date | null } | null
    /** What forbids approving it (D3 v144 `-etats-suite` 5): refused, the firm drops another. */
    blocks: InvoiceBlock[]
    /** 1vest's invoice number the deposit replaced, which « Refuser la facture » restores. */
    ours: string | null
    /** The deposited file's name. */
    file: string | null
  } | null
  /** « Ce qui peut retenir le paiement ». */
  agreement: { status: string; startsOn: string; endsOn: string | null } | null
  attestation: { year: number; status: string; signedAt: Date | null } | null
  billing: BillingView
}

async function names(db: Database | Tx, ids: (string | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((v): v is string => !!v))]
  if (wanted.length === 0) return new Map<string, string>()
  const rows = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.appUser)
    .where(inArray(t.appUser.id, wanted))
  return new Map(rows.map((r) => [r.id, r.name]))
}

/** The accounts holding BO-84's second approval now, on a middle office role held now. */
async function secondApprovers(db: Database | Tx) {
  return db
    .selectDistinct({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.staffRole)
    .innerJoin(t.appUser, eq(t.appUser.id, t.staffRole.userId))
    .where(
      and(
        eq(t.staffRole.role, 'middle_office'),
        eq(t.staffRole.secondApproval, true),
        isNull(t.staffRole.revokedAt),
        eq(t.appUser.audience, 'backoffice'),
        isNull(t.appUser.disabledAt),
      ),
    )
    .orderBy(asc(t.appUser.displayName), asc(t.appUser.id))
}

async function events(
  db: Database | Tx,
  subjectType: string,
  subjectId: string,
  actions: string[],
) {
  return db
    .select({
      action: t.timelineEvent.action,
      actorUserId: t.timelineEvent.actorUserId,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
      occurredAt: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, subjectType),
        eq(t.timelineEvent.subjectId, subjectId),
        inArray(t.timelineEvent.action, actions),
      ),
    )
    .orderBy(asc(t.timelineEvent.occurredAt))
}

/** What the engine read on one of the firm's files (`firm.document_read`), if it was read. */
async function reading(db: Database | Tx, firmId: string, documentId: string | null) {
  if (!documentId) return null
  const [row] = await events(db, 'organisation', firmId, [FIRM_FILE_READ]).then((rows) =>
    rows.filter((r) => (r.after as Record<string, unknown> | null)?.documentId === documentId),
  )
  return (row?.after ?? null) as Record<string, unknown> | null
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
const int = (v: unknown) => (Number.isInteger(v) ? (v as number) : null)

export async function billingOf(db: Database | Tx, firmId: string): Promise<BillingView | null> {
  const [firm] = await db.select().from(t.organisation).where(eq(t.organisation.id, firmId))
  if (!firm) return null
  const iban = firm.billingIban ? compactIban(firm.billingIban) : null
  const lines = await events(db, 'organisation', firmId, ['firm.billing_account_changed'])
  const changed = lines.at(-1)
  const last = changed?.after as Record<string, unknown> | undefined
  const before = changed?.before as Record<string, unknown> | undefined
  // A refusal counts for the account it refused: the last change, never an earlier one.
  const refusal = await accountRefusal(db, firmId)
  const documentId = str(last?.documentId)
  const read = await reading(db, firmId, documentId)
  const by = await names(db, [
    firm.billingIbanVerifiedBy,
    changed?.actorUserId,
    refusal?.actorUserId,
  ])
  const asRead = (last?.asRead as Record<string, unknown> | undefined)?.iban
  const [otherFirm] = iban
    ? await db
        .select({ id: t.organisation.id })
        .from(t.organisation)
        .where(
          and(
            ne(t.organisation.id, firmId),
            sql`upper(replace(${t.organisation.billingIban}, ' ', '')) = ${iban}`,
          ),
        )
        .limit(1)
    : []
  const [holder] = iban
    ? await db
        .select({ id: t.fileBlock.id })
        .from(t.fileBlock)
        .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
        .where(
          and(
            eq(t.fileBlock.kind, 'bank_details'),
            isNull(t.fileBlock.supersededAt),
            eq(t.investorFile.isCurrent, 'yes'),
            sql`upper(replace(${t.fileBlock.data}->>'iban', ' ', '')) = ${iban}`,
          ),
        )
        .limit(1)
    : []
  const nameOf = (id: string | null | undefined) => (id ? (by.get(id) ?? null) : null)
  const [changer] = changed?.actorUserId
    ? await db
        .select({ civility: t.person.civility })
        .from(t.appUser)
        .innerJoin(t.person, eq(t.person.id, t.appUser.personId))
        .where(eq(t.appUser.id, changed.actorUserId))
    : []
  // A partner account has no person: the demo's firm heads carry theirs (D3 v100).
  const said = changer?.civility ?? ADVISER_CIVILITY.get(changed?.actorUserId ?? '')
  const civility = said === 'Mme' || said === 'M.' ? said : null
  return {
    state: billingState(iban, firm.billingIbanVerifiedOn, !!refusal),
    country: iban ? iban.slice(0, 2) : null,
    ibanEnd: iban ? iban.slice(-4) : null,
    iban,
    ibanValid: iban ? ibanValid(iban) : null,
    sepa: iban ? EEA.has(iban.slice(0, 2)) : null,
    elsewhere: !!otherFirm || !!holder,
    changedOn: firm.billingIbanChangedOn,
    verified: firm.billingIbanVerifiedOn
      ? {
          on: firm.billingIbanVerifiedOn,
          userId: firm.billingIbanVerifiedBy,
          name: nameOf(firm.billingIbanVerifiedBy),
        }
      : null,
    change: changed
      ? {
          at: changed.occurredAt,
          userId: changed.actorUserId,
          name: nameOf(changed.actorUserId),
          civility,
          documentId,
          method: str(last?.method),
          asRead: typeof asRead === 'boolean' ? asRead : null,
          read: read
            ? { accountHolder: str(read.accountHolder), ibanEnd: str(read.ibanEnd) }
            : null,
          previous: before
            ? {
                ibanEnd: str(before.ibanEnd),
                country: str(before.country),
                verifiedOn: str(before.verifiedOn),
              }
            : null,
        }
      : null,
    refused:
      refusal && !firm.billingIbanVerifiedOn
        ? {
            at: refusal.at,
            userId: refusal.actorUserId,
            name: nameOf(refusal.actorUserId),
            reason: refusal.reason ?? '',
          }
        : null,
  }
}

/** `GET /v1/backoffice/retro-statements/{id}` (BO-84 « Un relevé »). */
export async function getStaffStatement(
  db: Database,
  rights: Rights,
  id: string,
): Promise<Outcome<StaffStatementView>> {
  const refused = await mayRun(db, rights)
  if (refused) return refused
  return staffStatementOf(db, rights, id)
}

/**
 * A statement as BO-84 reads it, for a caller its read already let in (BO-51 « Rémunération »,
 * which sales reads too: `retrocession.read`). It checks no right itself: a caller checks one
 * first.
 */
export async function staffStatementOf(
  db: Database,
  rights: Rights,
  id: string,
): Promise<Outcome<StaffStatementView>> {
  const [s] = await db.select().from(t.retroStatement).where(eq(t.retroStatement.id, id))
  if (!s) return notFound()
  const view = await statementView(db, s)
  if (!view.ok) return view
  const threshold = await secondApprovalThreshold(db)
  const acts = await events(db, 'retro_statement', s.id, [
    'retro_statement.approved',
    'retro_statement.paid',
    'retro_statement.invoice_deposited',
  ])
  const approvals = acts.filter((e) => e.action === 'retro_statement.approved')
  const approvers = await secondApprovers(db)
  const paidBy = acts.find((e) => e.action === 'retro_statement.paid')
  const who = await names(db, [s.approvedBy, s.secondApprovedBy, paidBy?.actorUserId])
  const firstAt =
    approvals.find((e) => e.actorUserId === s.approvedBy)?.occurredAt ?? s.approvedAt ?? null
  const secondAt =
    approvals.find((e) => e.actorUserId === s.secondApprovedBy)?.occurredAt ?? s.approvedAt
  const act = (userId: string | null, at: Date | null): Act | null =>
    userId && at ? { userId, name: who.get(userId) ?? null, at } : null
  const deposited = acts.filter((e) => e.action === 'retro_statement.invoice_deposited').at(-1)
  const kept = (deposited?.after as Record<string, unknown> | undefined)?.asRead as
    | { number?: unknown; amount?: unknown }
    | undefined
  const invoiceRead =
    s.invoiceIssuer === 'firm' ? await reading(db, s.adviserFirmId, s.invoiceDocumentId) : null
  const seen = await numberSeenOf(db, s)
  const blocks = await invoiceBlocks(db, s)
  const terms = await termsOf(db, s.adviserFirmId)
  const year = Number(s.periodStart.slice(0, 4))
  const [attestation] = await db
    .select({
      status: t.qualityAttestation.status,
      signedAt: t.qualityAttestation.signedAt,
    })
    .from(t.qualityAttestation)
    .where(
      and(
        eq(t.qualityAttestation.adviserFirmId, s.adviserFirmId),
        eq(t.qualityAttestation.year, year),
        inArray(t.qualityAttestation.status, ['sent', 'read']),
      ),
    )
    .orderBy(sql`${t.qualityAttestation.version} DESC`)
    .limit(1)
  const billing = await billingOf(db, s.adviserFirmId)
  if (!billing) return notFound()
  const [run] = await db
    .select({ author: t.retroRun.authorUserId })
    .from(t.retroRun)
    .where(eq(t.retroRun.id, s.runId))
  const author = run?.author ? await names(db, [run.author]) : null
  const [file] = s.invoiceDocumentId
    ? await db
        .select({ title: t.document.title })
        .from(t.document)
        .where(eq(t.document.id, s.invoiceDocumentId))
    : []
  return ok({
    ...view.value,
    firmName: view.value.firm.name,
    issuedBy: run?.author ? (author?.get(run.author) ?? null) : null,
    threshold,
    secondNeeded: s.amountBeforeTax > threshold,
    approvals: {
      first: act(s.approvedBy, firstAt),
      second: act(s.secondApprovedBy, s.secondApprovedBy ? secondAt : null),
    },
    secondRight: {
      yours: approvers.some((a) => a.id === rights.userId),
      holders: approvers
        .filter((a) => a.id !== rights.userId && a.id !== s.approvedBy)
        .map((a) => a.name),
    },
    paid: s.paidOn ? act(paidBy?.actorUserId ?? null, paidBy?.occurredAt ?? null) : null,
    deposit:
      s.invoiceIssuer === 'firm'
        ? {
            read: invoiceRead
              ? {
                  number: str(invoiceRead.number),
                  amount: int(invoiceRead.amount),
                  vat: int(invoiceRead.vat),
                  issuer: str(invoiceRead.issuer),
                  addressee: str(invoiceRead.addressee),
                }
              : null,
            asRead:
              typeof kept?.number === 'boolean' && typeof kept?.amount === 'boolean'
                ? { number: kept.number, amount: kept.amount }
                : null,
            numberSeen: seen,
            blocks,
            ours: str((deposited?.before as Record<string, unknown> | undefined)?.invoiceNumber),
            file: file?.title ?? null,
          }
        : null,
    agreement: terms
      ? { status: terms.status, startsOn: terms.startsOn, endsOn: terms.endsOn }
      : null,
    attestation: attestation
      ? { year, status: attestation.status, signedAt: attestation.signedAt }
      : null,
    billing,
  })
}

/** A quarterly run as « Rétrocessions » lists it (D3 v143 `BO-84-retrocessions`). */
export type RunView = {
  id: string
  period: { start: string; end: string }
  issuedAt: Date
  author: string | null
  funds: number
  firms: number
  lines: number
  /** Minor units, before tax: the run's total, and what of it is paid. */
  amount: number
  paid: number
}

/** A statement's row: the statement as « Un relevé » reads it, without its lines. */
export type StaffStatementRow = Omit<StaffStatementView, 'groups'>

/**
 * BO-84 « Rétrocessions » (D3 v143 `BO-84-retrocessions`): the last quarter issued, its
 * statements, one per firm, and the runs issued before it. The retrocession staff only; anyone
 * else reads « introuvable ».
 */
export async function listStaffStatements(
  db: Database,
  rights: Rights,
): Promise<Outcome<{ runs: RunView[]; statements: StaffStatementRow[]; threshold: number }>> {
  const refused = await mayRun(db, rights)
  if (refused) return refused
  const runs = await db
    .select()
    .from(t.retroRun)
    .where(eq(t.retroRun.status, 'issued'))
    .orderBy(sql`${t.retroRun.periodStart} DESC`)
  const statements = await db
    .select({
      id: t.retroStatement.id,
      runId: t.retroStatement.runId,
      status: t.retroStatement.status,
      amount: t.retroStatement.amountBeforeTax,
    })
    .from(t.retroStatement)
    .where(
      inArray(
        t.retroStatement.runId,
        runs.map((r) => r.id),
      ),
    )
  const who = await names(
    db,
    runs.map((r) => r.authorUserId),
  )
  const latest = runs[0]
  const rows: StaffStatementRow[] = []
  for (const s of statements.filter((x) => x.runId === latest?.id)) {
    const view = await getStaffStatement(db, rights, s.id)
    if (!view.ok) return view
    const { groups: _lines, ...row } = view.value
    // The list shows an account by its ends only: the whole one stays on the statement's page.
    rows.push({ ...row, billing: { ...row.billing, iban: null } })
  }
  return ok({
    runs: runs.map((r) => {
      const own = statements.filter((x) => x.runId === r.id)
      return {
        id: r.id,
        period: { start: r.periodStart, end: r.periodEnd },
        issuedAt: r.issuedAt as Date,
        author: r.authorUserId ? (who.get(r.authorUserId) ?? null) : null,
        funds: r.fundIds.length,
        firms: own.length,
        lines: r.totals.lines,
        amount: r.totals.amount,
        paid: own.filter((x) => x.status === 'paid').reduce((sum, x) => sum + x.amount, 0),
      }
    }),
    statements: rows,
    threshold: await secondApprovalThreshold(db),
  })
}

/** A set of BO-12's statements: how many, and their amount before tax, in minor units. */
type Tally = { count: number; amount: number }

/**
 * BO-12 « Rétrocessions » (PRD BO-12, every staff role): the last quarter issued, summed — its
 * statements due, on hold and paid — so that no firm, statement or amount of one is served. A
 * statement holds as BO-84's list says: unpaid, with a reason of its run or its firm's account
 * to check or refused. Its caller checks the right: a staff session.
 */
export type RetroFigures = {
  period: { start: string; end: string } | null
  due: Tally & { oldestIssuedOn: string | null }
  held: Tally & { oldestIssuedOn: string | null }
  paid: Tally & { lastPaidOn: string | null }
  issued: Tally
}

export async function retroFigures(db: Database): Promise<RetroFigures> {
  const none = { count: 0, amount: 0 }
  const figures: RetroFigures = {
    period: null,
    due: { ...none, oldestIssuedOn: null },
    held: { ...none, oldestIssuedOn: null },
    paid: { ...none, lastPaidOn: null },
    issued: { ...none },
  }
  // A run in `preview` is not issued: the last quarter is the last one sent to the firms.
  const [run] = await db
    .select()
    .from(t.retroRun)
    .where(eq(t.retroRun.status, 'issued'))
    .orderBy(sql`${t.retroRun.periodStart} DESC`)
    .limit(1)
  if (!run) return figures
  figures.period = { start: run.periodStart, end: run.periodEnd }
  const rows = await db
    .select({
      status: t.retroStatement.status,
      amount: t.retroStatement.amountBeforeTax,
      issuedOn: t.retroStatement.issuedOn,
      paidOn: t.retroStatement.paidOn,
      holdReasons: t.retroStatement.holdReasons,
      firmId: t.retroStatement.adviserFirmId,
    })
    .from(t.retroStatement)
    .where(eq(t.retroStatement.runId, run.id))
  const accounts = new Map<string, BillingView['state']>()
  for (const firmId of new Set(rows.map((r) => r.firmId))) {
    accounts.set(firmId, await accountStateOf(db, firmId))
  }
  const add = (tally: Tally, amount: number) => {
    tally.count++
    tally.amount += amount
  }
  const older = (day: string | null, than: string) => (day && day <= than ? day : than)
  for (const r of rows) {
    add(figures.issued, r.amount)
    if (r.status === 'paid') {
      add(figures.paid, r.amount)
      if (r.paidOn && (!figures.paid.lastPaidOn || r.paidOn > figures.paid.lastPaidOn))
        figures.paid.lastPaidOn = r.paidOn
      continue
    }
    const account = accounts.get(r.firmId)
    const holds = r.holdReasons.length > 0 || account === 'to_check' || account === 'refused'
    const tally = holds ? figures.held : figures.due
    add(tally, r.amount)
    tally.oldestIssuedOn = older(tally.oldestIssuedOn, r.issuedOn)
  }
  return figures
}

/** A firm's account as BO-84 reads it (`billingOf`), without reading the rest of it. */
async function accountStateOf(db: Database, firmId: string): Promise<BillingView['state']> {
  const [firm] = await db
    .select({ iban: t.organisation.billingIban, verifiedOn: t.organisation.billingIbanVerifiedOn })
    .from(t.organisation)
    .where(eq(t.organisation.id, firmId))
  const iban = firm?.iban ? compactIban(firm.iban) : null
  const refused = iban && !firm?.verifiedOn ? !!(await accountRefusal(db, firmId)) : false
  return billingState(iban, firm?.verifiedOn ?? null, refused)
}

/** The state of a firm's account: none given, checked, refused (its last change), or to check. */
function billingState(
  iban: string | null,
  verifiedOn: string | null,
  refused: boolean,
): BillingView['state'] {
  return !iban ? 'missing' : verifiedOn ? 'verified' : refused ? 'refused' : 'to_check'
}

/**
 * `POST /v1/backoffice/firms/{id}/billing/actions/verify` (BO-84): 1vest checked the firm's new
 * account against its RIB. Every statement that waited for that check no longer does. 409
 * `wrong_status` `verified` when it already is, `gate` `billing_missing` with no account.
 */
export async function verifyBillingAccount(
  db: Database,
  w: Writer,
  firmId: string,
  input: { iban?: unknown },
): Promise<Outcome<BillingView>> {
  const refused = await mayRun(db, w.rights)
  if (refused) return refused
  const seen = typeof input.iban === 'string' ? compactIban(input.iban) : ''
  if (!seen) return invalid({ iban: 'required' })
  const done = await atomically(db, async (tx) => {
    const [firm] = await tx
      .select({
        iban: t.organisation.billingIban,
        verifiedOn: t.organisation.billingIbanVerifiedOn,
      })
      .from(t.organisation)
      .where(eq(t.organisation.id, firmId))
      .for('update')
    if (!firm) return notFound()
    if (!firm.iban) return gateClosed('billing_missing')
    // The account checked is the one the staff read: changed since, it is read again.
    if (compactIban(firm.iban) !== seen) return wrongStatus('changed')
    if (firm.verifiedOn) return wrongStatus('verified')
    // A refused account is not checked again: the firm drops another RIB first.
    if ((await billingOf(tx, firmId))?.state === 'refused') return wrongStatus('refused')
    const today = parisDay(w.now)
    await tx
      .update(t.organisation)
      .set({
        billingIbanVerifiedOn: today,
        billingIbanVerifiedBy: w.rights.userId,
        updatedAt: w.now,
      })
      .where(eq(t.organisation.id, firmId))
    const lifted = await tx
      .update(t.retroStatement)
      .set({
        holdReasons: sql`array_remove(${t.retroStatement.holdReasons}, 'bank_details_unverified'::app.retro_hold_reason)`,
        updatedAt: w.now,
      })
      .where(
        and(
          eq(t.retroStatement.adviserFirmId, firmId),
          sql`'bank_details_unverified' = ANY(${t.retroStatement.holdReasons})`,
        ),
      )
      .returning({ id: t.retroStatement.id })
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: 'firm.billing_account_verified',
      before: { verifiedOn: null },
      after: {
        verifiedOn: today,
        ibanEnd: firm.iban.replace(/\s+/g, '').slice(-4),
        lifted: lifted.map((l) => l.id),
      },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!done.ok) return done
  const billing = await billingOf(db, firmId)
  return billing ? ok(billing) : notFound()
}

/**
 * `POST /v1/backoffice/firms/{id}/billing/actions/refuse` `{ reason }` (D3 v142
 * BO-51-compte-verifier, « Refuser le compte »): the account reads « Refusé », the firm head is
 * told, with the reason, and drops another RIB; the statements keep waiting, and the former account
 * is not taken back (the firm replaced it). 400 `reason` `required` or `too_long`, 409
 * `wrong_status` once checked or already refused, `gate` `billing_missing` with no account.
 */
export async function refuseBillingAccount(
  db: Database,
  w: Writer,
  firmId: string,
  input: { reason?: unknown; iban?: unknown },
): Promise<Outcome<BillingView>> {
  const refused = await mayRun(db, w.rights)
  if (refused) return refused
  const seen = typeof input.iban === 'string' ? compactIban(input.iban) : ''
  if (!seen) return invalid({ iban: 'required' })
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (!reason) return invalid({ reason: 'required' })
  if (reason.length > REFUSAL_MAX) return invalid({ reason: 'too_long' })
  const now = await billingOf(db, firmId)
  if (!now) return notFound()
  const done = await atomically(db, async (tx) => {
    const [firm] = await tx
      .select({
        iban: t.organisation.billingIban,
        verifiedOn: t.organisation.billingIbanVerifiedOn,
      })
      .from(t.organisation)
      .where(eq(t.organisation.id, firmId))
      .for('update')
    if (!firm) return notFound()
    if (!firm.iban) return gateClosed('billing_missing')
    if (compactIban(firm.iban) !== seen) return wrongStatus('changed')
    if (firm.verifiedOn) return wrongStatus('verified')
    const state = await billingOf(tx, firmId)
    if (state?.state === 'refused') return wrongStatus('refused')
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: ACCOUNT_REFUSED,
      after: { ibanEnd: compactIban(firm.iban).slice(-4), reason },
      reason,
    })
    await notify(tx, w, await headsOf(tx, firmId), {
      code: 'BILLING_ACCOUNT_REFUSED',
      subjectType: 'organisation',
      subjectId: firmId,
      target: '/cabinet',
    })
    return ok(null)
  })
  if (!done.ok) return done
  const billing = await billingOf(db, firmId)
  return billing ? ok(billing) : notFound()
}

/** Whether a statement waits for any reason, derived live as BO-51 reads it (#770). */
async function isHeld(tx: Tx, s: typeof t.retroStatement.$inferSelect, now: Date) {
  const holds = await statementHolds(
    tx,
    s.adviserFirmId,
    [{ id: s.id, periodEnd: s.periodEnd, issuedOn: s.issuedOn, paid: s.status === 'paid' }],
    parisDay(now),
  )
  return holds.has(s.id)
}

/** Whether a staff account holds BO-84's second approval on a middle office role held now. */
async function holdsSecondApproval(tx: Tx, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: t.staffRole.id })
    .from(t.staffRole)
    .where(
      and(
        eq(t.staffRole.userId, userId),
        eq(t.staffRole.role, 'middle_office'),
        eq(t.staffRole.secondApproval, true),
        isNull(t.staffRole.revokedAt),
      ),
    )
  return Boolean(row)
}

/**
 * `POST /v1/backoffice/retro-statements/{id}/actions/approve` (BO-84 « Approuver »): once its
 * invoice is received and nothing holds its payment. Above the threshold before tax, the first
 * approval is kept (`approved_by`) and the statement stays « Facture reçue » until another person
 * approves it (`second_approved_by`): only then is it « Approuvé ». 409 `wrong_status` outside
 * « Facture reçue », `gate` `on_hold` while a reason holds it, `gate` `same_approver` for the
 * person who gave the first approval.
 * `gate` `second_approval` for a second approver who does not hold that right (D3 v167
 * `BO-90-modifier`, #675).
 */
export async function approveStatement(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<StatementRow & { approvals: number; needed: number }>> {
  const refused = await mayRun(db, w.rights)
  if (refused) return refused
  return atomically(db, async (tx) => {
    const [s] = await tx
      .select()
      .from(t.retroStatement)
      .where(eq(t.retroStatement.id, id))
      .for('update')
    if (!s) return notFound()
    if (s.status !== 'invoice_received') return wrongStatus(s.status)
    // Every reason, derived live, in place of the run's record (#770): a hold begun since counts.
    if (await isHeld(tx, s, w.now)) return gateClosed('on_hold')
    // A deposited invoice whose controls block is refused, never approved (D3 v144).
    if ((await invoiceBlocks(tx, s)).length > 0) return gateClosed('invoice_checks')
    const needed = s.amountBeforeTax > (await secondApprovalThreshold(tx)) ? 2 : 1
    const first = !s.approvedBy
    if (!first && s.approvedBy === w.rights.userId) return gateClosed('same_approver')
    // The second approval is a right of a middle office account (D3 v167, #675), held now.
    if (!first && !(await holdsSecondApproval(tx, w.rights.userId))) {
      return gateClosed('second_approval')
    }
    const complete = needed === 1 || !first
    const [updated] = await tx
      .update(t.retroStatement)
      .set(
        first
          ? {
              approvedBy: w.rights.userId,
              // The run's stored reasons give way to the live ones it was approved on (#770).
              ...(complete
                ? { status: 'approved' as const, approvedAt: w.now, holdReasons: [] }
                : {}),
              updatedAt: w.now,
            }
          : {
              secondApprovedBy: w.rights.userId,
              status: 'approved' as const,
              approvedAt: w.now,
              holdReasons: [],
              updatedAt: w.now,
            },
      )
      .where(eq(t.retroStatement.id, id))
      .returning()
    // Approved, its payment joins the payments to send (D3 BO-80, BO-84-releve's note), taxes
    // included; a statement of nothing has none, a payment is never of zero.
    if (complete && s.amountWithTax > 0) {
      await tx
        .insert(t.payment)
        .values({
          retroStatementId: s.id,
          direction: 'outgoing',
          expectedAmount: s.amountWithTax,
          method: 'transfer',
          reference: `RETRO-${s.number}`,
          status: 'expected',
        })
        .onConflictDoNothing()
    }
    await record(tx, w, {
      subjectType: 'retro_statement',
      subjectId: id,
      action: 'retro_statement.approved',
      before: { status: s.status },
      after: {
        status: complete ? 'approved' : s.status,
        approval: first ? 1 : 2,
        needed,
      },
    })
    const terms = await termsOf(tx, s.adviserFirmId)
    return ok({
      ...statementRow(updated as typeof s, terms?.firstDay ?? null),
      approvals: first ? 1 : 2,
      needed,
    })
  })
}

/**
 * `POST /v1/backoffice/retro-statements/{id}/actions/pay` (BO-84 « Payer »): an approved
 * statement paid by a simulated outgoing transfer to the firm's checked account (foundations
 * 4.5). 409 `wrong_status` unless « Approuvé », `gate` `bank_details_unverified` while 1vest has
 * not checked the account the firm gave (an approved statement holds no reason by the schema's
 * rule: the payment checks it itself), `gate` `billing_missing` with no account.
 */
export async function payStatement(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<StatementRow>> {
  const refused = await mayRun(db, w.rights)
  if (refused) return refused
  return atomically(db, async (tx) => {
    const [s] = await tx
      .select()
      .from(t.retroStatement)
      .where(eq(t.retroStatement.id, id))
      .for('update')
    if (!s) return notFound()
    if (s.status !== 'approved') return wrongStatus(s.status)
    const [firm] = await tx
      .select({
        iban: t.organisation.billingIban,
        verifiedOn: t.organisation.billingIbanVerifiedOn,
      })
      .from(t.organisation)
      .where(eq(t.organisation.id, s.adviserFirmId))
      .for('update')
    if (!firm?.iban) return gateClosed('billing_missing')
    if (!firm.verifiedOn) return gateClosed('bank_details_unverified')
    // Approved, it still waits for a hold begun since: a suspension, the agreement's end (#770).
    // Approved, then held by a reason begun since (D3 v182, 2): its own word on BO-84.
    if (await isHeld(tx, s, w.now)) return gateClosed('payment_on_hold')
    const today = parisDay(w.now)
    // The payment its approval queued is sent (simulated); one approved before payments were
    // queued gets it now. A statement of nothing is closed with no transfer.
    if (s.amountWithTax > 0) {
      // An outgoing payment once it left is `sent` (foundations 6.4, BO-82's migration).
      const sent = {
        status: 'sent' as const,
        sentAt: w.now,
        updatedAt: w.now,
      }
      const [queued] = await tx
        .update(t.payment)
        .set(sent)
        .where(and(eq(t.payment.retroStatementId, s.id), eq(t.payment.status, 'expected')))
        .returning({ id: t.payment.id })
      if (!queued) {
        await tx.insert(t.payment).values({
          retroStatementId: s.id,
          direction: 'outgoing',
          expectedAmount: s.amountWithTax,
          method: 'transfer',
          reference: `RETRO-${s.number}`,
          ...sent,
        })
      }
    }
    const [updated] = await tx
      .update(t.retroStatement)
      .set({ status: 'paid', paidOn: today, updatedAt: w.now })
      .where(eq(t.retroStatement.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'retro_statement',
      subjectId: id,
      action: 'retro_statement.paid',
      before: { status: s.status },
      after: {
        status: 'paid',
        paidOn: today,
        amountWithTax: s.amountWithTax,
        ibanEnd: firm.iban.replace(/\s+/g, '').slice(-4),
        simulated: true,
      },
    })
    // « Le cabinet en est averti » (D3 v144): the firm's heads, in the app and by E5.
    await notify(tx, w, await headsOf(tx, s.adviserFirmId), {
      code: 'RETRO_STATEMENT_PAID',
      subjectType: 'retro_statement',
      subjectId: s.id,
      target: `/cabinet/remuneration/${s.id}`,
    })
    const terms = await termsOf(tx, s.adviserFirmId)
    return ok(statementRow(updated as typeof s, terms?.firstDay ?? null))
  })
}

/**
 * `POST /v1/backoffice/retro-statements/{id}/actions/refuse-invoice` `{ reason }` (D3 v144
 * `BO-84-releve-etats-suite` 6, « Refuser la facture »): the invoice the firm deposited is not
 * approved. The statement goes back to « Émis » with 1vest's own invoice in the firm's name, the
 * one the deposit replaced; the firm's heads are told, with the reason, and validate that invoice
 * or deposit another. 400 without a reason or past 300 characters, 409 `wrong_status` outside
 * « Facture reçue », `gate` `not_deposited` for 1vest's own invoice, `gate` `approved_once`
 * once a first approval was given.
 */
export async function refuseInvoice(
  db: Database,
  w: Writer,
  id: string,
  input: { reason?: unknown },
): Promise<Outcome<StatementRow>> {
  const refused = await mayRun(db, w.rights)
  if (refused) return refused
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (!reason) return invalid({ reason: 'required' })
  if (reason.length > REFUSAL_MAX) return invalid({ reason: 'too_long' })
  return atomically(db, async (tx) => {
    const [s] = await tx
      .select()
      .from(t.retroStatement)
      .where(eq(t.retroStatement.id, id))
      .for('update')
    if (!s) return notFound()
    if (s.status !== 'invoice_received') return wrongStatus(s.status)
    if (s.invoiceIssuer !== 'firm') return gateClosed('not_deposited')
    if (s.approvedBy) return gateClosed('approved_once')
    // 1vest's invoice the deposit replaced: its number, kept by the deposit's line.
    const [deposited] = (
      await events(tx, 'retro_statement', s.id, ['retro_statement.invoice_deposited'])
    ).slice(-1)
    const before = deposited?.before as Record<string, unknown> | undefined
    const ours = str(before?.invoiceNumber)
    if (!ours) return gateClosed('not_deposited')
    const [updated] = await tx
      .update(t.retroStatement)
      .set({
        status: 'issued',
        invoiceIssuer: 'onevest',
        invoiceNumber: ours,
        invoiceDocumentId: null,
        invoiceReceivedAt: null,
        invoiceReceivedBy: null,
        updatedAt: w.now,
      })
      .where(eq(t.retroStatement.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'retro_statement',
      subjectId: id,
      action: INVOICE_REFUSED,
      before: { status: s.status, invoiceNumber: s.invoiceNumber, documentId: s.invoiceDocumentId },
      after: { status: 'issued', invoiceNumber: ours, reason },
      reason,
    })
    await notify(tx, w, await headsOf(tx, s.adviserFirmId), {
      code: 'RETRO_INVOICE_REFUSED',
      subjectType: 'retro_statement',
      subjectId: s.id,
      target: `/cabinet/remuneration/${s.id}`,
    })
    const terms = await termsOf(tx, s.adviserFirmId)
    return ok(statementRow(updated as typeof s, terms?.firstDay ?? null))
  })
}
