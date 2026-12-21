import { createHash } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import { DEMO_KID_SOURCE, withStandIns } from './demo-kid'
import { downloadUrl } from './service'
import { memoryStorage } from './storage'

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
})
afterAll(async () => {
  await kit.close()
})

const standIn = async (fund: string, code: string) => {
  const [doc] = await kit.db
    .select()
    .from(t.document)
    .where(
      and(eq(t.document.shareClassId, shareClassId(fund, code)), eq(t.document.category, 'kid')),
    )
  return doc
}

describe('the stand-in DIC in the bucket (owner, 7 December 2026)', () => {
  it('is rendered at its first download under its row, with the digest the row holds', async () => {
    const doc = await standIn('onevest-momentum-europe-2026', 'A')
    expect(doc?.source).toBe(DEMO_KID_SOURCE)
    const memory = memoryStorage()
    const { url } = value(
      await downloadUrl(
        kit.db,
        await kit.as(PEOPLE.client, 'investor'),
        withStandIns(memory),
        doc?.id ?? '',
      ),
    )
    expect(url.includes(doc?.storageKey ?? '-')).toBe(true)
    const bytes = memory.objects.get(doc?.storageKey ?? '')
    expect(bytes && createHash('sha256').update(bytes).digest('hex')).toBe(doc?.sha256)
  })

  it('has its row brought back to the bytes this code renders by the next seed', async () => {
    const before = await standIn('vyc-onevest-yield-credit', 'A2')
    await kit.db
      .update(t.document)
      .set({ sha256: '0'.repeat(64), storageKey: 'generic/old.pdf', title: 'kept' })
      .where(eq(t.document.id, before?.id ?? ''))
    await seed(kit.db, { DEMO_MAILBOX: 'demo.mailbox@example.test' })
    const after = await standIn('vyc-onevest-yield-credit', 'A2')
    expect([after?.sha256, after?.storageKey, after?.title]).toEqual([
      before?.sha256,
      before?.storageKey,
      'kept',
    ])
  })

  it('is deleted by the next seed once its class has the manager’s own DIC (VYC A1)', async () => {
    // A database seeded before 7 December 2026 evening holds VYC A1's stand-in.
    const old = seedId('document', 'vyc-onevest-yield-credit:demo-kid:LU1V53302050')
    const a2 = await standIn('vyc-onevest-yield-credit', 'A2')
    if (!a2) throw new Error('VYC A2 has no stand-in')
    const { id: _, createdAt: __, ...rest } = a2
    await kit.db.insert(t.document).values({
      ...rest,
      id: old,
      shareClassId: shareClassId('vyc-onevest-yield-credit', 'A1'),
    })
    await seed(kit.db, { DEMO_MAILBOX: 'demo.mailbox@example.test' })
    const live = await kit.db
      .select({ source: t.document.source, language: t.document.language })
      .from(t.document)
      .where(
        and(
          eq(t.document.shareClassId, shareClassId('vyc-onevest-yield-credit', 'A1')),
          eq(t.document.category, 'kid'),
          isNull(t.document.deletedAt),
        ),
      )
    expect(live).toEqual([{ source: 'Distributor page', language: 'en' }])
    const [gone] = await kit.db.select().from(t.document).where(eq(t.document.id, old))
    expect(gone?.deletedAt).not.toBe(null)
    // The other stand-ins stay.
    expect((await standIn('vyc-onevest-yield-credit', 'A2'))?.deletedAt).toBe(null)
  })
})
