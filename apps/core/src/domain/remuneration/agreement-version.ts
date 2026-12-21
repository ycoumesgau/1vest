import { createHash, randomUUID } from 'node:crypto'
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, DOCUMENT_READ, dailyCap, UPLOAD_PREPARED } from '../demo/caps'
import { pageCountOf } from '../documents/pages'
import { parisDay } from '../documents/received'
import {
  checkUpload,
  MAX_UPLOAD_BYTES,
  type Storage,
  StorageUnavailable,
} from '../documents/storage'
import { readingsOf } from '../holdings/import'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { lockRegister } from '../register/lock'
import { ReadingUnavailable, type Scan } from '../subscriptions/paper-reading'
import { record, type Tx, type Writer } from '../write'
import { articleOf } from './compute'

/**
 * BO-51 « Enregistrer une nouvelle version » (D3 v176 `BO-51-nouvelle-version`,
 * `BO-51-version-enregistree`; #572 step 3c): the middle office drops the agreement the firm
 * signed; the automatic reading fills its two days and the rates of its annex; a person checks
 * them, each against its class's maximum, and saves the next version, which follows the version
 * it replaces from its first day. A rate never changes inside a version: a new one replaces it.
 */

/** The signed agreement, filed as the firm's own document, which the firm finds (PAR-51). */
export const AGREEMENT_CATEGORY = 'distribution_agreement'
const keyPrefix = (firmId: string) => `firms/${firmId}/agreements/`
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const iso = (n: number) => new Date(n).toISOString().slice(0, 10)
const dayBefore = (d: string) => iso(ms(d) - 86_400_000)
const isDay = (v: unknown): v is string =>
  typeof v === 'string' && DAY.test(v) && !Number.isNaN(ms(v)) && iso(ms(v)) === v
const TITLE_MAX = 200
export const VERSION_SAVED = 'distribution_terms.version_saved'

async function mayRecord(db: Database | Tx, rights: Rights) {
  // The middle office's, as BO-84 and the « Rémunération » tab (`retrocession.run`).
  const decision = await authorize(db, rights, 'retrocession.run', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

async function firmOf(db: Database | Tx, id: string) {
  if (!UUID.test(id)) return null
  const [firm] = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, id), eq(t.organisation.kind, 'adviser_firm')))
  return firm ?? null
}

type TermsRow = typeof t.distributionTerms.$inferSelect

/**
 * The version a new one follows: the firm's latest signed version, which must be in force on
 * `today` or to come (not past its last day). Null for a firm without any signed version and
 * without any rate: its first agreement (D3 v187 `BO-51-premiere-convention`). A firm with rates
 * and no recorded terms (D3 v179, 11) has nothing to follow and no first agreement to record.
 */
async function followedOf(
  db: Database | Tx,
  firmId: string,
  terms: readonly TermsRow[],
  today: string,
): Promise<Outcome<TermsRow | null>> {
  const latest = [...terms].sort((a, b) => b.version - a.version).find((r) => r.status !== 'draft')
  if (!latest) {
    const [rate] = await db
      .select({ id: t.distributionAgreement.id })
      .from(t.distributionAgreement)
      .where(eq(t.distributionAgreement.adviserFirmId, firmId))
      .limit(1)
    return rate ? wrongStatus('rates_only') : ok(null)
  }
  if (latest.status !== 'in_force') return wrongStatus(latest.status)
  if (latest.endsOn && latest.endsOn < today) return wrongStatus('ended')
  return ok(latest)
}

/** One class of the version followed, as the new version's annex lists it. */
export type VersionClass = {
  shareClassId: string
  fund: { id: string; name: string; shortName: string | null }
  classCode: string
  open: boolean
  /** The rate the version followed sets, in basis points of the amount; null on a closed fund. */
  entryFeeCapBp: number | null
  /** The most the class's fund rules allow on the entry fee; null when it publishes none. */
  entryFeeMaxBp: number | null
  /**
   * The version followed's retrocession, as the class's rule counts it: in basis points of the
   * management fee (4 500 for 45 %) or of the NAV; null for a class that pays none (« Aucune »).
   */
  retrocessionBp: number | null
  /**
   * Whether the version takes a retrocession on the class: one the version followed pays, or, in
   * a first agreement, a class whose fund rules set one (« Aucune » otherwise).
   */
  takesRetro: boolean
  /** The class's rule: what the retrocession is a share of, and its maximum; null with none. */
  rule: {
    feeBp: number
    /** What the fee is charged on: the NAV, or the subscriptions (« 2,50 % des souscriptions »). */
    base: (typeof t.shareClassRetroRule.$inferSelect)['base']
    unit: 'pct_of_fee' | 'pct_of_nav'
    maxBp: number
    pureRegistered: boolean
    source: string
    /** The clause of the maximum the source names (« article 22.4 »), if it names one. */
    article: string | null
  } | null
}

type RuleColumns = {
  feeBp: number | null
  base: (typeof t.shareClassRetroRule.$inferSelect)['base'] | null
  unit: 'pct_of_fee' | 'pct_of_nav' | null
  maxBp: number | null
  pureRegisteredBp: number | null
  source: string | null
}

/** A class's retrocession rule as BO-51 checks a rate against it; null when it sets none. */
function ruleOf(c: RuleColumns): VersionClass['rule'] {
  if (c.feeBp === null || c.base === null || c.unit === null || c.maxBp === null || !c.source)
    return null
  return {
    feeBp: c.feeBp,
    base: c.base,
    unit: c.unit,
    maxBp: c.pureRegisteredBp ?? c.maxBp,
    pureRegistered: c.pureRegisteredBp !== null,
    source: c.source,
    article: articleOf(c.source),
  }
}

const RULE_COLUMNS = {
  feeBp: t.shareClassRetroRule.feeBp,
  base: t.shareClassRetroRule.base,
  unit: t.shareClassRetroRule.unit,
  maxBp: t.shareClassRetroRule.maxBp,
  pureRegisteredBp: t.shareClassRetroRule.pureRegisteredBp,
  source: t.shareClassRetroRule.source,
}

/**
 * The classes a first agreement may open (D3 v187 `BO-51-premiere-convention`): those of the
 * funds of the partners' catalogue open to subscription, but a class the fund's rules keep for
 * professional investors. A closed fund enters no first agreement: the firm holds nothing there.
 * None has a rate before the signed agreement is read or typed: no default, and nothing taken
 * from another firm.
 */
async function offeredClasses(db: Database | Tx): Promise<VersionClass[]> {
  const rows = await db
    .select({
      shareClassId: t.shareClass.id,
      fundId: t.fund.id,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      rank: t.fund.catalogueRank,
      classCode: t.shareClass.code,
      classCapBp: t.shareClass.entryFeeCapBp,
      retrocessionKind: t.shareClass.retrocessionKind,
      ...RULE_COLUMNS,
    })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .leftJoin(t.shareClassRetroRule, eq(t.shareClassRetroRule.shareClassId, t.shareClass.id))
    .where(
      and(
        eq(t.fund.openForSubscription, true),
        isNotNull(t.fund.catalogueRank),
        eq(t.shareClass.professionalOnly, false),
      ),
    )
  return rows
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.classCode.localeCompare(b.classCode, 'fr'))
    .map((c) => {
      const rule = c.retrocessionKind === 'none' ? null : ruleOf(c)
      return {
        shareClassId: c.shareClassId,
        fund: { id: c.fundId, name: c.fundName, shortName: c.fundShortName },
        classCode: c.classCode,
        open: true,
        entryFeeCapBp: null,
        entryFeeMaxBp: c.classCapBp,
        retrocessionBp: null,
        takesRetro: rule !== null,
        rule,
      }
    })
}

/** The day whose rows the version followed runs: today, else its first or its last day. */
function dayOf(followed: TermsRow, today: string) {
  if (followed.startsOn > today) return followed.startsOn
  if (followed.endsOn && followed.endsOn < today) return followed.endsOn
  return today
}

/**
 * The classes of the version followed, on the day it runs (`dayOf`), in the annex's order.
 * `stored`, when given, receives each class's retrocession as stored (basis points of the NAV):
 * a rate sent back as the draft showed it keeps it (86 bp reads « 48 % », and 48 % is 86 bp; but
 * 78 bp reads « 43 % », and 43 % would be 77 bp).
 */
async function classesOf(
  db: Database | Tx,
  firmId: string,
  followed: TermsRow,
  today: string,
  stored?: Map<string, number>,
): Promise<VersionClass[]> {
  const day = dayOf(followed, today)
  const rows = await db
    .select({
      shareClassId: t.shareClass.id,
      fundId: t.fund.id,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      classCode: t.shareClass.code,
      open: t.fund.openForSubscription,
      retrocessionBp: t.distributionAgreement.retrocessionBp,
      agreementCapBp: t.distributionAgreement.entryFeeCapBp,
      classCapBp: t.shareClass.entryFeeCapBp,
      startsOn: t.distributionAgreement.startsOn,
      endsOn: t.distributionAgreement.endsOn,
      ...RULE_COLUMNS,
    })
    .from(t.distributionAgreement)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.distributionAgreement.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .leftJoin(
      t.shareClassRetroRule,
      eq(t.shareClassRetroRule.shareClassId, t.distributionAgreement.shareClassId),
    )
    .where(eq(t.distributionAgreement.adviserFirmId, firmId))
  const during = rows.filter((c) => c.startsOn <= day && (!c.endsOn || c.endsOn >= day))
  const asClass = (c: (typeof during)[number]): VersionClass => {
    const rule = ruleOf(c)
    if (c.retrocessionBp !== null) stored?.set(c.shareClassId, c.retrocessionBp)
    return {
      shareClassId: c.shareClassId,
      fund: { id: c.fundId, name: c.fundName, shortName: c.fundShortName },
      classCode: c.classCode,
      open: c.open,
      entryFeeCapBp: c.open ? (c.agreementCapBp ?? c.classCapBp) : null,
      entryFeeMaxBp: c.open ? c.classCapBp : null,
      retrocessionBp:
        c.retrocessionBp === null ? null : asRuleBp(c.retrocessionBp, rule ?? undefined),
      takesRetro: c.retrocessionBp !== null,
      rule,
    }
  }
  const byName = (a: (typeof during)[number], b: (typeof during)[number]) =>
    a.fundName.localeCompare(b.fundName, 'fr') || a.classCode.localeCompare(b.classCode, 'fr')
  // As the signed agreement lists them (D2 v174 `PAR-51-convention-3`, BO-51's table): an open
  // fund's classes, those with a retrocession first; then a closed fund's whose retrocession runs.
  return [
    ...during
      .filter((c) => c.open)
      .sort(
        (a, b) =>
          Number(a.retrocessionBp === null) - Number(b.retrocessionBp === null) || byName(a, b),
      ),
    ...during.filter((c) => !c.open && c.retrocessionBp !== null).sort(byName),
  ].map(asClass)
}

/**
 * A stored rate (basis points of the NAV) as its rule counts it: of the NAV, or of the fee as a
 * whole percent, the rounding that explains it (86 bp of a 1,80 % fee reads « 48 % »).
 */
export function asRuleBp(navBp: number, rule?: { feeBp: number; unit: string }) {
  if (rule?.unit !== 'pct_of_fee') return navBp
  return Math.round((navBp * 100) / rule.feeBp) * 100
}

/**
 * A rate as its rule counts it, stored as whole basis points of the NAV, the unit of a
 * retrocession (the column the run and the partner read): a share of the fee is converted to the
 * nearest basis point, 48 % of 1,80 % to 86 bp (0,864 %). The share is only its explanation
 * (the owner, 7 December 2026).
 */
export function navBpOf(
  ruleBp: number,
  rule: { feeBp: number; unit: string; maxBp: number },
): number {
  if (rule.unit !== 'pct_of_fee') return ruleBp
  // Never above the cap the run and migration 0026's trigger check (`ruleCapBp`, rounded down):
  // 50 % of a 1,85 % fee is 92 bp, not 93, so a rate at the maximum is saved at it.
  const cap = Math.floor((rule.maxBp * rule.feeBp) / 10_000)
  return Math.min(Math.round((ruleBp * rule.feeBp) / 10_000), cap)
}

/**
 * `POST /v1/backoffice/firms/{id}/agreements/uploads` `{ mimeType, sizeBytes }`: a signed URL for
 * the signed agreement, under the firm's key; each counts in the day's uploads (#160). A PDF only:
 * the agreement as the firm signed it.
 */
export async function prepareAgreementUpload(
  db: Database,
  w: Writer,
  storage: Storage,
  firmId: string,
  input: { mimeType: string; sizeBytes: number },
): Promise<Outcome<{ key: string; url: string; token: string }>> {
  const refused = await mayRecord(db, w.rights)
  if (refused) return refused
  const firm = await firmOf(db, firmId)
  if (!firm) return notFound()
  if (input.mimeType !== 'application/pdf') return invalid({ mimeType: 'not_accepted' })
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > MAX_UPLOAD_BYTES
  ) {
    return invalid({ sizeBytes: 'too_large' })
  }
  const prepared = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'uploads', w.now)) {
      return dailyCap('uploads')
    }
    const id = randomUUID()
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firm.id,
      action: UPLOAD_PREPARED,
      after: { mimeType: input.mimeType, sizeBytes: input.sizeBytes, purpose: 'agreement' },
      staffOnly: true,
    })
    return ok(`${keyPrefix(firm.id)}${id}`)
  })
  if (!prepared.ok) return prepared
  return ok({ key: prepared.value, ...(await storage.signedUploadUrl(prepared.value)) })
}

/** What the engine reads on a signed agreement. */
export type AgreementRead = {
  /** The day it was signed, and the page of the signatures, from 1. */
  signedOn: string | null
  signedPage: number | null
  /** The day it takes effect, and the article that says so (« 1 »). */
  startsOn: string | null
  startsArticle: string | null
  /** The page of the annex of rates, from 1. */
  annexPage: number | null
  pageCount: number | null
  /**
   * The terms a first agreement records (D3 v187 `BO-51-premiere-convention`): its model of
   * remuneration, the frequency of its statements, the least amount paid (cents, before tax) and
   * who draws up the invoice, each with the article that says it (« 5 »).
   */
  terms: {
    model: 'retrocession' | 'no_retrocession' | null
    modelArticle: string | null
    frequency: 'quarterly' | null
    frequencyArticle: string | null
    minimumAmount: number | null
    minimumArticle: string | null
    invoicingMode: 'self_billing' | 'firm_invoice' | null
    invoicingArticle: string | null
  }
  /** Each line of the annex, as written. */
  rates: {
    fund: string | null
    classCode: string | null
    /** The entry fee's ceiling, in basis points of the amount (400 for 4 %). */
    entryFeeBp: number | null
    /** The retrocession, in basis points of the management fee (4 800 for 48 %). */
    retrocessionShareBp: number | null
  }[]
}
export type AgreementEngine = { agreement(scan: Scan): Promise<AgreementRead> }

/** The next version before anything is read: its number, the one it follows, its classes. */
export type AgreementDraft = {
  /**
   * The version it would save, and the one it follows (« La version 2 reste en vigueur »); null
   * for a first agreement, whose classes are those it may open (`offeredClasses`).
   */
  version: number
  follows: { version: number; startsOn: string; endsOn: string | null } | null
  /** The automatic readings an account may make a day (« les 30 lectures », D3 v187, state 3). */
  readingCap: number
  classes: VersionClass[]
}

/** The terms of a first agreement, read: each value null when it was not read with certainty. */
export type ProposedTerms = AgreementRead['terms']

/** What the drawer proposes: each value null when the reading did not give it with certainty. */
export type AgreementProposal = AgreementDraft & {
  signedOn: string | null
  signedPage: number | null
  startsOn: string | null
  startsArticle: string | null
  annexPage: number | null
  pageCount: number | null
  /**
   * Each class of the version followed, with what was read for it; in a first agreement, each
   * class the annex lists.
   */
  rates: {
    shareClassId: string
    entryFeeCapBp: number | null
    retrocessionBp: number | null
  }[]
  /** A first agreement's terms as read (and the articles that say them); null otherwise. */
  terms: ProposedTerms | null
  /** The articles of the terms read, first and last (« 5 », « 7 »); null when none was read. */
  termsArticles: { from: string; to: string } | null
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** The line of the annex that names this class: its fund (name or short name) and its code. */
export function lineOf(c: Pick<VersionClass, 'fund' | 'classCode'>, lines: AgreementRead['rates']) {
  const name = fold(c.fund.name)
  const short = c.fund.shortName ? fold(c.fund.shortName) : null
  const found = lines.filter((l) => {
    if (!l.fund || !l.classCode) return false
    const fund = fold(l.fund)
    const fundMatches = fund === name || fund.includes(name) || (!!short && fund === short)
    return fundMatches && fold(l.classCode) === fold(c.classCode)
  })
  return found.length === 1 ? found[0] : undefined
}

const wholeIn = (v: unknown, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max

/**
 * The pages of the agreement dropped, counted from the file, for a reading refused or
 * unavailable (D3 v187, states 3 and 12: « PDF, 6 pages, déposé par vous »). Called by the
 * reading route after `readAgreement` checked the caller's right; null when the key is not the
 * firm's or the file is gone.
 */
export async function droppedPageCount(
  storage: Storage,
  firmId: string,
  input: { key?: unknown; mimeType?: unknown },
): Promise<number | null> {
  const dropped = await droppedBytes(storage, firmId.toLowerCase(), input)
  return dropped.ok ? pageCountOf(dropped.value.bytes, 'application/pdf') : null
}

async function droppedBytes(
  storage: Storage,
  firmId: string,
  input: { key?: unknown; mimeType?: unknown },
): Promise<Outcome<{ id: string; key: string; bytes: Buffer; mimeType: string }>> {
  const key = typeof input.key === 'string' ? input.key : ''
  const id = key.slice(keyPrefix(firmId).length)
  if (!key.startsWith(keyPrefix(firmId)) || !UUID.test(id)) {
    return invalid({ key: 'not_this_firms' })
  }
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType : ''
  if (mimeType !== 'application/pdf') return invalid({ file: 'type' })
  const bytes = await storage.read(key)
  if (!bytes) return invalid({ key: 'nothing_uploaded' })
  const check = checkUpload(bytes, mimeType)
  if (check !== 'ok') return invalid({ file: check })
  return ok({ id: id.toLowerCase(), key, bytes, mimeType })
}

/** The number of the next version: drafts are numbered too. */
const nextNumber = (terms: readonly TermsRow[]) => Math.max(0, ...terms.map((r) => r.version)) + 1

async function draftOf(
  db: Database,
  firmId: string,
  now: Date,
  userId: string,
): Promise<Outcome<AgreementDraft>> {
  const terms = await db
    .select()
    .from(t.distributionTerms)
    .where(eq(t.distributionTerms.adviserFirmId, firmId))
  const followed = await followedOf(db, firmId, terms, parisDay(now))
  if (!followed.ok) return followed
  const prior = followed.value
  return ok({
    version: nextNumber(terms),
    follows: prior
      ? { version: prior.version, startsOn: prior.startsOn, endsOn: prior.endsOn }
      : null,
    readingCap: (await readingsOf(db, userId, now)).cap,
    classes: prior ? await classesOf(db, firmId, prior, parisDay(now)) : await offeredClasses(db),
  })
}

/**
 * `GET /v1/backoffice/firms/{id}/agreements`: the next version as the drawer opens, before the
 * signed agreement is dropped: its number, the version it follows, and that version's classes
 * and rates, which the person may also enter by hand when the reading is unavailable.
 */
export async function nextAgreementVersion(
  db: Database,
  rights: Rights,
  firmId: string,
  now = new Date(),
): Promise<Outcome<AgreementDraft>> {
  const refused = await mayRecord(db, rights)
  if (refused) return refused
  const firm = await firmOf(db, firmId)
  if (!firm) return notFound()
  return draftOf(db, firm.id, now, rights.userId)
}

/**
 * `POST /v1/backoffice/firms/{id}/agreements/reading` `{ key, mimeType }`: the signed agreement
 * dropped, read, and matched with the classes of the version it follows; counts a reading of the
 * day (#160). Nothing is filed before « Enregistrer la version ».
 */
export async function readAgreement(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: AgreementEngine | null,
  firmId: string,
  input: { key?: unknown; mimeType?: unknown },
): Promise<Outcome<AgreementProposal>> {
  const refused = await mayRecord(db, w.rights)
  if (refused) return refused
  const firm = await firmOf(db, firmId)
  if (!firm) return notFound()
  const draft = await draftOf(db, firm.id, w.now, w.rights.userId)
  if (!draft.ok) return draft
  const dropped = await droppedBytes(storage, firm.id, input)
  if (!dropped.ok) return dropped
  if (!engine) throw new ReadingUnavailable()
  const counted = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'readings', w.now)) {
      return dailyCap('readings')
    }
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firm.id,
      action: DOCUMENT_READ,
      after: { purpose: 'agreement', key: dropped.value.key },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!counted.ok) return counted
  const raw = await engine.agreement({ bytes: dropped.value.bytes, mimeType: 'application/pdf' })
  const { classes } = draft.value
  const first = draft.value.follows === null
  const page = (v: number | null) => (Number.isInteger(v) && (v as number) > 0 ? v : null)
  const article = (v: string | null | undefined) => v?.trim().slice(0, 20) || null
  const rates = classes.flatMap((c) => {
    const line = lineOf(c, raw.rates)
    // A first agreement lists the classes its annex names, and no other.
    if (first && !line) return []
    return [
      {
        shareClassId: c.shareClassId,
        // A closed fund takes no entry fee; a class that pays no retrocession keeps « Aucune ».
        entryFeeCapBp:
          c.open && wholeIn(line?.entryFeeBp, 10_000) ? (line?.entryFeeBp ?? null) : null,
        retrocessionBp:
          c.takesRetro &&
          c.rule?.unit === 'pct_of_fee' &&
          wholeIn(line?.retrocessionShareBp, 10_000)
            ? (line?.retrocessionShareBp ?? null)
            : null,
      },
    ]
  })
  const read = raw.terms
  const terms: ProposedTerms | null = first
    ? {
        model:
          read?.model === 'retrocession' || read?.model === 'no_retrocession' ? read.model : null,
        modelArticle: article(read?.modelArticle),
        frequency: read?.frequency === 'quarterly' ? 'quarterly' : null,
        frequencyArticle: article(read?.frequencyArticle),
        minimumAmount: wholeIn(read?.minimumAmount, 100_000_000) ? read.minimumAmount : null,
        minimumArticle: article(read?.minimumArticle),
        invoicingMode:
          read?.invoicingMode === 'self_billing' || read?.invoicingMode === 'firm_invoice'
            ? read.invoicingMode
            : null,
        invoicingArticle: article(read?.invoicingArticle),
      }
    : null
  return ok({
    ...draft.value,
    signedOn: isDay(raw.signedOn) ? raw.signedOn : null,
    signedPage: page(raw.signedPage),
    startsOn: isDay(raw.startsOn) ? raw.startsOn : null,
    startsArticle: article(raw.startsArticle),
    annexPage: page(raw.annexPage),
    // The file's own count when the engine gives none (« PDF, 6 pages », D3 v187, state 3).
    pageCount: page(raw.pageCount) ?? pageCountOf(dropped.value.bytes, 'application/pdf'),
    rates,
    terms,
    termsArticles: terms ? articlesOf(terms) : null,
  })
}

/** The first and the last article of the terms read (« termes aux articles 5 à 7 »). */
function articlesOf(terms: ProposedTerms): { from: string; to: string } | null {
  const said = [
    terms.model && terms.modelArticle,
    terms.frequency && terms.frequencyArticle,
    terms.minimumAmount !== null && terms.minimumArticle,
    terms.invoicingMode && terms.invoicingArticle,
  ].filter((a): a is string => typeof a === 'string' && a.length > 0)
  if (said.length === 0) return null
  const order = (a: string, b: string) => a.localeCompare(b, 'fr', { numeric: true })
  const sorted = [...new Set(said)].sort(order)
  return { from: sorted[0] as string, to: sorted[sorted.length - 1] as string }
}

export type VersionInput = {
  /** The signed agreement dropped (`prepareAgreementUpload`), filed on save. */
  key?: unknown
  title?: unknown
  signedOn?: unknown
  startsOn?: unknown
  /**
   * One entry per class of the version followed: `{ shareClassId, entryFeeCapBp, retrocessionBp }`;
   * in a first agreement, one per class it opens.
   */
  rates?: unknown
  /**
   * A first agreement's terms: `{ model, frequency, minimumAmount, invoicingMode }`. A version
   * that follows another keeps that version's.
   */
  terms?: unknown
}

export type VersionSaved = {
  termsId: string
  version: number
  startsOn: string
  /** The version followed and its new last day; null for a first agreement. */
  follows: { version: number; endsOn: string } | null
  documentId: string
}

type Terms = Pick<TermsRow, 'model' | 'frequency' | 'minimumAmount' | 'invoicingMode'>

/** A first agreement's terms as given, or the fields they refuse. */
function termsGiven(input: unknown): { terms: Terms } | { fields: Record<string, string> } {
  const v = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const fields: Record<string, string> = {}
  if (v.model !== 'retrocession' && v.model !== 'no_retrocession')
    fields['terms.model'] = 'required'
  if (v.frequency !== 'quarterly') fields['terms.frequency'] = 'required'
  if (v.invoicingMode !== 'self_billing' && v.invoicingMode !== 'firm_invoice')
    fields['terms.invoicingMode'] = 'required'
  const minimum = v.minimumAmount ?? null
  if (minimum !== null && !wholeIn(minimum, 100_000_000)) fields['terms.minimumAmount'] = 'amount'
  if (Object.keys(fields).length > 0) return { fields }
  return {
    terms: {
      model: v.model as Terms['model'],
      frequency: 'quarterly',
      minimumAmount: minimum as number | null,
      invoicingMode: v.invoicingMode as Terms['invoicingMode'],
    },
  }
}

/**
 * `POST /v1/backoffice/firms/{id}/agreements` (« Enregistrer la version 3 »): the next version,
 * from its first day, with the terms of the version it follows (the frame: « les termes … sont
 * ceux de la version 2 »), the signed agreement filed as the firm's document, and one rate row
 * per class of the version followed. The version followed, and its rows, end the day before.
 * Issued statements keep their rates; each day counts at the version in force that day.
 */
export async function saveAgreementVersion(
  db: Database,
  w: Writer,
  storage: Storage,
  firmId: string,
  input: VersionInput,
): Promise<Outcome<VersionSaved>> {
  const refused = await mayRecord(db, w.rights)
  if (refused) return refused
  const firm = await firmOf(db, firmId)
  if (!firm) return notFound()
  const today = parisDay(w.now)
  const fields: Record<string, string> = {}
  const signedOn = input.signedOn
  const startsOn = input.startsOn
  if (!isDay(signedOn)) fields.signedOn = signedOn ? 'not_a_day' : 'required'
  else if (signedOn > today) fields.signedOn = 'in_future'
  if (!isDay(startsOn)) fields.startsOn = startsOn ? 'not_a_day' : 'required'
  const rateList = Array.isArray(input.rates) ? input.rates : null
  if (!rateList) fields.rates = 'rate'
  if (Object.keys(fields).length > 0) return invalid(fields)
  const dropped = await droppedBytes(storage, firm.id, {
    key: input.key,
    mimeType: 'application/pdf',
  })
  if (!dropped.ok) return dropped
  const typedTitle =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, TITLE_MAX)
      : null
  return atomically(db, async (tx) => {
    // The firm's versions, locked: two saves never both follow the same version.
    const terms = await tx
      .select()
      .from(t.distributionTerms)
      .where(eq(t.distributionTerms.adviserFirmId, firm.id))
      .orderBy(desc(t.distributionTerms.version))
      .for('update')
    const followed = await followedOf(tx, firm.id, terms, today)
    if (!followed.ok) return followed
    const prior = followed.value
    const day = startsOn as string
    if (prior && day <= prior.startsOn) return invalid({ startsOn: 'not_after_version' })
    // A first day before the signature is accepted when the agreement says so, and the frame
    // draws two refusals only (D3 v187, state 8): « les relevés déjà émis gardent leur taux », as
    // each statement line stores the rate and the fee it was computed at.
    // A version follows the one in force within its term: a first day after the agreement's last
    // (a renewal, not drawn) would leave days with a rate and no agreement.
    if (prior?.endsOn && day > prior.endsOn) return invalid({ startsOn: 'after_agreement_end' })
    // A version keeps the terms of the one it follows (« les termes … sont ceux de la version
    // 2 »); a first agreement records those read in it (D3 v187 `BO-51-premiere-convention`).
    const given = prior ? { terms: prior as Terms } : termsGiven(input.terms)
    if ('fields' in given) return invalid(given.fields)
    const kept: Terms = given.terms
    const stored = new Map<string, number>()
    const classes = prior
      ? await classesOf(tx, firm.id, prior, today, stored)
      : await offeredClasses(tx)
    if (prior && classes.length === 0) return wrongStatus('no_rates')
    const byId = new Map(
      (rateList as unknown[]).flatMap((r) =>
        r &&
        typeof r === 'object' &&
        typeof (r as { shareClassId?: unknown }).shareClassId === 'string'
          ? [[(r as { shareClassId: string }).shareClassId, r as Record<string, unknown>] as const]
          : [],
      ),
    )
    const rateFields: Record<string, string> = {}
    for (const id of byId.keys()) {
      if (!classes.some((c) => c.shareClassId === id))
        rateFields[`rates.${id}`] = 'not_in_agreement'
    }
    // A version sets a rate on each class of the one it follows; a first agreement on each class
    // it opens, one at least.
    const listed = prior ? classes : classes.filter((c) => byId.has(c.shareClassId))
    if (!prior && listed.length === 0 && Object.keys(rateFields).length === 0)
      return invalid({ rates: 'none' })
    const rows = listed.map((c) => {
      const r = byId.get(c.shareClassId)
      if (!r) {
        rateFields[`rates.${c.shareClassId}`] = 'rate'
        return null
      }
      const fee = r.entryFeeCapBp ?? null
      let entryFeeCapBp: number | null = null
      if (c.open) {
        if (!wholeIn(fee, 10_000)) rateFields[`rates.${c.shareClassId}.entryFeeCapBp`] = 'rate'
        else if (c.entryFeeMaxBp !== null && fee > c.entryFeeMaxBp)
          rateFields[`rates.${c.shareClassId}.entryFeeCapBp`] = 'above_max'
        else entryFeeCapBp = fee
      } else if (fee !== null) {
        rateFields[`rates.${c.shareClassId}.entryFeeCapBp`] = 'closed_fund'
      }
      const retro = r.retrocessionBp ?? null
      let retrocessionBp: number | null = null
      if (!c.takesRetro || kept.model === 'no_retrocession') {
        // « Aucune » in the version followed, or in the fund's rules: none is added here.
        if (retro !== null)
          rateFields[`rates.${c.shareClassId}.retrocessionBp`] = 'none_in_agreement'
      } else if (!c.rule) {
        rateFields[`rates.${c.shareClassId}.retrocessionBp`] = 'no_rule'
      } else if (!wholeIn(retro, 10_000)) {
        rateFields[`rates.${c.shareClassId}.retrocessionBp`] = 'rate'
      } else if (retro > c.rule.maxBp) {
        rateFields[`rates.${c.shareClassId}.retrocessionBp`] = 'above_max'
      } else {
        // A rate left as the version followed has it keeps its basis points, not the whole
        // percent's: the share shown is only rounded from them.
        const was = stored.get(c.shareClassId)
        retrocessionBp =
          was !== undefined && asRuleBp(was, c.rule) === retro ? was : navBpOf(retro, c.rule)
      }
      return { shareClassId: c.shareClassId, entryFeeCapBp, retrocessionBp }
    })
    if (Object.keys(rateFields).length > 0) return invalid(rateFields)
    const version = nextNumber(terms)
    // The file: one agreement, one version.
    const [taken] = await tx
      .select({ id: t.document.id })
      .from(t.document)
      .where(eq(t.document.id, dropped.value.id))
    if (taken) return invalid({ key: 'already_filed' })
    const bytes = dropped.value.bytes
    await tx.insert(t.document).values({
      id: dropped.value.id,
      class: 'firm',
      category: AGREEMENT_CATEGORY,
      // Without the file's own name, the version's: never a code name before the firm.
      title: typedTitle ?? `convention-v${version}.pdf`,
      adviserFirmId: firm.id,
      visibility: 'holder',
      storageKey: dropped.value.key,
      mimeType: 'application/pdf',
      sizeBytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      pageCount: pageCountOf(bytes, 'application/pdf'),
      source: 'in_app',
      uploadedBy: w.rights.userId,
      publishedAt: w.now,
      createdAt: w.now,
    })
    const rates = rows.filter((r): r is NonNullable<typeof r> => r !== null)
    // The version followed ends the day before (within its term: the first day is on or before
    // its last).
    const last = dayBefore(day)
    if (prior) {
      await tx
        .update(t.distributionTerms)
        .set({ endsOn: last, updatedAt: w.now })
        .where(eq(t.distributionTerms.id, prior.id))
      // The rows of its classes still running on the new version's first day end the day
      // before; a row the annex does not list (a closed fund's class that pays nothing) runs on.
      await tx
        .update(t.distributionAgreement)
        .set({ endsOn: last })
        .where(
          and(
            eq(t.distributionAgreement.adviserFirmId, firm.id),
            inArray(
              t.distributionAgreement.shareClassId,
              rates.map((r) => r.shareClassId),
            ),
            lt(t.distributionAgreement.startsOn, day),
            or(isNull(t.distributionAgreement.endsOn), gte(t.distributionAgreement.endsOn, day)),
          ),
        )
    }
    const follows = prior ? { version: prior.version, endsOn: last } : null
    const termsId = randomUUID()
    await tx.insert(t.distributionTerms).values({
      id: termsId,
      adviserFirmId: firm.id,
      version,
      signedOn: signedOn as string,
      startsOn: day,
      // An amendment keeps the agreement's term: its last day is the version followed's. A first
      // agreement's term is not read: it runs until a version or an end says otherwise.
      endsOn: prior?.endsOn ?? null,
      status: 'in_force',
      model: kept.model,
      frequency: kept.frequency,
      minimumAmount: kept.minimumAmount,
      invoicingMode: kept.invoicingMode,
      signedDocumentId: dropped.value.id,
      createdAt: w.now,
      updatedAt: w.now,
    })
    await tx.insert(t.distributionAgreement).values(
      rates.map((r) => ({
        adviserFirmId: firm.id,
        shareClassId: r.shareClassId,
        startsOn: day,
        endsOn: prior?.endsOn ?? null,
        retrocessionBp: r.retrocessionBp,
        entryFeeCapBp: r.entryFeeCapBp,
        createdAt: w.now,
      })),
    )
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firm.id,
      action: VERSION_SAVED,
      before: prior ? { version: prior.version, endsOn: prior.endsOn } : null,
      after: {
        termsId,
        version,
        signedOn,
        startsOn: day,
        documentId: dropped.value.id,
        follows,
        ...(prior ? {} : { terms: kept }),
        rates,
      },
      staffOnly: true,
    })
    return ok({ termsId, version, startsOn: day, follows, documentId: dropped.value.id })
  })
}

/**
 * A version's « PDF signé » once the middle office dropped it (BO-51, PAR-51): the file the firm
 * signed, each read traced as a download is; null for a version whose PDF is rendered (the
 * seed's). The caller's gate decides who reads it.
 */
export async function signedAgreement(
  db: Database,
  storage: Storage | null,
  terms: Pick<TermsRow, 'signedDocumentId' | 'version'>,
  w: Pick<Writer, 'rights' | 'now'>,
): Promise<Outcome<{ fileName: string; bytes: Uint8Array }> | null> {
  if (!terms.signedDocumentId) return null
  if (!storage) throw new StorageUnavailable()
  const [doc] = await db
    .select()
    .from(t.document)
    .where(and(eq(t.document.id, terms.signedDocumentId), isNull(t.document.deletedAt)))
  if (!doc) return notFound()
  const bytes = await storage.read(doc.storageKey)
  if (!bytes) return notFound()
  await db.transaction(async (tx) => {
    await lockRegister(tx)
    await tx.insert(t.documentAccess).values({
      documentId: doc.id,
      userId: w.rights.userId,
      purpose: 'download',
      expiresAt: w.now,
      createdAt: w.now,
    })
  })
  const base = doc.title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const name = base && base !== AGREEMENT_CATEGORY ? base : `convention-v${terms.version}`
  return ok({ fileName: /\.pdf$/i.test(name) ? name : `${name}.pdf`, bytes })
}
