import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { listDocuments } from '../reads'
import { seedId } from '../seed/ids'
import { type Kit, openKit, user, value } from '../test-kit'
import { isSeedDocumentKey, withSeedDocuments } from './seed-documents'
import { downloadUrl } from './service'
import {
  CALL_NOTICE_CATEGORY,
  DISTRIBUTION_NOTICE_CATEGORY,
  eventNoticeFacts,
  fundReportFacts,
  renderEventNotice,
  renderFundReport,
} from './simulated-fund-documents'
import { renderFundTerms, termsFacts } from './simulated-fund-terms'
import { memoryStorage } from './storage'

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
})
afterAll(async () => {
  await kit.close()
})

const LP2_VIE = seedId('holder', 'lp2-vie')
const LP3 = seedId('holder', 'lp3-entity')
const GROWTH = seedId('fund', 'onevest-scale-up-fund-iv')
const PLANETARY = seedId('fund', 'onevest-climate-transition-fund')
const EPD8 = seedId('fund', 'onevest-direct-lending-viii')

const renderers = {
  form: async () => null,
  statement: async () => null,
  eventNotice: (holder: string, entitlement: string) =>
    renderEventNotice(kit.db, holder, entitlement),
  fundReport: (fund: string, asOf: string) => renderFundReport(kit.db, fund, asOf),
  fundTerms: (fund: string, shareClassId: string | null) =>
    renderFundTerms(
      kit.db,
      fund,
      shareClassId ? { kind: 'kid', shareClassId } : { kind: 'regulation' },
    ),
}

const docsOf = async (holderId: string) => {
  const w = await kit.as(holderId === LP2_VIE ? user('lp2-admin') : user('lp3-contact'), 'investor')
  return {
    w,
    docs: value(await listDocuments(kit.db, w.rights, holderId)) as unknown as {
      id: string
      category: string
      fundId: string | null
      fundEventId: string | null
    }[],
  }
}

describe('the documents of the simulated institutional funds', () => {
  it('gives each LP the notice of every call or distribution confirmed, and none of another fund', async () => {
    const rows = await kit.db
      .select({
        fundId: t.document.fundId,
        holderId: t.document.holderId,
        category: t.document.category,
        storageKey: t.document.storageKey,
        fundEventId: t.document.fundEventId,
      })
      .from(t.document)
      .where(inArray(t.document.category, [CALL_NOTICE_CATEGORY, DISTRIBUTION_NOTICE_CATEGORY]))
    // The simulated institutional funds; VYC and VYO, simulated in part, are retail.
    const ids = new Set([GROWTH, EPD8, PLANETARY])
    expect(rows.length > 0).toBe(true)
    for (const r of rows) {
      expect(ids.has(r.fundId ?? '')).toBe(true)
      expect(isSeedDocumentKey(r.storageKey)).toBe(true)
    }
    // Scale-up IV's confirmed call reaches LP 2; VDL VIII's paid calls and distribution LP 3.
    expect(rows.some((r) => r.fundId === GROWTH && r.holderId === LP2_VIE)).toBe(true)
    expect(
      rows.filter((r) => r.fundId === EPD8 && r.holderId === LP3).map((r) => r.category),
    ).toEqual(expect.arrayContaining([CALL_NOTICE_CATEGORY, DISTRIBUTION_NOTICE_CATEGORY]))
    // Every simulated fund has its report.
    const reports = await kit.db
      .select({ fundId: t.document.fundId, storageKey: t.document.storageKey })
      .from(t.document)
      .where(and(eq(t.document.category, 'periodic_report'), inArray(t.document.fundId, [...ids])))
    expect(new Set(reports.map((r) => r.fundId))).toEqual(ids)
    for (const r of reports) expect(isSeedDocumentKey(r.storageKey)).toBe(true)
  })

  it('lists LP 2’s notice and renders it as a PDF at its first download', async () => {
    const { w, docs } = await docsOf(LP2_VIE)
    const notice = docs.find((d) => d.category === CALL_NOTICE_CATEGORY && d.fundId === GROWTH)
    expect(notice !== undefined).toBe(true)
    const memory = memoryStorage()
    const store = withSeedDocuments(memory, renderers)
    value(await downloadUrl(kit.db, w, store, notice?.id ?? ''))
    const [row] = await kit.db
      .select({ storageKey: t.document.storageKey })
      .from(t.document)
      .where(eq(t.document.id, notice?.id ?? ''))
    expect(
      memory.objects
        .get(row?.storageKey ?? '')
        ?.subarray(0, 4)
        .toString(),
    ).toBe('%PDF')
  })

  it('renders each simulated fund’s report, and none for a fund that is not simulated', async () => {
    const [report] = await kit.db
      .select({ periodEnd: t.document.periodEnd })
      .from(t.document)
      .where(and(eq(t.document.category, 'periodic_report'), eq(t.document.fundId, PLANETARY)))
    const asOf = report?.periodEnd ?? ''
    const bytes = await renderFundReport(kit.db, PLANETARY, asOf)
    expect(
      Buffer.from(bytes ?? [])
        .subarray(0, 4)
        .toString(),
    ).toBe('%PDF')
    expect(await renderFundReport(kit.db, seedId('fund', 'onevest-capital-europe-3'), asOf)).toBe(
      null,
    )
  })

  it('renders no notice for another holder’s entitlement, nor for one of a fund not simulated', async () => {
    const [mine] = await kit.db
      .select({ id: t.eventEntitlement.id })
      .from(t.eventEntitlement)
      .where(eq(t.eventEntitlement.holderId, LP3))
      .limit(1)
    expect(await renderEventNotice(kit.db, LP2_VIE, mine?.id ?? '')).toBe(null)
    const [real] = await kit.db
      .select({ id: t.eventEntitlement.id, holderId: t.eventEntitlement.holderId })
      .from(t.eventEntitlement)
      .innerJoin(t.fundEvent, eq(t.fundEvent.id, t.eventEntitlement.fundEventId))
      .innerJoin(t.fund, eq(t.fund.id, t.fundEvent.fundId))
      .where(eq(t.fund.simulated, false))
      .limit(1)
    expect(real !== undefined).toBe(true)
    expect(await renderEventNotice(kit.db, real?.holderId ?? '', real?.id ?? '')).toBe(null)
  })

  it('files nothing on VYC and VYO, simulated in part but retail funds', async () => {
    const retail = ['vyc-onevest-yield-credit', 'vyo-onevest-yield-opportunities'].map((code) =>
      seedId('fund', code),
    )
    const rows = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(inArray(t.document.fundId, retail), eq(t.document.source, 'generated')))
    expect(rows.length).toBe(0)
    for (const fund of retail) expect(await renderFundReport(kit.db, fund, '2026-09-30')).toBe(null)
  })

  it('reports only what the fund held by the quarter’s end', async () => {
    const [report] = await kit.db
      .select({ periodEnd: t.document.periodEnd })
      .from(t.document)
      .where(and(eq(t.document.category, 'periodic_report'), eq(t.document.fundId, EPD8)))
      .then((rows) => rows.filter((r) => r.periodEnd !== null))
    const asOf = report?.periodEnd ?? ''
    // VDL VIII has a confirmed call due after it, and the bound must leave it out.
    const later = await kit.db
      .select({ id: t.fundEvent.id })
      .from(t.fundEvent)
      .where(and(eq(t.fundEvent.fundId, EPD8), eq(t.fundEvent.status, 'confirmed')))
    expect(later.length > 0).toBe(true)
    const facts = await fundReportFacts(kit.db, EPD8, asOf)
    expect((facts?.events.length ?? 0) > 0).toBe(true)
    for (const e of facts?.events ?? []) expect(e.dueDate <= asOf).toBe(true)
    expect((facts?.navs.length ?? 0) > 0).toBe(true)
    for (const n of facts?.navs ?? []) expect(n.date <= asOf).toBe(true)
    // A NAV entered after the quarter's end (BO-62) is not the report's.
    const [cls] = await kit.db
      .select({ id: t.shareClass.id })
      .from(t.shareClass)
      .where(eq(t.shareClass.fundId, EPD8))
    await kit.db
      .transaction(async (tx) => {
        await tx.insert(t.nav).values({
          shareClassId: cls?.id ?? '',
          date: '2099-12-31',
          value: '1.000000',
          source: 'simulated',
        })
        const after = await fundReportFacts(tx as never, EPD8, asOf)
        expect(after?.navs.map((n) => n.date)).toEqual(facts?.navs.map((n) => n.date))
        tx.rollback()
      })
      .catch((e: unknown) => {
        if (!String(e).includes('Rollback')) throw e
      })
  })

  it('issues no notice before its event is confirmed', async () => {
    const [line] = await kit.db
      .select({ id: t.eventEntitlement.id, eventId: t.fundEvent.id, status: t.fundEvent.status })
      .from(t.eventEntitlement)
      .innerJoin(t.fundEvent, eq(t.fundEvent.id, t.eventEntitlement.fundEventId))
      .where(and(eq(t.eventEntitlement.holderId, LP2_VIE), eq(t.fundEvent.fundId, GROWTH)))
      .limit(1)
    expect((await eventNoticeFacts(kit.db, LP2_VIE, line?.id ?? '')) !== null).toBe(true)
    await kit.db
      .transaction(async (tx) => {
        await tx
          .update(t.fundEvent)
          .set({ status: 'announced', confirmedAt: null })
          .where(eq(t.fundEvent.id, line?.eventId ?? ''))
        expect(await eventNoticeFacts(tx as never, LP2_VIE, line?.id ?? '')).toBe(null)
        tx.rollback()
      })
      .catch((e: unknown) => {
        if (!String(e).includes('Rollback')) throw e
      })
  })
})

describe('the rules and key information documents of the simulated institutional funds', () => {
  it('files each simulated fund’s rules and one key information document per class, in the catalogue', async () => {
    for (const fund of [GROWTH, PLANETARY, EPD8]) {
      const classes = await kit.db
        .select({ id: t.shareClass.id })
        .from(t.shareClass)
        .where(eq(t.shareClass.fundId, fund))
      const rows = await kit.db
        .select({
          category: t.document.category,
          shareClassId: t.document.shareClassId,
          visibility: t.document.visibility,
        })
        .from(t.document)
        .where(
          and(eq(t.document.fundId, fund), inArray(t.document.category, ['regulation', 'kid'])),
        )
      expect(rows.filter((r) => r.category === 'regulation' && !r.shareClassId).length).toBe(1)
      expect(
        rows
          .filter((r) => r.category === 'kid')
          .map((r) => r.shareClassId)
          .sort(),
      ).toEqual(classes.map((c) => c.id).sort())
      expect(rows.every((r) => r.visibility === 'catalogue')).toBe(true)
    }
  })

  it('renders them at their first read, and nothing for a fund not simulated or a class of another', async () => {
    const [kid] = await kit.db
      .select({ storageKey: t.document.storageKey, shareClassId: t.document.shareClassId })
      .from(t.document)
      .where(and(eq(t.document.fundId, GROWTH), eq(t.document.category, 'kid')))
    const memory = memoryStorage()
    const store = withSeedDocuments(memory, renderers)
    expect(isSeedDocumentKey(kid?.storageKey ?? '')).toBe(true)
    expect((await store.read(kid?.storageKey ?? ''))?.subarray(0, 4).toString()).toBe('%PDF')
    const rules = await termsFacts(kit.db, GROWTH, { kind: 'regulation' })
    expect(rules?.classes.length).toBeGreaterThan(0)
    const vce3 = seedId('fund', 'onevest-capital-europe-3')
    expect(await renderFundTerms(kit.db, vce3, { kind: 'regulation' })).toBe(null)
    expect(
      await renderFundTerms(kit.db, PLANETARY, {
        kind: 'kid',
        shareClassId: kid?.shareClassId ?? '',
      }),
    ).toBe(null)
    for (const code of ['vyc-onevest-yield-credit', 'vyo-onevest-yield-opportunities'])
      expect(await renderFundTerms(kit.db, seedId('fund', code), { kind: 'regulation' })).toBe(null)
  })
})
