import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import type { ScreeningProvider } from '../files/screening'
import { decideHit } from '../files/service'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, submitByHolder, value } from '../test-kit'
import { getFile } from './index'

// The file read gives each screening match the day it was decided (#559): BO-41's « Pièces et
// criblage » dates a match cleared (D3 v145). The screening stays compliance's only.
let kit: Kit
const FILE = seedId('investor_file', 'client-1')
const HIT: ScreeningProvider = {
  name: 'test',
  match: async () => [
    { providerEntityId: 'Q-date', name: 'Homonyme', scoreBp: 8100, topics: ['role.pep'] },
  ],
}

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

describe('a screening match’s decision date on the file read', () => {
  it('compliance reads when a match was cleared; the middle office reads no screening', async () => {
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, FILE))
    value(await submitByHolder(kit.db, await kit.client(), FILE, HIT))
    const [pending] = await kit.db
      .select({ id: t.screeningHit.id })
      .from(t.screeningHit)
      .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
      .where(and(eq(t.screeningRun.investorFileId, FILE), eq(t.screeningHit.decision, 'pending')))
    if (!pending) throw new Error('no match raised')
    const read = async (userId: string) =>
      value(await getFile(kit.db, await kit.rights(userId, 'backoffice'), FILE)) as {
        screening: { hitId: string | null; decision: string | null; decidedAt: unknown }[] | null
      }
    const before = (await read(PEOPLE.compliance)).screening?.find((l) => l.hitId === pending.id)
    expect(before?.decidedAt ?? null).toBe(null)
    value(await decideHit(kit.db, await kit.compliance(), pending.id, 'cleared', 'Homonyme'))
    const [row] = await kit.db
      .select({ decidedAt: t.screeningHit.decidedAt })
      .from(t.screeningHit)
      .where(eq(t.screeningHit.id, pending.id))
    const after = (await read(PEOPLE.compliance)).screening?.find((l) => l.hitId === pending.id)
    expect(after?.decision).toBe('cleared')
    expect(after?.decidedAt).toEqual(row?.decidedAt)
    expect(after?.decidedAt instanceof Date).toBe(true)
    expect((await read(PEOPLE.middle)).screening).toBe(null)
  })
})
