import { and, desc, eq, inArray } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import type { Tx } from '../write'
import { accountRefusal } from './refusals'

/**
 * Why an unpaid statement's payment waits, derived live from the firm's state (#770, the owner's
 * core decision of 6 December 2026; D3 v182 `BO-51-remuneration-retenues`, v183): the banner of
 * BO-51 « Rémunération », each statement's line, and the gates of `approveStatement` and the
 * payment read the same reasons. The run's `hold_reasons` stay as it wrote them: they record the
 * run, and cannot tell an account to check from one refused, nor see a hold that began after.
 */
export type HoldCode =
  | 'attestation_missing'
  | 'account_missing'
  | 'account_to_check'
  | 'account_refused'
  | 'agreement_ended'
  | 'agreement_suspended'
  | 'firm_not_registered'

export type Hold = {
  code: HoldCode
  /** The day the reason began (Paris): the statement held from the later of it and its issue. */
  since: string
  /** `account_to_check`, `account_refused`: the day the firm changed the account. */
  changedOn?: string | null
  /** `agreement_ended`: the agreement's last day. */
  endsOn?: string
  /** `agreement_suspended`, `account_refused`: the reason given. */
  reason?: string | null
  /** `attestation_missing`: the period's year. */
  year?: number
}

/**
 * The fixed order of D3 v195 (#835), from the firm to the statement: the firm (suspended, no
 * longer registered), then the agreement, then the account (to check, refused, none given), then
 * the attestation. A statement's reasons, and the banner's lines, come in this order.
 */
const ORDER: HoldCode[] = [
  'agreement_suspended',
  'firm_not_registered',
  'agreement_ended',
  'account_to_check',
  'account_refused',
  'account_missing',
  'attestation_missing',
]

/** The timeline action of a suspension, its reason in `after.reason` (« Suspendre le cabinet »). */
export const AGREEMENT_SUSPENDED = 'distribution_terms.suspended'

type Unpaid = { id: string; periodEnd: string; issuedOn: string; paid: boolean }

const dayAfter = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/**
 * Each unpaid statement of the firm, by id, with its reasons, oldest begun first (D3 v182, 3:
 * « Cabinet suspendu … » before « Compte … changé le 12/01/2027 »); a paid one has none.
 */
export async function statementHolds(
  db: Database | Tx,
  firmId: string,
  statements: Unpaid[],
  today: string,
): Promise<Map<string, Hold[]>> {
  const out = new Map<string, Hold[]>()
  const unpaid = statements.filter((s) => !s.paid)
  if (unpaid.length === 0) return out
  const [firm] = await db
    .select({
      iban: t.organisation.billingIban,
      verifiedOn: t.organisation.billingIbanVerifiedOn,
      changedOn: t.organisation.billingIbanChangedOn,
    })
    .from(t.organisation)
    .where(eq(t.organisation.id, firmId))
  if (!firm) return out
  const refusal = firm.iban && !firm.verifiedOn ? await accountRefusal(db, firmId) : null
  const years = [...new Set(unpaid.map((s) => Number(s.periodEnd.slice(0, 4))))]
  // Only a version signed and sent counts: a draft never sent is none (D3 v180, state 1).
  const attested = new Set(
    (
      await db
        .select({ year: t.qualityAttestation.year })
        .from(t.qualityAttestation)
        .where(
          and(
            eq(t.qualityAttestation.adviserFirmId, firmId),
            inArray(t.qualityAttestation.year, years),
            inArray(t.qualityAttestation.status, ['sent', 'read', 'replaced']),
          ),
        )
    ).map((r) => r.year),
  )
  const terms = await db
    .select()
    .from(t.distributionTerms)
    .where(eq(t.distributionTerms.adviserFirmId, firmId))
  const signed = terms.filter((x) => x.status !== 'draft')
  // The version of today: suspended, it holds every statement until the suspension is lifted.
  const current = signed.find((x) => x.startsOn <= today && (!x.endsOn || x.endsOn >= today))
  let suspension: Hold | null = null
  if (current?.status === 'suspended') {
    const [line] = await db
      .select({ at: t.timelineEvent.occurredAt, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectType, 'organisation'),
          eq(t.timelineEvent.subjectId, firmId),
          eq(t.timelineEvent.action, AGREEMENT_SUSPENDED),
        ),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    const reason = (line?.after as Record<string, unknown> | null)?.reason
    suspension = {
      code: 'agreement_suspended',
      since: line ? parisDay(line.at) : parisDay(current.updatedAt),
      reason: typeof reason === 'string' ? reason : null,
    }
  }
  const account: Hold | null = !firm.iban
    ? { code: 'account_missing', since: '' }
    : firm.verifiedOn
      ? null
      : refusal
        ? {
            code: 'account_refused',
            since: parisDay(refusal.at),
            changedOn: firm.changedOn,
            reason: refusal.reason,
          }
        : { code: 'account_to_check', since: firm.changedOn ?? '', changedOn: firm.changedOn }
  for (const s of unpaid) {
    const holds: Hold[] = []
    const year = Number(s.periodEnd.slice(0, 4))
    if (!attested.has(year)) holds.push({ code: 'attestation_missing', since: s.issuedOn, year })
    if (account) holds.push({ ...account, since: account.since || s.issuedOn })
    // Some version, in force, suspended or ended since, covers the period's last day. Unlike the
    // run, a suspended one covers: its suspension is its own reason, lifted on its own.
    const covering = signed.find(
      (x) => x.startsOn <= s.periodEnd && (!x.endsOn || x.endsOn >= s.periodEnd),
    )
    if (!covering) {
      const before = signed
        .filter((x) => x.endsOn && x.endsOn < s.periodEnd)
        .sort((a, b) => (b.endsOn ?? '').localeCompare(a.endsOn ?? ''))[0]
      holds.push({
        code: 'agreement_ended',
        since: before?.endsOn ? dayAfter(before.endsOn) : s.issuedOn,
        ...(before?.endsOn ? { endsOn: before.endsOn } : {}),
      })
    } else if (suspension) holds.push(suspension)
    holds.sort((a, b) => ORDER.indexOf(a.code) - ORDER.indexOf(b.code))
    if (holds.length > 0) out.set(s.id, holds)
  }
  return out
}

/** The day a statement is held from: the later of its issue and the first of its reasons. */
export function heldSince(issuedOn: string, holds: Hold[]): string | null {
  if (holds.length === 0) return null
  const first = holds.map((h) => h.since).sort()[0] ?? issuedOn
  return first > issuedOn ? first : issuedOn
}
