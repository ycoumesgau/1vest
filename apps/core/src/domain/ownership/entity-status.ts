import { and, asc, eq, inArray } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'

/**
 * An entity's status as the entity's team declares it when it adds the entity (INV-63, D1 v30
 * point 8): listed (« cotée, ou filiale d'une société cotée »), regulated, or public. A declared
 * status stops the search for beneficial owners above the entity, which compliance alone retains
 * (D3 v232 point 4): « Confirmer le statut » on a piece of the file or a public source, « Ne pas
 * retenir » with a reason the team reads (D1 (suite) v62 point 2), « Annuler » back to undecided.
 * Each decision is a line on the entity's file; nothing is stored beside the timeline.
 */

export const ENTITY_STATUSES = ['listed', 'regulated', 'public'] as const
export type EntityStatus = (typeof ENTITY_STATUSES)[number]

/** An entity's flags, given by the team when it added it (v30 point 8). */
export type EntityFlags = { listed: boolean; regulated: boolean; public: boolean }

export const ENTITY_STATUS_CONFIRMED = 'file.entity_status_confirmed'
export const ENTITY_STATUS_NOT_RETAINED = 'file.entity_status_not_retained'
export const ENTITY_STATUS_CANCELLED = 'file.entity_status_cancelled'
const ACTIONS = [ENTITY_STATUS_CONFIRMED, ENTITY_STATUS_NOT_RETAINED, ENTITY_STATUS_CANCELLED]

/** What compliance confirmed a status on: a piece of the file, or a public source and its day. */
export type StatusSource =
  | { kind: 'document'; documentId: string }
  | { kind: 'public'; name: string; consultedOn: string }

export type StatusDecision =
  | {
      kind: 'confirmed'
      by: string | null
      at: Date
      source: StatusSource | null
    }
  | { kind: 'not_retained'; by: string | null; at: Date; reason: string | null }

type LineLike = {
  action: string
  after: Record<string, unknown> | null
  reason: string | null
  by: string | null
  at: Date
}

const isStatus = (v: unknown): v is EntityStatus =>
  typeof v === 'string' && (ENTITY_STATUSES as readonly string[]).includes(v)

export const statusesOf = (flags: EntityFlags | null | undefined): EntityStatus[] =>
  flags ? ENTITY_STATUSES.filter((s) => flags[s]) : []

/**
 * The team's flags on each entity it added, the last word of its lines (`after.flags` on the line
 * that creates the entity, or on one that changes the link holding it).
 */
export function flagsFromLines(lines: Pick<LineLike, 'after'>[]): Map<string, EntityFlags> {
  const flags = new Map<string, EntityFlags>()
  for (const l of lines) {
    const f = l.after?.flags as Partial<EntityFlags> | undefined
    const from = typeof l.after?.from === 'string' ? l.after.from : null
    if (f && from && l.after?.created === 'organisation') {
      flags.set(from, {
        listed: f.listed === true,
        regulated: f.regulated === true,
        public: f.public === true,
      })
    }
  }
  return flags
}

function sourceOf(v: unknown): StatusSource | null {
  if (!v || typeof v !== 'object') return null
  const s = v as Record<string, unknown>
  if (s.kind === 'document' && typeof s.documentId === 'string') {
    return { kind: 'document', documentId: s.documentId }
  }
  if (s.kind === 'public' && typeof s.name === 'string' && typeof s.consultedOn === 'string') {
    return { kind: 'public', name: s.name, consultedOn: s.consultedOn }
  }
  return null
}

/** Compliance's decision in force on each status of each entity, from the file's lines. */
export function decisionsFromLines(
  lines: LineLike[],
): Map<string, Map<EntityStatus, StatusDecision>> {
  const out = new Map<string, Map<EntityStatus, StatusDecision>>()
  for (const l of lines) {
    if (!ACTIONS.includes(l.action)) continue
    const org = typeof l.after?.organisationId === 'string' ? l.after.organisationId : null
    const statuses = Array.isArray(l.after?.statuses) ? l.after.statuses.filter(isStatus) : []
    if (!org || statuses.length === 0) continue
    const of = out.get(org) ?? new Map<EntityStatus, StatusDecision>()
    for (const s of statuses) {
      if (l.action === ENTITY_STATUS_CANCELLED) of.delete(s)
      else if (l.action === ENTITY_STATUS_CONFIRMED) {
        of.set(s, { kind: 'confirmed', by: l.by, at: l.at, source: sourceOf(l.after?.source) })
      } else of.set(s, { kind: 'not_retained', by: l.by, at: l.at, reason: l.reason })
    }
    out.set(org, of)
  }
  return out
}

/** The file's status decisions, in the history's order. */
export async function statusLines(db: Database | Tx, fileId: string): Promise<LineLike[]> {
  return db
    .select({
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      reason: t.timelineEvent.reason,
      by: t.timelineEvent.actorUserId,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'investor_file'),
        eq(t.timelineEvent.subjectId, fileId),
        inArray(t.timelineEvent.action, ACTIONS),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
}

/**
 * Whether the team's statuses on an entity stop its branch: a status declared and not decided
 * yet, or confirmed (« Le bloc 2 calcule sans elle », D3 v232 4 [P]; D1 v62 20 a). A status not
 * retained stops nothing: the branch is incomplete until the team says who holds the entity.
 */
export function statusStops(
  flags: EntityFlags | null | undefined,
  decided: ReadonlyMap<EntityStatus, StatusDecision> | undefined,
) {
  return statusesOf(flags).some((s) => decided?.get(s)?.kind !== 'not_retained')
}

/** The declared statuses compliance has not decided yet. */
export const undecidedOf = (
  flags: EntityFlags | null | undefined,
  decided: ReadonlyMap<EntityStatus, StatusDecision> | undefined,
) => statusesOf(flags).filter((s) => !decided?.has(s))

/** Whether compliance did not retain a status the team declared on the entity (D3 v232 4 ter). */
export const notRetainedOf = (
  flags: EntityFlags | null | undefined,
  decided: ReadonlyMap<EntityStatus, StatusDecision> | undefined,
) => statusesOf(flags).some((s) => decided?.get(s)?.kind === 'not_retained')
