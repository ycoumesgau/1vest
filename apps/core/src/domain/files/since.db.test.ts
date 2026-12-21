import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getFile } from '../reads'
import { listClients } from '../reads/clients'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, user } from '../test-kit'

/**
 * #897, D2 v197 PAR-avant-clic: since when a file is restricted (1 a, 1 b) or in 1vest's
 * hands (2 a, 2 b), read by the client's adviser on the file and on the clients list.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SANTERRE_SAS = seedId('holder', 'company-santerre-participations')

async function currentFile(holderId: string) {
  const [f] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  if (!f) throw new Error('no file')
  return f.id
}
const lineOf = async (holderId: string, adviser: string) => {
  const list = await listClients(kit.db, (await kit.as(user(adviser), 'partner')).rights, {
    limit: 100,
  })
  if (!list.ok) throw new Error(JSON.stringify(list))
  return list.value.items.find((l) => l.id === holderId)?.file
}

describe('since when, for the adviser (#897)', () => {
  it('reads a restricted file’s restriction on the clients list', async () => {
    const file = await lineOf(SANTERRE_SAS, 'adviser-admin')
    expect(file?.restrictedAt).toBe('2026-11-25T10:15:00.000Z')
    expect(file?.submittedAt).toBe(null)
  })

  it('reads when a file in review was sent, on the file and on the list', async () => {
    const id = await currentFile(CLIENT_HOLDER)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, id))
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: id,
      holderId: CLIENT_HOLDER,
      actorUserId: user('client-1'),
      source: 'in_app',
      action: 'file.update_submitted',
      occurredAt: new Date('2026-12-01T09:00:00Z'),
    })
    const adviser = await kit.adviser()
    const read = await getFile(kit.db, adviser.rights, id)
    if (!read.ok) throw new Error(JSON.stringify(read))
    expect(read.value.submittedAt).toBe('2026-12-01T09:00:00.000Z')
    expect((await lineOf(CLIENT_HOLDER, 'adviser'))?.submittedAt).toBe('2026-12-01T09:00:00.000Z')
    // Back with the client: no date of review.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, id))
    const back = await getFile(kit.db, adviser.rights, id)
    expect(back.ok && back.value.submittedAt).toBe(null)
  })
})
