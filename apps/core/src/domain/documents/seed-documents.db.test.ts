import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { listDocuments } from '../reads'
import { seedId } from '../seed/ids'
import { renderSeededForm } from '../signing/service'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import { withSeedDocuments } from './seed-documents'
import { seedRenderers } from './seed-renderers'
import { downloadUrl } from './service'
import { memoryStorage } from './storage'

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
})
afterAll(async () => {
  await kit.close()
})

const CLIENT = seedId('holder', 'client-1')

describe('the signed forms of the seed’s orders in « Mes documents » (D1 `Documents`)', () => {
  it('lists client 1’s, one per order she signed, and renders one at its first download', async () => {
    const w = await kit.as(PEOPLE.client, 'investor')
    const docs = value(await listDocuments(kit.db, w.rights, CLIENT)) as unknown as {
      id: string
      category: string
      subscriptionId: string | null
    }[]
    const forms = docs.filter((d) => d.category === 'subscription_form')
    const orders = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(and(eq(t.subscription.holderId, CLIENT), eq(t.subscription.status, 'units_issued')))
    expect(forms.length).toBe(orders.length)
    expect(forms.length).toBeGreaterThan(0)

    const memory = memoryStorage()
    // The renderers `core` serves with (`api/domain.ts`).
    const store = withSeedDocuments(
      memory,
      seedRenderers(() => kit.db),
    )
    const [doc] = await kit.db
      .select()
      .from(t.document)
      .where(eq(t.document.id, forms[0]?.id ?? ''))
    value(await downloadUrl(kit.db, w, store, doc?.id ?? ''))
    const bytes = memory.objects.get(doc?.storageKey ?? '')
    expect(bytes?.subarray(0, 4).toString()).toBe('%PDF')
  })

  it('renders none for an order of another holder', async () => {
    const [order] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, CLIENT))
    expect(
      await renderSeededForm(kit.db, seedId('holder', 'client-delorme'), order?.id ?? ''),
    ).toBe(null)
  })
})
