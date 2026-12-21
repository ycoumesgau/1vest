import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getFile } from '../reads'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { saveBlock } from './blocks'
import { CHANGE_RULE, declareChange } from './update'

/**
 * INV-100 « Modifier vos coordonnées » (D1 v228 `ProfilCoordonnees`), beside a new country: her
 * phone changed alone on her approved file, and a new address in France declared, which asks
 * its proof and nothing else.
 */
let kit: Kit
let fileId: string
const at = new Date('2026-11-25T09:00:00Z')

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
}, 180_000)
afterAll(async () => kit?.close())

const client = () => kit.as(PEOPLE.client, 'investor', at)
const file = async () => {
  const [row] = await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
  return row as typeof t.investorFile.$inferSelect
}
const contact = async () => {
  const [row] = await kit.db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'contact'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return row as typeof t.fileBlock.$inferSelect
}

describe('her contact details changed from her profile', () => {
  it('changes her phone alone on her approved file, which keeps its approval', async () => {
    expect((await file()).status).toBe('approved')
    const before = await contact()
    const data = before.data as Record<string, unknown>
    const saved = value(
      await saveBlock(kit.db, await client(), fileId, {
        kind: 'contact',
        // The same block, its keys in another order, but the phone.
        data: { ...Object.fromEntries(Object.entries(data).reverse()), phone: '+33600000099' },
      }),
    )
    expect([saved.status, (saved.data as { phone?: string }).phone]).toEqual([
      before.status,
      '+33600000099',
    ])
    expect((await file()).status).toBe('approved')
    // Her phone, by herself: not her adviser on her behalf, nor an account acting for her.
    const phone = { kind: 'contact' as const, data: { ...data, phone: '+33600000098' } }
    expect(
      refusal(await saveBlock(kit.db, await kit.as(PEOPLE.adviser, 'partner', at), fileId, phone)),
    ).toMatchObject({ status: 409 })
    expect(
      refusal(
        await saveBlock(
          kit.db,
          { ...(await client()), onBehalfOfHolderId: CLIENT_HOLDER },
          fileId,
          phone,
        ),
      ),
    ).toMatchObject({ status: 409 })
    // Anything else with it is not a phone: an address asks its proof, by an update.
    const address = data.address as Record<string, unknown>
    expect(
      refusal(
        await saveBlock(kit.db, await client(), fileId, {
          kind: 'contact',
          data: { ...data, address: { ...address, line1: '3 rue Mercière' } },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { data: 'phone_only' } })
    // Nor any other block of the approved file.
    const [tax] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'tax_residence'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    expect(
      refusal(
        await saveBlock(kit.db, await client(), fileId, {
          kind: 'tax_residence',
          data: tax?.data as Record<string, unknown>,
        }),
      ),
    ).toMatchObject({ status: 409 })
  })

  it('declares a new address in France: its proof asked, her tax block untouched', async () => {
    const taxBefore = await kit.db
      .select({ id: t.fileBlock.id })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, fileId), eq(t.fileBlock.kind, 'tax_residence')))
    expect(
      refusal(await declareChange(kit.db, await client(), fileId, { change: 'phone' })),
    ).toMatchObject({ status: 400, fields: { change: 'unknown' } })
    const after = value(await declareChange(kit.db, await client(), fileId, { change: 'address' }))
    expect(after.status).toBe('update_due')
    const items = await kit.db
      .select({ kind: t.requirement.kind })
      .from(t.requirement)
      .where(and(eq(t.requirement.investorFileId, fileId), eq(t.requirement.ruleCode, CHANGE_RULE)))
    expect(items.map((i) => i.kind)).toEqual(['proof_of_address'])
    const taxAfter = await kit.db
      .select({ id: t.fileBlock.id })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, fileId), eq(t.fileBlock.kind, 'tax_residence')))
    expect(taxAfter.length).toBe(taxBefore.length)
    const read = value(await getFile(kit.db, (await client()).rights, fileId))
    expect(read.update?.change).toMatchObject({
      kind: 'address',
      residenceCountry: 'FR',
      previousCountry: 'FR',
    })
    // Declared again: the same change, nothing new.
    value(await declareChange(kit.db, await client(), fileId, { change: 'address' }))
    const again = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, fileId),
          eq(t.timelineEvent.action, 'file.change_declared'),
        ),
      )
    expect(again.length).toBe(1)
    // A new country then is a change of its own: its self-certification is asked too.
    value(await declareChange(kit.db, await client(), fileId, { residenceCountry: 'BE' }))
    const both = await kit.db
      .select({ kind: t.requirement.kind })
      .from(t.requirement)
      .where(and(eq(t.requirement.investorFileId, fileId), eq(t.requirement.ruleCode, CHANGE_RULE)))
    expect(both.map((i) => i.kind).sort()).toEqual(['proof_of_address', 'tax_self_certification'])
    // A new address inside the change of country adds nothing: the country and its
    // self-certification stay asked.
    value(await declareChange(kit.db, await client(), fileId, { change: 'address' }))
    const kept = value(await getFile(kit.db, (await client()).rights, fileId))
    expect(kept.update?.change).toMatchObject({ kind: 'country', residenceCountry: 'BE' })
    // A kind that is none, even one every object holds, is refused.
    for (const change of ['phone', 'toString', '__proto__']) {
      expect(
        refusal(await declareChange(kit.db, await client(), fileId, { change })),
      ).toMatchObject({ status: 400, fields: { change: 'unknown' } })
    }
  })

  it('reads the update she sent, with its change and its day, while it is in review', async () => {
    // Sent with her code (D1 v228 `MiseAJourEnvoyee`): the file in review, the line of her act.
    const sentAt = new Date('2026-11-30T10:00:00Z')
    await kit.db
      .update(t.investorFile)
      .set({ status: 'submitted' })
      .where(eq(t.investorFile.id, fileId))
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: CLIENT_HOLDER,
      actorUserId: PEOPLE.client,
      source: 'in_app',
      action: 'file.confirmed_by_holder',
      before: { status: 'update_due' },
      after: { status: 'submitted' },
      occurredAt: sentAt,
    })
    const read = value(await getFile(kit.db, (await client()).rights, fileId))
    expect(read.update).toMatchObject({
      sentAt: sentAt.toISOString(),
      answerBy: null,
      change: { kind: 'country', residenceCountry: 'BE' },
    })
    // Approved, then in review again (compliance asked something later): that update is closed.
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: CLIENT_HOLDER,
      actorUserId: PEOPLE.compliance,
      source: 'in_app',
      action: 'file.approved',
      before: { status: 'submitted' },
      after: { status: 'approved' },
      occurredAt: new Date('2026-12-01T10:00:00Z'),
    })
    expect(value(await getFile(kit.db, (await client()).rights, fileId)).update).toBe(null)
    // Approved again: no update is read any more.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved' })
      .where(eq(t.investorFile.id, fileId))
    expect(value(await getFile(kit.db, (await client()).rights, fileId)).update).toBe(null)
  })
  it('gives a new address no 60 days of its own, on an update already late', async () => {
    // A periodic review opened on 1 September, already past its date: a new address declared
    // then keeps the review's answer date (8.4, rule 3, is about a new tax residence).
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due', nextReviewAt: '2026-09-01' })
      .where(eq(t.investorFile.id, fileId))
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: CLIENT_HOLDER,
      source: 'in_app',
      actorServiceKind: 'job',
      action: 'file.update_due',
      before: { status: 'approved' },
      after: { status: 'update_due' },
      occurredAt: new Date('2026-12-02T08:00:00Z'),
    })
    const later = () => kit.as(PEOPLE.client, 'investor', new Date('2026-12-03T09:00:00Z'))
    value(await declareChange(kit.db, await later(), fileId, { change: 'address' }))
    const read = value(await getFile(kit.db, (await later()).rights, fileId))
    expect(read.update?.change).toMatchObject({ kind: 'address', declaredOn: '2026-12-03' })
    expect((read.update?.answerBy ?? '') < '2026-12-03').toBe(true)
  })
})
