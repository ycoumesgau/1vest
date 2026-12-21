import { EU_HIGH_RISK } from '@1vest/places'
import { and, desc, eq, inArray, lte } from 'drizzle-orm'
import { authorize, type Rights, readsSensitive } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { notFound, type Outcome, ok } from '../outcome'
import { bandBounds } from '../subscriptions/concentration'
import type { Tx } from '../write'
import { reviewPeriods } from './next-review'
import { fileSettings } from './parameters'
import { approvalBefore, sentUpdate } from './update'

/**
 * BO-41's risk grid (back-office PRD, BO-41 « Risk and decision » and « Demo grid of risk
 * factors » [V]; D3 v150 `BO-41-decision`, v181 `BO-41-mise-a-jour-decision`): each factor of the
 * grid read from the file, its origin, and the level the grid proposes. Compliance keeps that
 * level or another, with a reason (`approveFile`). The grid and the list of countries at risk are
 * house parameters of compliance (BO-94 « Conformité »); the client never sees them.
 */
export const RISK_GRID_PARAMETER = 'compliance.risk_grid'
export const RISK_COUNTRIES_PARAMETER = 'compliance.countries_at_risk'

export const RISK_EFFECTS = ['enhanced', 'enhanced_escalation', 'one_up', 'simplified'] as const
export type RiskEffect = (typeof RISK_EFFECTS)[number]
export type Vigilance = 'simplified' | 'standard' | 'enhanced'
export const VIGILANCE: readonly Vigilance[] = ['simplified', 'standard', 'enhanced']

/** The factors of a person's file, in the PRD's order (the rows of D3's table). */
export const PERSON_FACTORS = ['pep', 'screening', 'country', 'sector', 'payer_amount'] as const
/** An entity's own (BO-42, P1): in the grid BO-94 edits, not read from a person's file. */
export const ENTITY_FACTORS = ['entity_chain', 'regulated'] as const
export type RiskFactorCode = (typeof PERSON_FACTORS)[number] | (typeof ENTITY_FACTORS)[number]

/** The PRD's demo grid [V], to be validated by 1vest compliance. */
export const RISK_GRID_DEFAULT: Record<RiskFactorCode, RiskEffect> = {
  pep: 'enhanced',
  screening: 'enhanced_escalation',
  country: 'enhanced',
  sector: 'one_up',
  payer_amount: 'one_up',
  entity_chain: 'one_up',
  regulated: 'simplified',
}

/** The countries at risk by default: the EU's list (`EU_HIGH_RISK`, sections I to IV) [V]. */
export const RISK_COUNTRIES_DEFAULT: readonly string[] = EU_HIGH_RISK.map((c) => c.iso2)

const QFO2 = /^[A-Z]{2}$/

export const RISK_CHECKS: Record<string, (v: unknown) => Record<string, string> | null> = {
  [RISK_GRID_PARAMETER]: (v) => {
    const o = v as Record<string, unknown>
    const codes = Object.keys(RISK_GRID_DEFAULT)
    const ok =
      typeof o === 'object' &&
      o !== null &&
      !Array.isArray(o) &&
      Object.keys(o).length === codes.length &&
      codes.every((c) => (RISK_EFFECTS as readonly unknown[]).includes(o[c]))
    return ok ? null : { value: 'effect_per_factor' }
  },
  [RISK_COUNTRIES_PARAMETER]: (v) =>
    Array.isArray(v) &&
    v.length <= 250 &&
    v.every((c) => typeof c === 'string' && QFO2.test(c)) &&
    new Set(v).size === v.length
      ? null
      : { value: 'iso_country_codes' },
}

export type RiskSettings = {
  grid: Record<RiskFactorCode, RiskEffect>
  countries: readonly string[]
  sectorsAtRisk: readonly string[]
}

/** The grid's parameters as stored, each checked, the default where none is valid. */
export async function riskSettings(db: Database | Tx): Promise<RiskSettings> {
  const rows = await db
    .select({ key: t.parameter.key, value: t.parameter.value })
    .from(t.parameter)
    .where(inArray(t.parameter.key, Object.keys(RISK_CHECKS)))
  const valid = (key: string) => {
    const row = rows.find((r) => r.key === key)
    return row && RISK_CHECKS[key]?.(row.value) === null ? row.value : undefined
  }
  return {
    grid: (valid(RISK_GRID_PARAMETER) as RiskSettings['grid']) ?? RISK_GRID_DEFAULT,
    countries: (valid(RISK_COUNTRIES_PARAMETER) as string[]) ?? RISK_COUNTRIES_DEFAULT,
    sectorsAtRisk: (await fileSettings(db)).sectors.atRisk,
  }
}

/** Where a factor's result comes from, in data: the back office writes it in words. */
export type RiskOrigin =
  | {
      kind: 'pep'
      declaredOn: string | null
      confirmedOn: string | null
      screenedOn: string | null
    }
  | {
      kind: 'screening'
      screenedOn: string | null
      possible: number
      pending: number
      cleared: number
      clearedOn: string | null
      confirmed: number
      confirmedOn: string | null
      /** Who confirmed the latest match (« par Isabelle K. », D3 v185). */
      confirmedBy: string | null
    }
  | { kind: 'country'; residence: string | null; nationalities: string[] }
  | { kind: 'sector'; sector: string | null; declaredOn: string | null }
  | {
      kind: 'payer_amount'
      orders: number
      orderOn: string | null
      paid: boolean
      wealthDeclared: boolean
    }

export type RiskFactor = {
  code: (typeof PERSON_FACTORS)[number]
  raised: boolean
  effect: RiskEffect
  origin: RiskOrigin
  /** With an update: what the factor reads changed since the approved file. */
  changed?: boolean
}

export type RiskColumn = {
  proposed: Vigilance
  /** A raised factor whose effect asks for the escalation (« Renforcée, et escalade »). */
  escalation: boolean
  factors: RiskFactor[]
}

export type RiskRead = RiskColumn & {
  /** On an update: the approved file's grid, as of its approval (« Au 14/03/2024 »). */
  before: (RiskColumn & { asOf: string }) | null
  /** « Prochaine revue le … »: the review date an approval today would set, by level. */
  nextReview: Record<Vigilance, string>
}

type Block = {
  kind: string
  data: Record<string, unknown>
  createdAt: Date
  confirmedAt: Date | null
}

type Facts = {
  blocks: Map<string, Block>
  runs: {
    ranAt: Date
    hits: { decision: string; decidedAt: Date | null; decidedBy: string | null }[]
  }[]
  orders: { amount: number | null; signedAt: Date; paid: boolean; otherPayer: boolean }[]
}

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
const latest = (dates: (Date | null)[]) =>
  dates.filter((d): d is Date => d !== null).sort((a, b) => b.getTime() - a.getTime())[0] ?? null

/** The levels one above the other; `one_up` moves one step, never past enhanced. */
function up(level: Vigilance, steps: number): Vigilance {
  return VIGILANCE[Math.min(VIGILANCE.indexOf(level) + steps, VIGILANCE.length - 1)] as Vigilance
}

/**
 * The level the grid proposes: standard to start with; enhanced when a raised factor says so;
 * else one level up for each raised « Un niveau au-dessus »; simplified only when the one raised
 * factors all say so (an entity's, BO-42).
 */
export function proposeLevel(factors: Pick<RiskFactor, 'raised' | 'effect'>[]): Vigilance {
  const raised = factors.filter((f) => f.raised)
  if (raised.some((f) => f.effect === 'enhanced' || f.effect === 'enhanced_escalation')) {
    return 'enhanced'
  }
  const ups = raised.filter((f) => f.effect === 'one_up').length
  if (ups > 0) return up('standard', ups)
  if (raised.length > 0 && raised.every((f) => f.effect === 'simplified')) return 'simplified'
  return 'standard'
}

/** The factors of a person's file, read from its facts by the grid. */
export function personFactors(facts: Facts, settings: RiskSettings): RiskFactor[] {
  const data = (kind: string) => facts.blocks.get(kind)?.data ?? {}
  const pep = facts.blocks.get('pep_status')
  const screenedOn = day(latest(facts.runs.map((r) => r.ranAt)))
  const hits = facts.runs.flatMap((r) => r.hits)
  const cleared = hits.filter((h) => h.decision === 'cleared')
  const confirmed = hits.filter((h) => h.decision === 'confirmed')
  const identity = data('identity')
  const nationalities = Array.isArray(identity.nationalities)
    ? identity.nationalities.filter((c): c is string => typeof c === 'string')
    : []
  const address = (data('contact').address ?? {}) as Record<string, unknown>
  const residence = str(address.country)
  const wealthBlock = facts.blocks.get('wealth_and_source_of_funds')
  const wealth = wealthBlock?.data ?? {}
  const sector = str(wealth.sector)
  // « Montant hors de proportion avec le patrimoine déclaré »: the holder's signed orders, all
  // together, above the top of the net wealth she declared (INV-43). Not BO-21's line 11, whose
  // share of the least declared is a look of the middle office on one order, not a risk factor.
  const net = bandBounds(wealth.netWealthBand)
  const total = facts.orders.reduce((sum, o) => sum + (o.amount ?? 0), 0)
  const beyond = net !== null && net.high !== null && total > net.high
  const orders = [...facts.orders].sort((a, b) => b.signedAt.getTime() - a.signedAt.getTime())
  const effect = (code: RiskFactor['code']) => settings.grid[code]
  return [
    {
      code: 'pep',
      raised: pep?.data.isPep === true || pep?.data.closeToPep === true,
      effect: effect('pep'),
      origin: {
        kind: 'pep',
        declaredOn: day(pep?.createdAt),
        confirmedOn: day(pep?.confirmedAt),
        screenedOn,
      },
    },
    {
      code: 'screening',
      raised: confirmed.length > 0,
      effect: effect('screening'),
      origin: {
        kind: 'screening',
        screenedOn,
        possible: hits.length,
        pending: hits.filter((h) => h.decision === 'pending').length,
        cleared: cleared.length,
        clearedOn: day(latest(cleared.map((h) => h.decidedAt))),
        confirmed: confirmed.length,
        confirmedOn: day(latest(confirmed.map((h) => h.decidedAt))),
        confirmedBy:
          [...confirmed].sort(
            (a, b) => (b.decidedAt?.getTime() ?? 0) - (a.decidedAt?.getTime() ?? 0),
          )[0]?.decidedBy ?? null,
      },
    },
    {
      code: 'country',
      raised:
        (residence !== null && settings.countries.includes(residence)) ||
        nationalities.some((c) => settings.countries.includes(c)),
      effect: effect('country'),
      origin: { kind: 'country', residence, nationalities },
    },
    {
      code: 'sector',
      raised: sector !== null && settings.sectorsAtRisk.includes(sector),
      effect: effect('sector'),
      origin: { kind: 'sector', sector, declaredOn: day(wealthBlock?.createdAt) },
    },
    {
      code: 'payer_amount',
      raised: orders.some((o) => o.otherPayer) || beyond,
      effect: effect('payer_amount'),
      origin: {
        kind: 'payer_amount',
        orders: orders.length,
        orderOn: day(orders[0]?.signedAt),
        paid: orders.some((o) => o.paid),
        wealthDeclared: net !== null,
      },
    },
  ]
}

const column = (factors: RiskFactor[]): RiskColumn => ({
  proposed: proposeLevel(factors),
  escalation: factors.some((f) => f.raised && f.effect === 'enhanced_escalation'),
  factors,
})

/** What a factor reads, to tell whether an update changed it (dates aside). */
const read = (f: RiskFactor) => {
  const o = f.origin
  switch (o.kind) {
    case 'pep':
      return String(f.raised)
    case 'screening':
      return `${o.confirmed}`
    case 'country':
      return `${o.residence}|${[...o.nationalities].sort().join(',')}`
    case 'sector':
      return `${o.sector}`
    case 'payer_amount':
      return `${f.raised}`
  }
}

type FileRow = Pick<typeof t.investorFile.$inferSelect, 'id' | 'holderId' | 'status' | 'approvedAt'>

/**
 * The facts of a file: the blocks in force (`blocksAt`: those the approved file held before an
 * update opened at that time, else the current ones), its screening and the holder's orders,
 * up to `asOf` when given.
 */
async function factsOf(
  db: Database | Tx,
  file: FileRow,
  asOf: Date | null,
  blocksAt: Date | null,
): Promise<Facts> {
  const rows = await db
    .select({
      kind: t.fileBlock.kind,
      version: t.fileBlock.version,
      data: t.fileBlock.data,
      createdAt: t.fileBlock.createdAt,
      confirmedAt: t.fileBlock.confirmedByHolderAt,
      validatedAt: t.fileBlock.validatedAt,
      supersededAt: t.fileBlock.supersededAt,
    })
    .from(t.fileBlock)
    .where(eq(t.fileBlock.investorFileId, file.id))
    .orderBy(desc(t.fileBlock.version))
  const blocks = new Map<string, Block>()
  for (const r of rows) {
    if (blocks.has(r.kind)) continue
    const inForce =
      blocksAt === null
        ? r.supersededAt === null
        : // What 1vest held validated when the update opened: a version validated during the
          // update's review (« Valider le bloc ») is the update's, not the approved file's.
          r.createdAt.getTime() < blocksAt.getTime() &&
          (r.validatedAt === null || r.validatedAt.getTime() < blocksAt.getTime())
    if (inForce) {
      blocks.set(r.kind, {
        kind: r.kind,
        data: r.data,
        createdAt: r.createdAt,
        confirmedAt: r.confirmedAt,
      })
    }
  }
  const runRows = await db
    .select({
      id: t.screeningRun.id,
      ranAt: t.screeningRun.ranAt,
    })
    .from(t.screeningRun)
    .where(
      and(
        eq(t.screeningRun.investorFileId, file.id),
        ...(asOf ? [lte(t.screeningRun.ranAt, asOf)] : []),
      ),
    )
  const hitRows = runRows.length
    ? await db
        .select({
          runId: t.screeningHit.runId,
          decision: t.screeningHit.decision,
          decidedAt: t.screeningHit.decidedAt,
          decidedBy: t.screeningHit.decidedBy,
        })
        .from(t.screeningHit)
        .where(
          inArray(
            t.screeningHit.runId,
            runRows.map((r) => r.id),
          ),
        )
    : []
  const runs = runRows.map((r) => ({
    ranAt: r.ranAt,
    hits: hitRows
      .filter((h) => h.runId === r.id)
      // As of a date, a decision taken after it was still to take.
      .map((h) =>
        asOf && h.decidedAt && h.decidedAt.getTime() > asOf.getTime()
          ? { decision: 'pending', decidedAt: null, decidedBy: null }
          : { decision: h.decision as string, decidedAt: h.decidedAt, decidedBy: h.decidedBy },
      ),
  }))
  const subs = await db
    .select({
      id: t.subscription.id,
      amount: t.subscription.amount,
      signedAt: t.subscription.signedAt,
      status: t.subscription.status,
    })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, file.holderId))
  // Her orders that stand: one refused or cancelled no longer weighs on her wealth.
  const signed = subs.filter(
    (s): s is typeof s & { signedAt: Date } =>
      s.signedAt !== null &&
      s.status !== 'rejected' &&
      s.status !== 'cancelled' &&
      (asOf === null || s.signedAt.getTime() <= asOf.getTime()),
  )
  const payments = signed.length
    ? await db
        .select({
          subscriptionId: t.payment.subscriptionId,
          receivedAt: t.payment.receivedAt,
          mismatchReason: t.payment.mismatchReason,
        })
        .from(t.payment)
        .where(
          and(
            inArray(
              t.payment.subscriptionId,
              signed.map((s) => s.id),
            ),
            eq(t.payment.direction, 'incoming'),
          ),
        )
    : []
  const by = (at: Date | null) => at !== null && (asOf === null || at.getTime() <= asOf.getTime())
  const orders = signed.map((s) => {
    const own = payments.filter((p) => p.subscriptionId === s.id && by(p.receivedAt))
    return {
      amount: s.amount,
      signedAt: s.signedAt,
      paid: own.length > 0,
      otherPayer: own.some((p) => p.mismatchReason === 'payer'),
    }
  })
  return { blocks, runs, orders }
}

/**
 * The grid of a file now, and on an update the grid of the approved file beside it. A person's
 * file only: an entity's is BO-42's (P1).
 */
export async function fileRisk(
  db: Database | Tx,
  file: FileRow,
  settings?: RiskSettings,
): Promise<{ now: RiskColumn; before: (RiskColumn & { asOf: string }) | null }> {
  const s = settings ?? (await riskSettings(db))
  const now = personFactors(await factsOf(db, file, null, null), s)
  const update = await sentUpdate(db, file, ['submitted', 'in_review', 'info_requested'])
  // The update's submission clears the approval columns (a new review, 8.1): the approved file is
  // the one of its last approval before the update was sent, as its history tells it.
  // Never the columns: during the update's own second look they hold its first approval.
  const approvedAt = update ? await approvalBefore(db, file.id, update.sentAt) : null
  if (!update || !approvedAt) return { now: column(now), before: null }
  const then = personFactors(await factsOf(db, file, approvedAt, update.since), s)
  return {
    now: column(now.map((f, i) => ({ ...f, changed: read(f) !== read(then[i] as RiskFactor) }))),
    before: { ...column(then), asOf: approvedAt.toISOString() },
  }
}

/** GET …/files/{id}/risk: compliance's alone (« Jamais montré au client »). */
export async function getRisk(
  db: Database,
  rights: Rights,
  fileId: string,
): Promise<Outcome<RiskRead>> {
  const decision = await authorize(db, rights, 'file.read', { kind: 'investor_file', id: fileId })
  if (!decision.allowed || !readsSensitive(rights)) return notFound()
  const [row] = await db
    .select({
      id: t.investorFile.id,
      holderId: t.investorFile.holderId,
      status: t.investorFile.status,
      approvedAt: t.investorFile.approvedAt,
      personId: t.holder.personId,
    })
    .from(t.investorFile)
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .where(eq(t.investorFile.id, fileId))
  if (!row?.personId) return notFound()
  const { now, before } = await fileRisk(db, row)
  const periods = await reviewPeriods(db)
  const at = (years: number) => {
    const next = new Date()
    next.setUTCFullYear(next.getUTCFullYear() + years)
    return next.toISOString().slice(0, 10)
  }
  return ok({
    ...now,
    before,
    nextReview: {
      simplified: at(periods.simplified),
      standard: at(periods.standard),
      enhanced: at(periods.enhanced),
    },
  })
}
