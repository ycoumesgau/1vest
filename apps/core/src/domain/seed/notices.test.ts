import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { withDemoStandIns } from '../documents/demo-store'
import { memoryStorage } from '../documents/storage'
import { toMicro, unitsFor } from '../payments/centralisation'
import { seedRows } from './index'
import { seedNoticeKey } from './notice-keys'
import { loadSeedNotices, SEED_NOTICES_FILE, seedNoticePdf, seedNotices } from './notices'

const notices = seedNotices()

/** `SEED_NOTICES_WRITE=1` writes the pin from what this code renders, then checks it as usual. */
if (process.env.SEED_NOTICES_WRITE === '1') {
  const pins: Record<string, { sha256: string; sizeBytes: number; pageCount: number }> = {}
  for (const n of notices) {
    const pdf = await seedNoticePdf(n.facts)
    pins[n.order.id as string] = {
      sha256: pdf.sha256,
      sizeBytes: pdf.sizeBytes,
      pageCount: pdf.pageCount,
    }
  }
  writeFileSync(SEED_NOTICES_FILE, `${JSON.stringify({ notices: pins }, null, 2)}\n`)
}
const pinned = loadSeedNotices().notices

describe('the seeded orders’ « avis d’opéré » (#919)', () => {
  it('one for each order that issued units, and none for any other', () => {
    const rows = seedRows({}, { today: '2026-12-08' })
    const orders = rows.filter(([table]) => table === t.subscription).flatMap(([, r]) => r) as {
      id: string
      status: string
    }[]
    const issued = orders.filter((o) => o.status === 'units_issued').map((o) => o.id)
    expect(issued.length).toBe(28)
    expect(notices.map((n) => n.order.id).sort()).toEqual([...issued].sort())
    expect(Object.keys(pinned).sort()).toEqual([...issued].sort())
    const docs = rows.filter(([table]) => table === t.document).flatMap(([, r]) => r) as {
      subscriptionId?: string
      category: string
    }[]
    const filed = docs.filter((d) => d.category === 'contract_note').map((d) => d.subscriptionId)
    expect([...filed].sort()).toEqual([...issued].sort())
  })

  it('says what the seed holds: its matched transfer, between the signature and the centralisation', () => {
    for (const { order, facts } of notices) {
      const ref = order.reference
      expect(facts.method, ref).toBe('transfer')
      const received = facts.receivedAt?.toISOString().slice(0, 10) ?? ''
      const signed = facts.signedAt?.toISOString().slice(0, 10) ?? ''
      expect(signed < received && received < facts.centralisation, ref).toBe(true)
      // The units it issued are worth no more than the amount, by less than one unit's price.
      // Its units are the centralisation's: the amount ÷ the NAV, rounded down (#919).
      expect(unitsFor(facts.amount, facts.unitDecimals, toMicro(facts.nav.value)), ref).toEqual({
        unitsScaled: facts.unitsScaled,
        remainder: facts.remainder,
      })
      expect(facts.received, ref).toBe(facts.amount + facts.fee)
      expect(facts.leftScaled >= facts.unitsScaled, ref).toBe(true)
      expect(facts.iban?.includes('0000'), ref).toBe(true)
    }
  })

  it('names Camille Vasseur’s VCE 3 order as D1 (suite) v11 draws hers, from what the seed holds', () => {
    const vce = notices.filter(
      (n) =>
        n.facts.holder &&
        'lastName' in n.facts.holder &&
        n.facts.holder.lastName === 'Vasseur' &&
        n.facts.fund === '1vest Capital Europe 3',
    )
    expect(vce.length).toBeGreaterThan(0)
    for (const { facts } of vce) {
      expect(facts.channel).toMatchObject({ kind: 'advised', firm: 'Hélianthe Patrimoine' })
      expect(facts.manager).toBe('1vest Asset Management')
      expect(facts.isin).toBe('FR1V63091634')
      expect(facts.custodian).toBe(null)
    }
  })

  it('renders to the bytes the seed pinned, on one page each', async () => {
    for (const n of notices) {
      const pdf = await seedNoticePdf(n.facts)
      expect(pinned[n.order.id as string], n.order.reference).toEqual({
        sha256: pdf.sha256,
        sizeBytes: pdf.sizeBytes,
        pageCount: 1,
      })
    }
  })

  it('puts a notice in the bucket the first time it is read, and nothing for a wrong digest', async () => {
    const store = memoryStorage()
    const first = notices[0]
    const id = first?.order.id as string
    const pin = pinned[id]
    const key = seedNoticeKey(id, pin?.sha256 ?? '')
    const bytes = await withDemoStandIns(store).read(key)
    expect(bytes?.length).toBe(pin?.sizeBytes)
    expect(store.objects.has(key)).toBe(true)
    const wrong = seedNoticeKey(id, '0'.repeat(64))
    expect(await withDemoStandIns(store).read(wrong)).toBe(null)
    expect(store.objects.has(wrong)).toBe(false)
  })
})
