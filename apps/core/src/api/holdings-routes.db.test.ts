import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { memoryStorage } from '../domain/documents/storage'
import type { ReadHolding } from '../domain/holdings/import'
import { seedId } from '../domain/seed/ids'
import { useLater, useStorage } from './domain'
import { useHoldingsReader, useTranslator } from './holdings-engines'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * BO-63's routes ask the machine for the English after their answer (#437 step 2c, #533): an
 * addition or a correction that sends a French alone, never a correction that leaves the
 * activity as it is. The translator is the test's; the work after the answer is held here.
 */
let kit: RouteKit
let token: string
const QP2020 = seedId('fund', 'qorval-patrimoine-2020')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
const storage = memoryStorage()
/** A report of the test: eight lines, each with its French, the weights a share of NAV. */
const READ: ReadHolding[] = Array.from({ length: 8 }, (_, i) => ({
  name: `Société ${i + 1}`,
  sector: null,
  country: null,
  weightBp: 100 * (i + 1),
  activity: `Activité numéro ${i + 1}`,
  page: 3,
  pageLast: null,
  doubt: null,
}))
const queued: (() => Promise<void>)[] = []
const asked: string[] = []

beforeAll(async () => {
  kit = await openRoutes()
  token = await kit.signIn('bo-middle', 'backoffice')
  useLater((task) => queued.push(task))
  useStorage(storage)
  useHoldingsReader({
    async report() {
      return {
        asOf: '2026-06-30',
        basis: 'nav',
        basisPage: 3,
        basisText: 'en % de l’actif net',
        lines: READ,
      }
    },
  })
  useTranslator({
    async translate(french) {
      asked.push(french)
      return `EN: ${french}`
    },
  })
})
afterAll(async () => {
  useLater(undefined)
  useStorage(undefined)
  useHoldingsReader(undefined)
  useTranslator(undefined)
  await kit.close()
})

const drain = async () => {
  const tasks = queued.splice(0)
  for (const task of tasks) await task()
  return tasks.length
}
const lineOf = async (name: string) => {
  const [row] = await kit.db
    .select()
    .from(t.fundHolding)
    .where(and(eq(t.fundHolding.fundId, QP2020), eq(t.fundHolding.name, name)))
  if (!row) throw new Error(`no line ${name}`)
  return row
}

describe('BO-63: the machine translation after the answer', () => {
  it('translates a correction’s French alone, and not a correction of the name', async () => {
    const line = await lineOf('Pryocland Games')
    const corrected = await kit.call(
      'PATCH',
      '[audience]/holdings/[id]',
      { audience: 'backoffice', id: line.id },
      { token, body: { activity: { fr: 'Jeux mobiles' } } },
    )
    expect(corrected.status).toBe(200)
    expect(corrected.body.translation).toBe('running')
    // A second correction, of the name only, while the English is awaited: not asked twice.
    const renamed = await kit.call(
      'PATCH',
      '[audience]/holdings/[id]',
      { audience: 'backoffice', id: line.id },
      { token, body: { name: 'Homa' } },
    )
    expect(renamed.status).toBe(200)
    expect(await drain()).toBe(1)
    expect(asked).toEqual(['Jeux mobiles'])
    const [now] = await kit.db.select().from(t.fundHolding).where(eq(t.fundHolding.id, line.id))
    expect(now?.activity).toEqual({ fr: 'Jeux mobiles', en: 'EN: Jeux mobiles' })
  })

  it('translates a line added with its French alone; one added with its English is not asked', async () => {
    const [doc] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(eq(t.document.fundId, QP2020), eq(t.document.category, 'periodic_report')))
    asked.length = 0
    for (const activity of [{ fr: 'Robotique' }, { fr: 'Drones', en: 'Drones' }]) {
      const added = await kit.call(
        'POST',
        '[audience]/funds/[id]/holdings',
        { audience: 'backoffice', id: QP2020 },
        {
          token,
          body: { name: activity.fr, asOf: '2026-06-30', sourceDocumentId: doc?.id, activity },
        },
      )
      expect(added.status, activity.fr).toBe(201)
    }
    expect(await drain()).toBe(1)
    expect(asked).toEqual(['Robotique'])
  })
})

describe('BO-63: a report read, then kept, through its routes', () => {
  it('reads after the answer, and translates every line kept, more than run at once', async () => {
    const [doc] = await kit.db
      .select()
      .from(t.document)
      .where(and(eq(t.document.fundId, VCE3), eq(t.document.category, 'periodic_report')))
    if (!doc) throw new Error('no report')
    await storage.write?.(doc.storageKey, Buffer.from('%PDF-1.7\n% report\n'))
    const started = await kit.call(
      'POST',
      '[audience]/funds/[id]/holdings/imports',
      { audience: 'backoffice', id: VCE3 },
      { token, body: { documentId: doc.id } },
    )
    expect(started.status).toBe(202)
    // The reading runs after the answer.
    expect(await drain()).toBe(1)
    asked.length = 0
    const kept = await kit.call(
      'POST',
      '[audience]/funds/[id]/holdings/imports/[reading]/keep',
      { audience: 'backoffice', id: VCE3, reading: started.body.id as string },
      // The basis the person checked reaches the core (D3 v158).
      { token, body: { basis: 'portfolio_value' } },
    )
    expect(kept.status).toBe(200)
    expect(kept.body).toMatchObject({ kept: 8, asOf: '2026-06-30' })
    expect(await drain()).toBe(1)
    expect(asked.sort()).toEqual(READ.map((l) => l.activity).sort())
    const lines = await kit.db
      .select()
      .from(t.fundHolding)
      .where(and(eq(t.fundHolding.fundId, VCE3), eq(t.fundHolding.asOf, '2026-06-30')))
    expect(lines.length).toBe(8)
    expect(
      lines.filter((l) => l.weightBp !== null).every((l) => l.weightBasis === 'portfolio_value'),
    ).toBe(true)
    expect(lines.every((l) => l.activity?.en === `EN: ${l.activity?.fr}`)).toBe(true)
  })
})
