import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { DOCUMENT_READ } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { getFund } from '../reads/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { addHolding, correctHolding, fundHoldings, HOLDING_DELETED } from './holdings'
import {
  abandonImport,
  basesRead,
  type HoldingsEngine,
  IMPORT_ABANDONED,
  IMPORT_KEPT,
  IMPORT_READ,
  IMPORT_RUNNING_MS,
  importOf,
  keepImport,
  type ReadHolding,
  runImport,
  startImport,
} from './import'

/**
 * BO-63 « Importer un fichier » (D3 v151, #437 step 2c, #533) on the seed: a report of the fund
 * read by an engine of the test, the lines read waiting in the timeline, then kept in place of
 * their date's lines, or abandoned. Nothing changes the fund's lines before « Garder ».
 */
let kit: Kit
const QP2020 = seedId('fund', 'qorval-patrimoine-2020')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const line = (name: string, more: Partial<ReadHolding> = {}): ReadHolding => ({
  name,
  sector: null,
  country: null,
  weightBp: null,
  activity: null,
  page: 3,
  pageLast: null,
  doubt: null,
  ...more,
})
const READ = [
  line('Wilavald', {
    sector: 'Smart City',
    country: 'Allemagne',
    weightBp: 1850,
    activity: 'Technologies de véhicules autonomes',
    pageLast: 4,
    doubt: 'weight_chart',
  }),
  line('Elvecland', { sector: 'Smart City', country: 'France', weightBp: 1140 }),
  line('Agrivane', { sector: 'Marketplace' }),
]
const engine = (
  lines: ReadHolding[] = READ,
  asOf: string | null = '2026-06-30',
  basis: 'nav' | 'portfolio_value' | 'portfolio_cost' | null = 'portfolio_value',
): HoldingsEngine => ({
  async report(scan) {
    expect(scan.mimeType).toBe('application/pdf')
    return basis
      ? { asOf, basis, basisPage: 3, basisText: 'en % de la valeur du portefeuille', lines }
      : { asOf, basis, basisPage: null, basisText: null, lines }
  },
})
const broken: HoldingsEngine = {
  async report() {
    throw new Error('provider down')
  },
}

/** The fund's reports, each with its key, the bytes put in the test's bucket. */
async function reportOf(fundId: string, kind = 'periodic_report') {
  const [doc] = await kit.db
    .select()
    .from(t.document)
    .where(and(eq(t.document.fundId, fundId), eq(t.document.category, kind)))
    .orderBy(asc(t.document.title))
  if (!doc) throw new Error(`no ${kind} for ${fundId}`)
  await kit.storage.write(doc.storageKey, Buffer.from('%PDF-1.7'), 'application/pdf', true)
  return doc
}

const read = async (
  fundId: string,
  documentId: string,
  with_: HoldingsEngine | null = engine(),
) => {
  const w = await kit.middle()
  const started = value(await startImport(kit.db, w, fundId, { documentId }))
  await runImport(kit.db, w, kit.storage, with_, fundId, {
    id: started.id,
    documentId: started.documentId,
  })
  return started.id
}

const linesAt = (fundId: string, asOf: string) =>
  kit.db
    .select()
    .from(t.fundHolding)
    .where(and(eq(t.fundHolding.fundId, fundId), eq(t.fundHolding.asOf, asOf)))
    .orderBy(asc(t.fundHolding.position))

describe('BO-63 import: « Lire le document »', () => {
  it('reads a report of the fund, under fund.manage, the reading logged on the fund', async () => {
    const doc = await reportOf(QP2020)
    const w = await kit.middle()
    const started = value(await startImport(kit.db, w, QP2020, { documentId: doc.id }))
    expect(started.documentId).toBe(doc.id)
    // While it runs, BO-63 says so; the lines do not change.
    expect(await importOf(kit.db, QP2020)).toMatchObject({ id: started.id, state: 'reading' })
    expect(refusal(await startImport(kit.db, w, QP2020, { documentId: doc.id }))).toMatchObject({
      status: 409,
      error: 'wrong_status',
    })
    const [spent] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, DOCUMENT_READ),
          eq(t.timelineEvent.subjectType, 'fund'),
          eq(t.timelineEvent.subjectId, QP2020),
        ),
      )
    expect(spent?.visibleToClient).toBe('no')
    expect(spent?.after).toEqual({ readingId: started.id, documentId: doc.id })
    await runImport(kit.db, w, kit.storage, engine(), QP2020, {
      id: started.id,
      documentId: doc.id,
    })
    const waiting = await importOf(kit.db, QP2020)
    // The basis with where it is read: « Lu page 3 du document : « … » » (D3 v158).
    expect(waiting).toMatchObject({
      state: 'read',
      asOf: '2026-06-30',
      basis: { basis: 'portfolio_value', page: 3, text: 'en % de la valeur du portefeuille' },
    })
    if (waiting?.state !== 'read') throw new Error('not read')
    expect(waiting.lines.map((l) => l.name)).toEqual(['Wilavald', 'Elvecland', 'Agrivane'])
    expect(waiting.lines[0]).toMatchObject({ weightBp: 1850, pageLast: 4, doubt: 'weight_chart' })
    // « Ces lignes remplacent les 24 lignes au 30/06/2026 … Aucune n'a été corrigée à la main ».
    expect(waiting.replaces).toMatchObject({
      count: 24,
      corrected: 0,
      added: 0,
      documentId: doc.id,
    })
    expect(waiting.replaces.importedAt).not.toBeNull()
    // The card of the same report says it too: « Déjà importé le … », the seed's lines' date.
    const before = value(
      await fundHoldings(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), QP2020),
    )
    expect(before.documents.find((d) => d.id === doc.id)?.keptAt).toBe(waiting.replaces.importedAt)
    expect((await linesAt(QP2020, '2026-06-30')).length).toBe(24)
    value(await abandonImport(kit.db, w, QP2020, started.id))
    expect(await importOf(kit.db, QP2020)).toBeNull()
  })

  it('refuses another fund’s document, a document that is not a report, and an older report', async () => {
    const w = await kit.middle()
    const other = await reportOf(VCE3)
    expect(refusal(await startImport(kit.db, w, QP2020, { documentId: other.id }))).toMatchObject({
      status: 400,
      fields: { documentId: 'not_of_fund' },
    })
    const [rules] = await kit.db
      .select()
      .from(t.document)
      .where(and(eq(t.document.fundId, VCE3), eq(t.document.category, 'regulation')))
    expect(
      refusal(await startImport(kit.db, w, VCE3, { documentId: rules?.id as string })),
    ).toMatchObject({ fields: { documentId: 'not_of_fund' } })
    const annual = await reportOf(VCE3, 'annual_report')
    await kit.db
      .update(t.document)
      .set({ periodEnd: '2023-06-30' })
      .where(eq(t.document.id, annual.id))
    expect(refusal(await startImport(kit.db, w, VCE3, { documentId: annual.id }))).toMatchObject({
      fields: { documentId: 'before_report' },
    })
    expect(refusal(await startImport(kit.db, w, VCE3, {}))).toMatchObject({
      fields: { documentId: 'required' },
    })
    // A report that is not a PDF is not sent to be read.
    const scan = await reportOf(QP2020)
    await kit.db.update(t.document).set({ mimeType: 'image/png' }).where(eq(t.document.id, scan.id))
    try {
      expect(refusal(await startImport(kit.db, w, QP2020, { documentId: scan.id }))).toMatchObject({
        fields: { documentId: 'not_pdf' },
      })
    } finally {
      await kit.db
        .update(t.document)
        .set({ mimeType: scan.mimeType })
        .where(eq(t.document.id, scan.id))
    }
    expect(
      refusal(await startImport(kit.db, w, VCE3, { documentId: other.id, at: 1 })),
    ).toMatchObject({ fields: { at: 'unknown' } })
  })

  it('is 404 for compliance and an adviser', async () => {
    const doc = await reportOf(QP2020)
    for (const [who, audience] of [
      [PEOPLE.compliance, 'backoffice'],
      [PEOPLE.adviser, 'partner'],
    ] as const) {
      const w = await kit.as(who, audience)
      expect(refusal(await startImport(kit.db, w, QP2020, { documentId: doc.id }))).toEqual({
        ok: false,
        status: 404,
      })
    }
  })

  it('says nothing was read when the engine fails, finds no table, or never answers', async () => {
    const doc = await reportOf(QP2020)
    await read(QP2020, doc.id, broken)
    expect(await importOf(kit.db, QP2020)).toMatchObject({ state: 'empty' })
    const [result] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, IMPORT_READ))
      .orderBy(sql`${t.timelineEvent.seq} DESC`)
      .limit(1)
    expect(result?.after).toMatchObject({ outcome: 'unavailable', lines: [] })
    await read(QP2020, doc.id, engine([]))
    expect(await importOf(kit.db, QP2020)).toMatchObject({ state: 'empty' })
    // A reading lost on the way (the function stopped): running, then nothing read.
    const w = await kit.middle()
    value(await startImport(kit.db, w, QP2020, { documentId: doc.id }))
    expect(await importOf(kit.db, QP2020)).toMatchObject({ state: 'reading' })
    const later = new Date(Date.now() + IMPORT_RUNNING_MS + 1000)
    expect(await importOf(kit.db, QP2020, later)).toMatchObject({ state: 'empty' })
    // And once lost, another may start.
    const lost = await kit.as(PEOPLE.middle, 'backoffice', later)
    const again = value(await startImport(kit.db, lost, QP2020, { documentId: doc.id }))
    value(await abandonImport(kit.db, lost, QP2020, again.id))
  })

  it('stops at the day’s cap of readings', async () => {
    const doc = await reportOf(QP2020)
    await setLimit(kit.db, 'demo.readings_per_day', 0)
    try {
      const w = await kit.as(PEOPLE.admin, 'backoffice')
      expect(refusal(await startImport(kit.db, w, QP2020, { documentId: doc.id }))).toMatchObject({
        status: 429,
        error: 'daily_cap',
        feature: 'readings',
      })
    } finally {
      await setLimit(kit.db, 'demo.readings_per_day', null)
    }
  })
})

describe('BO-63 import: « Garder les N lignes »', () => {
  it('replaces the lines of the date, in the report’s order, each line replaced logged', async () => {
    const doc = await reportOf(QP2020)
    const before = await linesAt(QP2020, '2026-06-30')
    const id = await read(QP2020, doc.id)
    const w = await kit.middle()
    const kept = value(await keepImport(kit.db, w, QP2020, id, {}, { today: '2026-12-02' }))
    expect(kept).toMatchObject({ kept: 3, asOf: '2026-06-30' })
    const now = await linesAt(QP2020, '2026-06-30')
    expect(now.map((l) => [l.name, l.position])).toEqual([
      ['Wilavald', 1],
      ['Elvecland', 2],
      ['Agrivane', 3],
    ])
    // The weights take the basis the report states.
    expect(now[0]).toMatchObject({
      weightBp: 1850,
      weightBasis: 'portfolio_value',
      sourceDocumentId: doc.id,
      sourcePage: 3,
      sourcePageLast: 4,
      country: 'Allemagne',
      // The French alone: the machine translates the English after the answer.
      activity: { fr: 'Technologies de véhicules autonomes' },
      activityEnByHand: false,
    })
    // What the report does not print stays empty.
    expect(now[2]).toMatchObject({
      weightBp: null,
      weightBasis: null,
      country: null,
      activity: null,
    })
    expect(kept.ids.sort()).toEqual(now.map((l) => l.id).sort())
    const deleted = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, HOLDING_DELETED),
          inArray(
            t.timelineEvent.subjectId,
            before.map((b) => b.id),
          ),
        ),
      )
    expect(deleted.length).toBe(24)
    expect(deleted.every((d) => d.visibleToClient === 'no' && d.reason === 'import')).toBe(true)
    const [mark] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.action, IMPORT_KEPT), eq(t.timelineEvent.subjectId, QP2020)))
    // The basis read, kept as read: not the person's.
    expect(mark?.after).toMatchObject({
      readingId: id,
      documentId: doc.id,
      kept: 3,
      basis: 'portfolio_value',
      basisRead: 'portfolio_value',
    })
    expect(Object.hasOwn(mark?.after as object, 'basisBy')).toBe(false)
    // BO-63 lists them, imported, with the report « Déjà importé le … »; nothing waits.
    const listed = value(
      await fundHoldings(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), QP2020),
    )
    expect(listed.items.map((i) => i.name)).toEqual(['Wilavald', 'Elvecland', 'Agrivane'])
    expect(listed.items.every((i) => i.added === null)).toBe(true)
    expect(listed.items[0]?.translation).toBe('running')
    expect(listed.import).toBeNull()
    expect(listed.documents.find((d) => d.id === doc.id)?.keptAt).not.toBeNull()
    // INV-31's companies show the French while the English is missing.
    const fund = value(await getFund(kit.db, await kit.rights(PEOPLE.client, 'investor'), QP2020))
    expect(fund.holdings?.items[0]?.activity).toEqual({
      fr: 'Technologies de véhicules autonomes',
      en: 'Technologies de véhicules autonomes',
    })
    // Kept once: neither kept again nor abandoned.
    expect(refusal(await keepImport(kit.db, w, QP2020, id))).toMatchObject({ status: 409 })
    expect(refusal(await abandonImport(kit.db, w, QP2020, id))).toMatchObject({ status: 409 })
  })

  it('keeps only the latest reading, read, at a date not before the lines nor after today', async () => {
    const doc = await reportOf(VCE3)
    const w = await kit.middle()
    const first = await read(VCE3, doc.id)
    const second = await read(VCE3, doc.id, engine([]))
    // An older reading of the fund is superseded (#533); one of another fund, unknown.
    for (const act of [keepImport, abandonImport])
      expect(refusal(await act(kit.db, w, VCE3, first))).toMatchObject({
        status: 409,
        error: 'wrong_status',
        current: 'superseded',
      })
    expect(refusal(await keepImport(kit.db, w, QP2020, first))).toMatchObject({ status: 404 })
    expect(refusal(await keepImport(kit.db, w, VCE3, second))).toMatchObject({
      status: 409,
      error: 'wrong_status',
    })
    // Weights with no basis printed: not kept, whatever basis the date's lines had (rule 9).
    const unstated = await read(VCE3, doc.id, engine(READ, '2026-06-30', null))
    expect(refusal(await keepImport(kit.db, w, VCE3, unstated))).toMatchObject({
      fields: { basis: 'unknown' },
    })
    // A day that does not exist is no date: nothing is kept at it.
    const impossible = await read(VCE3, doc.id, engine(READ, '2026-02-30'))
    expect(await importOf(kit.db, VCE3)).toMatchObject({ state: 'read', asOf: null })
    expect(
      refusal(await keepImport(kit.db, w, VCE3, impossible, {}, { today: '2026-12-02' })),
    ).toMatchObject({ fields: { asOf: 'unknown' } })
    value(await abandonImport(kit.db, w, VCE3, impossible))
    const past = await read(VCE3, doc.id, engine(READ, '2025-12-31'))
    expect(refusal(await keepImport(kit.db, w, VCE3, past))).toMatchObject({
      fields: { asOf: 'before_report' },
    })
    const future = await read(VCE3, doc.id, engine(READ, '2027-06-30'))
    expect(
      refusal(await keepImport(kit.db, w, VCE3, future, {}, { today: '2026-12-02' })),
    ).toMatchObject({ fields: { asOf: 'future' } })
    // A refused keep changes nothing, and the reading can still be abandoned.
    expect((await linesAt(VCE3, '2026-06-30')).length).toBeGreaterThan(3)
    value(await abandonImport(kit.db, w, VCE3, future))
    const [gone] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, IMPORT_ABANDONED))
      .orderBy(sql`${t.timelineEvent.seq} DESC`)
      .limit(1)
    expect(gone?.after).toEqual({ readingId: future, documentId: doc.id })
  })

  it('counts the lines a person corrected or added that keeping would replace', async () => {
    const doc = await reportOf(VCE3)
    const w = await kit.middle()
    // Two lines whose table order (position) is not their names' order: named in table order.
    const held = await linesAt(VCE3, '2026-06-30')
    const first = held.find((l, i) => held.slice(i + 1).some((m) => m.name < l.name))
    const second = held.find((m, j) => first && j > held.indexOf(first) && m.name < first.name)
    if (!first || !second) throw new Error('no two lines out of name order')
    value(await correctHolding(kit.db, w, second.id, { sector: 'Services aux entreprises' }))
    value(await correctHolding(kit.db, w, first.id, { sector: 'Services aux entreprises' }))
    const hand = value(
      await addHolding(kit.db, w, VCE3, {
        name: 'Ajoutée à la main',
        asOf: '2026-06-30',
        sourceDocumentId: doc.id,
      }),
    )
    // Added, then corrected (D3 v154): still one line, named once.
    value(await correctHolding(kit.db, w, hand.id, { sector: 'Services aux entreprises' }))
    const id = await read(VCE3, doc.id)
    const waiting = await importOf(kit.db, VCE3)
    if (waiting?.state !== 'read') throw new Error('not read')
    // « dont 2 retouchées à la main »: neither « rien de votre travail ne se perd ».
    expect(waiting.replaces).toMatchObject({ corrected: 2, added: 1 })
    // « Vorilore et Tanizor ont été corrigées à la main » (D3 v157, 1): by name.
    expect(waiting.replaces.correctedNames).toEqual([first.name, second.name])
    // « Vorilore, Tanizor, Elvecland et 2 autres » (D3 v159, 7): the added line too, in table order.
    expect(waiting.replaces.retouchedNames).toEqual([first.name, second.name, 'Ajoutée à la main'])
    expect(waiting.replaces.retouchedNames.length).toBe(
      waiting.replaces.corrected + waiting.replaces.added,
    )
    expect(waiting.replaces.count).toBe((await linesAt(VCE3, '2026-06-30')).length)
    value(await abandonImport(kit.db, w, VCE3, id))
  })

  it('names an added line in its table place, not after the corrected ones (D3 v159, 7)', async () => {
    const doc = await reportOf(VCE3)
    const w = await kit.middle()
    // An added line need not be last: a date moved onto another keeps its place (`asOf` is
    // correctable). Its place is set here directly, ahead of every imported line.
    const moved = value(
      await addHolding(kit.db, w, VCE3, {
        name: 'Déplacée',
        asOf: '2026-06-30',
        sourceDocumentId: doc.id,
      }),
    )
    await kit.db.update(t.fundHolding).set({ position: 0 }).where(eq(t.fundHolding.id, moved.id))
    const held = await linesAt(VCE3, '2026-06-30')
    // The last imported line (an earlier test added one at the end).
    const last = held.filter((l) => l.id !== moved.id && l.name !== 'Ajoutée à la main').at(-1)
    if (!last) throw new Error('no imported line')
    value(await correctHolding(kit.db, w, last.id, { sector: 'Services aux entreprises' }))
    const id = await read(VCE3, doc.id)
    const waiting = await importOf(kit.db, VCE3)
    if (waiting?.state !== 'read') throw new Error('not read')
    const names = waiting.replaces.retouchedNames
    // Before the corrected last line, though corrected names come first in `correctedNames`.
    expect(names.indexOf('Déplacée') >= 0).toBe(true)
    expect(names.indexOf('Déplacée') < names.indexOf(last.name)).toBe(true)
    value(await abandonImport(kit.db, w, VCE3, id))
  })

  it('is 404 for compliance', async () => {
    const doc = await reportOf(VCE3)
    const id = await read(VCE3, doc.id)
    const w = await kit.compliance()
    expect(refusal(await keepImport(kit.db, w, VCE3, id))).toEqual({ ok: false, status: 404 })
    expect(refusal(await abandonImport(kit.db, w, VCE3, id))).toEqual({ ok: false, status: 404 })
    value(await abandonImport(kit.db, await kit.middle(), VCE3, id))
  })

  it('keeps the basis the person checks, else the one read (D3 v158)', async () => {
    const w = await kit.middle()
    const lastMark = async (fundId: string) => {
      const [mark] = await kit.db
        .select({ after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(and(eq(t.timelineEvent.action, IMPORT_KEPT), eq(t.timelineEvent.subjectId, fundId)))
        .orderBy(sql`${t.timelineEvent.seq} DESC`)
        .limit(1)
      return mark?.after as Record<string, unknown>
    }
    // A basis logged without its page and words (before they were asked for) is not one read.
    const vce = await reportOf(VCE3)
    const unplaced: HoldingsEngine = {
      async report() {
        return { asOf: '2026-06-30', basis: 'nav', basisPage: null, basisText: null, lines: READ }
      },
    }
    const old = await read(VCE3, vce.id, unplaced)
    expect(await importOf(kit.db, VCE3)).toMatchObject({ state: 'read', basis: null })
    expect(refusal(await keepImport(kit.db, w, VCE3, old))).toMatchObject({
      fields: { basis: 'unknown' },
    })
    value(await abandonImport(kit.db, w, VCE3, old))
    // Weights read without a basis: the person names it, and the line says so.
    const unstated = await read(VCE3, vce.id, engine(READ, '2026-06-30', null))
    const waiting = await importOf(kit.db, VCE3)
    expect(waiting).toMatchObject({ state: 'read', basis: null })
    expect(refusal(await keepImport(kit.db, w, VCE3, unstated, { basis: 'cost' }))).toMatchObject({
      fields: { basis: 'invalid' },
    })
    expect(refusal(await keepImport(kit.db, w, VCE3, unstated, { weights: 'nav' }))).toMatchObject({
      fields: { weights: 'unknown' },
    })
    value(await keepImport(kit.db, w, VCE3, unstated, { basis: 'nav' }, { today: '2026-12-02' }))
    const named = await linesAt(VCE3, '2026-06-30')
    expect(named.filter((l) => l.weightBp !== null).map((l) => l.weightBasis)).toEqual([
      'nav',
      'nav',
    ])
    expect(await lastMark(VCE3)).toMatchObject({
      basis: 'nav',
      basisRead: null,
      basisBy: 'person',
    })
    // A basis read and changed by the person: theirs is kept, and the line says so.
    const ip = await reportOf(QP2020)
    const changed = await read(QP2020, ip.id)
    value(await keepImport(kit.db, w, QP2020, changed, { basis: 'nav' }, { today: '2026-12-02' }))
    expect((await linesAt(QP2020, '2026-06-30'))[0]?.weightBasis).toBe('nav')
    expect(await lastMark(QP2020)).toMatchObject({
      basis: 'nav',
      basisRead: 'portfolio_value',
      basisBy: 'person',
    })
    // What the date's report gave stays the one read, not the person's (D3 v157 base-etats 2).
    expect((await basesRead(kit.db, QP2020)).get('2026-06-30')).toBe('portfolio_value')
    expect((await basesRead(kit.db, VCE3)).get('2026-06-30')).toBeUndefined()
    // The same basis as read is the reading's; and without a weight, no basis is kept.
    const same = await read(QP2020, ip.id)
    value(
      await keepImport(
        kit.db,
        w,
        QP2020,
        same,
        { basis: 'portfolio_value' },
        { today: '2026-12-02' },
      ),
    )
    expect(Object.hasOwn(await lastMark(QP2020), 'basisBy')).toBe(false)
    const bare = await read(QP2020, ip.id, engine([line('Sans poids')], '2026-06-30', null))
    value(await keepImport(kit.db, w, QP2020, bare, { basis: 'nav' }, { today: '2026-12-02' }))
    expect((await linesAt(QP2020, '2026-06-30'))[0]?.weightBasis).toBeNull()
    const mark = await lastMark(QP2020)
    expect(mark).toMatchObject({ basis: null, basisRead: null })
    expect(Object.hasOwn(mark, 'basisBy')).toBe(false)
    // The latest reading read none: an older reading's basis does not come back.
    expect((await basesRead(kit.db, QP2020)).has('2026-06-30')).toBe(false)
  })
})
