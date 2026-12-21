import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'
import { extractOf } from './company-extract'
import type { Card } from './entity-update'

/**
 * What the representative sees beside a section that came back to him (#1247, D1 (suite) v64
 * 2 d and 5 b): « Avant », the section's blocks as they stood at his report or at the update's
 * opening, and the extract the identity block holds (« Lu sur l'extrait du registre du … »).
 * Blocks are versioned (`file_block.version`, `superseded_at`), so nothing is added to keep.
 */

/** A block saved, by its kind: the section it writes. */
export const BLOCK_SECTION: Readonly<Record<string, Card>> = {
  identity: 'identity',
  beneficial_owners: 'ownership',
  tax_residence: 'tax',
  bank_details: 'funds_and_account',
  wealth_and_source_of_funds: 'funds_and_account',
}

type Version = {
  id: string
  kind: string
  data: unknown
  createdAt: Date
  supersededAt: Date | null
  enteredBy: string | null
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Stable for comparison: an object's keys in order, at every depth. */
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical)
  if (isObject(v))
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, canonical(v[k])]),
    )
  return v
}
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))

const ID_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A value as the representative may read it: an account's id under « by » or « …By » (who
 * compared an extract, who entered a value) is the platform's, not his; dropped at every depth.
 * Pure.
 */
export function scrub(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(scrub)
  if (!isObject(v)) return v
  return Object.fromEntries(
    Object.entries(v)
      .filter(
        ([k, x]) => !((k === 'by' || k.endsWith('By')) && typeof x === 'string' && ID_LIKE.test(x)),
      )
      .map(([k, x]) => [k, scrub(x)]),
  )
}

/**
 * The top-level values of a block that differ between two versions, in the later one's order
 * then the earlier one's; a value only one holds is compared with null. Pure.
 */
export function blockChanges(
  kind: string,
  before: unknown,
  after: unknown,
): { kind: string; field: string; before: unknown; after: unknown }[] {
  const b = isObject(before) ? before : {}
  const a = isObject(after) ? after : {}
  const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])]
  return fields.flatMap((field) =>
    same(b[field] ?? null, a[field] ?? null)
      ? []
      : [{ kind, field, before: scrub(b[field] ?? null), after: scrub(a[field] ?? null) }],
  )
}

/** The version of a block current at `at`: saved by then, not yet superseded. Pure. */
export function versionAt<V extends Pick<Version, 'createdAt' | 'supersededAt'>>(
  versions: V[],
  at: Date,
): V | null {
  const held = versions.filter(
    (v) =>
      v.createdAt.getTime() <= at.getTime() &&
      (v.supersededAt === null || v.supersededAt.getTime() > at.getTime()),
  )
  return held.at(-1) ?? null
}

export async function blockVersions(db: Database | Tx, fileId: string): Promise<Version[]> {
  const rows = await db
    .select({
      id: t.fileBlock.id,
      kind: t.fileBlock.kind,
      data: t.fileBlock.data,
      createdAt: t.fileBlock.createdAt,
      supersededAt: t.fileBlock.supersededAt,
      enteredBy: t.fileBlock.enteredBy,
      version: t.fileBlock.version,
    })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        inArray(
          t.fileBlock.kind,
          Object.keys(BLOCK_SECTION) as (typeof t.fileBlock.kind.enumValues)[number][],
        ),
      ),
    )
  return rows
    .sort((x, y) => x.version - y.version)
    .map(({ version: _, ...v }) => ({ ...v, kind: String(v.kind) }))
}

/**
 * « Avant » for a section, from `at` on: its blocks' versions then and now, the differences, and
 * who saved the one before (the latest of them). Null when no block of the section changed.
 */
export function sectionBefore(
  versions: Version[],
  section: Card,
  at: Date,
  name: (userId: string | null) => { userId: string | null; name: string } | null,
  approved: boolean,
) {
  const kinds = Object.entries(BLOCK_SECTION)
    .filter(([, s]) => s === section)
    .map(([k]) => k)
  const changes: { kind: string; field: string; before: unknown; after: unknown }[] = []
  let latest: Version | null = null
  for (const kind of kinds) {
    const of = versions.filter((v) => v.kind === kind)
    const then = versionAt(of, at)
    const now = of.find((v) => v.supersededAt === null) ?? null
    if (!now || then?.id === now.id) continue
    changes.push(...blockChanges(kind, then?.data ?? null, now.data))
    if (then && (!latest || then.createdAt.getTime() > latest.createdAt.getTime())) latest = then
  }
  if (!changes.length) return null
  return {
    at: latest?.createdAt ?? at,
    by: latest ? name(latest.enteredBy) : null,
    approved,
    changes,
  }
}

const COMPARED_FIELDS = ['legalName', 'president'] as const
type ComparedField = (typeof COMPARED_FIELDS)[number]

/**
 * Where the extract and the national register differ (D1 (suite) v70 4 a), from the comparison
 * journaled at its saving or a night's (`file.registry_compared`): each field, the extract's value
 * and the register's, then the fields that agree. Null when the register did not answer, or
 * nothing differs from it. Pure.
 */
export function extractGaps(lines: unknown, at: Date, compared: unknown = []) {
  if (!Array.isArray(lines)) return null
  const fields: { field: ComparedField; read: string; register: string }[] = []
  for (const l of lines) {
    if (!l || typeof l !== 'object') continue
    const { kind, field, read, register } = l as Record<string, unknown>
    if (kind === 'register_unavailable' || kind === 'register_unknown') return null
    if (
      kind === 'register_differs' &&
      COMPARED_FIELDS.includes(field as ComparedField) &&
      typeof read === 'string' &&
      typeof register === 'string'
    )
      fields.push({ field: field as ComparedField, read, register })
  }
  if (!fields.length) return null
  return {
    consultedAt: at,
    fields,
    // Only a field both sides gave agrees: one the register left empty was never compared.
    agree: COMPARED_FIELDS.filter(
      (f) => Array.isArray(compared) && compared.includes(f) && !fields.some((g) => g.field === f),
    ),
  }
}

/** The register extract the identity block holds now, with its piece's title. */
export async function extractView(db: Database | Tx, versions: Version[], fileId: string) {
  const identity = versions.find((v) => v.kind === 'identity' && v.supersededAt === null)
  const e = extractOf(identity?.data)
  if (!e) return null
  const [doc] = e.documentId
    ? await db
        .select({ title: t.document.title })
        .from(t.document)
        .where(and(eq(t.document.id, e.documentId), isNull(t.document.deletedAt)))
    : []
  // The latest comparison of this piece with the register, its lines as journaled.
  const [line] = e.documentId
    ? await db
        .select({ after: t.timelineEvent.after, at: t.timelineEvent.occurredAt })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, fileId),
            eq(t.timelineEvent.action, 'file.registry_compared'),
            sql`${t.timelineEvent.after} ->> 'documentId' = ${e.documentId}`,
          ),
        )
        .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.seq))
        .limit(1)
    : []
  return {
    on: e.on,
    documentId: e.documentId ?? null,
    title: doc?.title ?? null,
    readFields: Array.isArray(e.readFields) ? e.readFields.map(String) : [],
    source: e.source ?? null,
    receivedOn: e.receivedOn ?? null,
    compared: e.compared?.state ?? null,
    replaces: e.replaces ? { on: e.replaces.on, legalName: e.replaces.legalName ?? null } : null,
    differs: line ? extractGaps(line.after?.lines, line.at, line.after?.compared) : null,
  }
}
