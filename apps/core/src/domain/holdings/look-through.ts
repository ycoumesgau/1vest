import { and, asc, inArray, isNull, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { holdersRead } from '../access/report-readers'
import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'
import { ok } from '../outcome'
import { listPositions } from '../reads/positions'

/**
 * INV-22 « Vue par transparence » (#437, step 2): the companies and transactions a holder holds
 * through their funds, as each fund's latest report publishes them (BO-63's data), grouped by name
 * across funds (« À travers deux fonds »), sorted by estimated exposure.
 *
 * The exposure is an estimate (« Votre exposition est une estimation »): the line's weight times
 * the value of the holder's position in the fund at its latest NAV, when the weight is a share of
 * the fund's net assets or of its portfolio's value (option C, chosen by the owner on #437,
 * 13 December 2026; PRD 10, 9.3). A share of the portfolio's cost is not a value: its line reads
 * « Non estimée », as D1 v241 draws it. Claire's look-through tool reads the same rule.
 */

/** The bases that give an estimate (option C): not `portfolio_cost`. */
export const ESTIMATED_BASES: readonly string[] = ['nav', 'portfolio_value']

/** Euro cents: the position's value in cents times a weight in basis points. */
export const estimate = (valueCents: number, weightBp: number | null, basis: string | null) =>
  weightBp !== null && basis !== null && ESTIMATED_BASES.includes(basis)
    ? Math.round((valueCents * weightBp) / 10_000)
    : null

type Held = { fund: { id: string; name: string }; valueCents: number; navDate: string | null }

export type LookThroughLine = {
  name: string
  isCodeName: boolean
  sector: string | null
  country: string | null
  /** The sum of the estimates of its funds, in euro cents; null when none gives one. */
  exposureCents: number | null
  funds: {
    fund: { id: string; name: string }
    weightBp: number | null
    weightBasis: string | null
    exposureCents: number | null
    asOf: string
    page: number | null
    pageLast: number | null
    documentId: string | null
  }[]
}

/**
 * The look-through of a holder, for whoever reads their positions (`holder.read`, as INV-20). A
 * source document is given only when the session may read it.
 */
export async function lookThrough(
  db: Executor,
  rights: Rights,
  holderId: string,
  input: { today?: string } = {},
) {
  const read = await listPositions(db, rights, holderId, input)
  if (!read.ok) return read
  const held = new Map<string, Held>()
  for (const p of read.value.positions) {
    if (p.unitsScaled <= 0) continue
    const e = held.get(p.fund.id) ?? {
      fund: { id: p.fund.id, name: p.fund.name },
      valueCents: 0,
      navDate: null,
    }
    e.valueCents += p.value
    const nav = p.nav?.date ?? null
    if (nav && (!e.navDate || nav > e.navDate)) e.navDate = nav
    held.set(p.fund.id, e)
  }
  const fundIds = [...held.keys()]
  const latest = fundIds.length
    ? await db
        .select({ fundId: t.fundHolding.fundId, asOf: sql<string>`max(${t.fundHolding.asOf})` })
        .from(t.fundHolding)
        .where(inArray(t.fundHolding.fundId, fundIds))
        .groupBy(t.fundHolding.fundId)
    : []
  const rows = latest.length
    ? await db
        .select()
        .from(t.fundHolding)
        .where(
          sql`(${t.fundHolding.fundId}, ${t.fundHolding.asOf}) IN (${sql.join(
            latest.map((l) => sql`(${l.fundId}::uuid, ${l.asOf}::date)`),
            sql`, `,
          )})`,
        )
        .orderBy(sql`${t.fundHolding.position} ASC NULLS LAST`, asc(t.fundHolding.name))
    : []
  const docIds = [...new Set(rows.flatMap((r) => (r.sourceDocumentId ? [r.sourceDocumentId] : [])))]
  const docs = docIds.length
    ? await db
        .select({ id: t.document.id, title: t.document.title })
        .from(t.document)
        .where(inArray(t.document.id, docIds))
    : []
  const readable = new Map<string, string>()
  for (const d of docs) {
    if ((await authorize(db, rights, 'document.read', { kind: 'document', id: d.id })).allowed)
      readable.set(d.id, d.title)
  }

  const byName = new Map<string, LookThroughLine>()
  for (const r of rows) {
    const h = held.get(r.fundId)
    if (!h) continue
    // One line per name across funds; a code name is a fund's own (two funds' « Projet A » are
    // two transactions).
    const name = r.name.trim().toLocaleLowerCase('fr')
    const key = r.isCodeName ? `${r.fundId}:${name}` : name
    const line = byName.get(key) ?? {
      name: r.name,
      isCodeName: r.isCodeName,
      sector: null,
      country: null,
      exposureCents: null,
      funds: [],
    }
    line.sector ??= r.sector
    line.country ??= r.country
    const exposure = estimate(h.valueCents, r.weightBp, r.weightBasis)
    if (exposure !== null) line.exposureCents = (line.exposureCents ?? 0) + exposure
    line.funds.push({
      fund: h.fund,
      weightBp: r.weightBp,
      weightBasis: r.weightBasis,
      exposureCents: exposure,
      asOf: r.asOf,
      page: r.sourcePage,
      pageLast: r.sourcePageLast,
      documentId:
        r.sourceDocumentId && readable.has(r.sourceDocumentId) ? r.sourceDocumentId : null,
    })
    byName.set(key, line)
  }
  const lines = [...byName.values()].sort(
    (a, b) =>
      (b.exposureCents ?? -1) - (a.exposureCents ?? -1) || a.name.localeCompare(b.name, 'fr'),
  )

  // A fund whose report names no line (D1 v241): its sectors' date if it publishes only those,
  // else the date of its latest report.
  const bare = fundIds.filter((id) => !rows.some((r) => r.fundId === id))
  const sectors = bare.length
    ? await db
        .select({ fundId: t.fundSector.fundId, asOf: sql<string>`max(${t.fundSector.asOf})` })
        .from(t.fundSector)
        .where(inArray(t.fundSector.fundId, bare))
        .groupBy(t.fundSector.fundId)
    : []
  // A report on one share class counts only for who reads it (#868): never a date of a report
  // the holder or the session could not open.
  const reportRows = bare.length
    ? await db
        .select({
          id: t.document.id,
          fundId: t.document.fundId,
          shareClassId: t.document.shareClassId,
          periodEnd: t.document.periodEnd,
        })
        .from(t.document)
        .where(
          and(
            inArray(t.document.fundId, bare),
            inArray(t.document.category, ['annual_report', 'periodic_report']),
            inArray(t.document.visibility, ['catalogue', 'fund_holders']),
            isNull(t.document.deletedAt),
            sql`${t.document.periodEnd} IS NOT NULL`,
          ),
        )
    : []
  const reports: { fundId: string | null; asOf: string }[] = []
  for (const r of reportRows) {
    // The view is one holder's: a class's report dates it when this holder reads it (#868), by
    // the units a firm reads for an adviser. The session reads this holder, so it reads the
    // report through them: no second check would refuse what this one lets through.
    if (r.shareClassId && !(await holdersRead(db, [holderId], r.id, rights.audience === 'partner')))
      continue
    const seen = reports.find((x) => x.fundId === r.fundId)
    const asOf = r.periodEnd as string
    if (!seen) reports.push({ fundId: r.fundId, asOf })
    else if (asOf > seen.asOf) seen.asOf = asOf
  }

  // « Ce que couvre cette vue »: each fund held, in the portfolio's order, what its report names.
  const coverage = [...held.values()].map((h) => {
    const of = rows.filter((r) => r.fundId === h.fund.id)
    const doc = of.find((r) => r.sourceDocumentId)?.sourceDocumentId ?? null
    return {
      fund: h.fund,
      lines: of.length,
      codeNames: of.length > 0 && of.every((r) => r.isCodeName),
      asOf: of[0]?.asOf ?? null,
      document: doc && readable.has(doc) ? { id: doc, title: readable.get(doc) as string } : null,
      sectorsAsOf: sectors.find((x) => x.fundId === h.fund.id)?.asOf ?? null,
      reportAsOf: reports.find((x) => x.fundId === h.fund.id)?.asOf ?? null,
    }
  })

  const weights = rows.filter((r) => held.has(r.fundId)).map((r) => r.asOf)
  const navs = [...held.values()].flatMap((h) => (h.navDate ? [h.navDate] : []))
  const range = (xs: string[]) => {
    const sorted = [...xs].sort()
    return sorted.length ? { from: sorted[0] as string, to: sorted.at(-1) as string } : null
  }
  return ok({
    lines,
    coverage,
    documents: [...readable].map(([id, title]) => ({ id, title })),
    weightsAsOf: range(weights),
    valuesAsOf: range(navs),
  })
}
