import { simulateReadableStream, type UIMessageChunk } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { and, asc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, value } from '../test-kit'
import { assistantTools, toolNamesFor } from './catalogue'
import { openConversation } from './conversations'
import {
  ANSWER_RESERVE_MS,
  ASSEMBLY_BUDGET_MS,
  budgetOf,
  PREPARE_PACK,
  type Prepared,
  type PrepareInput,
  type PrepareRefusal,
  packAssembler,
  packTools,
  preparedForModel,
  preparePack,
} from './meeting-pack-tool'
import { instructions } from './prompt'
import { checkScreen } from './screens'
import type { ToolContext } from './tools'
import { takeTurn } from './turns'

/**
 * PAR-70 state 5 (D2 `PAR-70-etats`): « Prépare mon rendez-vous avec Camille Vasseur. » creates
 * and assembles the adviser's meeting pack in the turn, under the adviser's rights and the day's
 * cap, and offers « Ouvrir le dossier ». The funds presented are those the adviser named.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const SANTERRE = seedId('household', `${FIRM}:santerre`)
const LORMEL = seedId('user', 'other-adviser')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')

const capAt = (n: number) => setLimit(kit.db, 'demo.meeting_packs_per_day', n)

beforeAll(async () => {
  kit = await openKit()
  await capAt(100)
}, 180_000)
afterAll(async () => kit?.close())

const lexicon = async () => []

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
}

/** The assembly's texts: « IA {key} » for every section asked, and the note. */
const composing = {
  doGenerate: async (options: { prompt: unknown }) => {
    const prompt = JSON.stringify(options.prompt)
    const keys = [...prompt.matchAll(/- key ([a-z_]+(?::[0-9a-f-]+)?),/g)].map((m) => m[1] ?? '')
    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            sections: keys.map((key) => ({ key, text: `IA ${key}` })),
            note: 'IA note',
          }),
        },
      ],
      finishReason: { unified: 'stop' as const, raw: undefined },
      usage,
      warnings: [],
    }
  },
}
const writing = () => new MockLanguageModelV4(composing)
const failing = () =>
  new MockLanguageModelV4({
    doGenerate: async () => {
      throw new Error('provider down')
    },
  })

async function ctxOf(
  userId: string,
  audience: 'investor' | 'partner' | 'backoffice' = 'partner',
  model: MockLanguageModelV4 | null = writing(),
): Promise<ToolContext> {
  return {
    db: kit.db,
    rights: await kit.rights(userId, audience),
    locale: 'fr',
    lexicon,
    ...(model ? { assemblePack: packAssembler(kit.db, model, lexicon) } : {}),
  }
}

const prepared = (out: Prepared | PrepareRefusal): Prepared => {
  if ('error' in out) throw new Error(`refused: ${JSON.stringify(out)}`)
  return out
}

async function packRow(id: string) {
  const [row] = await kit.db.select().from(t.meetingPack).where(eq(t.meetingPack.id, id))
  return row
}

async function classOf(shortName: string, code: string) {
  const [c] = await kit.db
    .select({ id: t.shareClass.id })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(and(eq(t.fund.shortName, shortName), eq(t.shareClass.code, code)))
  return c?.id
}

describe('« Prépare mon rendez-vous avec Camille Vasseur »', () => {
  it('creates and assembles her pack, for a yearly meeting, and says from what it is dated', async () => {
    const ctx = await ctxOf(PEOPLE.adviser)
    const out = prepared(await preparePack(ctx, { client: 'Camille Vasseur' }))
    expect(out.screen).toBe('meeting_pack')
    expect(out.for).toEqual({ kind: 'client', id: CLIENT_HOLDER, name: 'Camille Vasseur' })
    expect(out.assembly).toBe('done')
    // Her portfolio, her look-through, her funds' life, her file: what has figures is ticked.
    for (const kind of ['portfolio', 'look_through', 'fund_life']) {
      expect(out.sections.includes(kind)).toBe(true)
    }
    expect(out.sources.positionsAt).toBe('2026-11-13')
    expect(out.sources.fileApprovedOn).toBe('2026-03-12')
    // « Rapport VCE 3 au 30/06/2026 »: the fund by its short name, the date its report describes.
    // One report, her largest line's, as the frame shows it: « Rapport VCE 3 au 30/06/2026 ».
    expect(out.sources.reports).toEqual([{ fund: 'VCE 3', fundId: VCE3, date: '2026-06-30' }])
    const row = await packRow(out.id)
    expect(row?.holderId).toBe(CLIENT_HOLDER)
    expect(row?.purpose).toBe('annual_review')
    expect(row?.createdBy).toBe(PEOPLE.adviser)
    expect(row?.assembledAt instanceof Date).toBe(true)
    // Nothing shared nor validated: the adviser rereads it.
    expect(row?.validatedAt).toBe(null)
    const shared = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, out.id),
          eq(t.timelineEvent.action, 'meeting_pack.shared'),
        ),
      )
    expect(shared.length).toBe(0)
    const lines = await kit.db
      .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, out.id))
    // Prepared from the chat: the creation's line says so (foundations 7.4), the source is the
    // adviser's request in the app.
    expect(
      (lines.find((l) => l.action === 'meeting_pack.created')?.after as { from?: string })?.from,
    ).toBe('assistant')
    const actions = (
      await kit.db
        .select({ action: t.timelineEvent.action, actor: t.timelineEvent.actorUserId })
        .from(t.timelineEvent)
        .where(eq(t.timelineEvent.subjectId, out.id))
        .orderBy(asc(t.timelineEvent.seq))
    ).map((l) => [l.action, l.actor])
    expect(actions).toEqual([
      ['meeting_pack.created', PEOPLE.adviser],
      ['meeting_pack.assembly_requested', PEOPLE.adviser],
      ['meeting_pack.assembled', PEOPLE.adviser],
    ])
  })

  it('presents the funds the adviser named, by their class open to the firm', async () => {
    const ctx = await ctxOf(PEOPLE.adviser)
    const out = prepared(
      await preparePack(ctx, {
        client: 'Camille Vasseur',
        purpose: 'fund_presentation',
        funds: [{ fund: 'VCE 3' }],
      }),
    )
    const funds = await kit.db
      .select({ id: t.meetingPackFund.shareClassId })
      .from(t.meetingPackFund)
      .where(eq(t.meetingPackFund.meetingPackId, out.id))
    expect(funds.map((f) => f.id)).toEqual([await classOf('VCE 3', 'A')])
    expect((await packRow(out.id))?.purpose).toBe('fund_presentation')
    expect(out.sections.includes('fund_presented')).toBe(true)
  })

  it('refuses a fund the firm may not present, or one it cannot find, and writes nothing', async () => {
    const ctx = await ctxOf(PEOPLE.adviser)
    const before = (await kit.db.select({ id: t.meetingPack.id }).from(t.meetingPack)).length
    const closed = await preparePack(ctx, { client: 'Camille Vasseur', funds: [{ fund: 'VFO 3' }] })
    expect('error' in closed && closed.error).toBe('not_presentable')
    const classC = await preparePack(ctx, {
      client: 'Camille Vasseur',
      funds: [{ fund: 'VCE 3', shareClass: 'C' }],
    })
    expect('error' in classC && classC.error).toBe('not_presentable')
    const unknown = await preparePack(ctx, {
      client: 'Camille Vasseur',
      funds: [{ fund: 'Fonds imaginaire' }],
    })
    expect('error' in unknown && unknown.error).toBe('not_found')
    expect((await kit.db.select({ id: t.meetingPack.id }).from(t.meetingPack)).length).toBe(before)
  })

  it('prepares a household’s pack from one of its clients', async () => {
    const ctx = await ctxOf(PEOPLE.adviser)
    const out = prepared(await preparePack(ctx, { client: 'Olivier Santerre', household: true }))
    expect(out.for.kind).toBe('household')
    // A household's pack reads several files: no single « Dossier validé le ».
    expect(out.sources.fileApprovedOn).toBe(null)
    const row = await packRow(out.id)
    expect([row?.householdId, row?.holderId]).toEqual([SANTERRE, null])
    // The household's id names it as well.
    const byId = prepared(await preparePack(ctx, { client: SANTERRE, household: true }))
    expect((await packRow(byId.id))?.householdId).toBe(SANTERRE)
  })

  it('finds no client of another firm, and asks which client when the name names several', async () => {
    const lormel = await ctxOf(LORMEL)
    const before = (await kit.db.select({ id: t.meetingPack.id }).from(t.meetingPack)).length
    const household = await preparePack(lormel, { client: SANTERRE, household: true })
    expect('error' in household && household.error).toBe('not_found')
    expect((await kit.db.select({ id: t.meetingPack.id }).from(t.meetingPack)).length).toBe(before)
    const other = await preparePack(lormel, { client: 'Camille Vasseur' })
    expect('error' in other && other.error).toBe('not_found')
    const byId = await preparePack(lormel, { client: CLIENT_HOLDER })
    expect('error' in byId && byId.error).toBe('not_found')
    const julien = await ctxOf(PEOPLE.adviser)
    const several = await preparePack(julien, { client: 'Santerre' })
    expect('error' in several && several.error).toBe('which_holder')
  })

  it('is an adviser’s only, and only where the turn can assemble', async () => {
    const investor = await ctxOf(PEOPLE.client, 'investor')
    const own = await preparePack(investor, { client: 'Camille Vasseur' })
    expect('error' in own && own.error).toBe('not_found')
    const without = await ctxOf(PEOPLE.adviser, 'partner', null)
    const none = await preparePack(without, { client: 'Camille Vasseur' })
    expect('error' in none && none.error).toBe('not_found')
    expect(Object.keys(assistantTools(without)).includes(PREPARE_PACK)).toBe(false)
    expect(Object.keys(assistantTools(await ctxOf(PEOPLE.adviser))).includes(PREPARE_PACK)).toBe(
      true,
    )
    expect(
      Object.keys(assistantTools(await ctxOf(PEOPLE.adviser), 'video')).includes(PREPARE_PACK),
    ).toBe(false)
    // Another audience never holds it, whatever its context holds.
    for (const audience of ['investor', 'backoffice'] as const) {
      const user = audience === 'investor' ? PEOPLE.client : PEOPLE.middle
      const tools = assistantTools(await ctxOf(user, audience))
      expect(Object.keys(tools).includes(PREPARE_PACK)).toBe(false)
    }
    expect(toolNamesFor('partner').includes(PREPARE_PACK)).toBe(true)
    for (const audience of ['investor', 'backoffice'] as const) {
      expect(toolNamesFor(audience).includes(PREPARE_PACK)).toBe(false)
    }
    // The adviser's prompt tells when to prepare one; the investor's never names it.
    const rule = (audience: 'investor' | 'partner') =>
      instructions({
        rights: { audience } as never,
        locale: 'fr',
        channel: 'chat',
        today: '2026-12-06',
        context: {},
      }).includes(PREPARE_PACK)
    expect([rule('partner'), rule('investor')]).toEqual([true, false])
  })

  it('says the assembly failed, the pack kept for « Régénérer », and the day’s cap', async () => {
    const ctx = await ctxOf(PEOPLE.adviser, 'partner', failing())
    const out = prepared(
      await preparePack(ctx, { client: 'Camille Vasseur', purpose: 'file_update' }),
    )
    expect(out.assembly).toBe('failed')
    expect(out.sources).toEqual({ positionsAt: null, reports: [], fileApprovedOn: null })
    expect(
      (preparedForModel(out) as { note: string }).note.includes('could not be assembled'),
    ).toBe(true)
    expect((await packRow(out.id))?.assemblyFailedAt instanceof Date).toBe(true)
    await capAt(0)
    try {
      const capped = await preparePack(await ctxOf(PEOPLE.adviser), {
        client: 'Camille Vasseur',
        purpose: 'other',
        purposeText: 'Succession',
      })
      expect('error' in capped && capped.error).toBe('daily_cap')
    } finally {
      await capAt(100)
    }
  })

  it('asks which class when the firm may present several of the fund, and takes the one named', async () => {
    const vceC = (await classOf('VCE 3', 'C')) as string
    const [agreement] = await kit.db
      .insert(t.distributionAgreement)
      .values({ adviserFirmId: FIRM, shareClassId: vceC, startsOn: '2020-01-01' })
      .returning({ id: t.distributionAgreement.id })
    try {
      const ctx = await ctxOf(PEOPLE.adviser)
      const before = (await kit.db.select({ id: t.meetingPack.id }).from(t.meetingPack)).length
      const ask = { client: 'Albane Ravier', purpose: 'fund_presentation' as const }
      const which = await preparePack(ctx, { ...ask, funds: [{ fund: 'VCE 3' }] })
      expect(which).toMatchObject({ error: 'which_class', choices: ['A', 'C'] })
      expect((await kit.db.select({ id: t.meetingPack.id }).from(t.meetingPack)).length).toBe(
        before,
      )
      const named = prepared(
        await preparePack(ctx, { ...ask, funds: [{ fund: 'VCE 3', shareClass: 'C' }] }),
      )
      const funds = await kit.db
        .select({ id: t.meetingPackFund.shareClassId })
        .from(t.meetingPackFund)
        .where(eq(t.meetingPackFund.meetingPackId, named.id))
      expect(funds.map((f) => f.id)).toEqual([vceC])
    } finally {
      await kit.db
        .delete(t.distributionAgreement)
        .where(eq(t.distributionAgreement.id, agreement?.id as string))
    }
  })

  it('answers « still being assembled » past its share of the turn, the assembly going on', async () => {
    const base = packAssembler(kit.db, writing(), lexicon)
    let ended: Promise<unknown> = Promise.resolve()
    const ctx: ToolContext = {
      ...(await ctxOf(PEOPLE.adviser)),
      assemblePack: (w, id) => {
        const run = new Promise<void>((r) => setTimeout(r, 300)).then(() => base(w, id))
        ended = run
        return run
      },
    }
    const out = prepared(
      await preparePack(ctx, { client: 'Albane Ravier', purpose: 'file_update' }, 20),
    )
    expect(out.assembly).toBe('running')
    expect((preparedForModel(out) as { note: string }).note.includes('still being assembled')).toBe(
      true,
    )
    await ended
    expect((await packRow(out.id))?.assembledAt instanceof Date).toBe(true)
  })

  it('finds the pack its conversation just prepared for the same request, and only that one', async () => {
    const base = await ctxOf(PEOPLE.adviser)
    const inConversation = async (id: string) => ({ ...base, conversationId: id })
    const one = await inConversation('0f0e0d0c-0000-4000-8000-000000000001')
    const ask = {
      client: 'Florent Vételay',
      purpose: 'other' as const,
      purposeText: 'Succession',
      funds: [{ fund: 'VFC 3' }],
    }
    const first = prepared(await preparePack(one, ask))
    const count = async () =>
      (
        await kit.db
          .select({ id: t.meetingPack.id })
          .from(t.meetingPack)
          .where(eq(t.meetingPack.createdBy, PEOPLE.adviser))
      ).length
    const before = await count()
    // The turn retried: the same pack, nothing written.
    const again = prepared(await preparePack(one, ask))
    expect([again.id, again.assembly, await count()]).toEqual([first.id, 'done', before])
    // Each part of the request changed alone, or another conversation: another pack.
    const variants: [string, ToolContext, PrepareInput][] = [
      ['words', one, { ...ask, purposeText: 'Achat immobilier' }],
      ['funds', one, { ...ask, funds: [{ fund: 'VCE 3' }] }],
      ['purpose', one, { client: ask.client, purpose: 'file_update', funds: ask.funds }],
      ['client', one, { ...ask, client: 'Albane Ravier' }],
      ['conversation', await inConversation('0f0e0d0c-0000-4000-8000-000000000002'), ask],
      ['no conversation', base, ask],
    ]
    const ids = new Set([first.id])
    for (const [what, ctx, input] of variants) {
      const out = prepared(await preparePack(ctx, input))
      expect([what, ids.has(out.id)]).toEqual([what, false])
      ids.add(out.id)
    }
  })

  it('keeps the assembly within what the turn has left', () => {
    const ctx = { deadline: 1_000_000 } as ToolContext
    expect(budgetOf(ctx, 1_000_000 - 200_000)).toBe(ASSEMBLY_BUDGET_MS)
    expect(budgetOf(ctx, 1_000_000 - ANSWER_RESERVE_MS - 5_000)).toBe(5_000)
    expect(budgetOf(ctx, 1_000_000 - 10_000)).toBe(0)
    expect(budgetOf({} as ToolContext)).toBe(ASSEMBLY_BUDGET_MS)
    // The turn's context carries its end.
    const given = packTools(kit.db, writing(), lexicon, undefined, 123)
    expect([given.deadline, typeof given.assemblePack]).toEqual([123, 'function'])
  })

  it('opens the pack by its id as a screen of the adviser, never another firm’s', async () => {
    const ctx = await ctxOf(PEOPLE.adviser)
    const out = prepared(await preparePack(ctx, { client: 'Camille Vasseur' }))
    expect(await checkScreen(ctx, { screen: 'meeting_pack', id: out.id })).toEqual({
      screen: 'meeting_pack',
      id: out.id,
      filter: null,
    })
    const lormel = await ctxOf(LORMEL)
    const refused = await checkScreen(lormel, { screen: 'meeting_pack', id: out.id })
    expect('error' in refused && refused.error).toBe('not_found')
    const missing = await checkScreen(ctx, { screen: 'meeting_pack' })
    expect('error' in missing && missing.error).toBe('missing_id')
  })
})

async function drain(stream: ReadableStream): Promise<UIMessageChunk[]> {
  const out: UIMessageChunk[] = []
  const reader = stream.getReader()
  for (;;) {
    const { done, value: chunk } = await reader.read()
    if (done) return out
    out.push(chunk as UIMessageChunk)
  }
}

describe('a turn of the adviser’s chat', () => {
  it('prepares the pack with the turn’s model and keeps the call in the answer', async () => {
    let step = 0
    const model = new MockLanguageModelV4({
      ...composing,
      doStream: async () => {
        step += 1
        const chunks =
          step === 1
            ? [
                {
                  type: 'tool-call',
                  toolCallId: 'c-prepare',
                  toolName: PREPARE_PACK,
                  input: JSON.stringify({ client: 'Camille Vasseur' }),
                },
                { type: 'finish', finishReason: { unified: 'tool-calls', raw: undefined }, usage },
              ]
            : [
                { type: 'text-start', id: 't' },
                { type: 'text-delta', id: 't', delta: 'J’ai assemblé un premier dossier.' },
                { type: 'text-end', id: 't' },
                { type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage },
              ]
        return { stream: simulateReadableStream({ chunks: chunks as never[] }) }
      },
    })
    const rights = await kit.rights(PEOPLE.adviser, 'partner')
    const c = value(await openConversation(kit.db, rights, {}))
    const outcome = await takeTurn(
      kit.db,
      rights,
      {
        conversationId: c.id,
        text: 'Prépare mon rendez-vous avec Camille Vasseur.',
        channel: 'chat',
        locale: 'fr',
      },
      { model, lexicon },
    )
    const chunks = await drain(value(outcome))
    const output = chunks.find(
      (ch) => ch.type === 'tool-output-available' && ch.toolCallId === 'c-prepare',
    ) as { output: Prepared } | undefined
    expect(output?.output.screen).toBe('meeting_pack')
    expect(output?.output.assembly).toBe('done')
    expect((await packRow(output?.output.id ?? ''))?.createdBy).toBe(PEOPLE.adviser)
  })
})
