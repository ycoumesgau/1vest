import { readFileSync } from 'node:fs'
import path from 'node:path'
import { MockLanguageModelV4 } from 'ai/test'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { PDFDocument } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ToolContext } from '../assistant/tools'
import { migrationsFolder } from '../db/migrate'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import { recordReviews } from '../households/attestation'
import { recordHouseholdReviews } from '../households/file'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import type { Writer } from '../write'
import {
  createPack,
  editPack,
  getPack,
  getPackPage,
  runAssembly,
  sharePack,
  validatePack,
} from './service'

/**
 * « Date du rendez-vous » (#761, D2 v182 `PAR-71-date-partage`, states 14 a to 14 f): empty until
 * the review, then the day « J'ai relu » was ticked; changed at any time, never after today in
 * Paris, with no regeneration and no new reading; the annual review recorded from the pack
 * follows it until it is edited in the client's file; a shared document never changes.
 */
let kit: Kit
const NOW = new Date('2026-12-02T09:00:00.000Z')
const CAMILLE = seedId('person', 'client-1')
const FIRM = seedId('organisation', 'firm-helianthe')
const julien = (now = NOW) => kit.as(PEOPLE.adviser, 'partner', now)

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
}
const model = () =>
  new MockLanguageModelV4({
    doGenerate: async (options) => {
      const prompt = JSON.stringify(options.prompt)
      const keys = [...prompt.matchAll(/- key ([a-z_]+(?::[0-9a-f-]+)?),/g)].map((m) => m[1] ?? '')
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              sections: keys.map((key) => ({ key, text: `IA ${key}` })),
              note: null,
            }),
          },
        ],
        finishReason: { unified: 'stop', raw: undefined },
        usage,
        warnings: [],
      }
    },
  })
const tools = (w: Writer): ToolContext => ({
  db: kit.db,
  rights: w.rights,
  locale: 'fr',
  lexicon: async () => [],
})

/** A « Point annuel » for Camille Vasseur, assembled, with no fund (no document to attach). */
async function assembled(purpose = 'annual_review') {
  const w = await julien()
  const { id } = value(await createPack(kit.db, w, { holderId: CLIENT_HOLDER, purpose }))
  expect(await runAssembly(kit.db, w, { model: model(), tools: tools(w) }, id)).toBe('done')
  return id
}

const view = async (id: string, w?: Writer) =>
  value(await getPack(kit.db, (w ?? (await julien())).rights, id, w?.now ?? NOW))

async function tick(w: Writer, id: string) {
  const { version } = await view(id, w)
  return value(await validatePack(kit.db, w, id, { validated: true, version }))
}

/** Read, shared, and its review recorded from the pack as the offer does (PAR-62 state 4). */
async function reviewed() {
  const id = await assembled()
  const w = await julien()
  await tick(w, id)
  const shared = value(await sharePack(kit.db, w, kit.storage, id))
  const householdId = shared.review?.householdId as string
  const on = (await view(id)).meetingOn as string
  value(
    await recordHouseholdReviews(kit.db, w, kit.storage, householdId, {
      personIds: [CAMILLE],
      reviewedOn: on,
      outcome: 'done',
      channel: 'meeting',
      meetingPackId: id,
    }),
  )
  return { id, householdId, shared }
}

const camilleReviews = () =>
  kit.db
    .select()
    .from(t.clientReview)
    .where(eq(t.clientReview.personId, CAMILLE))
    .orderBy(asc(t.clientReview.year))

beforeAll(async () => {
  kit = await openKit()
  await setLimit(kit.db, 'demo.meeting_packs_per_day', 100)
}, 180_000)
afterAll(async () => kit?.close())

describe('« Date du rendez-vous » (D2 v182 14 a, 14 b)', () => {
  it('is empty until the review, then the day « J’ai relu » was ticked, in Paris', async () => {
    const id = await assembled()
    expect((await view(id)).meetingOn).toBe(null)
    // Ticked at 23:30 UTC on 2 December: 3 December in Paris.
    const late = await julien(new Date('2026-12-02T23:30:00.000Z'))
    await tick(late, id)
    expect((await view(id, late)).meetingOn).toBe('2026-12-03')
  })

  it('keeps a date written before the review when « J’ai relu » is ticked', async () => {
    const id = await assembled()
    const w = await julien()
    expect(value(await editPack(kit.db, w, id, { meetingOn: '2026-11-20' }))).toEqual({
      id,
      reviewOn: null,
    })
    await tick(w, id)
    expect((await view(id)).meetingOn).toBe('2026-11-20')
  })

  it('changes alone with no new reading and no regeneration, and is written to the timeline', async () => {
    const id = await assembled()
    const w = await julien()
    const read = await tick(w, id)
    value(await editPack(kit.db, w, id, { meetingOn: '2026-11-27' }))
    const after = await view(id)
    expect(after.meetingOn).toBe('2026-11-27')
    expect(after.validatedAt).toBe(read.validatedAt)
    expect(after.needsRegeneration).toBe(false)
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'meeting_pack.edited')),
      )
    expect(line).toEqual({ after: { meetingOn: '2026-11-27' }, visible: 'no' })
    // Emptied once read: the day of the review again.
    value(await editPack(kit.db, w, id, { meetingOn: null }))
    expect((await view(id)).meetingOn).toBe('2026-12-02')
    // With another change, it is written too, and « J'ai relu » is unticked as by any change.
    value(await editPack(kit.db, w, id, { meetingOn: '2026-11-25', note: 'Bonjour' }))
    const both = await view(id)
    expect([both.meetingOn, both.validatedAt]).toEqual(['2026-11-25', null])
  })

  it('refuses a day after today in Paris, and what is not a day', async () => {
    const id = await assembled()
    const w = await julien()
    expect(refusal(await editPack(kit.db, w, id, { meetingOn: '2026-12-03' }))).toMatchObject({
      status: 400,
      fields: { meetingOn: 'future' },
    })
    for (const bad of ['2026-02-30', '02/12/2026', 20261202, '', '2019-12-30', '0000-01-01']) {
      expect(refusal(await editPack(kit.db, w, id, { meetingOn: bad }))).toMatchObject({
        status: 400,
        fields: { meetingOn: 'invalid' },
      })
    }
    // At 23:30 UTC, it is already 3 December in Paris.
    const late = await julien(new Date('2026-12-02T23:30:00.000Z'))
    value(await editPack(kit.db, late, id, { meetingOn: '2026-12-03' }))
    expect((await view(id, late)).meetingOn).toBe('2026-12-03')
  })

  it('dates the cover; page 2 keeps the day of the figures (D2 v182 14 f)', async () => {
    const id = await assembled()
    const w = await julien(new Date('2026-12-04T09:00:00.000Z'))
    await tick(w, id)
    value(await editPack(kit.db, w, id, { meetingOn: '2026-11-27' }))
    const page = value(await getPackPage(kit.db, w.rights, id, w.now))
    expect(page.cover.kicker).toBe('Point annuel · 27/11/2026')
    expect(page.head.by.endsWith('02/12/2026')).toBe(true)
  })
})

describe('the annual review recorded from the pack (D2 v182 14 d, 14 e)', () => {
  it('is recorded at the pack’s date, linked to it, and follows a new date', async () => {
    const { id, householdId } = await reviewed()
    const [review] = (await camilleReviews()).filter((r) => r.year === 2026)
    expect(review).toMatchObject({
      reviewedOn: '2026-12-02',
      meetingPackId: id,
      followsMeeting: true,
    })
    expect((await view(id)).review).toEqual({ on: '2026-12-02', follows: true })
    const w = await julien()
    expect(value(await editPack(kit.db, w, id, { meetingOn: '2026-11-27' }))).toEqual({
      id,
      reviewOn: '2026-11-27',
    })
    const [moved] = (await camilleReviews()).filter((r) => r.year === 2026)
    expect(moved?.reviewedOn).toBe('2026-11-27')
    expect((await view(id)).review).toEqual({ on: '2026-11-27', follows: true })
    // The household's activity says it, as PAR-62 does.
    const lines = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, householdId),
          eq(t.timelineEvent.action, 'household.review_recorded'),
        ),
      )
      .orderBy(asc(t.timelineEvent.seq))
    expect(lines.at(-1)?.after).toMatchObject({
      reviewedOn: '2026-11-27',
      personIds: [CAMILLE],
      meetingPackId: id,
    })
  })

  it('is refused at a date that is not the pack’s, from a pack not read, or another kind', async () => {
    const id = await assembled()
    const w = await julien()
    const ask = (packId: string, reviewedOn: string, householdId: string) =>
      recordHouseholdReviews(kit.db, w, kit.storage, householdId, {
        personIds: [CAMILLE],
        reviewedOn,
        outcome: 'done',
        channel: 'meeting',
        meetingPackId: packId,
      })
    const [holder] = await kit.db
      .select({ householdId: t.holder.householdId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const household = holder?.householdId as string
    expect(refusal(await ask(id, '2026-12-02', household))).toMatchObject({
      fields: { meetingPackId: 'not_a_review' },
    })
    await tick(w, id)
    expect(refusal(await ask(id, '2026-12-01', household))).toMatchObject({
      fields: { reviewedOn: 'not_the_meeting' },
    })
    expect(refusal(await ask('not-an-id', '2026-12-02', household))).toMatchObject({
      fields: { meetingPackId: 'invalid' },
    })
    expect(
      refusal(await ask('00000000-0000-4000-8000-000000000001', '2026-12-02', household)),
    ).toMatchObject({ fields: { meetingPackId: 'unknown' } })
    // A read annual-review pack of another firm, at the right date: unknown to this firm.
    const elsewhere = await assembled()
    await tick(w, elsewhere)
    await kit.db
      .update(t.meetingPack)
      .set({ adviserFirmId: seedId('organisation', 'firm-tessier') })
      .where(eq(t.meetingPack.id, elsewhere))
    expect(refusal(await ask(elsewhere, '2026-12-02', household))).toMatchObject({
      fields: { meetingPackId: 'unknown' },
    })
    const presentation = await assembled('fund_presentation')
    await tick(w, presentation)
    expect(refusal(await ask(presentation, '2026-12-02', household))).toMatchObject({
      fields: { meetingPackId: 'not_a_review' },
    })
    // Another household of the firm, with its own members: never linked to Camille's pack.
    const santerre = seedId('household', `${FIRM}:santerre`)
    const members = await kit.db
      .select({ personId: t.householdMember.personId })
      .from(t.householdMember)
      .where(and(eq(t.householdMember.householdId, santerre), isNull(t.householdMember.endedOn)))
    expect(
      refusal(
        await recordHouseholdReviews(kit.db, w, kit.storage, santerre, {
          personIds: members.map((m) => m.personId),
          reviewedOn: '2026-12-02',
          outcome: 'done',
          channel: 'meeting',
          meetingPackId: id,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { meetingPackId: 'not_this_household' } })
    // One pack, one household: PAR-62's list of several is refused with a pack.
    expect(
      refusal(
        await recordReviews(
          kit.db,
          w,
          kit.storage,
          {
            year: 2026,
            households: [{ id: household }, { id: santerre }],
            reviewedOn: '2026-12-02',
            outcome: 'done',
            channel: 'meeting',
            meetingPackId: id,
          },
          () => ({ ok: true, value: FIRM }),
        ),
      ),
    ).toMatchObject({ status: 400, fields: { meetingPackId: 'one_household' } })
  })

  it('keeps its own date once edited in the client’s file (PAR-21)', async () => {
    const { id, householdId } = await reviewed()
    const w = await julien()
    // Recorded again at the same date (another channel): its date was not changed, it follows.
    value(
      await recordHouseholdReviews(kit.db, w, kit.storage, householdId, {
        personIds: [CAMILLE],
        reviewedOn: '2026-12-02',
        outcome: 'done',
        channel: 'video',
      }),
    )
    expect((await view(id)).review).toEqual({ on: '2026-12-02', follows: true })
    value(
      await recordHouseholdReviews(kit.db, w, kit.storage, householdId, {
        personIds: [CAMILLE],
        reviewedOn: '2026-12-01',
        outcome: 'done',
        channel: 'phone',
      }),
    )
    const [edited] = (await camilleReviews()).filter((r) => r.year === 2026)
    expect(edited).toMatchObject({ meetingPackId: id, followsMeeting: false })
    expect((await view(id)).review).toEqual({ on: '2026-12-01', follows: false })
    expect(value(await editPack(kit.db, w, id, { meetingOn: '2026-11-27' }))).toEqual({
      id,
      reviewOn: null,
    })
    const [kept] = (await camilleReviews()).filter((r) => r.year === 2026)
    expect(kept?.reviewedOn).toBe('2026-12-01')
  })

  it('is never moved to another year: the change is refused while it follows (#826)', async () => {
    const { id } = await reviewed()
    const w = await julien()
    const before = (await camilleReviews()).map((r) => [r.year, r.reviewedOn])
    expect(refusal(await editPack(kit.db, w, id, { meetingOn: '2025-12-30' }))).toMatchObject({
      status: 409,
      gate: 'review_other_year',
    })
    expect((await view(id)).meetingOn).toBe('2026-12-02')
    expect((await camilleReviews()).map((r) => [r.year, r.reviewedOn])).toEqual(before)
    // With no review following it, a pack is dated in another year freely.
    const free = await assembled()
    value(await editPack(kit.db, w, free, { meetingOn: '2025-12-30' }))
    expect((await view(free)).meetingOn).toBe('2025-12-30')
  })

  it('stays dated with its review when emptied and read again on another day', async () => {
    const { id } = await reviewed()
    const w = await julien()
    value(await validatePack(kit.db, w, id, { validated: false }))
    // Emptied before a new reading: the review that follows keeps the date.
    value(await editPack(kit.db, w, id, { meetingOn: null }))
    expect((await view(id)).meetingOn).toBe('2026-12-02')
    const later = await julien(new Date('2026-12-04T09:00:00.000Z'))
    await tick(later, id)
    expect((await view(id, later)).meetingOn).toBe('2026-12-02')
    expect((await view(id, later)).review).toEqual({ on: '2026-12-02', follows: true })
    // A pack with no review, emptied before its reading, takes the day it is read.
    const free = await assembled()
    value(await editPack(kit.db, w, free, { meetingOn: '2026-11-20' }))
    value(await editPack(kit.db, w, free, { meetingOn: null }))
    await tick(later, free)
    expect((await view(free, later)).meetingOn).toBe('2026-12-04')
  })

  it('changes while the pack is being assembled; other edits wait (D2 v182 14 b)', async () => {
    const id = await assembled()
    const w = await julien()
    await kit.db
      .update(t.meetingPack)
      .set({ assemblyRequestedAt: NOW, assembledAt: new Date(NOW.getTime() - 60_000) })
      .where(eq(t.meetingPack.id, id))
    expect((await view(id)).assembly).toBe('running')
    value(await editPack(kit.db, w, id, { meetingOn: '2026-11-27' }))
    expect(refusal(await editPack(kit.db, w, id, { note: 'x' }))).toMatchObject({
      gate: 'assembling',
    })
  })

  it('holds by itself that a review follows a pack only with one (migration 0057)', async () => {
    const [row] = await camilleReviews()
    let refused = false
    try {
      await kit.db
        .update(t.clientReview)
        .set({ followsMeeting: true, meetingPackId: null })
        .where(eq(t.clientReview.id, row?.id as string))
    } catch {
      refused = true
    }
    expect(refused).toBe(true)
  })

  it('never rewrites the document already shared; the next reading takes the new date', async () => {
    const { id, shared } = await reviewed()
    const documentId = shared.documents[0]?.documentId as string
    const before = await kit.db.select().from(t.document).where(eq(t.document.id, documentId))
    const key = before[0]?.storageKey as string
    const bytes = Buffer.from(kit.storage.objects.get(key) as Uint8Array)
    value(await editPack(kit.db, await julien(), id, { meetingOn: '2026-11-27' }))
    expect(await kit.db.select().from(t.document).where(eq(t.document.id, documentId))).toEqual(
      before,
    )
    expect(Buffer.from(kit.storage.objects.get(key) as Uint8Array).equals(bytes)).toBe(true)
    expect((await PDFDocument.load(bytes)).getPageCount() > 0).toBe(true)
    const page = value(await getPackPage(kit.db, (await julien()).rights, id, NOW))
    expect(page.cover.kicker).toBe('Point annuel · 27/11/2026')
  })
})

describe('migration 0057', () => {
  it('gives a pack already read the day it was read, in Paris', async () => {
    const id = await assembled()
    await kit.db
      .update(t.meetingPack)
      .set({
        validatedAt: new Date('2026-11-30T23:30:00.000Z'),
        validatedBy: PEOPLE.adviser,
        meetingOn: null,
      })
      .where(eq(t.meetingPack.id, id))
    const other = await assembled()
    const file = readFileSync(path.join(migrationsFolder, '0057_meeting_date.sql'), 'utf8')
    const update = file.split('--> statement-breakpoint').find((s) => s.trim().startsWith('UPDATE'))
    await kit.db.execute(sql.raw(update as string))
    expect((await view(id)).meetingOn).toBe('2026-12-01')
    expect((await view(other)).meetingOn).toBe(null)
  })
})
