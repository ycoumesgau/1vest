import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { asc, eq, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { forbidden, notFound, type Outcome, ok } from '../outcome'
import { record, type Writer, write } from '../write'
import { REGISTER_ID, type Verification, verifyRegister } from './chain'
import { type Cell, MAX_CELL, pieces, workbook, XLSX_TYPE } from './xlsx'

export * from './chain'

/**
 * The register chained by SHA-256 (foundations 8.5, `docs/adr/2026-11-29-register.md`). The
 * database chains each timeline row on insert (migration `0008_register`); this module checks
 * the chain, opens a new one at a demo reset, and exports it for the back office.
 */

/**
 * The columns of the export, in their order. The register's own four come last (8.5, point 4).
 * A content longer than a cell holds goes on in the cells after it, on the same line; a column
 * a person reads that is longer than a cell is cut, and ends with « … » (the checker knows it).
 */
const COLUMNS = [
  'seq',
  'occurred_at',
  'actor',
  'on_behalf_of',
  'source',
  'subject',
  'action',
  'before',
  'after',
  'reason',
  'prev_hash',
  'hash',
  'content',
] as const

const label = (key: string, locale: Locale) => text(key as MessageKey, locale)
const shown = (v: string | null): Cell =>
  v === null || v.length <= MAX_CELL ? v : `${pieces(v, MAX_CELL - 1)[0]}…`
const json = (v: unknown): Cell => (v === null || v === undefined ? null : shown(JSON.stringify(v)))
const utc = (d: Date) =>
  d
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d+Z$/, '')

export type RegisterExport = {
  filename: string
  type: string
  bytes: Buffer
  verification: Verification
}

/** A row of the register as an export reads it: the entry, the text hashed, the actor's name. */
export type EntryRow = {
  e: typeof t.timelineEvent.$inferSelect
  content: string | null
  actorName: string | null
}

/** The sheet of entries: the columns, then one line per entry, the register's own four last. */
export function entrySheet(rows: EntryRow[], locale: Locale): Cell[][] {
  return [
    COLUMNS.map((c) => label(`register.column.${c}`, locale)),
    ...rows.map(({ e, content, actorName }) => [
      e.seq,
      utc(e.occurredAt),
      // The name a person reads, with the id the content holds: the checker compares the id.
      e.actorUserId
        ? `${pieces(actorName ?? '', 1000)[0]} (${e.actorUserId})`
        : (e.actorServiceKind ?? e.source),
      e.onBehalfOfHolderId,
      e.source,
      shown(`${e.subjectType} ${e.subjectId}`),
      e.action,
      json(e.before),
      json(e.after),
      shown(e.reason),
      e.prevHash,
      e.hash,
      ...pieces(content ?? ''),
    ]),
  ]
}

/**
 * The sheet « Intégrité »: the method, the chain checked whole, its last entry (the export's own),
 * the day of the check and its result; `scope` says what the file holds.
 */
export function integritySheet(
  after: Verification,
  last: { seq: number | null; hash: string | null } | undefined,
  locale: Locale,
  scope: string,
  /** `register`: the figures are the whole register's, not the file's (a firm's history). */
  of?: 'register',
): Cell[][] {
  const figure = (key: string) => label(of ? `${key}.register` : key, locale)
  const result = after.broken
    ? `${label('register.integrity.broken', locale)} ${after.broken.seq} (${label(`register.integrity.kind.${after.broken.kind}`, locale)})`
    : label('register.integrity.intact', locale)
  return [
    [label('register.integrity.method', locale), label('register.integrity.method_text', locale)],
    [figure('register.integrity.entries'), after.entries],
    [figure('register.integrity.last_seq'), last?.seq ?? null],
    [figure('register.integrity.last_hash'), last?.hash ?? null],
    [label('register.integrity.verified_at', locale), utc(new Date())],
    [label('register.integrity.result', locale), result],
    [label('register.integrity.whole', locale), label(scope, locale)],
  ]
}

/**
 * The export of the whole register (BO-91, 8.5 point 4), for the users who read the audit log.
 * The chain is checked first; the export is then written into the chain, its content naming
 * the chain it saw, and the file holds every entry up to that one, so that its last hash is the
 * export's own. Only an export of the whole chain proves that no entry is missing: this one is
 * never filtered.
 */
export async function exportRegister(
  db: Database,
  w: Writer,
  locale: Locale = 'fr',
): Promise<Outcome<RegisterExport>> {
  const decision = await authorize(db, w.rights, 'audit.read', { kind: 'house' })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  return write(db, async (tx) => {
    const seen = await verifyRegister(tx)
    await record(tx, w, {
      subjectType: 'register',
      subjectId: REGISTER_ID,
      action: 'register.exported',
      after: {
        entries: seen.entries,
        last_seq: seen.lastSeq,
        last_hash: seen.lastHash,
        broken: seen.broken,
      },
      staffOnly: true,
    })
    const actor = alias(t.appUser, 'actor')
    const rows = await tx
      .select({
        e: t.timelineEvent,
        // The whole row, by its table's name in FROM: the text the database hashed.
        content: sql<string | null>`app.register_content("timeline_event")`,
        actorName: actor.displayName,
      })
      .from(t.timelineEvent)
      .leftJoin(actor, eq(actor.id, t.timelineEvent.actorUserId))
      .orderBy(asc(t.timelineEvent.seq))
    const after = await verifyRegister(tx)
    const last = rows[rows.length - 1]?.e
    const entries = entrySheet(rows, locale)
    const integrity = integritySheet(after, last, locale, 'register.integrity.whole_text')
    const day = w.now.toISOString().slice(0, 10)
    return ok({
      filename: `${label('register.file', locale)}-${day}.xlsx`,
      type: XLSX_TYPE,
      bytes: workbook([
        { name: label('register.sheet.entries', locale), rows: entries },
        { name: label('register.sheet.integrity', locale), rows: integrity },
      ]),
      verification: after,
    })
  })
}
