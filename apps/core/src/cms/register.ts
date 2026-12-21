import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeOperationHook,
  PayloadRequest,
  SanitizedCollectionConfig,
} from 'payload'
import { type CmsChange, lockForCmsChange, recordCmsChange } from '../domain/register/cms'
import type { Tx } from '../domain/write'
import { isMcpCall } from './access'

/**
 * The CMS's changes in the register (owner, 14 December 2026, issue #152;
 * `docs/adr/2026-11-29-register.md`). Each collection a builder edits carries these hooks: the
 * chain's lock is taken when the operation starts, before the document's row is written, and
 * the entry is written after the change, in the same transaction as the change. A change made
 * by `core`'s own loaders at the build (no builder signed in) is not a builder's, and is not
 * recorded; nor is a save that changed nothing.
 */

/** What Payload's Postgres adapter keeps per open transaction (`@payloadcms/drizzle`). */
type Sessions = { sessions?: Record<string | number, { db: unknown } | undefined> }

const isBuilder = (req: PayloadRequest): boolean => req.user?.collection === 'builders'

/**
 * The transaction the operation runs in. Payload opens one for every create, update and delete
 * unless told not to; a change outside one could be written without its entry, so it is refused.
 */
async function transactionOf(req: PayloadRequest): Promise<Tx> {
  const id = req.transactionID === undefined ? undefined : await req.transactionID
  const session = id === undefined ? undefined : (req.payload.db as Sessions).sessions?.[id]
  if (!session) throw new Error('A change to the CMS outside a transaction cannot be recorded')
  return session.db as Tx
}

/** Fields Payload sets itself, which say nothing of what a builder changed. */
const OWN = new Set(['id', 'createdAt', 'updatedAt'])
/** A value longer than this is cut, as the connector's journal cuts its inputs. */
const MAX_VALUE = 2000

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
/** A lone half of a UTF-16 pair, which Postgres' jsonb refuses, becomes U+FFFD. */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g
const wellFormed = (text: string): string => text.replace(LONE_SURROGATE, '\uFFFD')
/**
 * A value as the entry keeps it: every text well formed for jsonb, and a value longer than
 * `MAX_VALUE` cut, on a whole character (a text by itself, anything else as its JSON).
 */
export const kept = (value: unknown): unknown => {
  if (typeof value === 'string') {
    return value.length > MAX_VALUE
      ? `${wellFormed(value.slice(0, MAX_VALUE))}…`
      : wellFormed(value)
  }
  const text = JSON.stringify(value ?? null, (_key, v) =>
    typeof v === 'string' ? wellFormed(v) : v,
  )
  return text.length > MAX_VALUE ? `${wellFormed(text.slice(0, MAX_VALUE))}…` : JSON.parse(text)
}

/**
 * The fields whose value differs, in the document's order. Only the fields the document shows:
 * Payload reads the document before the change with its hidden fields (a password's hash and
 * salt, the failed attempts), and returns the document after without them.
 */
export function changedFields(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
): string[] {
  return Object.keys(next).filter((name) => !OWN.has(name) && !same(previous[name], next[name]))
}

/** A related document, populated or not, by its id: a read's depth changes nothing. */
const idOf = (v: unknown): unknown =>
  v !== null && typeof v === 'object' && 'id' in v ? (v as { id: unknown }).id : v

/** The document with its relationship and upload fields as ids. */
function byIds(
  doc: Record<string, unknown>,
  relations: readonly string[],
): Record<string, unknown> {
  const out = { ...doc }
  for (const name of relations) {
    const v = out[name]
    out[name] = Array.isArray(v) ? v.map(idOf) : idOf(v)
  }
  return out
}

type Fields = SanitizedCollectionConfig['fields']
const relationsOf = (fields: Fields): string[] =>
  fields.flatMap((f) =>
    (f.type === 'relationship' || f.type === 'upload') && 'name' in f ? [f.name] : [],
  )
const localizedIn = (fields: Fields): boolean =>
  fields.some((f) => 'localized' in f && f.localized === true)

const pick = (doc: Record<string, unknown>, fields: readonly string[]) =>
  Object.fromEntries(fields.map((field) => [field, kept(doc[field])]))

type Doc = Record<string, unknown> & { id: string | number }

/**
 * The entry of one change. For an account of the CMS (`builders`) the fields are named, their
 * values never kept: an address, a password's hash and a session are not the register's.
 */
export function cmsChangeOf(args: {
  operation: CmsChange['operation']
  collection: Pick<SanitizedCollectionConfig, 'slug' | 'fields'>
  doc: Doc
  previous: Record<string, unknown> | null
  /** Whether the update set a new password, which no document shows. */
  passwordSet?: boolean
  req: PayloadRequest
  withValues: boolean
}): CmsChange | null {
  const { operation, collection, req, withValues } = args
  const relations = relationsOf(collection.fields)
  const doc = byIds(args.doc, relations) as Doc
  const previous = args.previous ? byIds(args.previous, relations) : null
  const password = args.passwordSet === true
  const fields =
    operation === 'updated'
      ? [...changedFields(previous ?? {}, doc), ...(password ? ['password'] : [])]
      : Object.keys(doc).filter((name) => !OWN.has(name))
  if (operation === 'updated' && fields.length === 0) return null
  // A document's own name: a text's key, an entry's slug, an app link's platform.
  const own = [doc.key, doc.slug, doc.platform].find((v) => typeof v === 'string')
  const key = typeof own === 'string' ? own : null
  return {
    operation,
    collection: collection.slug,
    documentId: doc.id,
    key,
    locale:
      localizedIn(collection.fields) && typeof req.locale === 'string' && req.locale !== 'all'
        ? req.locale
        : null,
    builderId: req.user?.id ?? '',
    via: isMcpCall(req) ? 'connector' : 'admin',
    fields,
    before: withValues && operation !== 'created' && previous ? pick(previous, fields) : null,
    after: withValues && operation !== 'deleted' ? pick(doc, fields) : null,
  }
}

/**
 * Set when an update asks for a new password: Payload removes it from the data before
 * `afterChange`, and the document never shows the hash.
 */
const PASSWORD_SET = 'cmsRegisterPasswordSet'

export const lockBeforeChange: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (!isBuilder(req)) return
  if (operation !== 'create' && operation !== 'update' && operation !== 'delete') return
  const asked = (args as { data?: { password?: unknown } }).data?.password
  // Set or cleared at each operation: a bulk update gives each account the same data.
  req.context[PASSWORD_SET] = operation === 'update' && typeof asked === 'string' && asked !== ''
  await lockForCmsChange(await transactionOf(req))
}

/**
 * The document as stored, in the language written: Payload reads the document before the change
 * with no fallback, and may return the one after with the default language filling a field
 * left empty, which would show a change nobody made. A localized document is read again, in the
 * operation's transaction, without fallback.
 */
async function written(
  collection: SanitizedCollectionConfig,
  doc: Doc,
  req: PayloadRequest,
): Promise<Record<string, unknown>> {
  if (!localizedIn(collection.fields) || typeof req.locale !== 'string' || req.locale === 'all') {
    return doc
  }
  // Read as the builder who wrote it, in the operation's request: their access, their context.
  return (await req.payload.findByID({
    collection: collection.slug as never,
    id: doc.id,
    locale: req.locale as never,
    fallbackLocale: false as never,
    depth: 0,
    user: req.user,
    overrideAccess: false,
    context: req.context,
    req,
  })) as unknown as Record<string, unknown>
}

const afterChange =
  (withValues: boolean): CollectionAfterChangeHook =>
  async ({ collection, doc, previousDoc, operation, req }) => {
    if (!isBuilder(req)) return doc
    const password = req.context[PASSWORD_SET] === true
    const change = cmsChangeOf({
      operation: operation === 'create' ? 'created' : 'updated',
      collection,
      passwordSet: password,
      doc: (await written(collection, doc as Doc, req)) as Doc,
      previous: operation === 'create' ? null : (previousDoc as Record<string, unknown>),
      req,
      withValues,
    })
    if (change) await recordCmsChange(await transactionOf(req), change)
    return doc
  }

const afterDelete =
  (withValues: boolean): CollectionAfterDeleteHook =>
  async ({ collection, doc, req }) => {
    if (!isBuilder(req)) return doc
    const change = cmsChangeOf({
      operation: 'deleted',
      collection,
      doc: doc as Doc,
      previous: doc as Record<string, unknown>,
      req,
      withValues,
    })
    if (change) await recordCmsChange(await transactionOf(req), change)
    return doc
  }

/**
 * The hooks a recorded collection carries. `withValues: false` for the accounts: their fields
 * are named, never copied.
 */
export const registerHooks = ({ withValues }: { withValues: boolean }) => ({
  beforeOperation: [lockBeforeChange],
  afterChange: [afterChange(withValues)],
  afterDelete: [afterDelete(withValues)],
})
