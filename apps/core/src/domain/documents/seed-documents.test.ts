import { describe, expect, it } from 'vitest'
import { seedRows } from '../seed'
import { seedId } from '../seed/ids'
import { signedFormRows } from '../seed/signed-forms'
import { FORM_CATEGORY } from '../signing/form'
import {
  isSeedDocumentKey,
  seedFormKey,
  seedStatementKey,
  withSeedDocuments,
} from './seed-documents'
import { memoryStorage } from './storage'

const HOLDER = seedId('holder', 'client-1')
const ORDER = seedId('subscription', 'x')

describe('the signed forms of the seed’s orders (D1 `Documents`)', () => {
  it('renders one at its first read, writes it under its key, then serves the bucket’s', async () => {
    const store = memoryStorage()
    const objects = store.objects
    const asked: string[] = []
    const served = withSeedDocuments(store, {
      form: async (holder, order) => {
        asked.push(`${holder}/${order}`)
        return new Uint8Array([37, 80, 68, 70])
      },
      statement: async () => null,
      eventNotice: async () => null,
      fundReport: async () => null,
      fundTerms: async () => null,
    })
    const key = seedFormKey(HOLDER, ORDER)
    expect((await served.read(key))?.length).toBe(4)
    expect(objects.has(key)).toBe(true)
    expect((await served.signedUrl(key, 60)).includes(key)).toBe(true)
    await served.read(key)
    expect(asked).toEqual([`${HOLDER}/${ORDER}`])
  })

  it('leaves any other key to the bucket, and writes nothing for an order it does not render', async () => {
    const store = memoryStorage()
    const objects = store.objects
    const served = withSeedDocuments(store, {
      form: async () => null,
      statement: async () => null,
      eventNotice: async () => null,
      fundReport: async () => null,
      fundTerms: async () => null,
    })
    expect(await served.read(seedFormKey(HOLDER, ORDER))).toBe(null)
    expect(await served.read(`holders/${HOLDER}/${ORDER}`)).toBe(null)
    expect(await served.read(`holders/${HOLDER}/seed-form/../${ORDER}.pdf`)).toBe(null)
    expect(await served.read(seedStatementKey(HOLDER, '2026-06-30'))).toBe(null)
    // Only a whole key: one that holds a seed key inside it is the bucket's.
    expect(isSeedDocumentKey(seedFormKey(HOLDER, ORDER))).toBe(true)
    expect(isSeedDocumentKey(`x/${seedFormKey(HOLDER, ORDER)}`)).toBe(false)
    expect(isSeedDocumentKey(`${seedStatementKey(HOLDER, '2026-06-30')}.bak`)).toBe(false)
    expect(objects.size).toBe(0)
  })

  it('files a row for each order a person signed, none for an entity’s or an unsigned one', () => {
    const rows = seedRows({ DEMO_MAILBOX: 'demo@example.test' })
    const of = (name: string) =>
      rows
        .filter(
          ([table]) =>
            (table as unknown as Record<symbol, string>)[Symbol.for('drizzle:Name')] === name,
        )
        .flatMap(([, r]) => r)
    const subs = of('subscription')
    const holders = of('holder')
    const forms = signedFormRows({ subscriptions: subs, holders } as Parameters<
      typeof signedFormRows
    >[0])
    const people = new Set(holders.filter((h) => h.personId).map((h) => h.id))
    const signed = subs.filter(
      (s) => s.status === 'units_issued' && s.signedAt && people.has(s.holderId),
    )
    expect(forms.length).toBe(signed.length)
    expect(forms.length).toBeGreaterThan(0)
    // Client 1's orders among them: « Mes documents » is not empty (owner's test, 8 December).
    expect(forms.some((f) => f.holderId === HOLDER)).toBe(true)
    for (const f of forms) {
      expect(f.category).toBe(FORM_CATEGORY)
      expect(f.storageKey).toBe(seedFormKey(f.holderId as string, f.subscriptionId as string))
    }
  })

  it('files client 1’s statements at each quarter end, none for an entity', () => {
    const rows = seedRows({ DEMO_MAILBOX: 'demo@example.test' })
    const docs = rows
      .filter(
        ([table]) =>
          (table as unknown as Record<symbol, string>)[Symbol.for('drizzle:Name')] === 'document',
      )
      .flatMap(([, r]) => r) as { holderId?: string; category?: string; periodEnd?: string }[]
    const statements = docs.filter((d) => d.category === 'statement')
    expect(
      statements
        .filter((d) => d.holderId === HOLDER)
        .map((d) => d.periodEnd)
        .sort(),
    ).toEqual(['2026-06-30', '2026-09-30'])
    const entities = new Set(
      rows
        .filter(
          ([table]) =>
            (table as unknown as Record<symbol, string>)[Symbol.for('drizzle:Name')] === 'holder',
        )
        .flatMap(([, r]) => r as { id: string; personId?: string | null }[])
        .filter((h) => !h.personId)
        .map((h) => h.id),
    )
    expect(statements.some((d) => entities.has(d.holderId ?? ''))).toBe(false)
  })
})
