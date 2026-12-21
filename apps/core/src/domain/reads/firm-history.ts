import {
  byLines,
  derivedLine,
  FIRM_HISTORY_BY,
  FIRM_HISTORY_KINDS,
  FIRM_HISTORY_PERIODS,
  type FirmHistoryActor,
  type FirmHistoryBy,
  type FirmHistoryDetail,
  type FirmHistoryKind,
  type FirmHistoryLine,
  type FirmHistoryPeriod,
  type FirmHistoryRate,
  genderOf,
  type HistoryFormats,
  IN_FORCE,
  type Locale,
  lineWords,
  type MessageKey,
  piecesText,
  RESUMED,
  sourceText,
  t as text,
} from '@1vest/i18n'
import { and, asc, eq, inArray, ne, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { integritySheet, REGISTER_ID, type RegisterExport, verifyRegister } from '../register'
import { type Cell, pieces, workbook, XLSX_TYPE } from '../register/xlsx'
import { asRuleBp } from '../remuneration/agreement-version'
import { AGREEMENT_SUSPENDED } from '../remuneration/holds'
import { ACCOUNT_REFUSED, INVOICE_REFUSED } from '../remuneration/refusals'
import { record, type Writer, write } from '../write'
import { reads } from './firms'

export {
  FIRM_HISTORY_BY,
  FIRM_HISTORY_KINDS,
  FIRM_HISTORY_PERIODS,
  type FirmHistoryActor,
  type FirmHistoryBy,
  type FirmHistoryDetail,
  type FirmHistoryKind,
  type FirmHistoryLine,
  type FirmHistoryPeriod,
  IN_FORCE,
  RESUMED,
}

/**
 * BO-51 « Historique » (D3 v201 `BO-51-historique`, `-lignes`, `-etats`; #572 step 3e): what
 * happened to a partner firm, newest first, read only. Its lines are the register's own: the
 * firm's (its agreement's versions, its billing account, its yearly attestations, its profile),
 * its statements', its team's invitations, its households', and a holder moved to or from it
 * (BO-85); and, with no entry of the register, what is derived (« Automatique »): the day each
 * version of its agreement came into force, and a statement resumed by what lifted its hold. A
 * firm's draft of its attestation is not 1vest's to read (D3 v201): its saves and a correction
 * started are left out, as are reads and uploads.
 *
 * The readers are BO-51's (sales, the middle office, the administrator); every other caller reads
 * 404. The lines of the remuneration (statements, billing account, attestations) are read with
 * `retrocession.read`, as the tab « Rémunération » is: the administrator reads the rest. The
 * words of a line are `@1vest/i18n`'s, the tab's and the export's.
 */

export const FIRM_HISTORY_PER_PAGE = 25
const MOST_PAGES = 10_000
/** The search starts at 2 characters (D3 v201, state 8). */
const SEARCH_FROM = 2

const VERSION_SAVED = 'distribution_terms.version_saved'
const FIRM_CHANGED = 'holder.firm_changed'
const ATTESTATION_SENT = 'quality_attestation.sent'
const ACCOUNT_VERIFIED = 'firm.billing_account_verified'

/** The register's actions each kind shows; anything else of these subjects is left out. */
const ORGANISATION_ACTIONS: Record<string, FirmHistoryKind> = {
  [VERSION_SAVED]: 'agreement',
  [AGREEMENT_SUSPENDED]: 'suspension',
  'firm.billing_account_changed': 'statements',
  [ACCOUNT_VERIFIED]: 'statements',
  [ACCOUNT_REFUSED]: 'statements',
  [ATTESTATION_SENT]: 'attestations',
  'quality_attestation.read': 'attestations',
  // « Contrôler par sondage » (D3 v201, #851 board): sent, answered, relaunched, closed.
  'spot_check.sent': 'attestations',
  'spot_check.closed': 'attestations',
  'spot_check.relaunched': 'attestations',
  'spot_check.answered': 'attestations',
}
const FIRM_ACTIONS: Record<string, FirmHistoryKind> = {
  'firm.member_removed': 'advisers',
  // « Profil du cabinet », a value of its own: a change of address is searched for (D3 v201).
  'firm.updated': 'profile',
}
const STATEMENT_ACTIONS = [
  'retro_statement.issued',
  'retro_statement.invoice_deposited',
  'retro_statement.invoice_validated',
  INVOICE_REFUSED,
  'retro_statement.approved',
  'retro_statement.paid',
  'retro_statement.repriced',
]
const INVITATION_ACTIONS = ['invitation.sent', 'invitation.accepted', 'invitation.revoked']
const HOUSEHOLD_ACTIONS = [
  'household.created',
  'household.member_added',
  'household.member_left',
  'household.member_replaced',
  'household.main_contact_changed',
]
/** The remuneration's kinds, read with `retrocession.read` (the tab « Rémunération »). */
const PAID_KINDS: readonly (FirmHistoryKind | 'other')[] = ['statements', 'attestations']

export type FirmHistoryPage = {
  items: FirmHistoryLine[]
  /** The lines the period, the filters and the search keep. */
  total: number
  /** The lines of the period, before the filters: « 10 événements sur les 12 derniers mois ». */
  inPeriod: number
  /** Every line: « 38 depuis l'ouverture du cabinet ». */
  all: number
  /** The firm's first day: its agreement's earliest, its rates', or its entry on the platform. */
  openedOn: string | null
  /** The day of the latest line: « Le dernier événement date du 28/11/2026 ». */
  lastOn: string | null
  /** The kinds this reader is served: the remuneration's are `retrocession.read`'s. */
  kinds: FirmHistoryKind[]
  page: number
  perPage: number
}

export type FirmHistoryInput = {
  kind?: string | null
  by?: string | null
  period?: string | null
  /** Words of the event, its grey line or « Par » (D3 v201, state 8). */
  q?: string | null
  page?: string | null
  /** The language the search reads the words in. */
  locale?: string | null
}

type Row = {
  id: string
  seq: number
  subjectType: string
  subjectId: string
  action: string
  actorUserId: string | null
  source: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  reason: string | null
  occurredAt: Date
  onBehalfOfHolderId: string | null
}

const rowColumns = {
  id: t.timelineEvent.id,
  seq: t.timelineEvent.seq,
  subjectType: t.timelineEvent.subjectType,
  subjectId: t.timelineEvent.subjectId,
  action: t.timelineEvent.action,
  actorUserId: t.timelineEvent.actorUserId,
  source: t.timelineEvent.source,
  before: t.timelineEvent.before,
  after: t.timelineEvent.after,
  reason: t.timelineEvent.reason,
  occurredAt: t.timelineEvent.occurredAt,
  onBehalfOfHolderId: t.timelineEvent.onBehalfOfHolderId,
}

const str = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : undefined)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const strings = (v: unknown) =>
  Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : undefined
/** Lower case, no accents: « Hélianthe » is found by « helianthe ». */
const folded = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const minusMonths = (day: string, months: number) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  const total = y * 12 + (m - 1) - months
  const year = Math.floor(total / 12)
  const month = (total % 12) + 1
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}
const minusDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10)

/** The first day a period keeps, in Paris; null for « Depuis l'ouverture ». */
export function periodStart(period: FirmHistoryPeriod, now: Date) {
  const today = parisDay(now)
  return period === '12m' ? minusMonths(today, 12) : period === '30d' ? minusDays(today, 30) : null
}

/** The formats of a language, as `core` writes the words of a line: Paris, the euro. */
export function historyFormats(locale: Locale): HistoryFormats {
  const intl = locale === 'en' ? 'en-GB' : 'fr-FR'
  const day = new Intl.DateTimeFormat(intl, {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  const euros = new Intl.NumberFormat(intl, {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return {
    locale,
    say: (key, values = {}) =>
      (text(key as MessageKey, locale) ?? '').replace(/\{\{(\w+)\}\}/g, (_, k: string) =>
        String(values[k] ?? ''),
      ),
    // A day alone (« 2026-01-15 ») is that day, not its midnight in UTC.
    date: (at) => day.format(new Date(at.length === 10 ? `${at}T12:00:00Z` : at)),
    money: (minor) => euros.format(minor / 100),
  }
}

/** The words a search finds a line by: its event, its grey line and « Par » (D3 v201, 8). */
function searchWords(line: FirmHistoryLine, f: HistoryFormats) {
  const words = lineWords(line, f)
  const by = byLines(line.actor, f.say, line.forClient)
  return folded(
    [piecesText(words.event), piecesText(words.detail), by.name, by.sub ?? ''].join(' \u0000 '),
  )
}

/**
 * The lines a reader is served and the ones the period, the filters and the search keep: the
 * page reads them.
 */
async function selection(
  db: Database,
  rights: Rights,
  firmId: string,
  input: FirmHistoryInput,
  now: Date,
) {
  if (!reads(rights)) return notFound()
  const kind = input.kind?.trim() || null
  if (kind && !(FIRM_HISTORY_KINDS as readonly string[]).includes(kind))
    return invalid({ kind: 'unknown' })
  const by = input.by?.trim() || null
  if (by && !(FIRM_HISTORY_BY as readonly string[]).includes(by)) return invalid({ by: 'unknown' })
  const period = input.period?.trim() || '12m'
  if (!(FIRM_HISTORY_PERIODS as readonly string[]).includes(period))
    return invalid({ period: 'unknown' })
  const page = input.page ? Number(input.page) : 1
  if (!Number.isInteger(page) || page < 1 || page > MOST_PAGES) return invalid({ page: 'number' })
  const typed = folded((input.q ?? '').replaceAll('\0', '').trim().slice(0, 100))
  const q = typed.length >= SEARCH_FROM ? typed : ''
  const firm = await firmOf(db, firmId)
  if (!firm) return notFound()
  const paid = (await authorize(db, rights, 'retrocession.read', { kind: 'house' })).allowed
  const lines = await linesOfFirm(db, firmId, paid, now)
  const since = periodStart(period as FirmHistoryPeriod, now)
  const inPeriod = since
    ? lines.filter((l) => parisDay(new Date(l.line.occurredAt)) >= since)
    : lines
  const f = historyFormats(input.locale === 'en' ? 'en' : 'fr')
  const kept = inPeriod.filter(
    (l) =>
      (!kind || l.line.kind === kind) &&
      (!by || l.line.by === by) &&
      (!q || searchWords(l.line, f).includes(q)),
  )
  return ok({ firm, lines, inPeriod, kept: kept.map((l) => l.line), page, paid })
}

async function firmOf(db: Database, firmId: string) {
  const [firm] = await db
    .select({
      id: t.organisation.id,
      name: t.organisation.legalName,
      createdAt: t.organisation.createdAt,
    })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, firmId), eq(t.organisation.kind, 'adviser_firm')))
  return firm ?? null
}

export async function firmHistory(
  db: Database,
  rights: Rights,
  firmId: string,
  input: FirmHistoryInput = {},
  now = new Date(),
): Promise<Outcome<FirmHistoryPage>> {
  const chosen = await selection(db, rights, firmId, input, now)
  if (!chosen.ok) return chosen
  const { firm, lines, inPeriod, kept, page, paid } = chosen.value
  const perPage = FIRM_HISTORY_PER_PAGE
  const latest = lines[0]?.line.occurredAt
  return ok({
    items: kept.slice((page - 1) * perPage, page * perPage),
    total: kept.length,
    inPeriod: inPeriod.length,
    all: lines.length,
    openedOn: await openedOn(db, firm),
    lastOn: latest ? parisDay(new Date(latest)) : null,
    kinds: FIRM_HISTORY_KINDS.filter((k) => paid || !PAID_KINDS.includes(k)),
    page,
    perPage,
  })
}

/** « historique-helianthe-patrimoine-2026-12-07 »: a name for a file, no accent, no space. */
const slug = (name: string) =>
  folded(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)

/** The columns of the sheet « Historique »: the tab's words, then the register's four. */
const COLUMNS = [
  'bo.firm.hist.col.at',
  'bo.firm.hist.col.event',
  'bo.firm.hist.xlsx.detail',
  'bo.firm.hist.col.by',
  'bo.firm.hist.xlsx.role',
  'bo.firm.hist.col.source',
  // State 9's order: « son numéro, son empreinte, celle de la ligne d'avant, le contenu haché ».
  'register.column.seq',
  'register.column.hash',
  'register.column.prev_hash',
  'register.column.content',
] as const

/**
 * « Exporter » (D3 v201 `BO-51-historique-etats`, 9 to 11; the owner chose it, 7 December 2026):
 * every line of the firm the reader is served, since it opened, whatever the screen filters, in
 * the tab's words, each with its number in the register, its hash, the one before and the text
 * hashed; a derived line has none. The sheet « Intégrité » checks the whole chain. The export is
 * itself an entry of the register (`register.firm_history_exported`, the register's own, which
 * BO-91 leaves out). The firm's lines are not consecutive in the register: only the export of
 * the whole register proves that none is missing (foundations 8.5).
 */
export async function exportFirmHistory(
  db: Database,
  w: Writer,
  firmId: string,
  locale: Locale = 'fr',
): Promise<Outcome<RegisterExport>> {
  const chosen = await selection(db, w.rights, firmId, { period: 'all' }, w.now)
  if (!chosen.ok) return chosen
  const { firm, lines } = chosen.value
  // Oldest first, as the register reads.
  const ordered = [...lines].reverse()
  const ids = ordered.flatMap((l) => (l.seq !== null ? [l.line.id] : []))
  const f = historyFormats(locale)
  return write(db, async (tx) => {
    const seen = await verifyRegister(tx)
    await record(tx, w, {
      subjectType: 'register',
      subjectId: REGISTER_ID,
      action: FIRM_HISTORY_EXPORTED,
      after: {
        firmId,
        lines: lines.length,
        last_seq: seen.lastSeq,
        last_hash: seen.lastHash,
        broken: seen.broken,
      },
      staffOnly: true,
    })
    const hashed = new Map<
      string,
      { prevHash: string | null; hash: string | null; content: string | null }
    >()
    if (ids.length) {
      const rows = await tx
        .select({
          id: t.timelineEvent.id,
          prevHash: t.timelineEvent.prevHash,
          hash: t.timelineEvent.hash,
          content: sql<string | null>`app.register_content("timeline_event")`,
        })
        .from(t.timelineEvent)
        .where(inArray(t.timelineEvent.id, ids))
      for (const r of rows) hashed.set(r.id, r)
    }
    const after = await verifyRegister(tx)
    const say = (key: string) => text(key as MessageKey, locale)
    const clock = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
    })
    const sheet: Cell[][] = [
      COLUMNS.map((c) => say(c)),
      ...ordered.map(({ line, seq }) => {
        const words = lineWords(line, f)
        const by = byLines(line.actor, f.say, line.forClient)
        const h = hashed.get(line.id)
        return [
          line.timed
            ? `${f.date(line.occurredAt)} ${clock.format(new Date(line.occurredAt))}`
            : f.date(line.occurredAt.slice(0, 10)),
          piecesText(words.event),
          piecesText(words.detail) || null,
          by.name,
          by.sub,
          sourceText(line, f.say),
          seq,
          h?.hash ?? null,
          h?.prevHash ?? null,
          ...pieces(h?.content ?? ''),
        ]
      }),
    ]
    const day = parisDay(w.now)
    return ok({
      filename: `${say('register.firm_file')}-${slug(firm.name)}-${day}.xlsx`,
      type: XLSX_TYPE,
      bytes: workbook([
        { name: say('bo.firm.hist.xlsx.sheet'), rows: sheet },
        {
          name: say('register.sheet.integrity'),
          rows: integritySheet(
            after,
            { seq: after.lastSeq, hash: after.lastHash },
            locale,
            'register.integrity.firm_text',
            // The register's figures, not the file's: its numbers have gaps (state 9).
            'register',
          ),
        },
      ]),
      verification: after,
    })
  })
}

/** The register's own entry of an export of a firm's history. */
export const FIRM_HISTORY_EXPORTED = 'register.firm_history_exported'

/**
 * The firm's first day: the earliest of its agreement's versions and rates, else the day it
 * entered the platform (D3 v201, state 5: « L'ouverture du cabinet est le jour où il entre dans
 * la plateforme »).
 */
async function openedOn(
  db: Database,
  firm: { id: string; createdAt: Date },
): Promise<string | null> {
  const [terms] = await db
    .select({ day: sql<string | null>`min(${t.distributionTerms.startsOn})::text` })
    .from(t.distributionTerms)
    .where(
      and(eq(t.distributionTerms.adviserFirmId, firm.id), ne(t.distributionTerms.status, 'draft')),
    )
  const [rates] = await db
    .select({ day: sql<string | null>`min(${t.distributionAgreement.startsOn})::text` })
    .from(t.distributionAgreement)
    .where(eq(t.distributionAgreement.adviserFirmId, firm.id))
  // The earliest of its agreement, its rates and the day it entered the platform: a first
  // agreement that starts later never dates the opening after lines that exist.
  const days = [terms?.day, rates?.day, parisDay(firm.createdAt)]
    .filter((d): d is string => typeof d === 'string')
    .sort()
  return days[0] ?? null
}

/** The rates a version changed against the one before: its rows against theirs. */
async function rateChanges(db: Database, firmId: string) {
  const rows = await db
    .select({
      startsOn: t.distributionAgreement.startsOn,
      shareClassId: t.distributionAgreement.shareClassId,
      retro: t.distributionAgreement.retrocessionBp,
      entry: t.distributionAgreement.entryFeeCapBp,
      fund: t.fund.shortName,
      classCode: t.shareClass.code,
      feeBp: t.shareClassRetroRule.feeBp,
      unit: t.shareClassRetroRule.unit,
    })
    .from(t.distributionAgreement)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.distributionAgreement.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .leftJoin(
      t.shareClassRetroRule,
      eq(t.shareClassRetroRule.shareClassId, t.distributionAgreement.shareClassId),
    )
    .where(eq(t.distributionAgreement.adviserFirmId, firmId))
  // A fund with two classes in the agreement says its class: « VCE 3 A ».
  const classes = new Map<string, Set<string>>()
  for (const r of rows) classes.set(r.fund, (classes.get(r.fund) ?? new Set()).add(r.shareClassId))
  const label = (r: (typeof rows)[number]) =>
    (classes.get(r.fund)?.size ?? 0) > 1 ? `${r.fund} ${r.classCode}` : r.fund
  const shown = (r: (typeof rows)[number] | undefined, field: 'retro' | 'entry') => {
    if (!r) return null
    if (field === 'entry') return r.entry
    return r.retro === null
      ? null
      : asRuleBp(r.retro, r.feeBp !== null && r.unit ? { feeBp: r.feeBp, unit: r.unit } : undefined)
  }
  return (startsOn: string, previousStartsOn: string): FirmHistoryRate[] => {
    const now = rows.filter((r) => r.startsOn === startsOn)
    const before = rows.filter((r) => r.startsOn === previousStartsOn)
    const ids = [...new Set([...now, ...before].map((r) => r.shareClassId))]
    const out: FirmHistoryRate[] = []
    for (const id of ids) {
      const a = before.find((r) => r.shareClassId === id)
      const b = now.find((r) => r.shareClassId === id)
      const any = (b ?? a) as (typeof rows)[number]
      for (const field of ['retro', 'entry'] as const) {
        const from = shown(a, field)
        const to = shown(b, field)
        if (from !== to) out.push({ fund: label(any), field, from, to })
      }
    }
    return out.sort((x, y) => x.fund.localeCompare(y.fund) || x.field.localeCompare(y.field))
  }
}

/**
 * Every line of the firm a reader is served, newest first, each with its number in the register
 * (none for a derived line). `paid`: whether the reader reads the remuneration
 * (`retrocession.read`).
 */
export async function linesOfFirm(db: Database, firmId: string, paid: boolean, now = new Date()) {
  const e = t.timelineEvent
  const statements = paid
    ? await db
        .select({
          id: t.retroStatement.id,
          number: t.retroStatement.number,
          amount: t.retroStatement.amountBeforeTax,
          periodStart: t.retroStatement.periodStart,
          periodEnd: t.retroStatement.periodEnd,
        })
        .from(t.retroStatement)
        .where(eq(t.retroStatement.adviserFirmId, firmId))
    : []
  const invitations = await db
    .select({
      id: t.invitation.id,
      role: t.invitation.firmRole,
      payload: t.invitation.payload,
      acceptedBy: t.invitation.acceptedBy,
    })
    .from(t.invitation)
    .where(
      and(eq(t.invitation.kind, 'adviser_by_firm_head'), eq(t.invitation.adviserFirmId, firmId)),
    )
  const households = await db
    .select({
      id: t.household.id,
      name: t.household.name,
      mainContactPersonId: t.household.mainContactPersonId,
    })
    .from(t.household)
    .where(eq(t.household.adviserFirmId, firmId))
  const subjects = [
    and(
      eq(e.subjectType, 'organisation'),
      eq(e.subjectId, firmId),
      inArray(e.action, Object.keys(ORGANISATION_ACTIONS)),
    ),
    and(
      eq(e.subjectType, 'adviser_firm'),
      eq(e.subjectId, firmId),
      inArray(e.action, Object.keys(FIRM_ACTIONS)),
    ),
    // A holder moved to or from the firm (BO-85): either side names it.
    and(
      eq(e.subjectType, 'holder'),
      eq(e.action, FIRM_CHANGED),
      or(sql`${e.after}->>'firmId' = ${firmId}`, sql`${e.before}->>'firmId' = ${firmId}`),
    ),
    statements.length
      ? and(
          eq(e.subjectType, 'retro_statement'),
          inArray(
            e.subjectId,
            statements.map((s) => s.id),
          ),
          inArray(e.action, STATEMENT_ACTIONS),
        )
      : undefined,
    invitations.length
      ? and(
          eq(e.subjectType, 'invitation'),
          inArray(
            e.subjectId,
            invitations.map((i) => i.id),
          ),
          inArray(e.action, INVITATION_ACTIONS),
        )
      : undefined,
    households.length
      ? and(
          eq(e.subjectType, 'household'),
          inArray(
            e.subjectId,
            households.map((h) => h.id),
          ),
          inArray(e.action, HOUSEHOLD_ACTIONS),
        )
      : undefined,
  ].filter((c) => c !== undefined)
  const rows: Row[] = (await db
    .select(rowColumns)
    .from(e)
    .where(or(...subjects))
    .orderBy(asc(e.seq))) as Row[]
  const shown = rows.filter((r) => paid || !PAID_KINDS.includes(kindOf(r)))
  // Who acted: their name, their roles, their role in this firm.
  const actorIds = [...new Set(shown.flatMap((r) => (r.actorUserId ? [r.actorUserId] : [])))]
  const actors = await actorsOf(db, firmId, actorIds)
  // The persons, holders, firms and files the lines name.
  const personIds = new Set<string>()
  const holderIds = new Set<string>()
  const firmIds = new Set<string>()
  const documentIds = new Set<string>()
  for (const h of households) if (h.mainContactPersonId) personIds.add(h.mainContactPersonId)
  for (const r of shown) {
    for (const v of [r.after?.personId, r.before?.personId]) {
      const id = str(v)
      if (id) personIds.add(id)
    }
    const holder = str(r.after?.holderId)
    if (holder) holderIds.add(holder)
    if (r.subjectType === 'holder') holderIds.add(r.subjectId)
    if (r.onBehalfOfHolderId) holderIds.add(r.onBehalfOfHolderId)
    if (r.action === FIRM_CHANGED) {
      for (const v of [r.after?.firmId, r.before?.firmId]) {
        const id = str(v)
        if (id && id !== firmId) firmIds.add(id)
      }
    }
    if (r.action === 'retro_statement.invoice_deposited') {
      const id = str(r.after?.documentId)
      if (id) documentIds.add(id)
    }
  }
  const holders = await holderPersons(db, [...holderIds])
  for (const p of holders.values()) personIds.add(p)
  const persons = await personNames(db, [...personIds])
  const firms = await firmNames(db, [...firmIds])
  const files = await documentTitles(db, [...documentIds])
  const removedIds = shown.flatMap((r) =>
    r.action === 'firm.member_removed' && str(r.before?.userId) ? [r.before?.userId as string] : [],
  )
  const accepted = invitations.flatMap((i) => (i.acceptedBy ? [i.acceptedBy] : []))
  const users = await userNames(db, [...removedIds, ...accepted])
  const statementOf = new Map(statements.map((s) => [s.id, s]))
  const invitationOf = new Map(invitations.map((i) => [i.id, i]))
  const householdOf = new Map(households.map((h) => [h.id, h]))
  const householdName = (id: string) => {
    const h = householdOf.get(id)
    if (!h) return undefined
    return h.name ?? (h.mainContactPersonId ? persons.get(h.mainContactPersonId)?.name : undefined)
  }
  const unread = paid ? await unreadAttestations(db, firmId) : new Set<string>()
  const ibanStart = paid ? await ibanStartOf(db, firmId) : null
  const changes = await rateChanges(db, firmId)
  const terms = await db
    .select({
      id: t.distributionTerms.id,
      version: t.distributionTerms.version,
      startsOn: t.distributionTerms.startsOn,
      endsOn: t.distributionTerms.endsOn,
    })
    .from(t.distributionTerms)
    // A draft is never the agreement (`2026-12-06-backoffice-firms.md`): no day of effect.
    .where(
      and(eq(t.distributionTerms.adviserFirmId, firmId), ne(t.distributionTerms.status, 'draft')),
    )
  // A corrected attestation's reviews against the version before it, per year.
  const doneBefore = new Map<number, number>()
  const out: { line: FirmHistoryLine; seq: number | null }[] = []
  const push = (line: FirmHistoryLine, seq: number | null) => out.push({ line, seq })
  for (const r of shown) {
    const kind = kindOf(r)
    const detail: FirmHistoryDetail = {}
    const person = (id: string | undefined) => {
      const p = id ? persons.get(id) : undefined
      if (p) {
        detail.name = p.name
        detail.gender = p.gender
      }
    }
    if (r.subjectType === 'retro_statement') {
      const s = statementOf.get(r.subjectId)
      if (s) {
        detail.number = s.number
        detail.amount = s.amount
        detail.periodStart = s.periodStart
        detail.periodEnd = s.periodEnd
      }
      if (r.action === 'retro_statement.issued') {
        detail.amount = num(r.after?.amountBeforeTax) ?? detail.amount
        const held = strings(r.after?.holdReasons)
        // No agreement in force because it was suspended before the issue (nothing lifts a
        // suspension yet): « tant que la convention est suspendue » (D3 v202, #851).
        const suspended = rows.some((x) => x.action === AGREEMENT_SUSPENDED && x.seq < r.seq)
        if (held?.length) {
          detail.holdReasons = held.map((h) =>
            h === 'agreement_not_in_force' && suspended ? 'agreement_suspended' : h,
          )
        }
      }
      if (r.action === 'retro_statement.approved') detail.approval = num(r.after?.approval) ?? 1
      if (r.action === 'retro_statement.paid') {
        // The amount before tax, as everywhere; the amount paid with tax in the grey line (v202).
        detail.amountWithTax = num(r.after?.amountWithTax)
        detail.ibanEnd = str(r.after?.ibanEnd)
        if (ibanStart && detail.ibanEnd === ibanStart.end) detail.ibanStart = ibanStart.start
      }
      if (r.action === 'retro_statement.repriced' && s) {
        // A new VAT on the same amount before tax (PAR-60's regime): the line keeps the amount
        // before tax, its grey line gives the amounts with tax, now and before (D3 v202, #851).
        const vat = num(r.after?.vat)
        const was = num(r.before?.vat)
        if (vat !== undefined) detail.amountWithTax = s.amount + vat
        if (was !== undefined) detail.previousAmount = s.amount + was
      }
      if (r.action === 'retro_statement.invoice_deposited') {
        detail.fileName = files.get(str(r.after?.documentId) ?? '')
      }
    } else if (r.action === VERSION_SAVED) {
      detail.version = num(r.after?.version)
      detail.signedOn = str(r.after?.signedOn)
      detail.startsOn = str(r.after?.startsOn)
      const previous = terms.find((v) => v.version === (detail.version ?? 0) - 1)
      if (!previous) detail.first = true
      else if (detail.startsOn) detail.rates = changes(detail.startsOn, previous.startsOn)
    } else if (r.action.startsWith('quality_attestation.')) {
      const year = num(r.after?.year)
      detail.year = year
      detail.version = num(r.after?.version)
      const id = str(r.after?.attestationId)
      if (r.action === ATTESTATION_SENT) {
        detail.toRead = !!id && unread.has(id)
        const done = num(r.after?.done)
        if (year !== undefined && done !== undefined) {
          const before = doneBefore.get(year)
          if (before !== undefined && (detail.version ?? 1) > 1) {
            detail.reviewsAdded = Math.max(0, done - before)
          }
          doneBefore.set(year, done)
        }
      }
    } else if (r.action.startsWith('spot_check.')) {
      detail.year = num(r.after?.year)
      if (r.action === 'spot_check.sent') {
        detail.requests = num(r.after?.households)
        detail.dueOn = str(r.after?.dueOn)
      } else if (r.action === 'spot_check.relaunched') {
        detail.dueOn = str(r.after?.dueOn)
        detail.reopened = r.after?.reopened === true
      } else if (r.action === 'spot_check.answered') {
        detail.documents = num(r.after?.documents)
        // The report recorded with the review, or anything else (D3 v202, #851 board).
        detail.report = r.after?.kind === 'recorded'
        detail.household = householdName(str(r.after?.householdId) ?? '')
      } else {
        detail.reports = num(r.after?.reports)
        detail.messages = num(r.after?.messages)
        detail.unanswered = num(r.after?.unanswered)
      }
    } else if (r.action.startsWith('firm.billing_account_')) {
      detail.ibanEnd = str(r.after?.ibanEnd)
      if (ibanStart && detail.ibanEnd === ibanStart.end) detail.ibanStart = ibanStart.start
      detail.byCode = r.after?.method === 'email_code'
    } else if (r.subjectType === 'invitation') {
      const i = invitationOf.get(r.subjectId)
      const userName = i?.acceptedBy ? users.get(i.acceptedBy) : undefined
      detail.name = str(i?.payload?.name) ?? userName?.name
      detail.gender = userName?.gender ?? 'x'
      detail.role = i?.role ?? undefined
    } else if (r.action === 'firm.member_removed') {
      const u = users.get(str(r.before?.userId) ?? '')
      detail.name = u?.name
      detail.gender = u?.gender
      detail.role = str(r.before?.role)
    } else if (r.action === 'firm.updated') {
      detail.fields = Object.keys(r.after ?? {}).sort()
    } else if (r.subjectType === 'household') {
      detail.household = householdName(r.subjectId)
      person(
        str(r.after?.personId) ??
          (str(r.after?.holderId) ? holders.get(r.after?.holderId as string) : undefined),
      )
      if (
        r.action === 'household.main_contact_changed' ||
        r.action === 'household.member_replaced'
      ) {
        // « Anne Santerre remplacée par Paul Santerre dans le foyer Santerre » (D3 v202).
        const was = persons.get(str(r.before?.personId) ?? '')
        if (was) {
          detail.previousName = was.name
          detail.previousGender = was.gender
        }
      }
    } else if (r.action === FIRM_CHANGED) {
      person(holders.get(r.subjectId))
      detail.joined = str(r.after?.firmId) === firmId
      const other = str(detail.joined ? r.before?.firmId : r.after?.firmId)
      detail.otherFirm = other ? (firms.get(other) ?? null) : null
    }
    // A statement repriced follows the change of the firm's VAT regime: « Automatique » (v202).
    const actor: FirmHistoryActor = (r.action !== 'retro_statement.repriced' &&
      r.actorUserId &&
      actors.get(r.actorUserId)) || {
      type: 'system',
    }
    // A firm's person acting for a client: « Conseiller, pour Anne Santerre » (D3 v202, #851).
    const behalf = r.onBehalfOfHolderId ? holders.get(r.onBehalfOfHolderId) : undefined
    const forClient = actor.type === 'user' && behalf ? persons.get(behalf)?.name : undefined
    // A suspension's reason is its line's `after.reason` (« Suspendre le cabinet »).
    const reason =
      r.action === AGREEMENT_SUSPENDED
        ? (str(r.after?.reason) ?? r.reason)
        : REASONED.has(r.action)
          ? (r.reason ?? str(r.after?.reason) ?? null)
          : null
    push(
      {
        id: r.id,
        occurredAt: r.occurredAt.toISOString(),
        timed: true,
        action: r.action,
        kind,
        by: byOf(actor),
        source: r.source,
        actor,
        reason,
        subject: { type: r.subjectType, id: r.subjectId },
        detail,
        ...(forClient ? { forClient } : {}),
      },
      r.seq,
    )
    // A statement resumed by what lifted its hold (D3 v201: « Relevé … repris », Automatique).
    if (paid && (r.action === ATTESTATION_SENT || r.action === ACCOUNT_VERIFIED)) {
      for (const id of strings(r.after?.lifted) ?? []) {
        const s = statementOf.get(id)
        if (!s) continue
        push(
          derivedLine(RESUMED, {
            id: `${RESUMED}:${r.id}:${id}`,
            occurredAt: r.occurredAt.toISOString(),
            timed: true,
            kind: 'statements',
            by: 'auto',
            source: 'system',
            actor: { type: 'system' },
            reason: null,
            subject: { type: 'retro_statement', id },
            detail: {
              number: s.number,
              resumedBy: r.action === ATTESTATION_SENT ? 'attestation' : 'account',
              ...(r.action === ATTESTATION_SENT ? { year: num(r.after?.year) } : {}),
            },
          }),
          null,
        )
      }
    }
  }
  // The day each version came into force: no entry of the register, « Automatique ».
  const today = parisDay(now)
  for (const v of terms) {
    if (v.startsOn > today) continue
    const previous = terms.find((p) => p.version === v.version - 1)
    push(
      derivedLine(IN_FORCE, {
        id: `${IN_FORCE}:${v.id}`,
        occurredAt: `${v.startsOn}T00:00:00.000Z`,
        timed: false,
        kind: 'agreement',
        by: 'auto',
        source: 'agreement',
        actor: { type: 'system' },
        reason: null,
        subject: { type: 'distribution_terms', id: v.id },
        detail: {
          version: v.version,
          startsOn: v.startsOn,
          ...(previous?.endsOn
            ? { previousVersion: previous.version, previousEndsOn: previous.endsOn }
            : {}),
          ...(previous ? {} : { first: true }),
        },
      }),
      null,
    )
  }
  // Newest first; a day of effect before the lines of its day; then the register's order, a
  // derived line after its cause.
  out.sort(
    (a, b) =>
      b.line.occurredAt.localeCompare(a.line.occurredAt) ||
      (b.seq ?? Number.MAX_SAFE_INTEGER) - (a.seq ?? Number.MAX_SAFE_INTEGER) ||
      b.line.id.localeCompare(a.line.id),
  )
  return out
}

/** The lines whose reason the screen says: a refusal's, a suspension's. */
const REASONED = new Set([INVOICE_REFUSED, ACCOUNT_REFUSED, AGREEMENT_SUSPENDED])

function kindOf(r: Pick<Row, 'subjectType' | 'action'>): FirmHistoryKind | 'other' {
  if (r.subjectType === 'organisation') return ORGANISATION_ACTIONS[r.action] ?? 'other'
  if (r.subjectType === 'adviser_firm') return FIRM_ACTIONS[r.action] ?? 'other'
  if (r.subjectType === 'retro_statement') return 'statements'
  if (r.subjectType === 'invitation') return 'advisers'
  return 'clients'
}

const byOf = (actor: FirmHistoryActor): FirmHistoryBy =>
  actor.type === 'system' ? 'auto' : actor.audience === 'backoffice' ? 'onevest' : 'firm'

async function actorsOf(db: Database, firmId: string, ids: string[]) {
  const found = new Map<string, FirmHistoryActor>()
  if (ids.length === 0) return found
  const users = await db
    .select({
      id: t.appUser.id,
      name: t.appUser.displayName,
      audience: t.appUser.audience,
      civility: t.person.civility,
    })
    .from(t.appUser)
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(inArray(t.appUser.id, ids))
  const roles = await db
    .select({ userId: t.staffRole.userId, role: t.staffRole.role })
    .from(t.staffRole)
    .where(and(inArray(t.staffRole.userId, ids), sql`${t.staffRole.revokedAt} IS NULL`))
    .orderBy(t.staffRole.createdAt)
  const memberships = await db
    .select({ userId: t.firmMembership.userId, role: t.firmMembership.role })
    .from(t.firmMembership)
    .where(and(inArray(t.firmMembership.userId, ids), eq(t.firmMembership.adviserFirmId, firmId)))
  for (const u of users) {
    found.set(u.id, {
      type: 'user',
      id: u.id,
      name: u.name,
      audience: u.audience,
      civility: u.civility,
      staffRoles: roles.filter((r) => r.userId === u.id).map((r) => r.role),
      firmRole: memberships.find((m) => m.userId === u.id)?.role ?? null,
    })
  }
  return found
}

/** A person's name and the gender its words take (« ajoutée », « rattaché »). */
async function personNames(db: Database, ids: string[]) {
  const names = new Map<string, { name: string; gender: 'f' | 'm' | 'x' }>()
  if (ids.length === 0) return names
  const rows = await db
    .select({
      id: t.person.id,
      first: t.person.firstNames,
      last: t.person.lastName,
      civility: t.person.civility,
    })
    .from(t.person)
    .where(inArray(t.person.id, ids))
  for (const r of rows) {
    names.set(r.id, {
      name: [r.first, r.last].filter(Boolean).join(' '),
      gender: genderOf(r.civility),
    })
  }
  return names
}

/** A holder's person, for the name a client's line says. */
async function holderPersons(db: Database, ids: string[]) {
  const found = new Map<string, string>()
  if (ids.length === 0) return found
  const rows = await db
    .select({ id: t.holder.id, personId: t.holder.personId })
    .from(t.holder)
    .where(inArray(t.holder.id, ids))
  for (const r of rows) if (r.personId) found.set(r.id, r.personId)
  return found
}

async function userNames(db: Database, ids: string[]) {
  const names = new Map<string, { name: string; gender: 'f' | 'm' | 'x' }>()
  if (ids.length === 0) return names
  const rows = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName, civility: t.person.civility })
    .from(t.appUser)
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(inArray(t.appUser.id, [...new Set(ids)]))
  for (const r of rows) names.set(r.id, { name: r.name, gender: genderOf(r.civility) })
  return names
}

async function firmNames(db: Database, ids: string[]) {
  const names = new Map<string, string>()
  if (ids.length === 0) return names
  const rows = await db
    .select({ id: t.organisation.id, name: t.organisation.legalName })
    .from(t.organisation)
    .where(inArray(t.organisation.id, ids))
  for (const r of rows) names.set(r.id, r.name)
  return names
}

async function documentTitles(db: Database, ids: string[]) {
  const titles = new Map<string, string>()
  if (ids.length === 0) return titles
  const rows = await db
    .select({ id: t.document.id, title: t.document.title })
    .from(t.document)
    .where(inArray(t.document.id, ids))
  for (const r of rows) titles.set(r.id, r.title)
  return titles
}

/**
 * The firm's account now, its first four characters (« FR76 ») and last four: a line on the same
 * account says its start, an older one its end only (the register keeps no more).
 */
async function ibanStartOf(db: Database, firmId: string) {
  const [firm] = await db
    .select({ iban: t.organisation.billingIban })
    .from(t.organisation)
    .where(eq(t.organisation.id, firmId))
  const iban = firm?.iban?.replace(/\s+/g, '')
  return iban && iban.length > 8 ? { start: iban.slice(0, 4), end: iban.slice(-4) } : null
}

/** The firm's attestations received and not yet read by the middle office (« À lire »). */
async function unreadAttestations(db: Database, firmId: string) {
  const rows = await db
    .select({ id: t.qualityAttestation.id })
    .from(t.qualityAttestation)
    .where(
      and(
        eq(t.qualityAttestation.adviserFirmId, firmId),
        eq(t.qualityAttestation.status, 'sent'),
        sql`${t.qualityAttestation.reviewedAt} IS NULL`,
      ),
    )
  return new Set(rows.map((r) => r.id))
}
