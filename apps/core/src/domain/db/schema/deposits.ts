import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  index,
  jsonb,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id } from './_schema'
import { document } from './documents'
import { appUser } from './parties'

/**
 * A bulk deposit of the library (BO-71 « Dépôt en masse », D3 v145 and v202): the files one
 * person drops, reads, assigns and publishes together. One open deposit per person (D3 v202
 * [P]), found again from « Documents »; published all at once, or cancelled, by its owner or
 * on its own after 30 days.
 */
export const documentDeposit = app.table(
  'document_deposit',
  {
    id: id(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => appUser.id),
    status: text('status').notNull().default('open'),
    createdAt: createdAt(),
    /** The last step that changed it: an open deposit left `DEPOSIT_DAYS` after it is cancelled. */
    touchedAt: timestamp('touched_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    closedAt: at('closed_at'),
  },
  (table) => [
    check('document_deposit_status', sql`${table.status} IN ('open', 'published', 'cancelled')`),
    check('document_deposit_closed', sql`(${table.status} = 'open') = (${table.closedAt} IS NULL)`),
    uniqueIndex('document_deposit_one_open')
      .on(table.ownerUserId)
      .where(sql`${table.status} = 'open'`),
  ],
)

/**
 * A file of a deposit. Its id is its library key's (`library/{id}`) and, once published, its
 * document's: the document exists only once its file is published, since a document needs its
 * attachment. `proposal` is what the reading proposed, `assignment` what the person accepted
 * (the publication's fields); both are the back office's alone.
 */
export const documentDepositFile = app.table(
  'document_deposit_file',
  {
    id: id(),
    depositId: uuid('deposit_id')
      .notNull()
      .references(() => documentDeposit.id, { onDelete: 'restrict' }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    pageCount: bigint('page_count', { mode: 'number' }),
    /**
     * `expected` (its URL given), `sent` (its bytes checked), `read` (proposed), `unread` (the
     * reading failed or was capped: assigned by hand), `removed`, `published`.
     */
    state: text('state').notNull().default('expected'),
    proposal: jsonb('proposal'),
    assignment: jsonb('assignment'),
    acceptedAt: at('accepted_at'),
    /** Set while its reading runs: a second reading of the same file is refused, not paid twice. */
    readingSince: at('reading_since'),
    documentId: uuid('document_id').references(() => document.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      'document_deposit_file_state',
      sql`${table.state} IN ('expected', 'sent', 'read', 'unread', 'removed', 'published')`,
    ),
    check(
      'document_deposit_file_published',
      sql`(${table.state} = 'published') = (${table.documentId} IS NOT NULL)`,
    ),
    index('document_deposit_file_deposit').on(table.depositId),
  ],
)
