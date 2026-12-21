import { and, eq, gt, gte, inArray, isNull, notInArray } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { fundDocument, POSTER_CATEGORY } from '../documents/fund-documents'
import {
  atomically,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
  wrongStatus,
} from '../outcome'
import { parisDay } from '../payments/calendar'
import { getFund, listNavs, shownClass } from '../reads/funds'
import { dealingRule } from '../subscriptions/dealing'
import { TERMINAL } from '../subscriptions/machine'
import { record, type Tx, type Writer } from '../write'
import { HOLDING_ROUTES, MINIMUM_BASES, RETROCESSION_KINDS, SUBSCRIBER_KINDS } from './eligibility'
import { publishGate } from './publish-gate'

/**
 * BO-61 « Fiche fonds » and BO-62 « Valeurs liquidatives » (lot 3, #143): the middle office and
 * the administrator change what drives the journeys, add a share class as a draft, and add a
 * net asset value. Each change is dated and logged with what it was and what it became, staff
 * only (BO-61: « Un changement est daté, tracé dans le journal d'audit »). A change applies to the
 * orders opened after it: an order is held to its class as it stood then (`classAt`).
 *
 * A published fund's facts change too during a demonstration, as any simulated fund's (the owner,
 * 30 November 2026); BO-94's reset gives back the published values (AGENTS.md rule 9).
 */

type Fields = Record<string, string>
type ShareClass = typeof t.shareClass.$inferSelect
type Fund = typeof t.fund.$inferSelect

const CHANNELS = ['advised', 'direct'] as const
const PAYMENT_METHODS = ['transfer', 'direct_debit'] as const
const LIQUIDITY = ['evergreen', 'closed_ended'] as const
const ROUNDING = ['down', 'nearest', 'up'] as const
const FREQUENCIES = t.fundFrequency.enumValues
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/
const CODE = /^[A-Z0-9]{1,8}$/
const CURRENCY = /^[A-Z]{3}$/
const VIMEO = /^https:\/\/vimeo\.com\/[0-9]+$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
/** An exact decimal of at most 12 digits before the point and 6 after, as `nav.value` holds. */
const DECIMAL = /^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$/

const has = (input: Record<string, unknown>, key: string) => Object.hasOwn(input, key)
const isInt = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const basisPoints = (v: unknown) => v === null || isInt(v, 0, 10_000)
/** A non-empty list of known values, each once. */
const setOf = (v: unknown, known: readonly string[]) =>
  Array.isArray(v) &&
  v.length > 0 &&
  new Set(v).size === v.length &&
  v.every((x) => typeof x === 'string' && known.includes(x))

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The fields of a share class BO-61 sets, each with its check. */
const CLASS_FIELDS: Record<string, (v: unknown) => boolean> = {
  isin: (v) => v === null || (typeof v === 'string' && ISIN.test(v)),
  minimumAmount: (v) => v === null || isInt(v, 1),
  entryFeeCapBp: basisPoints,
  entryFeeDirectBp: basisPoints,
  // « Qui peut souscrire » (#615, #616, D3 v163): « Souscripteurs », « Clients professionnels
  // uniquement », the minimum's basis and units, « Rétrocession », « Modes de détention » (none is none),
  // and the « Source » they are read from.
  subscriberKinds: (v) => setOf(v, SUBSCRIBER_KINDS),
  professionalOnly: (v) => typeof v === 'boolean',
  minimumBasis: (v) => v === null || (typeof v === 'string' && MINIMUM_BASES.includes(v as never)),
  /** An `integer` column: above 2 147 483 647, an answer, not a database error. */
  minimumUnits: (v) => v === null || isInt(v, 1, 2_147_483_647),
  retrocessionKind: (v) =>
    v === null || (typeof v === 'string' && RETROCESSION_KINDS.includes(v as never)),
  holdingRoutes: (v) => (Array.isArray(v) && v.length === 0) || setOf(v, HOLDING_ROUTES),
  eligibilitySource: (v) =>
    v === null || (typeof v === 'string' && v.trim() !== '' && v.length <= 200),
  // « Source : document »: one of the fund's documents, checked against the class's fund below.
  eligibilityDocumentId: (v) => v === null || (typeof v === 'string' && UUID.test(v)),
  unitDecimals: (v) => isInt(v, 0, 6),
  redemptionRounding: (v) => v === null || (typeof v === 'string' && ROUNDING.includes(v as never)),
  channels: (v) => setOf(v, CHANNELS),
  paymentMethods: (v) => setOf(v, PAYMENT_METHODS),
  deliveryDays: (v) => v === null || isInt(v, 1, 365),
  // « Maximum de souscription », « Sans minimum pour » and « Sans frais de commercialisation »
  // (#790, D3 v186 `BO-61-eligibilite-etats-suite`): an empty maximum is none.
  maximumAmount: (v) => v === null || isInt(v, 1),
  conditionsWaivedFor: (v) => (Array.isArray(v) && v.length === 0) || setOf(v, ['aif']),
  noDistributionFee: (v) => typeof v === 'boolean',
}

/** The fields of a fund BO-61 sets: its liquidity profile, regime and terms, and its video. */
const FUND_FIELDS: Record<string, (v: unknown) => boolean> = {
  fundType: (v) => typeof v === 'string' && (LIQUIDITY as readonly string[]).includes(v),
  isEltif: (v) => typeof v === 'boolean',
  lockUpYears: (v) => v === null || isInt(v, 1, 99),
  withdrawalPeriodDays: (v) => v === null || isInt(v, 1, 365),
  taxOption: (v) => v === null || (typeof v === 'string' && v.trim() !== '' && v.length <= 200),
  dealingCalendar: (v) => v === null || calendarValid(v),
  videoUrl: (v) => v === null || (typeof v === 'string' && VIMEO.test(v)),
  videoTitle: (v) => v === null || (typeof v === 'string' && v.trim() !== '' && v.length <= 120),
  // BO-61 « Conditions de rachat » (#572): how often a window opens, its cap, and the first day.
  redemptionFrequency: (v) =>
    v === null || (typeof v === 'string' && (FREQUENCIES as readonly string[]).includes(v)),
  redemptionCapBp: (v) => v === null || isInt(v, 1, 10_000),
  redemptionsFrom: (v) => v === null || (typeof v === 'string' && DATE.test(v) && validDay(v)),
  // Its other terms (#585, D3 v145 BO-61-rachats-video), each null when the rules publish none.
  redemptionCutOff: (v) => v === null || cutOffValid(v),
  redemptionNotice: (v) => v === null || v === 'previous_period',
  redemptionExecution: (v) => v === null || v === 'next_nav',
  redemptionPaymentMonths: (v) => v === null || isInt(v, 1, 12),
  // « Image d'affiche »: an image filed as the fund's document (`fund-documents.ts`).
  videoPosterDocumentId: (v) => v === null || typeof v === 'string',
}

/** The redemption terms that only a fund with a frequency of windows holds (`fund_redemption_terms`). */
const WINDOW_TERMS = [
  'redemptionCapBp',
  'redemptionCutOff',
  'redemptionNotice',
  'redemptionExecution',
  'redemptionPaymentMonths',
] as const

/** « Dernier jour ouvré du mois, 17 h, heure de Paris »: the day, `HH:MM` and a known zone. */
function cutOffValid(v: unknown): boolean {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const c = v as Record<string, unknown>
  if (Object.keys(c).some((k) => !['day', 'time', 'timeZone'].includes(k))) return false
  if (c.day !== 'last_business_day') return false
  if (typeof c.time !== 'string' || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(c.time)) return false
  if (typeof c.timeZone !== 'string') return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: c.timeZone })
    return true
  } catch {
    return false
  }
}

/**
 * « Calendrier de centralisation »: the subscription period's first and last day, the valuation
 * frequency, and the weekly rule an order is centralised by, each optional; nothing else.
 */
function calendarValid(v: unknown): boolean {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const c = v as Record<string, unknown>
  const known = ['subscriptionStart', 'subscriptionEnd', 'valuationFrequency', 'rule']
  if (Object.keys(c).some((k) => !known.includes(k))) return false
  const day = (d: unknown) =>
    d === undefined || d === null || (typeof d === 'string' && DATE.test(d) && validDay(d))
  if (!day(c.subscriptionStart) || !day(c.subscriptionEnd)) return false
  if (
    typeof c.subscriptionStart === 'string' &&
    typeof c.subscriptionEnd === 'string' &&
    c.subscriptionEnd < c.subscriptionStart
  )
    return false
  const freq = c.valuationFrequency
  if (freq != null && !(typeof freq === 'string' && freq.trim() !== '' && freq.length <= 40))
    return false
  if (c.rule != null && !dealingRule({ dealingCalendar: { rule: c.rule } })) return false
  return true
}

/**
 * The domain API's wrapper reads a body's `source` as where the change came from (foundations
 * 4.3): it is no field of these writes.
 */
export function withoutSource(body: Record<string, unknown>): Record<string, unknown> {
  const { source: _, ...rest } = body
  return rest
}

/** Checks a body against a table of fields: every key known, every value valid, one at least. */
function checked(
  input: Record<string, unknown>,
  table: Record<string, (v: unknown) => boolean>,
): { values: Record<string, unknown> } | { fields: Fields } {
  const fields: Fields = {}
  const values: Record<string, unknown> = {}
  for (const [key, v] of Object.entries(input)) {
    // Own keys only: `toString` or `hasOwnProperty` is no field (a JSON body keeps them).
    const check = Object.hasOwn(table, key) ? table[key] : undefined
    if (!check) fields[key] = 'unknown'
    else if (!check(v)) fields[key] = 'invalid'
    else values[key] = v
  }
  if (Object.keys(input).length === 0) fields.body = 'empty'
  return Object.keys(fields).length > 0 ? { fields } : { values }
}

/** The keys whose value changes, with what they were and what they become. */
function changes<T extends Record<string, unknown>>(row: T, values: Record<string, unknown>) {
  const before: Record<string, unknown> = {}
  const after: Record<string, unknown> = {}
  for (const [key, v] of Object.entries(values)) {
    if (JSON.stringify(row[key]) === JSON.stringify(v)) continue
    before[key] = row[key]
    after[key] = v
  }
  return { before, after, changed: Object.keys(after).length > 0 }
}

async function manages(
  db: Database,
  w: Writer,
  right: 'fund.manage' | 'nav.manage' = 'fund.manage',
) {
  return (await authorize(db, w.rights, right, { kind: 'house' })).allowed
}

/** BO-61 « Enregistrer les changements » on a share class: what drives its journeys. */
async function updateShareClassRow(
  db: Database,
  w: Writer,
  id: string,
  input: Record<string, unknown>,
): Promise<Outcome<ShareClass>> {
  if (!(await manages(db, w))) return notFound()
  const body = checked(input, CLASS_FIELDS)
  if ('fields' in body) return invalid(body.fields)
  return atomically(db, async (tx) => {
    const [row] = await tx.select().from(t.shareClass).where(eq(t.shareClass.id, id)).for('update')
    if (!row) return notFound()
    const refused = await classConflicts(tx, row.fundId, row, body.values)
    if (refused) return refused
    // A published class keeps an ISIN: « Publier » required one.
    if (row.status === 'published' && has(body.values, 'isin') && body.values.isin === null)
      return invalid({ isin: 'required' })
    // Units are stored at the class's scale: its divisibility no longer changes once units are
    // held, nor while an order in progress would have its units issued at another scale than
    // the one it was opened with (BO-61, new subscriptions only).
    if (has(body.values, 'unitDecimals') && body.values.unitDecimals !== row.unitDecimals) {
      const [held] = await tx
        .select({ id: t.position.id })
        .from(t.position)
        .where(eq(t.position.shareClassId, id))
        .limit(1)
      const [moved] = await tx
        .select({ id: t.operation.id })
        .from(t.operation)
        .where(eq(t.operation.shareClassId, id))
        .limit(1)
      if (held || moved) return wrongStatus('units_held')
      const [open] = await tx
        .select({ id: t.subscription.id })
        .from(t.subscription)
        .where(
          and(
            eq(t.subscription.shareClassId, id),
            notInArray(t.subscription.status, [...TERMINAL]),
          ),
        )
        .limit(1)
      if (open) return wrongStatus('orders_in_progress')
    }
    const { before, after, changed } = changes(row, body.values)
    if (!changed) return ok(row)
    const [saved] = await tx
      .update(t.shareClass)
      .set({ ...after, updatedAt: w.now })
      .where(eq(t.shareClass.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'share_class',
      subjectId: id,
      action: 'share_class.updated',
      before,
      after,
      staffOnly: true,
    })
    return ok(saved as ShareClass)
  })
}

/**
 * An ISIN another class holds, a fee above its cap, or methods without the transfer (above the
 * debit threshold it is the only one, foundations 9) are refused before the database does.
 */
async function classConflicts(
  tx: Tx,
  fundId: string,
  row: Pick<
    ShareClass,
    'id' | 'entryFeeCapBp' | 'entryFeeDirectBp' | 'minimumAmount' | 'maximumAmount'
  > | null,
  values: Record<string, unknown>,
): Promise<Refusal | null> {
  // « Le maximum doit être au moins égal au minimum » (D3 v186), in the same unit and basis.
  const minimum = has(values, 'minimumAmount') ? values.minimumAmount : row?.minimumAmount
  const maximum = has(values, 'maximumAmount') ? values.maximumAmount : row?.maximumAmount
  if (typeof minimum === 'number' && typeof maximum === 'number' && maximum < minimum) {
    return invalid({ maximumAmount: 'below_minimum' })
  }
  // « Source : document »: the fund's rules or one of its KIDs, never another fund's paper.
  if (typeof values.eligibilityDocumentId === 'string') {
    const id = values.eligibilityDocumentId
    const doc =
      (await fundDocument(tx, fundId, id, 'regulation')) ??
      (await fundDocument(tx, fundId, id, 'kid'))
    if (!doc) return invalid({ eligibilityDocumentId: 'not_the_funds' })
  }
  const cap = has(values, 'entryFeeCapBp') ? values.entryFeeCapBp : row?.entryFeeCapBp
  const direct = has(values, 'entryFeeDirectBp') ? values.entryFeeDirectBp : row?.entryFeeDirectBp
  if (typeof cap === 'number' && typeof direct === 'number' && direct > cap) {
    return invalid({ entryFeeDirectBp: 'above_cap' })
  }
  if (Array.isArray(values.paymentMethods) && !values.paymentMethods.includes('transfer')) {
    return invalid({ paymentMethods: 'transfer_required' })
  }
  if (typeof values.isin === 'string') {
    const [other] = await tx
      .select({ id: t.shareClass.id })
      .from(t.shareClass)
      .where(eq(t.shareClass.isin, values.isin))
    if (other && other.id !== row?.id) return wrongStatus('isin_taken')
  }
  return null
}

/** BO-61 « Enregistrer les changements » on the fund: liquidity profile, regime, terms, video. */
async function updateFundRow(
  db: Database,
  w: Writer,
  id: string,
  input: Record<string, unknown>,
): Promise<Outcome<Fund>> {
  if (!(await manages(db, w))) return notFound()
  const body = checked(input, FUND_FIELDS)
  if ('fields' in body) return invalid(body.fields)
  return atomically(db, async (tx) => {
    const [row] = await tx.select().from(t.fund).where(eq(t.fund.id, id)).for('update')
    if (!row) return notFound()
    // « Retirer la vidéo » takes its title with it, and another video does not keep the title
    // of the one it replaces; a title alone is no video.
    const values = { ...body.values }
    // « Retirer la vidéo » takes its poster too (#585).
    if (values.videoUrl === null) {
      values.videoTitle = null
      values.videoPosterDocumentId = null
    } else if (
      has(values, 'videoUrl') &&
      values.videoUrl !== row.videoUrl &&
      !has(values, 'videoTitle')
    )
      values.videoTitle = null
    const url = has(values, 'videoUrl') ? values.videoUrl : row.videoUrl
    if (values.videoTitle && !url) return invalid({ videoTitle: 'no_video' })
    // The poster: an image of this fund filed as `video_poster`, and only with a video.
    if (values.videoPosterDocumentId) {
      if (!url) return invalid({ videoPosterDocumentId: 'no_video' })
      const poster = await fundDocument(tx, id, values.videoPosterDocumentId, POSTER_CATEGORY)
      if (!poster) return invalid({ videoPosterDocumentId: 'not_the_funds' })
    }
    // The terms of a window: none without a frequency (`fund_redemption_cap`, `_terms`).
    const frequency = has(values, 'redemptionFrequency')
      ? values.redemptionFrequency
      : row.redemptionFrequency
    if (frequency == null) {
      const fields: Fields = {}
      for (const key of WINDOW_TERMS) {
        const value = has(values, key) ? values[key] : row[key]
        if (value != null) fields[key] = 'no_frequency'
      }
      if (Object.keys(fields).length > 0) return invalid(fields)
    }
    const { before, after, changed } = changes(row, values)
    if (!changed) return ok(row)
    const [saved] = await tx
      .update(t.fund)
      .set({ ...after, updatedAt: w.now })
      .where(eq(t.fund.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'fund',
      subjectId: id,
      action: 'fund.updated',
      before,
      after,
      staffOnly: true,
    })
    return ok(saved as Fund)
  })
}

/**
 * BO-61 « Ajouter une part » then « Créer la part en brouillon »: a draft, seen in no portal
 * until « Publier ». Its code, currency and initial value are fixed once created.
 */
async function addShareClassRow(
  db: Database,
  w: Writer,
  fundId: string,
  input: Record<string, unknown>,
): Promise<Outcome<ShareClass>> {
  if (!(await manages(db, w))) return notFound()
  const { code, currency = 'EUR', nominal, kidDocumentId, ...rest } = input
  const fields: Fields = {}
  if (kidDocumentId !== undefined && kidDocumentId !== null && typeof kidDocumentId !== 'string') {
    fields.kidDocumentId = 'invalid'
  }
  if (typeof code !== 'string' || !CODE.test(code)) fields.code = 'invalid'
  if (typeof currency !== 'string' || !CURRENCY.test(currency)) fields.currency = 'invalid'
  if (nominal !== undefined && nominal !== null && !isInt(nominal, 1)) fields.nominal = 'invalid'
  const body = checked({ ...rest }, CLASS_FIELDS)
  if ('fields' in body) {
    for (const [k, v] of Object.entries(body.fields)) if (k !== 'body') fields[k] = v
  }
  for (const key of ['subscriberKinds', 'unitDecimals', 'channels'] as const) {
    if (!has(rest, key)) fields[key] = 'required'
  }
  if (Object.keys(fields).length > 0) return invalid(fields)
  const values = 'values' in body ? body.values : {}
  return atomically(db, async (tx) => {
    const [fund] = await tx.select({ id: t.fund.id }).from(t.fund).where(eq(t.fund.id, fundId))
    if (!fund) return notFound()
    const [same] = await tx
      .select({ id: t.shareClass.id })
      .from(t.shareClass)
      .where(and(eq(t.shareClass.fundId, fundId), eq(t.shareClass.code, code as string)))
    if (same) return wrongStatus('code_taken')
    const refused = await classConflicts(tx, fundId, null, values)
    if (refused) return refused
    // Its KID (#584): a KID of this fund, filed for no class yet, the class's from now on. One
    // already published (the seed's fund-wide KID) stays the fund's: a draft never takes it.
    const kid = kidDocumentId == null ? null : await fundDocument(tx, fundId, kidDocumentId, 'kid')
    if (kidDocumentId != null && (!kid || kid.shareClassId !== null)) {
      return invalid({ kidDocumentId: 'not_the_funds' })
    }
    if (kid && (kid.visibility !== 'staff_only' || kid.publishedAt !== null)) {
      return invalid({ kidDocumentId: 'published' })
    }
    const [row] = await tx
      .insert(t.shareClass)
      .values({
        ...(values as Partial<typeof t.shareClass.$inferInsert>),
        fundId,
        code: code as string,
        currency: currency as string,
        nominal: (nominal as number | null | undefined) ?? null,
        status: 'draft',
        createdAt: w.now,
        updatedAt: w.now,
      })
      .returning()
    if (kid) {
      // A draft's document stays the staff's until the class is published (#583).
      await tx
        .update(t.document)
        .set({ shareClassId: (row as ShareClass).id, visibility: 'staff_only', publishedAt: null })
        .where(eq(t.document.id, kid.id))
    }
    await record(tx, w, {
      subjectType: 'share_class',
      subjectId: (row as ShareClass).id,
      action: 'share_class.created',
      after: { fundId, code, status: 'draft', kidDocumentId: kid?.id ?? null },
      staffOnly: true,
    })
    return ok(row as ShareClass)
  })
}

/**
 * « Publier »: a draft class becomes one the portals see. Its ISIN is then required, its KID
 * filed (409 `gate` `kid_missing`), and a second look given: not by who created the draft (409
 * `gate` `same_person`, read from the class's creation line; D3 v145 « Publier demande un second
 * regard du middle office », #584). Its documents become the catalogue's in the same write.
 */
async function publishShareClassRow(
  db: Database,
  w: Writer,
  id: string,
): Promise<Outcome<ShareClass>> {
  if (!(await manages(db, w))) return notFound()
  return atomically(db, async (tx) => {
    const [row] = await tx.select().from(t.shareClass).where(eq(t.shareClass.id, id)).for('update')
    if (!row) return notFound()
    if (row.status !== 'draft') return wrongStatus(row.status)
    // The gates the sheet reads before the click (`publish-gate.ts`), in the same order.
    const gate = await publishGate(tx, row, w.rights.userId)
    if (gate === 'isin_missing') return invalid({ isin: 'required' })
    if (gate) return gateClosed(gate)
    // Its documents, the staff's while a draft, now the catalogue's (or the holders', a report).
    await tx
      .update(t.document)
      .set({ visibility: 'catalogue', publishedAt: w.now })
      .where(
        and(
          eq(t.document.shareClassId, id),
          eq(t.document.visibility, 'staff_only'),
          // A NAV's source and the poster stay the staff's (#583).
          notInArray(t.document.category, [
            'annual_report',
            'periodic_report',
            'nav_statement',
            'video_poster',
          ]),
        ),
      )
    await tx
      .update(t.document)
      .set({ visibility: 'fund_holders', publishedAt: w.now })
      .where(
        and(
          eq(t.document.shareClassId, id),
          eq(t.document.visibility, 'staff_only'),
          inArray(t.document.category, ['annual_report', 'periodic_report']),
        ),
      )
    const [saved] = await tx
      .update(t.shareClass)
      .set({ status: 'published', updatedAt: w.now })
      .where(eq(t.shareClass.id, id))
      .returning()
    await record(tx, w, {
      subjectType: 'share_class',
      subjectId: id,
      action: 'share_class.published',
      before: { status: 'draft' },
      after: { status: 'published' },
      staffOnly: true,
    })
    return ok(saved as ShareClass)
  })
}

/** `sourceText`: the wrapper of the domain API keeps `source` for where a write came from. */
export type NavInput = {
  shareClassId?: unknown
  date?: unknown
  value?: unknown
  sourceText?: unknown
  sourceDocumentId?: unknown
}

/** The checks of a NAV's date, value and source (BO-62: all four fields required). */
function navFields(input: NavInput, now: Date): Fields {
  const fields: Fields = {}
  if (typeof input.date !== 'string' || !DATE.test(input.date) || !validDay(input.date)) {
    fields.date = 'invalid'
  } else if (input.date > parisDay(now)) fields.date = 'future'
  if (typeof input.value !== 'string' || !DECIMAL.test(input.value) || Number(input.value) <= 0) {
    fields.value = 'invalid'
  }
  if (input.sourceText != null && typeof input.sourceText !== 'string')
    fields.sourceText = 'invalid'
  const text = typeof input.sourceText === 'string' ? input.sourceText.trim() : ''
  if (text.length > 200) fields.sourceText = 'invalid'
  else if (!text && input.sourceDocumentId == null) fields.sourceText = 'required'
  if (input.sourceDocumentId != null && typeof input.sourceDocumentId !== 'string') {
    fields.sourceDocumentId = 'invalid'
  }
  return fields
}

const validDay = (day: string) => new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day

/** A joined document must be the fund's own, generic, and not deleted. */
async function sourceDocument(tx: Tx, fundId: string, id: unknown) {
  if (typeof id !== 'string') return null
  const [doc] = await tx
    .select({ id: t.document.id, title: t.document.title })
    .from(t.document)
    .where(
      and(
        eq(t.document.id, id),
        eq(t.document.fundId, fundId),
        eq(t.document.class, 'generic'),
        isNull(t.document.deletedAt),
      ),
    )
  return doc ?? null
}

const NAV_KEYS = ['shareClassId', 'date', 'value', 'sourceText', 'sourceDocumentId']

/** BO-62 « Enregistrer la valeur »: one value a day for a class. */
async function addNavRow(
  db: Database,
  w: Writer,
  input: NavInput,
): Promise<Outcome<typeof t.nav.$inferSelect>> {
  if (!(await manages(db, w, 'nav.manage'))) return notFound()
  const unknown = Object.keys(input).filter((k) => !NAV_KEYS.includes(k))
  if (unknown.length > 0) return invalid(Object.fromEntries(unknown.map((k) => [k, 'unknown'])))
  const fields = navFields(input, w.now)
  if (typeof input.shareClassId !== 'string') fields.shareClassId = 'required'
  if (Object.keys(fields).length > 0) return invalid(fields)
  return atomically(db, async (tx) => {
    const [cls] = await tx
      .select({ id: t.shareClass.id, fundId: t.shareClass.fundId })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, input.shareClassId as string))
    if (!cls) return invalid({ shareClassId: 'unknown' })
    const doc = await sourceDocument(tx, cls.fundId, input.sourceDocumentId)
    if (input.sourceDocumentId != null && !doc) return invalid({ sourceDocumentId: 'unknown' })
    const [same] = await tx
      .select({ id: t.nav.id })
      .from(t.nav)
      .where(and(eq(t.nav.shareClassId, cls.id), eq(t.nav.date, input.date as string)))
    if (same) return wrongStatus('nav_exists')
    const source =
      typeof input.sourceText === 'string' && input.sourceText.trim()
        ? input.sourceText.trim()
        : (doc?.title as string)
    const [row] = await tx
      .insert(t.nav)
      .values({
        shareClassId: cls.id,
        date: input.date as string,
        value: input.value as string,
        source,
        sourceDocumentId: doc?.id ?? null,
        enteredBy: w.rights.userId,
        createdAt: w.now,
      })
      .returning()
    await record(tx, w, {
      subjectType: 'share_class',
      subjectId: cls.id,
      action: 'nav.added',
      after: { navId: row?.id, date: input.date, value: input.value, source },
      staffOnly: true,
    })
    return ok(row as typeof t.nav.$inferSelect)
  })
}

/**
 * A NAV corrected (BO-62): its value and source only, and only while no centralisation used it
 * (« Une valeur utilisée par une centralisation ne peut plus être modifiée »), nor a redemption's
 * execution, nor a capital call's units (#596).
 */
async function updateNavRow(
  db: Database,
  w: Writer,
  id: string,
  input: NavInput,
): Promise<Outcome<typeof t.nav.$inferSelect>> {
  if (!(await manages(db, w, 'nav.manage'))) return notFound()
  const unknown = Object.keys(input).filter(
    (k) => !['value', 'sourceText', 'sourceDocumentId'].includes(k),
  )
  if (unknown.length > 0) return invalid(Object.fromEntries(unknown.map((k) => [k, 'unknown'])))
  return atomically(db, async (tx) => {
    const [row] = await tx.select().from(t.nav).where(eq(t.nav.id, id)).for('update')
    if (!row) return notFound()
    const [used] = await tx
      .select({ id: t.centralisation.id })
      .from(t.centralisation)
      .where(eq(t.centralisation.navId, id))
      .limit(1)
    if (used) return wrongStatus('nav_used')
    // D3 `BO-83-execution`: a NAV a redemption was executed at is kept as it was (#563).
    const [redeemed] = await tx
      .select({ id: t.redemptionRequest.id })
      .from(t.redemptionRequest)
      .where(eq(t.redemptionRequest.navId, id))
      .limit(1)
    if (redeemed) return wrongStatus('nav_used')
    // #596: a call paid at this NAV issued units at it. The operation keeps the NAV's value, not
    // its row: a paid call of the class on or after this NAV's day at the same value used it.
    const [called] = await tx
      .select({ id: t.operation.id })
      .from(t.operation)
      .where(
        and(
          eq(t.operation.shareClassId, row.shareClassId),
          eq(t.operation.type, 'capital_call'),
          gt(t.operation.unitsScaled, 0),
          gte(t.operation.valueDate, row.date),
          eq(t.operation.navValue, row.value),
        ),
      )
      .limit(1)
    if (called) return wrongStatus('nav_used')
    const merged = {
      date: row.date,
      value: has(input, 'value') ? input.value : row.value,
      sourceText: has(input, 'sourceText') ? input.sourceText : row.source,
      sourceDocumentId: has(input, 'sourceDocumentId')
        ? input.sourceDocumentId
        : row.sourceDocumentId,
    }
    const fields = navFields(merged, w.now)
    if (Object.keys(fields).length > 0) return invalid(fields)
    const [cls] = await tx
      .select({ fundId: t.shareClass.fundId })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, row.shareClassId))
    const doc = await sourceDocument(tx, cls?.fundId as string, merged.sourceDocumentId)
    if (merged.sourceDocumentId != null && !doc) return invalid({ sourceDocumentId: 'unknown' })
    const source =
      typeof merged.sourceText === 'string' && merged.sourceText.trim()
        ? merged.sourceText.trim()
        : (doc?.title as string)
    // The same value written otherwise (« 158.51 » for « 158.510000 ») is no correction.
    const value = Number(merged.value) === Number(row.value) ? row.value : (merged.value as string)
    const next = { value, source, sourceDocumentId: doc?.id ?? null }
    const { before, after, changed } = changes(row, next)
    if (!changed) return ok(row)
    const [saved] = await tx.update(t.nav).set(after).where(eq(t.nav.id, id)).returning()
    await record(tx, w, {
      subjectType: 'share_class',
      subjectId: row.shareClassId,
      action: 'nav.corrected',
      before: { navId: id, ...before },
      after: { navId: id, ...after },
      staffOnly: true,
    })
    return ok(saved as typeof t.nav.$inferSelect)
  })
}

/*
 * A write answers with the object after the change, as the session reads it (domain API ADR,
 * "Answers"): a class as the fund read shows it, the fund as `GET funds/{id}`, a NAV as BO-62's
 * history lists it.
 */
type Shown = ReturnType<typeof shownClass>
const asClass = (r: Outcome<ShareClass>): Outcome<Shown> => (r.ok ? ok(shownClass(r.value)) : r)

async function asNav(db: Database, w: Writer, r: Outcome<typeof t.nav.$inferSelect>) {
  if (!r.ok) return r
  const read = await listNavs(db, w.rights, r.value.shareClassId, { navId: r.value.id })
  if (!read.ok) return read
  const [nav] = read.value.items
  return nav ? ok(nav) : notFound()
}

export async function updateShareClass(
  db: Database,
  w: Writer,
  id: string,
  input: Record<string, unknown>,
) {
  return asClass(await updateShareClassRow(db, w, id, input))
}

export async function updateFund(
  db: Database,
  w: Writer,
  id: string,
  input: Record<string, unknown>,
) {
  const r = await updateFundRow(db, w, id, input)
  return r.ok ? getFund(db, w.rights, id) : r
}

export async function addShareClass(
  db: Database,
  w: Writer,
  fundId: string,
  input: Record<string, unknown>,
) {
  return asClass(await addShareClassRow(db, w, fundId, input))
}

export async function publishShareClass(db: Database, w: Writer, id: string) {
  return asClass(await publishShareClassRow(db, w, id))
}

export async function addNav(db: Database, w: Writer, input: NavInput) {
  return asNav(db, w, await addNavRow(db, w, input))
}

export async function updateNav(db: Database, w: Writer, id: string, input: NavInput) {
  return asNav(db, w, await updateNavRow(db, w, id, input))
}
