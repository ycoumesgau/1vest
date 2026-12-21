import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { listClients } from '../reads/clients'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, user } from '../test-kit'
import { createDraft } from './service'
import { startOptions } from './start-options'

/**
 * #897: PAR-31 step 1 greys a class `core` would refuse, with its reason, before the click. The
 * reason `startOptions` gives is the one `createDraft` refuses with, class by class, and a class
 * it leaves open is not refused for the class.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SANTERRE_SAS = seedId('holder', 'company-santerre-participations')

describe('startOptions, what step 1 greys (#897)', () => {
  it('gives each class the refusal createDraft would make, and none where it takes it', async () => {
    const adviser = await kit.adviser()
    const options = await startOptions(kit.db, adviser.rights, CLIENT_HOLDER)
    if (!options.ok) throw new Error(JSON.stringify(options))
    expect(options.value.fileRestricted).toBe(false)
    expect(options.value.restrictedAt).toBe(null)
    const reasons = new Set(options.value.classes.map((c) => c.refused))
    // The seed holds both: classes this client takes and classes refused to her.
    expect(reasons.has(null)).toBe(true)
    expect([...reasons].some((r) => r !== null)).toBe(true)
    for (const c of options.value.classes) {
      const draft = await createDraft(kit.db, adviser, {
        holderId: CLIENT_HOLDER,
        shareClassId: c.shareClassId,
        amount: 2_000_000,
      })
      const refusedFor =
        !draft.ok && draft.status === 400 ? (draft.fields?.shareClassId ?? null) : null
      expect({ id: c.shareClassId, refused: refusedFor }).toEqual({
        id: c.shareClassId,
        refused: c.refused,
      })
    }
  })

  it('tells a restricted file and since when, to its adviser', async () => {
    const nadia = await kit.as(user('adviser-admin'), 'partner')
    const options = await startOptions(kit.db, nadia.rights, SANTERRE_SAS)
    if (!options.ok) throw new Error(JSON.stringify(options))
    expect(options.value.fileRestricted).toBe(true)
    expect(options.value.restrictedAt).toBe('2026-11-25T10:15:00.000Z')
    expect(options.value.fileRejectedOn).toBe(null)
  })

  it('tells a file 1vest refused, and createDraft refuses it with 409 (#1009)', async () => {
    const adviser = await kit.adviser()
    const [file] = await kit.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    if (!file) throw new Error('no file')
    await kit.db
      .update(t.investorFile)
      .set({ status: 'rejected' })
      .where(eq(t.investorFile.id, file.id))
    // 1vest's decision, a late evening in Paris: its day is Paris's (D2 v202, #1057).
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: CLIENT_HOLDER,
      actorUserId: PEOPLE.compliance,
      source: 'in_app',
      action: 'file.rejected',
      after: { status: 'rejected' },
      occurredAt: new Date('2026-12-03T23:30:00Z'),
    })
    try {
      const options = await startOptions(kit.db, adviser.rights, CLIENT_HOLDER)
      if (!options.ok) throw new Error(JSON.stringify(options))
      expect(options.value).toMatchObject({
        fileRejected: true,
        fileRestricted: false,
        fileRejectedOn: '2026-12-04',
      })
      // The client list says the same day on the client's line (PAR-20, PAR-31 step 1).
      const lines = await listClients(kit.db, adviser.rights, { scope: 'firm', limit: 100 })
      if (!lines.ok) throw new Error(JSON.stringify(lines))
      const line = lines.value.items.find((l) => l.id === CLIENT_HOLDER)
      expect(line?.file).toMatchObject({ status: 'rejected', rejectedOn: '2026-12-04' })
      const open = options.value.classes.find((c) => c.refused === null)
      const draft = await createDraft(kit.db, adviser, {
        holderId: CLIENT_HOLDER,
        shareClassId: open?.shareClassId as string,
        amount: 2_000_000,
      })
      expect(draft).toMatchObject({ ok: false, status: 409, current: 'file_rejected' })
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ status: file.status })
        .where(eq(t.investorFile.id, file.id))
    }
  })
})
