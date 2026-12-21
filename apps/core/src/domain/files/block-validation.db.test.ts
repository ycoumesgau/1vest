import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getFile } from '../reads'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, value } from '../test-kit'
import { record } from '../write'
import { validateBlock } from './block-validation'
import { saveBlock } from './blocks'

/**
 * BO-41 on an update (D3 v172 `BO-41-mise-a-jour`): the holder sent her update; compliance
 * reads each changed block before and after and validates it on its own, « Valider le bloc ».
 */
const refusal = <T>(o: { ok: true; value: T } | { ok: false; status: number }) =>
  o.ok ? 200 : o.status
let kit: Kit
let fileId: string
const at = new Date('2026-11-11T17:40:00Z')
const KIND = 'wealth_and_source_of_funds'

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
}, 180_000)
afterAll(async () => kit?.close())

const current = async (kind: (typeof t.fileBlockKind.enumValues)[number] = KIND) => {
  const [row] = await kit.db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, kind),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return row as typeof t.fileBlock.$inferSelect
}
const status = (s: (typeof t.investorFile.$inferSelect)['status']) =>
  kit.db.update(t.investorFile).set({ status: s }).where(eq(t.investorFile.id, fileId))
const line = async (
  action: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  when: Date,
) => {
  const w = await kit.as(PEOPLE.client, 'investor', when)
  await kit.db.transaction((tx) =>
    record(tx, w, {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: CLIENT_HOLDER,
      action,
      before,
      after,
    }),
  )
}

describe('« Valider le bloc » on an update the holder sent', () => {
  it('is refused on a file in review that is no update: its approval validates its blocks', async () => {
    await status('in_review')
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const block = await current()
    const pending = (s: 'pending_validation' | 'up_to_date') =>
      kit.db.update(t.fileBlock).set({ status: s }).where(eq(t.fileBlock.id, block.id))
    await pending('pending_validation')
    expect(
      refusal(
        await validateBlock(kit.db, compliance, fileId, { kind: KIND, version: block.version }),
      ),
    ).toBe(409)
    await pending('up_to_date')
  })

  it('validates the block compliance read, and that one only, once', async () => {
    const validated = await current()
    const before = validated.data as Record<string, unknown>
    // The update opens on her approved file; she changes the block and sends the update.
    await status('update_due')
    await line(
      'file.update_due',
      { status: 'approved' },
      { status: 'update_due' },
      new Date('2026-11-02T09:00:00Z'),
    )
    const client = await kit.as(PEOPLE.client, 'investor', new Date('2026-11-11T17:30:00Z'))
    const changed = value(
      await saveBlock(kit.db, client, fileId, {
        kind: KIND,
        data: { ...before, sourceOfFunds: ['savings', 'inheritance_or_gift'] },
      }),
    )
    expect(changed.status).toBe('pending_validation')
    await line('file.confirmed_by_holder', { status: 'update_due' }, { status: 'submitted' }, at)
    // Sent, its review not started yet: nothing is validated before it starts.
    await status('submitted')
    const early = await kit.as(PEOPLE.compliance, 'backoffice', at)
    expect(
      refusal(await validateBlock(kit.db, early, fileId, { kind: KIND, version: changed.version })),
    ).toBe(409)
    await status('in_review')

    // Staff read it before and after; the adviser reads no « Avant » of her own change.
    const staff = await kit.as(PEOPLE.compliance, 'backoffice', at)
    const read = async (who: string, audience: 'backoffice' | 'partner') =>
      value(await getFile(kit.db, (await kit.as(who, audience, at)).rights, fileId)).blocks.find(
        (b) => b.kind === KIND,
      ) as { previous?: Record<string, unknown> } | undefined
    expect((await read(PEOPLE.compliance, 'backoffice'))?.previous).toEqual(before)
    expect('previous' in ((await read(PEOPLE.adviser, 'partner')) ?? {})).toBe(false)
    // The review date an approval would set, and the periods, tell the level: compliance's only.
    const whole = async (who: string) =>
      value(await getFile(kit.db, (await kit.as(who, 'backoffice', at)).rights, fileId)) as {
        nextReviewOnApproval?: string
        reviewPeriods?: Record<string, number>
      }
    const mine = await whole(PEOPLE.compliance)
    expect([Boolean(mine.nextReviewOnApproval), Boolean(mine.reviewPeriods)]).toEqual([true, true])
    const theirs = await whole(PEOPLE.middle)
    expect(['nextReviewOnApproval' in theirs, 'reviewPeriods' in theirs]).toEqual([false, false])

    // Not the adviser's, nor the middle office's; never blind, never an unknown kind.
    const adviser = await kit.as(PEOPLE.adviser, 'partner', at)
    expect(
      refusal(
        await validateBlock(kit.db, adviser, fileId, { kind: KIND, version: changed.version }),
      ),
    ).toBe(403)
    const middle = await kit.as(PEOPLE.middle, 'backoffice', at)
    expect(
      refusal(
        await validateBlock(kit.db, middle, fileId, { kind: KIND, version: changed.version }),
      ),
    ).toBe(403)
    expect(
      refusal(
        await validateBlock(kit.db, staff, fileId, { kind: KIND, version: changed.version - 1 }),
      ),
    ).toBe(400)
    expect(refusal(await validateBlock(kit.db, staff, fileId, { kind: 'nope', version: 1 }))).toBe(
      400,
    )
    expect(
      refusal(
        await validateBlock(kit.db, staff, fileId, {
          kind: KIND,
          version: String(changed.version),
        }),
      ),
    ).toBe(400)
    // A block she did not change waits for nothing.
    const identity = await current('identity')
    expect(
      refusal(
        await validateBlock(kit.db, staff, fileId, { kind: 'identity', version: identity.version }),
      ),
    ).toBe(409)

    const after = value(
      await validateBlock(kit.db, staff, fileId, { kind: KIND, version: changed.version }),
    )
    expect([after.status, after.validatedBy, after.validatedAt?.toISOString()]).toEqual([
      'up_to_date',
      staff.rights.userId,
      at.toISOString(),
    ])
    const [logged] = await kit.db
      .select({
        action: t.timelineEvent.action,
        after: t.timelineEvent.after,
        visibleToClient: t.timelineEvent.visibleToClient,
      })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, fileId),
          eq(t.timelineEvent.action, 'file.block_validated'),
        ),
      )
    expect(logged?.after).toEqual({ kind: KIND, version: changed.version })
    // Staff's own line: never in the holder's or the adviser's history.
    expect(logged?.visibleToClient).toBe('no')
    // Validated, staff still read it before and after while the update is in review.
    expect((await read(PEOPLE.compliance, 'backoffice'))?.previous).toEqual(before)
    // Validated, it is no longer « à valider »: a second time is refused.
    expect(
      refusal(await validateBlock(kit.db, staff, fileId, { kind: KIND, version: changed.version })),
    ).toBe(409)

    // Changed again after compliance validated it (a request answered): « Avant » stays what the
    // approved file held, never the version validated during the review.
    const mid = await current()
    await kit.db.update(t.fileBlock).set({ supersededAt: at }).where(eq(t.fileBlock.id, mid.id))
    const { id: _, ...rest } = mid
    await kit.db.insert(t.fileBlock).values({
      ...rest,
      version: mid.version + 1,
      data: { ...before, sourceOfFunds: ['inheritance_or_gift'] },
      status: 'pending_validation',
      validatedBy: null,
      validatedAt: null,
      createdAt: new Date('2026-11-12T09:00:00Z'),
    })
    expect((await read(PEOPLE.compliance, 'backoffice'))?.previous).toEqual(before)

    // A superseded version of the file is history: nothing of it is validated now.
    await kit.db
      .update(t.investorFile)
      .set({ isCurrent: null })
      .where(eq(t.investorFile.id, fileId))
    const waiting = await current()
    expect(
      refusal(await validateBlock(kit.db, staff, fileId, { kind: KIND, version: waiting.version })),
    ).toBe(409)
    await kit.db
      .update(t.investorFile)
      .set({ isCurrent: 'yes' })
      .where(eq(t.investorFile.id, fileId))
  })

  it('reads « Avant » of a block already waiting when the update opened', async () => {
    // Her bank change on the approved file still waited for the middle office on 1 November;
    // the update opened on the 2nd. Staff read what 1vest held validated before it.
    const bank = await current('bank_details')
    const held = bank.data as Record<string, unknown>
    await kit.db.update(t.fileBlock).set({ supersededAt: at }).where(eq(t.fileBlock.id, bank.id))
    const { id: _, ...rest } = bank
    await kit.db.insert(t.fileBlock).values({
      ...rest,
      version: bank.version + 1,
      data: { ...held, iban: 'FR76 3000 4000 0500 0012 3456 789' },
      status: 'pending_validation',
      source: 'holder',
      validatedBy: null,
      validatedAt: null,
      createdAt: new Date('2026-11-01T09:00:00Z'),
    })
    const read = value(
      await getFile(kit.db, (await kit.as(PEOPLE.compliance, 'backoffice', at)).rights, fileId),
    ).blocks.find((b) => b.kind === 'bank_details') as { previous?: Record<string, unknown> }
    expect(read?.previous).toEqual(held)
  })
})
