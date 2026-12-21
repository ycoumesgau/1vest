import { and, asc, eq, gte, isNull, or } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'
import type { GraphLink } from './graph'
import { type Basis, type Candidate, candidatesOf } from './rules'

/**
 * An entity's beneficial owners: the candidates the rules compute from its validated graph, each
 * with the decision in force on it (BO-42 block 2, #889). A decision is the latest row for the
 * entity and the person (`beneficial_owner_decision`); a confirmation or a setting aside holds
 * only while the chain it rested on is the one the graph gives now, and reads `reopened`
 * otherwise. A `beneficial_owner` link validated before BO-42 existed counts as a confirmation,
 * until a decision row follows it.
 */

export type DecisionKind = (typeof t.beneficialOwnerDecisionKind.enumValues)[number]

export type OwnerDecision = {
  decision: 'confirmed' | 'set_aside' | 'other_means'
  decidedBy: string | null
  decidedAt: Date | null
  reason: string | null
}

export type BeneficialOwner = Omit<Candidate, 'basis' | 'shareBp'> & {
  shareBp: number | null
  basis: Basis | 'other_means'
  decision: 'candidate' | OwnerDecision['decision']
  decidedBy: string | null
  decidedAt: Date | null
  reason: string | null
  /**
   * A decision the graph's change re-opened (D3 v210 « À revoir »): what it was, when, the share
   * and the links it rested on then.
   */
  reopened: {
    decision: 'confirmed' | 'set_aside'
    decidedBy: string | null
    decidedAt: Date | null
    shareBp: number | null
    linkIds: string[]
  } | null
  /** The decision « Annuler » took back, kept in grey on a candidate's row (D3 v210). */
  cancelled: {
    decision: 'confirmed' | 'set_aside' | 'other_means'
    decidedBy: string | null
    decidedAt: Date | null
    cancelledBy: string | null
    cancelledAt: Date | null
  } | null
}

/** A candidate of block 2: the rules' own, or a control by other means accepted in block 1. */
type Standing = Omit<Candidate, 'basis'> & { basis: Basis | 'other_means' }

type Row = {
  personId: string
  decision: DecisionKind
  shareBp: number | null
  linkIds: string[]
  reason: string | null
  decidedBy: string | null
  decidedAt: Date | null
  /** A `beneficial_owner` link validated before BO-42: it rests on no recorded chain. */
  legacy: boolean
  /** For a cancellation: the decision it took back. */
  previous: Row | null
}

/** The decision in force per person: the latest row, else a validated `beneficial_owner` link. */
export async function decisionsOf(db: Database | Tx, organisationId: string, now: Date) {
  const rows = await db
    .select()
    .from(t.beneficialOwnerDecision)
    .where(eq(t.beneficialOwnerDecision.organisationId, organisationId))
    .orderBy(asc(t.beneficialOwnerDecision.seq))
  const latest = new Map<string, Row>()
  const legacy = await db
    .select({
      personId: t.relationship.fromPersonId,
      percentBp: t.relationship.percentageBp,
      by: t.relationship.validatedBy,
      at: t.relationship.validatedAt,
    })
    .from(t.relationship)
    .where(
      and(
        eq(t.relationship.toOrganisationId, organisationId),
        eq(t.relationship.type, 'beneficial_owner'),
        eq(t.relationship.status, 'validated'),
        or(
          isNull(t.relationship.endsOn),
          gte(t.relationship.endsOn, now.toISOString().slice(0, 10)),
        ),
      ),
    )
  for (const l of legacy) {
    if (!l.personId) continue
    latest.set(l.personId, {
      personId: l.personId,
      decision: 'confirmed',
      shareBp: l.percentBp,
      linkIds: [],
      reason: null,
      decidedBy: l.by,
      decidedAt: l.at,
      legacy: true,
      previous: null,
    })
  }
  for (const r of rows) {
    const before = latest.get(r.personId) ?? null
    latest.set(r.personId, {
      previous: r.decision === 'cancelled' && before?.decision !== 'cancelled' ? before : null,
      personId: r.personId,
      decision: r.decision,
      shareBp: r.shareBp,
      linkIds: [...r.linkIds].sort(),
      reason: r.reason,
      decidedBy: r.decidedBy,
      decidedAt: r.decidedAt,
      legacy: false,
    })
  }
  return latest
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * Whether a decision still rests on the candidate's chain as the graph gives it now: the same
 * links, the same share, and none of them corrected since (a nature changed at the same
 * percentage, D3 v210 state 9).
 */
function holds(
  row: Row,
  candidate: Pick<Candidate, 'linkIds' | 'shareBp'>,
  corrected: ReadonlyMap<string, Date>,
) {
  if (row.legacy) return row.shareBp === null || row.shareBp === candidate.shareBp
  const since = row.decidedAt?.getTime() ?? 0
  const touched = row.linkIds.some((id) => (corrected.get(id)?.getTime() ?? 0) > since)
  return !touched && same(row.linkIds, candidate.linkIds) && row.shareBp === candidate.shareBp
}

/**
 * The beneficial owners of `subject` from its graph's links and the decisions in force, and the
 * people whose links are all proposed (« n'est pas encore candidat »).
 */
export function ownersOf(
  subject: string,
  links: GraphLink[],
  decisions: Map<string, Row>,
  /** When each link was last corrected (`file.link_corrected`), if it was. */
  corrected: ReadonlyMap<string, Date> = new Map(),
): { owners: BeneficialOwner[]; pending: string[] } {
  // A control by other means the team declared and compliance accepted (INV-63, D3 v232 3 bis): a
  // candidate whatever her share, on the control's links alone. One the rules already list by
  // capital or votes stays on that basis.
  const byControl = new Map<string, string[]>()
  for (const l of links) {
    if (l.type !== 'controls' || l.status !== 'validated' || !l.fromPersonId) continue
    byControl.set(l.fromPersonId, [...(byControl.get(l.fromPersonId) ?? []), l.id])
  }
  const controllers: Standing[] = [...byControl].map(([personId, ids]) => ({
    personId,
    capitalBp: 0,
    votesBp: 0,
    shareBp: null,
    basis: 'other_means',
    paths: ids.map((id) => [id]),
    linkIds: [...ids].sort(),
  }))
  const holdsAside = (c: Pick<Standing, 'personId' | 'linkIds' | 'shareBp'>) => {
    const row = decisions.get(c.personId)
    return row?.decision === 'set_aside' && holds(row, c, corrected)
  }
  // A setting aside counts against the fallback only while it holds on its chain: computed once
  // without it, then again with the ones that hold.
  const first = candidatesOf(subject, links)
  const setAside = new Set(first.candidates.filter(holdsAside).map((c) => c.personId))
  const otherMeans =
    [...decisions.values()].some((r) => r.decision === 'other_means') ||
    controllers.some((c) => !holdsAside(c))
  const computed = candidatesOf(subject, links, { setAside, otherMeans })
  const candidates: Standing[] = [
    ...computed.candidates,
    ...controllers.filter((c) => !computed.candidates.some((x) => x.personId === c.personId)),
  ]
  const pending = computed.pending
  const owners: BeneficialOwner[] = candidates.map((c) => {
    const row = decisions.get(c.personId)
    const base = {
      ...c,
      decidedBy: null,
      decidedAt: null,
      reason: null,
      reopened: null,
      cancelled: null,
    }
    if (!row) return { ...base, decision: 'candidate' }
    if (row.decision === 'cancelled') {
      const was = row.previous
      return {
        ...base,
        decision: 'candidate',
        cancelled:
          was && was.decision !== 'cancelled'
            ? {
                decision: was.decision,
                decidedBy: was.decidedBy,
                decidedAt: was.decidedAt,
                cancelledBy: row.decidedBy,
                cancelledAt: row.decidedAt,
              }
            : null,
      }
    }
    if (row.decision === 'other_means') {
      return {
        ...base,
        decision: 'other_means',
        decidedBy: row.decidedBy,
        decidedAt: row.decidedAt,
        reason: row.reason,
      }
    }
    if (!holds(row, c, corrected)) {
      return {
        ...base,
        decision: 'candidate',
        reopened: {
          decision: row.decision,
          decidedBy: row.decidedBy,
          decidedAt: row.decidedAt,
          shareBp: row.shareBp,
          linkIds: row.linkIds,
        },
      }
    }
    return {
      ...base,
      decision: row.decision,
      decidedBy: row.decidedBy,
      decidedAt: row.decidedAt,
      reason: row.reason,
    }
  })
  // A control by other means stands on no link: listed whatever the graph says.
  for (const row of decisions.values()) {
    if (row.decision !== 'other_means' || owners.some((o) => o.personId === row.personId)) continue
    owners.push({
      personId: row.personId,
      capitalBp: 0,
      votesBp: 0,
      shareBp: null,
      basis: 'other_means',
      paths: [],
      linkIds: [],
      decision: 'other_means',
      decidedBy: row.decidedBy,
      decidedAt: row.decidedAt,
      reason: row.reason,
      reopened: null,
      cancelled: null,
    })
  }
  return { owners, pending: pending.filter((p) => !owners.some((o) => o.personId === p)) }
}
