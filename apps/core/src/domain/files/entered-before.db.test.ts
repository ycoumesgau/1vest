import { and, eq, isNull, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getFile } from '../reads'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, TEST_SECRET, value } from '../test-kit'
import { confirmBlock, saveBlock } from './blocks'
import { nextReminderAt } from './remind'
import { sendToHolder } from './sending'

/**
 * « Aider le client » on a file review (D2 v173 `PAR-26-suite` state 3): a block the adviser
 * corrected shows « Modifié par vous », its value and « Avant », what 1vest held validated,
 * until the client confirms it.
 */
let kit: Kit
let fileId: string
const at = new Date('2026-12-02T09:00:00Z')
const KIND = 'wealth_and_source_of_funds'

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .update(t.investorFile)
    .set({ status: 'update_due' })
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    .returning({ id: t.investorFile.id })
  fileId = file?.id as string
}, 180_000)
afterAll(async () => kit?.close())

const current = async () => {
  const [row] = await kit.db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, KIND),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return row as typeof t.fileBlock.$inferSelect
}
const read = async (who: string, audience: 'partner' | 'investor') =>
  value(await getFile(kit.db, (await kit.as(who, audience, at)).rights, fileId)).blocks.find(
    (b) => b.kind === KIND,
  ) as { previous?: Record<string, unknown> } | undefined

describe('a block the adviser corrected during an update', () => {
  it('reads what 1vest validated before it, until the client confirms it', async () => {
    const validated = await current()
    expect(validated.validatedAt !== null).toBe(true)
    // Nothing entered for her yet: no « Avant ».
    expect('previous' in ((await read(PEOPLE.adviser, 'partner')) ?? {})).toBe(false)
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    const data = validated.data as Record<string, unknown>
    // Twice, the second over the first: « Avant » stays what 1vest validated, not the first.
    value(await saveBlock(kit.db, julien, fileId, { kind: KIND, data: { ...data } }))
    const entered = value(await saveBlock(kit.db, julien, fileId, { kind: KIND, data }))
    expect(entered.source).toBe('adviser_on_behalf')
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...data, marker: 'first entry' } })
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, KIND),
          eq(t.fileBlock.version, entered.version - 1),
        ),
      )
    // Another holder's validated version of the same kind, ahead in version order, is never it.
    const [other] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(ne(t.investorFile.id, fileId))
      .limit(1)
    await kit.db.insert(t.fileBlock).values({
      investorFileId: other?.id as string,
      kind: KIND,
      version: 900,
      data: { marker: 'another holder' },
      status: 'up_to_date',
      source: 'holder',
      validatedAt: at,
      createdAt: at,
      supersededAt: at,
    })
    expect((await read(PEOPLE.adviser, 'partner'))?.previous).toEqual(validated.data)
    // The client reads it too, as she confirms it (« le client les voit tels quels »).
    expect((await read(PEOPLE.client, 'investor'))?.previous).toEqual(validated.data)
    value(await confirmBlock(kit.db, await kit.as(PEOPLE.client, 'investor', at), entered.id))
    expect('previous' in ((await read(PEOPLE.adviser, 'partner')) ?? {})).toBe(false)
  })
})

describe('the file sent for confirmation from « Aider le client »', () => {
  it('counts as a reminder: the next one waits 48 hours (state 1, « Possible à partir du … »)', async () => {
    const sentAt = new Date('2026-12-02T10:12:00Z')
    expect(await nextReminderAt(kit.db, fileId, null, sentAt)).toBe(null)
    const julien = await kit.as(PEOPLE.adviser, 'partner', sentAt)
    value(
      await sendToHolder(
        kit.db,
        julien,
        fileId,
        {},
        {
          secret: TEST_SECRET,
          investorUrl: 'https://investor.example.test',
          mailbox: 'demo.mailbox@example.test',
        },
      ),
    )
    expect((await nextReminderAt(kit.db, fileId, null, sentAt))?.toISOString()).toBe(
      '2026-12-04T10:12:00.000Z',
    )
  })
})

describe('a block with no version 1vest validated before it', () => {
  it('has no « Avant », as a new file’s draft', async () => {
    await kit.db
      .update(t.fileBlock)
      .set({ validatedAt: null })
      .where(and(eq(t.fileBlock.investorFileId, fileId), eq(t.fileBlock.kind, KIND)))
    const julien = await kit.as(PEOPLE.adviser, 'partner', at)
    const data = (await current()).data as Record<string, unknown>
    value(await saveBlock(kit.db, julien, fileId, { kind: KIND, data }))
    expect('previous' in ((await read(PEOPLE.adviser, 'partner')) ?? {})).toBe(false)
  })
})

describe('a contact the back office entered for the holder', () => {
  it('masks « Avant » for staff as the block, and names no staff member to the adviser', async () => {
    const [contact] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'contact'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    if (!contact) throw new Error('no contact block')
    // The validated version reached an address outside the demo mailbox: staff read it masked.
    const outside = {
      ...contact.data,
      email: 'camille.reelle@exemple.org',
      phone: '+33 6 12 34 56 78',
    }
    await kit.db
      .update(t.fileBlock)
      .set({ data: outside, validatedAt: at, supersededAt: at })
      .where(eq(t.fileBlock.id, contact.id))
    await kit.db.insert(t.fileBlock).values({
      investorFileId: fileId,
      kind: 'contact',
      version: contact.version + 1,
      data: { ...outside, phone: '+33 6 98 76 54 32' },
      status: 'pending_validation',
      source: 'backoffice_from_email',
      enteredBy: PEOPLE.middle,
      createdAt: at,
    })
    const mailbox = 'demo.mailbox@example.test'
    const staff = value(
      await getFile(
        kit.db,
        (await kit.as(PEOPLE.middle, 'backoffice', at)).rights,
        fileId,
        mailbox,
      ),
    ).blocks.find((b) => b.kind === 'contact') as {
      previous?: { email?: string; phone?: string }
      enteredByName?: string | null
    }
    expect(staff.previous?.phone).toBe('•••78')
    expect(staff.previous?.email === 'camille.reelle@exemple.org').toBe(false)
    expect(typeof staff.enteredByName).toBe('string')
    const adviser = value(
      await getFile(kit.db, (await kit.as(PEOPLE.adviser, 'partner', at)).rights, fileId, mailbox),
    ).blocks.find((b) => b.kind === 'contact') as {
      previous?: { phone?: string }
      enteredBy?: string | null
      enteredByName?: string | null
    }
    expect(adviser.previous?.phone).toBe('+33 6 12 34 56 78')
    expect([adviser.enteredBy, adviser.enteredByName]).toEqual([null, null])
  })
})
