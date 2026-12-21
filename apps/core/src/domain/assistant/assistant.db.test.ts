import { simulateReadableStream, type UIMessageChunk } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { ASSISTANT_TURN } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import { writer } from '../write'
import { assistantTools, resolveView, toolNamesFor } from './catalogue'
import {
  deleteConversation,
  listConversations,
  openConversation,
  ownConversation,
  readConversation,
} from './conversations'
import { answerViewPdf, listPins, MAX_PINS, pinPdf, pinQuestion, pinView, unpinView } from './pins'
import { preload } from './preload'
import { instructions, r11 } from './prompt'
import { checkScreen } from './screens'
import { READ_TOOLS, type ToolContext } from './tools'
import { MAX_STEPS, TURN_LOCK_MS, takeTurn } from './turns'

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 120_000)
afterAll(async () => {
  await kit?.close()
})

const lexicon = async () => [
  {
    slug: 'dpi',
    term: 'DPI',
    aliases: ['distributed to paid-in'],
    short: 'Ce que le fonds vous a rendu, rapporté à ce que vous avez versé.',
    long: null,
    related: [],
    source: null,
  },
]

const ctxOf = async (userId: string, audience: 'investor' | 'partner' | 'backoffice') =>
  ({
    db: kit.db,
    rights: await kit.rights(userId, audience),
    locale: 'fr',
    lexicon,
  }) satisfies ToolContext

const run = (ctx: ToolContext, name: string, input: Record<string, unknown>) => {
  const tool = READ_TOOLS[name]
  if (!tool) throw new Error(`no tool ${name}`)
  return tool.run(ctx, input) as Promise<Record<string, unknown>>
}

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
}

/** A model that answers each step from the script, in order. */
function scripted(steps: Record<string, unknown>[][]) {
  let i = 0
  const prompts: unknown[] = []
  const choices: unknown[] = []
  const offered: string[][] = []
  const model = new MockLanguageModelV4({
    doStream: async (options) => {
      prompts.push(options.prompt)
      choices.push(options.toolChoice)
      offered.push((options.tools ?? []).map((tool) => tool.name))
      const chunks = steps[Math.min(i, steps.length - 1)] ?? []
      i += 1
      return { stream: simulateReadableStream({ chunks: chunks as never[] }) }
    },
  })
  return { model, prompts, choices, offered }
}

const say = (text: string) => [
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: text },
  { type: 'text-end', id: 't' },
  { type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage },
]

const call = (toolName: string, input: unknown) => [
  { type: 'tool-call', toolCallId: `c-${toolName}`, toolName, input: JSON.stringify(input) },
  { type: 'finish', finishReason: { unified: 'tool-calls', raw: undefined }, usage },
]

async function drain(stream: ReadableStream): Promise<UIMessageChunk[]> {
  const out: UIMessageChunk[] = []
  const reader = stream.getReader()
  for (;;) {
    const { done, value: chunk } = await reader.read()
    if (done) return out
    out.push(chunk as UIMessageChunk)
  }
}

describe('the tools read under the session’s rights', () => {
  it('gives each audience its own catalogue', async () => {
    const investor = toolNamesFor('investor')
    const partner = toolNamesFor('partner')
    expect(investor.includes('list_clients')).toBe(false)
    expect(partner.includes('list_clients')).toBe(true)
    expect(investor.includes('render_view')).toBe(true)
    const held = Object.keys(assistantTools(await ctxOf(PEOPLE.client, 'investor')))
    expect(held.sort()).toEqual([...investor].sort())
  })

  it('reads the investor’s own portfolio, at the latest NAV, with its source', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const out = await run(ctx, 'get_portfolio', {})
    const holders = out.holders as { holder: string; positions: { valueEur: number }[] }[]
    expect(holders.length > 0).toBe(true)
    expect(holders.some((h) => h.holder.includes('Vasseur'))).toBe(true)
    expect(holders.flatMap((h) => h.positions).length > 0).toBe(true)
    expect(typeof out.source).toBe('string')
  })

  it('names the fund of each subscription, and of each order waiting on the user', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const out = await run(ctx, 'get_subscription_status', {})
    const lines = out.subscriptions as { fund: string | null }[]
    expect(lines.length > 0).toBe(true)
    expect(lines.every((l) => typeof l.fund === 'string' && l.fund.length > 0)).toBe(true)
    // An order whose next step is hers.
    const [cls] = await kit.db
      .select({ id: t.shareClass.id, fundId: t.shareClass.fundId })
      .from(t.shareClass)
      .limit(1)
    const [order] = await kit.db
      .insert(t.subscription)
      .values({
        reference: 'DEMO-ASSISTANT-MINE',
        holderId: seedId('holder', 'client-1'),
        fundId: cls?.fundId as string,
        shareClassId: cls?.id as string,
        channel: 'advised',
        amount: 100_000,
        status: 'under_review',
        ownerRole: 'investor',
        initiatorUserId: PEOPLE.adviser,
      })
      .returning({ id: t.subscription.id })
    try {
      const actions = await run(ctx, 'list_my_actions', {})
      const orders = actions.orders as { fund: string | null }[]
      expect(orders.length > 0).toBe(true)
      expect(orders.every((o) => typeof o.fund === 'string' && o.fund.length > 0)).toBe(true)
    } finally {
      await kit.db.delete(t.subscription).where(eq(t.subscription.id, order?.id as string))
    }
  })

  it('names the report of the look-through by its document, so a source opens it', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const out = await run(ctx, 'get_look_through', {})
    const reports = (
      out.funds as { report: { document: string | null; documentId: string | null } | null }[]
    )
      .map((f) => f.report)
      .filter((r) => r !== null)
    expect(reports.length > 0).toBe(true)
    for (const r of reports) {
      expect(typeof r?.documentId === 'string' && r.document !== null).toBe(true)
      // The id is the very report the chip names, not another document of the fund.
      const [row] = await kit.db
        .select({ title: t.document.title })
        .from(t.document)
        .where(eq(t.document.id, r?.documentId as string))
      expect(row?.title === r?.document).toBe(true)
    }
  })

  it('never reads another holder by naming it', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    for (const name of ['get_portfolio', 'get_operations', 'list_documents', 'get_look_through']) {
      const out = await run(ctx, name, { holder: 'Ormelune Investissements' })
      expect(out.error).toBe('not_found')
    }
    const byId = await run(ctx, 'get_portfolio', { holder: seedId('holder', 'lp3-entity') })
    expect(byId.error).toBe('not_found')
  })

  it('keeps an adviser to the clients of their firm', async () => {
    const mine = await ctxOf(PEOPLE.adviser, 'partner')
    const summary = await run(mine, 'get_client_summary', { client: 'Camille Vasseur' })
    expect(summary.name).toBe('Camille Vasseur')
    // An order under way names its fund, as the subscriptions' view does (#144).
    const [cls] = await kit.db
      .select({ id: t.shareClass.id, fundId: t.shareClass.fundId })
      .from(t.shareClass)
      .limit(1)
    const [order] = await kit.db
      .insert(t.subscription)
      .values({
        reference: 'DEMO-ASSISTANT-FUND',
        holderId: seedId('holder', 'client-1'),
        fundId: cls?.fundId as string,
        shareClassId: cls?.id as string,
        channel: 'advised',
        amount: 100_000,
        status: 'under_review',
        ownerRole: 'middle_office',
        initiatorUserId: PEOPLE.adviser,
      })
      .returning({ id: t.subscription.id })
    try {
      const again = await run(mine, 'get_client_summary', { client: 'Camille Vasseur' })
      const orders = again.ordersInProgress as { fund: string | null }[]
      expect(orders.length > 0).toBe(true)
      expect(orders.every((o) => typeof o.fund === 'string' && o.fund.length > 0)).toBe(true)
    } finally {
      await kit.db.delete(t.subscription).where(eq(t.subscription.id, order?.id as string))
    }
    const other = await ctxOf(seedId('user', 'other-adviser'), 'partner')
    const refused = await run(other, 'get_client_summary', { client: 'Camille Vasseur' })
    expect(refused.error).toBe('not_found')
    const listed = (await run(other, 'list_clients', {})).clients as { name: string }[]
    expect(listed.some((c) => c.name === 'Camille Vasseur')).toBe(false)
  })

  it('asks which client when an adviser names none', async () => {
    const ctx = await ctxOf(PEOPLE.adviser, 'partner')
    const out = await run(ctx, 'get_portfolio', {})
    expect(out.error).toBe('which_holder')
  })

  it('answers a term from the lexicon, or says it is not there', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const hit = await run(ctx, 'explain_term', { term: 'dpi' })
    expect(hit.inLexicon).toBe(true)
    expect(String(hit.source)).toContain('Lexique')
    const miss = await run(ctx, 'explain_term', { term: 'carried interest' })
    expect(miss.inLexicon).toBe(false)
  })
})

describe('open_screen and suggest_follow_ups (#448)', () => {
  it('holds both in the chat and in the video session, where the model meets them in the history', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const chat = Object.keys(assistantTools(ctx))
    expect(chat.includes('open_screen') && chat.includes('suggest_follow_ups')).toBe(true)
    const video = Object.keys(assistantTools(ctx, 'video'))
    expect(video.includes('open_screen')).toBe(true)
    expect(video.includes('suggest_follow_ups')).toBe(true)
    expect(video.sort()).toEqual(toolNamesFor('investor', 'video').sort())
  })

  it('offers a screen only as the session could open it', async () => {
    const investor = await ctxOf(PEOPLE.client, 'investor')
    expect(await checkScreen(investor, { screen: 'portfolio' })).toEqual({
      screen: 'portfolio',
      id: null,
      filter: null,
    })
    expect(await checkScreen(investor, { screen: 'client', id: 'Camille Vasseur' })).toEqual(
      expect.objectContaining({ error: 'not_found' }),
    )
    const fund = (await checkScreen(investor, { screen: 'fund', id: 'VCE 3' })) as {
      id: string
    }
    expect(typeof fund.id).toBe('string')
    expect((await checkScreen(investor, { screen: 'fund' })) as object).toEqual(
      expect.objectContaining({ error: 'missing_id' }),
    )
    // Another holder's subscription is not found, as on the screen.
    const [other] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, seedId('holder', 'lp3-entity')))
    if (other) {
      expect(await checkScreen(investor, { screen: 'subscription', id: other.id })).toEqual(
        expect.objectContaining({ error: 'not_found' }),
      )
    }
    const adviser = await ctxOf(PEOPLE.adviser, 'partner')
    const client = (await checkScreen(adviser, { screen: 'client', id: 'Camille Vasseur' })) as {
      id: string
    }
    expect(typeof client.id).toBe('string')
    const household = (await checkScreen(adviser, {
      screen: 'household',
      id: 'Camille Vasseur',
    })) as { screen: string; id: string }
    expect(household.screen).toBe('household')
    expect(household.id === client.id).toBe(false)
    const again = (await checkScreen(adviser, { screen: 'household', id: household.id })) as {
      id: string
    }
    expect(again.id).toBe(household.id)
    const outsider = await ctxOf(seedId('user', 'other-adviser'), 'partner')
    for (const target of [
      { screen: 'client', id: 'Camille Vasseur' },
      { screen: 'household', id: household.id },
    ]) {
      expect(await checkScreen(outsider, target)).toEqual(
        expect.objectContaining({ error: 'not_found' }),
      )
    }
    const staff = await ctxOf(PEOPLE.middle, 'backoffice')
    // Only the screens a portal has built are offered (#496).
    for (const [ctx, screen, id] of [
      [investor, 'look_through', undefined],
      [adviser, 'meeting_pack', client.id],
      [staff, 'fund', 'VCE 3'],
    ] as const) {
      expect(await checkScreen(ctx, { screen, id }), screen).toEqual(
        expect.objectContaining({ error: 'not_found' }),
      )
    }
    // The prompt's examples of screens are each audience's own: no screen it cannot offer.
    const said = (ctx: typeof staff) =>
      instructions({ rights: ctx.rights, locale: 'fr', channel: 'chat', today: '2026-12-01' })
        .split('\n')
        .find((line) => line.includes('call open_screen')) ?? ''
    expect(said(staff).includes('the work list')).toBe(true)
    expect([said(staff), said(investor), said(adviser)].map((l) => l.includes('fund'))).toEqual([
      false,
      true,
      true,
    ])
    expect(/look-through|meeting pack/.test(said(investor) + said(adviser))).toBe(false)
    expect(await checkScreen(staff, { screen: 'subscriptions' })).toEqual({
      screen: 'subscriptions',
      id: null,
      filter: 'in_progress',
    })
    expect(
      (
        (await checkScreen(staff, { screen: 'subscriptions', filter: 'to_check' })) as {
          filter: string
        }
      ).filter,
    ).toBe('to_check')
  })

  it('writes her answer first, then what is shown under it, and nothing after', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const { model, prompts, offered } = scripted([
      say('Bonjour.'),
      [
        ...say('Ce texte ne doit pas venir.').slice(0, 3),
        ...call('suggest_follow_ups', { questions: ['Quelle est la valeur de mes parts ?'] }),
      ],
      say('Ni celui-ci.'),
    ])
    const outcome = await takeTurn(
      kit.db,
      rights,
      { conversationId: c.id, text: 'Bonjour', channel: 'chat', locale: 'fr' },
      { model, lexicon },
    )
    const chunks = await drain(value(outcome))
    const text = JSON.stringify(chunks)
    expect(text.includes('Bonjour.')).toBe(true)
    expect(text.includes('Quelle est la valeur de mes parts ?')).toBe(true)
    // Words in the second part are not shown: her answer is written.
    expect(text.includes('Ce texte ne doit pas venir.')).toBe(false)
    expect(text.includes('Ni celui-ci.')).toBe(false)
    expect(prompts.length).toBe(2)
    // Her answer is asked with her reads and none of what is shown under it; then only that.
    const shown = ['render_view', 'suggest_follow_ups']
    expect(offered[0]?.some((n) => shown.includes(n))).toBe(false)
    // A screen is offered with her answer: her words say so, its button needs the check first.
    expect(offered[0]?.includes('get_portfolio') && offered[0]?.includes('open_screen')).toBe(true)
    expect([...(offered[1] ?? [])].sort()).toEqual(shown)
    // The second part is asked after her answer, as a question of its own.
    const second = JSON.stringify(prompts[1])
    expect(second.includes('Bonjour.') && second.includes('Your answer above is written')).toBe(
      true,
    )
    // The suggestions come after her words in the answer kept.
    const read = value(await readConversation(kit.db, rights, c.id)) as {
      messages: { parts: { type: string }[] }[]
    }
    const parts = read.messages.at(-1)?.parts.map((p) => p.type) ?? []
    expect(parts.lastIndexOf('text') < parts.indexOf('tool-suggest_follow_ups')).toBe(true)
  })

  it('shows nothing under an answer with no words of her own', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const { model, prompts } = scripted([
      [{ type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage }],
      call('suggest_follow_ups', { questions: ['Quelle est la valeur de mes parts ?'] }),
    ])
    const outcome = await takeTurn(
      kit.db,
      rights,
      { conversationId: c.id, text: 'Où en est ma souscription ?', channel: 'chat', locale: 'fr' },
      { model, lexicon },
    )
    const text = JSON.stringify(await drain(value(outcome)))
    expect(text.includes('Quelle est la valeur de mes parts ?')).toBe(false)
    expect(prompts.length).toBe(1)
  })

  it('draws again a view refused under her words, and only a view', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const drawn = {
      title: 'Vos fonds',
      components: [
        { type: 'donut', source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_fund' } },
      ],
    }
    const toolCall = (toolCallId: string, toolName: string, input: unknown) => ({
      type: 'tool-call',
      toolCallId,
      toolName,
      input: JSON.stringify(input),
    })
    // Refused by the server (a dataset its tool does not list), or by its input's schema.
    for (const [spec, mark] of [
      [
        {
          title: 'Vos fonds',
          components: [
            { type: 'bar_chart', source: { tool: 'get_portfolio', input: {}, dataset: 'nope' } },
          ],
        },
        'view_refused',
      ],
      [{ title: 'Vos fonds', components: [] }, 'tool-input-error'],
    ] as const) {
      const c = value(await openConversation(kit.db, rights, {}))
      const { model, prompts, offered } = scripted([
        say('Voici vos fonds.'),
        [
          toolCall('v1', 'render_view', spec),
          toolCall('f1', 'suggest_follow_ups', {
            questions: ['Quelle est la valeur de mes parts ?'],
          }),
          { type: 'finish', finishReason: { unified: 'tool-calls', raw: undefined }, usage },
        ],
        call('render_view', drawn),
        say('Ce texte ne doit pas venir.'),
      ])
      const outcome = await takeTurn(
        kit.db,
        rights,
        { conversationId: c.id, text: 'Mes fonds en graphique ?', channel: 'chat', locale: 'fr' },
        { model, lexicon },
      )
      const chunks = await drain(value(outcome))
      const text = JSON.stringify(chunks)
      expect(text.includes(mark), mark).toBe(true)
      expect(text.includes('Quelle est la valeur de mes parts ?'), mark).toBe(true)
      expect(
        chunks.some(
          (k) =>
            k.type === 'tool-output-available' &&
            JSON.stringify(k.output).includes('"kind":"series"'),
        ),
        mark,
      ).toBe(true)
      expect(prompts.length, mark).toBe(3)
      expect(offered[2], mark).toEqual(['render_view'])
    }
  })
})

describe('the reads made before the model (#144, latency)', () => {
  const systemOf = (prompt: unknown) =>
    ((prompt as { role: string; content: unknown }[]).find((m) => m.role === 'system')
      ?.content as string) ?? ''

  it('gives the model the portfolio and the actions, and their chips only when her words use them', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, ctx.rights, {}))
    const portfolio = await run(ctx, 'get_portfolio', {})
    const fund = (portfolio.holders as { positions: { fund: { name: string } }[] }[])[0]
      ?.positions[0]?.fund.name as string
    expect(typeof fund === 'string' && fund.length >= 4).toBe(true)

    const quiet = scripted([say('Bonjour, que puis-je faire pour vous ?')])
    const first = await drain(
      value(
        await takeTurn(
          kit.db,
          ctx.rights,
          { conversationId: c.id, text: 'Bonjour', channel: 'chat', locale: 'fr' },
          { model: quiet.model, lexicon },
        ),
      ),
    )
    const system = systemOf(quiet.prompts[0])
    expect(system.includes('Already read for this question')).toBe(true)
    expect(system.includes(`get_portfolio: ${JSON.stringify(portfolio)}`)).toBe(true)
    expect(system.includes('list_my_actions: ')).toBe(true)
    // An answer that uses none of it shows no chip for it.
    expect(JSON.stringify(first).includes('preload-')).toBe(false)

    const told = scripted([say(`Vous détenez des parts de ${fund}.`)])
    const second = await drain(
      value(
        await takeTurn(
          kit.db,
          ctx.rights,
          { conversationId: c.id, text: 'Que détiens-je ?', channel: 'chat', locale: 'fr' },
          { model: told.model, lexicon },
        ),
      ),
    )
    const at = second.findIndex(
      (k) => k.type === 'tool-output-available' && k.toolCallId === 'preload-get_portfolio',
    )
    expect(at >= 0 && at < second.findIndex((k) => k.type === 'finish')).toBe(true)
    // The history keeps it as the call it would have been.
    const read = value(await readConversation(kit.db, ctx.rights, c.id)) as {
      messages: { parts: { type: string; toolCallId?: string }[] }[]
    }
    const kept = read.messages.at(-1)?.parts ?? []
    expect(
      kept.some((p) => p.type === 'tool-get_portfolio' && p.toolCallId === 'preload-get_portfolio'),
    ).toBe(true)
  })

  it('sends back no read made beforehand in a later turn: each turn has its own', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, ctx.rights, {}))
    const portfolio = await run(ctx, 'get_portfolio', {})
    const fund = (portfolio.holders as { positions: { fund: { name: string } }[] }[])[0]
      ?.positions[0]?.fund.name as string
    for (const text of ['Que détiens-je ?', 'Et encore ?']) {
      await drain(
        value(
          await takeTurn(
            kit.db,
            ctx.rights,
            { conversationId: c.id, text, channel: 'chat', locale: 'fr' },
            { model: scripted([say(`Vous détenez ${fund}.`)]).model, lexicon },
          ),
        ),
      )
    }
    const third = scripted([say('Bonjour.')])
    await drain(
      value(
        await takeTurn(
          kit.db,
          ctx.rights,
          { conversationId: c.id, text: 'Et ensuite ?', channel: 'chat', locale: 'fr' },
          { model: third.model, lexicon },
        ),
      ),
    )
    const sent = JSON.stringify(
      (third.prompts[0] as { role: string }[]).filter((m) => m.role !== 'system'),
    )
    expect(sent.includes('preload-')).toBe(false)
    // The answers kept still show where their figures came from.
    const read = value(await readConversation(kit.db, ctx.rights, c.id)) as {
      messages: { parts: { toolCallId?: string }[] }[]
    }
    const kept = read.messages
      .flatMap((m) => m.parts)
      .filter((p) => p.toolCallId?.startsWith('preload-'))
    expect(kept.length >= 2).toBe(true)
  })

  it('leaves to the model a read too long, or one that fails', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const all = await preload(ctx)
    expect(all.map((l) => l.name).sort()).toEqual(['get_portfolio', 'list_my_actions'])
    // A result over the bound is not given beforehand.
    const sizes = all.map((l) => JSON.stringify(l.output).length)
    const short = await preload(ctx, Math.min(...sizes))
    expect(short.length).toBe(1)
    expect(JSON.stringify(short[0]?.output).length).toBe(Math.min(...sizes))
    // A read that fails, at once or later, leaves the turn to the model.
    const broken = {
      ...ctx,
      db: new Proxy(kit.db, {
        get() {
          throw new Error('database down')
        },
      }),
    } as ToolContext
    expect(await preload(broken)).toEqual([])
  })

  it('leaves to the model a read refused beforehand: an adviser’s portfolio names no client', async () => {
    const rights = await kit.rights(PEOPLE.adviser, 'partner')
    const c = value(await openConversation(kit.db, rights, {}))
    const { model, prompts } = scripted([say('Bonjour.')])
    await drain(
      value(
        await takeTurn(
          kit.db,
          rights,
          { conversationId: c.id, text: 'Bonjour', channel: 'chat', locale: 'fr' },
          { model, lexicon },
        ),
      ),
    )
    const system = systemOf(prompts[0])
    expect(system.includes('get_portfolio: ')).toBe(false)
    expect(system.includes('list_my_actions: ')).toBe(true)
  })
})

describe('a view’s cells in the words of the screens (#461)', () => {
  it('writes an operation’s type and a client’s file and wait as the screens do', async () => {
    const client = await ctxOf(PEOPLE.client, 'investor')
    const ops = await run(client, 'get_operations', {})
    const opsTable = READ_TOOLS.get_operations?.datasets?.table?.of(ops, client) as {
      rows: unknown[][]
    }
    const types = new Set(opsTable.rows.map((r) => r[1]))
    expect(types.has('Souscription') && !types.has('subscription')).toBe(true)
    const adviser = await ctxOf(PEOPLE.adviser, 'partner')
    const clients = await run(adviser, 'list_clients', {})
    const table = READ_TOOLS.list_clients?.datasets?.table?.of(clients, adviser) as {
      rows: unknown[][]
    }
    const codes = new Set([
      'draft',
      'submitted',
      'in_review',
      'info_requested',
      'approved',
      'update_due',
      'restricted',
      'rejected',
      'onevest',
      'client',
      'me',
    ])
    const cells = table.rows.flatMap((r) => [r[2], r[3]]).filter((v) => typeof v === 'string')
    expect(cells.length > 0 && cells.every((v) => !codes.has(v as string))).toBe(true)
    // The codes stay beside the words, for the model.
    const first = (clients.clients as Record<string, unknown>[])[0]
    expect(
      typeof first?.fileStatus === 'string' && typeof first?.fileStatusLabel === 'string',
    ).toBe(true)
  })
})

describe('a turn that reaches its last step (#461)', () => {
  it('calls no tool on the last step of her answer, so it ends with words', async () => {
    const choices: unknown[] = []
    const model = new MockLanguageModelV4({
      doStream: async (options) => {
        const answering = (options.tools ?? []).some((tool) => tool.name === 'explain_term')
        if (answering) choices.push(options.toolChoice?.type ?? 'auto')
        const chunks = !answering
          ? [{ type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage }]
          : options.toolChoice?.type === 'none'
            ? say('Voici ce que j’ai trouvé.')
            : call('explain_term', { term: 'DPI' })
        return { stream: simulateReadableStream({ chunks: chunks as never[] }) }
      },
    })
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const outcome = await takeTurn(
      kit.db,
      rights,
      { conversationId: c.id, text: 'Expliquez tout', channel: 'chat', locale: 'fr' },
      { model, lexicon },
    )
    const text = JSON.stringify(await drain(value(outcome)))
    // Her answer takes two steps fewer than the turn: what is shown under it has them.
    expect(choices.length).toBe(MAX_STEPS - 2)
    expect(choices.slice(0, -1).every((x) => x !== 'none') && choices.at(-1) === 'none').toBe(true)
    expect(text.includes('Voici ce que j’ai trouvé.')).toBe(true)
  })
})

describe('pinned views (#447)', () => {
  const spec = {
    title: 'Votre portefeuille',
    components: [
      { type: 'bar_chart', source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_fund' } },
    ],
  }
  /** A conversation of the user whose answer drew `spec` by the call `v1`, and asked `t1`. */
  async function drawn(userId: string, audience: 'investor' | 'partner' | 'backoffice') {
    const rights = await kit.rights(userId, audience)
    const c = value(await openConversation(kit.db, rights, {}))
    await kit.db.insert(t.aiMessage).values({
      conversationId: c.id,
      role: 'user',
      parts: [{ type: 'text', text: 'Mon portefeuille par fonds ?' }],
      createdAt: new Date(Date.now() - 1000),
    })
    await kit.db.insert(t.aiMessage).values({
      conversationId: c.id,
      role: 'assistant',
      parts: [
        { type: 'tool-explain_term', toolCallId: 't1', state: 'output-available', input: {} },
        { type: 'tool-render_view', toolCallId: 'v1', state: 'output-available', input: spec },
      ],
    })
    return c.id
  }

  it('pins the view of one answer, fills it again under the rights, and unpins it', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const conversationId = await drawn(PEOPLE.client, 'investor')
    const pin = value(await pinView(ctx, { conversationId, toolCallId: 'v1' }))
    expect(pin.title).toBe('Votre portefeuille')
    expect(pin.created).toBe(true)
    // The same answer pinned again is the same pin, never a second row (#491).
    const again = value(await pinView(ctx, { conversationId, toolCallId: 'v1' }))
    expect([again.id, again.created]).toEqual([pin.id, false])
    // Another view of the same conversation is its own pin.
    await kit.db.insert(t.aiMessage).values({
      conversationId,
      role: 'assistant',
      parts: [
        { type: 'tool-render_view', toolCallId: 'v2', state: 'output-available', input: spec },
      ],
    })
    const second = value(await pinView(ctx, { conversationId, toolCallId: 'v2' }))
    expect([second.id === pin.id, second.created]).toEqual([false, true])
    value(await unpinView(kit.db, ctx.rights, second.id))
    const list = value(await listPins(ctx))
    const listed = list.items
    expect(list.max).toBe(MAX_PINS)
    expect(listed.filter((p) => p.title === pin.title).length).toBe(1)
    const mine = listed.find((p) => p.id === pin.id)
    expect(mine?.view !== undefined && !('error' in mine.view)).toBe(true)
    // The titles alone, before the figures (#510).
    const titles = value(await listPins(ctx, { fill: false }))
    const bare = titles.items.find((p) => p.id === pin.id)
    expect([bare?.title, bare !== undefined && 'view' in bare, titles.max]).toEqual([
      pin.title,
      false,
      MAX_PINS,
    ])
    // Each pin names the answer it came from (#491).
    expect([mine?.conversationId, mine?.toolCallId]).toEqual([conversationId, 'v1'])
    // Kept as a specification, never as figures.
    const [row] = await kit.db.select().from(t.pinnedView).where(eq(t.pinnedView.id, pin.id))
    expect(JSON.stringify(row?.specification).includes('"data"')).toBe(false)
    // The question is not copied: it is read from the conversation while it lives.
    expect(JSON.stringify(row).includes('Mon portefeuille')).toBe(false)
    const link = {
      conversationId: row?.conversationId ?? null,
      toolCallId: row?.toolCallId ?? null,
    }
    expect(await pinQuestion(ctx, link)).toBe('Mon portefeuille par fonds ?')
    // The conversation deleted, the pin stays, without the question.
    value(await deleteConversation(kit.db, ctx.rights, conversationId))
    const orphan = value(await listPins(ctx)).items.find((p) => p.id === pin.id)
    expect([orphan?.conversationId, orphan?.toolCallId]).toEqual([null, 'v1'])
    const [kept] = await kit.db.select().from(t.pinnedView).where(eq(t.pinnedView.id, pin.id))
    expect(kept?.conversationId).toBe(null)
    expect(await pinQuestion(ctx, link)).toBe(null)
    expect(value(await pinPdf(ctx, pin.id)).fileName.endsWith('.pdf')).toBe(true)
    // Another user, or the same user on another audience's home: not theirs.
    for (const [who, audience] of [
      [PEOPLE.adviser, 'partner'],
      [seedId('user', 'lp3-contact'), 'investor'],
      [PEOPLE.client, 'partner'],
    ] as const) {
      const other = await ctxOf(who, audience)
      const listed = value(await listPins(other)).items.some((p) => p.id === pin.id)
      expect(listed, `${who} ${audience} lists`).toBe(false)
      expect((await unpinView(kit.db, other.rights, pin.id)).ok, `${who} ${audience}`).toBe(false)
    }
    value(await unpinView(kit.db, ctx.rights, pin.id))
    expect(value(await listPins(ctx)).items.some((p) => p.id === pin.id)).toBe(false)
  })

  it('prints a pinned view, or the view of an answer, filled now, for its user only', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const conversationId = await drawn(PEOPLE.client, 'investor')
    const pin = value(await pinView(ctx, { conversationId, toolCallId: 'v1' }))
    const at = new Date('2026-12-01T09:00:00Z')
    const printed = value(await pinPdf(ctx, pin.id, at))
    expect(Buffer.from(printed.bytes.slice(0, 5)).toString()).toBe('%PDF-')
    expect(printed.fileName).toBe('onevest-vue-votre-portefeuille-2026-12-01.pdf')
    const answered = value(await answerViewPdf(ctx, { conversationId, toolCallId: 'v1' }, at))
    expect(answered.fileName).toBe(printed.fileName)
    // Not the call of a view; another user's pin or conversation: refused.
    const notView = await answerViewPdf(ctx, { conversationId, toolCallId: 't1' })
    expect(notView.ok === false && notView.status === 400).toBe(true)
    // Another user of the same audience, another audience: not theirs.
    for (const [who, audience] of [
      [PEOPLE.adviser, 'partner'],
      [seedId('user', 'lp3-contact'), 'investor'],
      [PEOPLE.client, 'partner'],
    ] as const) {
      const other = await ctxOf(who, audience)
      const theirs = await pinPdf(other, pin.id)
      expect(theirs.ok === false && theirs.status === 404, `${who} pin`).toBe(true)
      const stolen = await answerViewPdf(other, { conversationId, toolCallId: 'v1' })
      // A conversation is the user's in every audience (#422), but its view is filled under
      // the session's rights: the client's portfolio is no adviser's, so nothing is printed.
      const refused = who === PEOPLE.client ? 400 : 404
      expect(stolen.ok ? 200 : stolen.status, `${who} ${audience} answer`).toBe(refused)
    }
    value(await unpinView(kit.db, ctx.rights, pin.id))
    const gone = await pinPdf(ctx, pin.id)
    expect(gone.ok === false && gone.status === 404).toBe(true)
  })

  it('refuses another user’s conversation, a call that is not a view, and past the home’s count', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const conversationId = await drawn(PEOPLE.client, 'investor')
    const adviser = await ctxOf(PEOPLE.adviser, 'partner')
    const stolen = await pinView(adviser, { conversationId, toolCallId: 'v1' })
    expect(stolen.ok === false && stolen.status === 404).toBe(true)
    const notView = await pinView(ctx, { conversationId, toolCallId: 't1' })
    expect(notView.ok === false && notView.status === 400).toBe(true)
    const pinned: string[] = []
    // Twelve answers, each its own pin; the thirteenth is refused.
    for (let i = 0; i < MAX_PINS + 1; i++) {
      const answer = i === 0 ? conversationId : await drawn(PEOPLE.client, 'investor')
      const out = await pinView(ctx, { conversationId: answer, toolCallId: 'v1' })
      if (out.ok) pinned.push(out.value.id)
      else expect(out.status).toBe(409)
    }
    expect(pinned.length).toBe(MAX_PINS)
    // The count is a home's: the same user's other home still takes a view (the catalogue,
    // which every audience reads).
    const catalogue = {
      title: 'Catalogue',
      components: [
        { type: 'fund_card', source: { tool: 'list_funds', input: {}, dataset: 'funds' } },
      ],
    }
    const partner = await ctxOf(PEOPLE.client, 'partner')
    const c = value(await openConversation(kit.db, partner.rights, {}))
    await kit.db.insert(t.aiMessage).values({
      conversationId: c.id,
      role: 'assistant',
      parts: [
        { type: 'tool-render_view', toolCallId: 'c1', state: 'output-available', input: catalogue },
      ],
    })
    const other = value(await pinView(partner, { conversationId: c.id, toolCallId: 'c1' }))
    value(await unpinView(kit.db, partner.rights, other.id))
    for (const id of pinned) value(await unpinView(kit.db, ctx.rights, id))
  })
})

describe('render_view', () => {
  it('fills a component from its tool, never from the model', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const view = await resolveView(ctx, {
      title: 'Votre portefeuille',
      components: [
        {
          type: 'bar_chart',
          source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_fund' },
        },
      ],
    })
    if ('error' in view) throw new Error(JSON.stringify(view))
    const portfolio = await run(ctx, 'get_portfolio', {})
    const values = (portfolio.holders as { positions: { valueEur: number }[] }[])
      .flatMap((h) => h.positions)
      .reduce((n, p) => n + (p.valueEur ?? 0), 0)
    const data = view.components[0]?.data
    expect(data?.kind).toBe('series')
    const drawn = data?.kind === 'series' ? data.items.reduce((n, i) => n + i.value, 0) : -1
    expect(Math.abs(drawn - values) < 0.01).toBe(true)
  })

  it('fills a fund card with the class of its latest NAV and its strategy as published', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const view = await resolveView(ctx, {
      title: 'Fonds',
      components: [
        { type: 'fund_card', source: { tool: 'list_funds', input: {}, dataset: 'funds' } },
      ],
    })
    if ('error' in view) throw new Error(JSON.stringify(view))
    const data = view.components[0]?.data
    const cards = data?.kind === 'funds' ? data.items : []
    const priced = cards.filter((c) => c.nav && c.shareClass)
    expect(priced.length > 0).toBe(true)
    expect(cards.some((c) => typeof c.strategy === 'string' && c.strategy.length > 0)).toBe(true)
    // Where its documents are: the name the space shows, never the fund's code.
    expect(
      cards.some((c) => c.code === 'onevest-capital-europe-3' && c.shortName === 'VCE 3'),
    ).toBe(true)
  })

  it('refuses, never repairs, a view outside the schema or the session’s tools', async () => {
    const ctx = await ctxOf(PEOPLE.client, 'investor')
    const cases = [
      {
        title: 'x',
        components: [
          { type: 'pie', source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_fund' } },
        ],
      },
      {
        title: 'x',
        components: [
          {
            type: 'donut',
            source: { tool: 'list_clients', input: {}, dataset: 'value_by_client' },
          },
        ],
      },
      {
        title: 'x',
        components: [
          { type: 'donut', source: { tool: 'get_portfolio', input: {}, dataset: 'nope' } },
        ],
      },
      {
        title: 'x',
        components: [
          {
            type: 'line_chart',
            source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_fund' },
          },
        ],
      },
      {
        title: 'x',
        components: [
          {
            type: 'donut',
            source: {
              tool: 'get_portfolio',
              input: { holder: 'Ormelune' },
              dataset: 'value_by_fund',
            },
          },
        ],
      },
      {
        title: 'x',
        components: [
          { type: 'donut', source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_fund' } },
        ],
        html: '<b>',
      },
    ]
    const said: string[] = []
    for (const spec of cases) {
      const out = await resolveView(ctx, spec)
      expect('error' in out ? out.error : 'drawn').toBe('view_refused')
      said.push('error' in out ? out.reason : 'drawn')
    }
    // Each refusal in a code a screen can word (#510): another holder is out of reach.
    expect(said).toEqual(['invalid', 'invalid', 'invalid', 'invalid', 'out_of_reach', 'invalid'])
    // A fund that publishes no sector breakdown: nothing of that kind here.
    const sectors = (fund: string, extra: object[] = []) => ({
      title: 'x',
      components: [
        ...extra,
        { type: 'donut', source: { tool: 'get_fund', input: { fund }, dataset: 'sectors' } },
      ],
    })
    const reasonOf = async (spec: unknown) => {
      const out = await resolveView(ctx, spec)
      return 'error' in out ? out.reason : 'drawn'
    }
    expect(await reasonOf(sectors('qorval-patrimoine-2017'))).toBe('no_data')
    // Refused for several reasons, the first of the list: out of reach, then no data.
    const elsewhere = {
      type: 'donut',
      source: { tool: 'get_portfolio', input: { holder: 'Ormelune' }, dataset: 'value_by_fund' },
    }
    const wrong = {
      type: 'donut',
      source: { tool: 'get_portfolio', input: {}, dataset: 'nope' },
    }
    expect(await reasonOf(sectors('qorval-patrimoine-2017', [wrong]))).toBe('no_data')
    expect(await reasonOf(sectors('qorval-patrimoine-2017', [wrong, elsewhere]))).toBe(
      'out_of_reach',
    )
    // An input that names no single thing is not a loss of reach (the adviser's portfolio of
    // no one in particular).
    const adviser = await ctxOf(PEOPLE.adviser, 'partner')
    const none = await resolveView(adviser, {
      title: 'x',
      components: [
        { type: 'donut', source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_fund' } },
      ],
    })
    expect('error' in none ? none.reason : 'drawn').toBe('invalid')
  })
})

describe('a turn', () => {
  it('opens with R11, keeps both messages and writes the cap’s row', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, { context: { screen: 'INV-90' } }))
    const { model, prompts } = scripted([
      say('Voici la répartition de votre portefeuille, à la dernière valeur de la part.'),
      call('render_view', {
        title: 'Vos fonds',
        components: [
          { type: 'donut', source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_fund' } },
        ],
      }),
    ])
    const outcome = await takeTurn(
      kit.db,
      rights,
      {
        conversationId: c.id,
        text: 'Comment est réparti mon portefeuille ?',
        channel: 'chat',
        locale: 'fr',
      },
      { model, lexicon },
    )
    const chunks = await drain(value(outcome))
    const texts = chunks
      .filter((x) => x.type === 'text-delta')
      .map((x) => (x as { delta: string }).delta)
    expect(texts[0]).toBe(r11('fr'))
    const output = chunks.find((x) => x.type === 'tool-output-available') as
      | { output: { components: { data: { kind: string } }[] } }
      | undefined
    expect(output?.output.components[0]?.data.kind).toBe('series')
    // The instructions name the rules; the view is asked after her words.
    expect(JSON.stringify(prompts[0])).toContain('Claire')
    expect(JSON.stringify(prompts[1])).toContain('à la dernière valeur de la part')

    const read = value(await readConversation(kit.db, rights, c.id)) as {
      messages: { role: string; channel: string; parts: { type: string; text?: string }[] }[]
    }
    expect(read.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
    const answer = read.messages[1]?.parts ?? []
    expect(answer.find((p) => p.type === 'text')?.text).toBe(r11('fr'))
    expect(answer.some((p) => p.type === 'tool-render_view')).toBe(true)

    const rows = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, c.id), eq(t.timelineEvent.action, ASSISTANT_TURN)))
    expect(rows.length).toBe(1)
    expect(rows[0]?.visibleToClient).toBe('no')
    // No words in the register.
    expect(JSON.stringify(rows[0])).not.toContain('portefeuille')

    const second = await takeTurn(
      kit.db,
      rights,
      { conversationId: c.id, text: 'Et en anglais ?', channel: 'video', locale: 'fr' },
      { model: scripted([say('Bien sûr.')]).model, lexicon },
    )
    const again = await drain(value(second))
    const first = again.find((x) => x.type === 'text-delta') as { delta: string } | undefined
    expect(first?.delta).toBe('Bien sûr.')
    const after = value(await readConversation(kit.db, rights, c.id)) as {
      messages: { channel: string }[]
    }
    expect(after.messages.map((m) => m.channel)).toEqual(['chat', 'chat', 'video', 'video'])
  })

  it('refuses another user’s conversation, empty words, and past the cap', async () => {
    const client = await kit.rights(PEOPLE.client, 'investor')
    const adviser = await kit.rights(PEOPLE.adviser, 'partner')
    const c = value(await openConversation(kit.db, client, {}))
    const { model } = scripted([say('non')])
    const input = {
      conversationId: c.id,
      text: 'Bonjour',
      channel: 'chat' as const,
      locale: 'fr' as const,
    }
    const stolen = await takeTurn(kit.db, adviser, input, { model, lexicon })
    expect(stolen.ok ? 200 : stolen.status).toBe(404)
    const empty = await takeTurn(kit.db, client, { ...input, text: '  ' }, { model, lexicon })
    expect(empty.ok ? 200 : empty.status).toBe(400)
    await setLimit(kit.db, 'demo.assistant_turns_per_day', 0)
    try {
      const capped = await takeTurn(kit.db, client, input, { model, lexicon })
      expect(capped.ok ? 200 : capped.status).toBe(429)
    } finally {
      await setLimit(kit.db, 'demo.assistant_turns_per_day', null)
    }
  })

  it('lists and deletes the user’s own conversations only', async () => {
    const client = await kit.rights(PEOPLE.client, 'investor')
    const adviser = await kit.rights(PEOPLE.adviser, 'partner')
    const listed = value(await listConversations(kit.db, client))
    expect(listed.length > 0).toBe(true)
    const id = listed[0]?.id as string
    expect(value(await listConversations(kit.db, adviser)).some((c) => c.id === id)).toBe(false)
    const refused = await deleteConversation(kit.db, adviser, id)
    expect(refused.ok ? 200 : refused.status).toBe(404)
    value(await deleteConversation(kit.db, client, id))
    const gone = await readConversation(kit.db, client, id)
    expect(gone.ok ? 200 : gone.status).toBe(404)
    const left = await kit.db.select().from(t.aiMessage).where(eq(t.aiMessage.conversationId, id))
    expect(left.length).toBe(0)
  })

  it('opens a conversation from the writer given, for the video session', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const { startConversation } = await import('./conversations')
    const { write } = await import('../write')
    const c = await write(kit.db, (tx) =>
      startConversation(tx, writer(rights), { channel: 'video' }),
    )
    expect(c.userId).toBe(PEOPLE.client)
    // Named before it is written, as the video session names its room.
    const id = crypto.randomUUID()
    const named = await write(kit.db, (tx) =>
      startConversation(tx, writer(rights), { channel: 'video', id }),
    )
    expect(named.id).toBe(id)
  })

  it('leaves the opening to the video worker: no R11 on a first video turn', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, { channel: 'video' }))
    const outcome = await takeTurn(
      kit.db,
      rights,
      { conversationId: c.id, text: 'Bonjour Claire', channel: 'video', locale: 'fr' },
      { model: scripted([say('Bonjour.')]).model, lexicon },
    )
    const chunks = await drain(value(outcome))
    const texts = chunks
      .filter((x) => x.type === 'text-delta')
      .map((x) => (x as { delta: string }).delta)
    expect(texts).toEqual(['Bonjour.'])
  })

  it('lets no burst of turns pass the cap', async () => {
    const rights = await kit.rights(PEOPLE.sales, 'backoffice')
    // One conversation each: a conversation answers one question at a time anyway.
    const ids = await Promise.all(
      Array.from({ length: 8 }, async () => value(await openConversation(kit.db, rights, {})).id),
    )
    await setLimit(kit.db, 'demo.assistant_turns_per_day', 1)
    try {
      const outcomes = await Promise.all(
        ids.map((conversationId) =>
          takeTurn(
            kit.db,
            rights,
            { conversationId, text: 'Bonjour', channel: 'chat', locale: 'fr' },
            { model: scripted([say('Bonjour.')]).model, lexicon },
          ),
        ),
      )
      for (const o of outcomes) if (o.ok) await drain(o.value)
      expect(outcomes.map((o) => (o.ok ? 200 : o.status)).sort()).toEqual([
        200, 429, 429, 429, 429, 429, 429, 429,
      ])
    } finally {
      await setLimit(kit.db, 'demo.assistant_turns_per_day', null)
    }
  })

  it('says a tool failed, never why', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const broken = async () => {
      throw new Error('connect ECONNREFUSED 10.0.0.5:5432 password=hunter2')
    }
    const outcome = await takeTurn(
      kit.db,
      rights,
      { conversationId: c.id, text: 'Qu’est-ce que le DPI ?', channel: 'chat', locale: 'fr' },
      {
        model: scripted([call('explain_term', { term: 'DPI' }), say('Je ne peux pas.')]).model,
        lexicon: broken,
      },
    )
    const chunks = await drain(value(outcome))
    expect(JSON.stringify(chunks).includes('hunter2')).toBe(false)
    expect(chunks.some((x) => x.type === 'tool-output-error')).toBe(true)
    const kept = await kit.db.select().from(t.aiMessage).where(eq(t.aiMessage.conversationId, c.id))
    expect(JSON.stringify(kept).includes('ECONNREFUSED')).toBe(false)
  })

  it('closes an expired conversation, and names only the user’s own to the video session', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const other = await kit.rights(PEOPLE.adviser, 'partner')
    const c = value(await openConversation(kit.db, rights, {}))
    expect(await ownConversation(kit.db, writer(rights), c.id)).toBe(c.id)
    expect(await ownConversation(kit.db, writer(other), c.id)).toBe(null)
    expect(await ownConversation(kit.db, writer(rights), crypto.randomUUID())).toBe(null)
    expect(await ownConversation(kit.db, writer(rights), 'room-42')).toBe(null)

    await kit.db
      .update(t.aiConversation)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(t.aiConversation.id, c.id))
    expect(await ownConversation(kit.db, writer(rights), c.id)).toBe(null)
    const read = await readConversation(kit.db, rights, c.id)
    expect(read.ok ? 200 : read.status).toBe(404)
    const turn = await takeTurn(
      kit.db,
      rights,
      { conversationId: c.id, text: 'Bonjour', channel: 'chat', locale: 'fr' },
      { model: scripted([say('Bonjour.')]).model, lexicon },
    )
    expect(turn.ok ? 200 : turn.status).toBe(404)
  })

  it('keeps a conversation twelve months, ninety days for the staff, then the daily run purges it (#454)', async () => {
    const day = 86_400_000
    const client = await kit.rights(PEOPLE.client, 'investor')
    const staff = await kit.rights(PEOPLE.middle, 'backoffice')
    const c = value(await openConversation(kit.db, client, {}))
    const s = value(await openConversation(kit.db, staff, {}))
    const end = async (id: string) =>
      (
        await kit.db
          .select({ at: t.aiConversation.expiresAt })
          .from(t.aiConversation)
          .where(eq(t.aiConversation.id, id))
      )[0]?.at?.getTime() ?? 0
    const months = (await end(c.id)) - Date.now()
    expect(months > 364 * day && months < 367 * day).toBe(true)
    const days = (await end(s.id)) - Date.now()
    expect(days > 89 * day && days < 91 * day).toBe(true)
    const adviser = value(
      await openConversation(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), {}),
    )
    const advised = (await end(adviser.id)) - Date.now()
    expect(advised > 364 * day && advised < 367 * day).toBe(true)
    // A question keeps it from that day on.
    const asked = new Date(Date.now() + 200 * day)
    value(
      await takeTurn(
        kit.db,
        client,
        { conversationId: c.id, text: 'Bonjour', channel: 'chat', locale: 'fr' },
        { model: scripted([say('Bonjour.')]).model, lexicon, now: asked },
      ),
    )
    expect((await end(c.id)) - asked.getTime() > 364 * day).toBe(true)
    // The daily run deletes the staff's conversation past ninety days, messages and all.
    await kit.db.insert(t.aiMessage).values({
      conversationId: s.id,
      role: 'user',
      parts: [{ type: 'text', text: 'Les dossiers à contrôler ?' }],
    })
    const { runFileSchedule } = await import('../files/reviews')
    const run = value(
      await runFileSchedule(
        kit.db,
        await kit.as(PEOPLE.admin, 'backoffice', new Date(Date.now() + 91 * day)),
      ),
    )
    expect(run.conversationsPurged > 0).toBe(true)
    const left = await kit.db.select().from(t.aiConversation).where(eq(t.aiConversation.id, s.id))
    expect(left.length).toBe(0)
    const messages = await kit.db
      .select()
      .from(t.aiMessage)
      .where(eq(t.aiMessage.conversationId, s.id))
    expect(messages.length).toBe(0)
    const kept = await kit.db.select().from(t.aiConversation).where(eq(t.aiConversation.id, c.id))
    expect(kept.length).toBe(1)
    const rows = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, s.id),
          eq(t.timelineEvent.action, 'assistant.conversation_purged'),
        ),
      )
    expect(rows.map((r) => r.visibleToClient)).toEqual(['no'])
  })

  it('purges a conversation opened without an end twelve months after its last message (#454)', async () => {
    const day = 86_400_000
    const client = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, client, {}))
    await kit.db
      .update(t.aiConversation)
      .set({ expiresAt: null })
      .where(eq(t.aiConversation.id, c.id))
    await kit.db.insert(t.aiMessage).values({
      conversationId: c.id,
      role: 'user',
      parts: [{ type: 'text', text: 'Mes positions ?' }],
      createdAt: new Date(Date.now() + 100 * day),
    })
    const { runFileSchedule } = await import('../files/reviews')
    const runAt = async (offset: number) =>
      value(
        await runFileSchedule(
          kit.db,
          await kit.as(PEOPLE.admin, 'backoffice', new Date(Date.now() + offset * day)),
        ),
      )
    const still = async () =>
      (await kit.db.select().from(t.aiConversation).where(eq(t.aiConversation.id, c.id))).length
    // Twelve months after its opening, but not after its last message: kept.
    await runAt(370)
    expect(await still()).toBe(1)
    await runAt(100 + 370)
    expect(await still()).toBe(0)
  })

  it('answers one question at a time, from the history as the previous answer left it', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const input = { conversationId: c.id, channel: 'chat' as const, locale: 'fr' as const }
    // A model that thinks, then answers only once released, as a slow provider does.
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const slow = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          async start(controller) {
            controller.enqueue({ type: 'reasoning-start', id: 'r' })
            controller.enqueue({
              type: 'reasoning-delta',
              id: 'r',
              delta: 'Je réfléchis longuement.',
            })
            controller.enqueue({ type: 'reasoning-end', id: 'r' })
            await held
            for (const chunk of say('Vous avez deux souscriptions en cours.')) {
              controller.enqueue(chunk as never)
            }
            controller.close()
          },
        }),
      }),
    })
    const first = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Où en est ma souscription ?' },
      { model: slow, lexicon },
    )
    const draining = drain(value(first))
    const during = value(await readConversation(kit.db, rights, c.id)) as { answering: boolean }
    expect(during.answering).toBe(true)

    // The same question again, from another tab or after a reload: refused, nothing kept.
    const { model: quick, prompts } = scripted([say('Rien de nouveau depuis.')])
    const twice = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Où en est ma souscription ?' },
      { model: quick, lexicon },
    )
    expect(twice.ok ? 200 : [twice.status, (twice as { current?: string }).current]).toEqual([
      409,
      'answering',
    ])
    const asked = await kit.db
      .select()
      .from(t.aiMessage)
      .where(eq(t.aiMessage.conversationId, c.id))
    expect(asked.length).toBe(1)

    release()
    const chunks = await draining
    // The reasoning stays on the server: neither streamed nor kept.
    expect(chunks.some((x) => x.type.startsWith('reasoning'))).toBe(false)
    const after = value(await readConversation(kit.db, rights, c.id)) as {
      answering: boolean
      messages: { role: string; parts: { type: string }[] }[]
    }
    expect(after.answering).toBe(false)
    expect(after.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(after.messages[1]?.parts.some((p) => p.type === 'reasoning')).toBe(false)

    // The next question reads the answer before it, and does not open with R11 again.
    const next = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Et la première ?' },
      { model: quick, lexicon },
    )
    const texts = (await drain(value(next)))
      .filter((x) => x.type === 'text-delta')
      .map((x) => (x as { delta: string }).delta)
    expect(texts).toEqual(['Rien de nouveau depuis.'])
    expect(JSON.stringify(prompts[0])).toContain('Vous avez deux souscriptions en cours.')
  })

  it('lets a question asked as the answer ends wait for it, rather than refuse it', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const input = { conversationId: c.id, channel: 'chat' as const, locale: 'fr' as const }
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const ending = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          async start(controller) {
            await held
            for (const chunk of say('Vos deux souscriptions avancent.')) {
              controller.enqueue(chunk as never)
            }
            controller.close()
          },
        }),
      }),
    })
    const first = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Où en est ma souscription ?' },
      { model: ending, lexicon },
    )
    const draining = drain(value(first))
    // The answer ends half a second after the next question came: the question waits for it.
    setTimeout(release, 500)
    const { model: after, prompts } = scripted([say('La suivante.')])
    const next = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Et ensuite ?' },
      { model: after, lexicon },
    )
    expect(next.ok).toBe(true)
    await draining
    const second = JSON.stringify(await drain(value(next)))
    // It reads the answer it waited for, which opened with R11: R11 does not come again.
    expect(JSON.stringify(prompts[0]).includes('Vos deux souscriptions avancent.')).toBe(true)
    expect(second.includes(r11('fr').slice(0, 20))).toBe(false)
    const kept = await kit.db
      .select({ role: t.aiMessage.role })
      .from(t.aiMessage)
      .where(eq(t.aiMessage.conversationId, c.id))
      .orderBy(t.aiMessage.createdAt)
    expect(kept.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant'])
  })

  it('keeps a question after the answer before it, whatever its request’s clock', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const input = { conversationId: c.id, channel: 'chat' as const, locale: 'fr' as const }
    const first = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Première' },
      { model: scripted([say('Réponse.')]).model, lexicon },
    )
    await drain(value(first))
    // A request whose hour was read before the answer was kept (another instance's clock).
    const early = new Date(Date.now() - 60_000)
    const second = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Seconde' },
      { model: scripted([say('Suite.')]).model, lexicon, now: early },
    )
    await drain(value(second))
    const kept = await kit.db
      .select({ role: t.aiMessage.role })
      .from(t.aiMessage)
      .where(eq(t.aiMessage.conversationId, c.id))
      .orderBy(t.aiMessage.createdAt)
    expect(kept.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant'])
  })

  it('frees the conversation when the model fails, and keeps a cut answer as far as it went', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const input = { conversationId: c.id, channel: 'chat' as const, locale: 'fr' as const }
    const read = async () =>
      (value(await readConversation(kit.db, rights, c.id)) as { answering: boolean }).answering
    const failing = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error('provider down')
      },
    })
    // In the video session, where no R11 comes before the model's words.
    const failed = await takeTurn(
      kit.db,
      rights,
      { ...input, channel: 'video', text: 'Première' },
      { model: failing, lexicon },
    )
    const chunks = await drain(value(failed))
    expect(chunks.some((x) => x.type === 'error')).toBe(true)
    expect(await read()).toBe(false)
    // Nothing of an answer that never began is kept: the question alone, and R11 opens the chat.
    const kept = value(await readConversation(kit.db, rights, c.id)) as {
      messages: { role: string }[]
    }
    expect(kept.messages.map((m) => m.role)).toEqual(['user'])

    // An answer cut by its reader is kept as far as it went.
    const cut = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'text-start', id: 't' } as never)
            controller.enqueue({
              type: 'text-delta',
              id: 't',
              delta: 'Un début de réponse',
            } as never)
          },
        }),
      }),
    })
    const gone = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Seconde' },
      { model: cut, lexicon },
    )
    const reader = value(gone).getReader()
    const seen: string[] = []
    for (;;) {
      const { value: chunk } = await reader.read()
      if ((chunk as UIMessageChunk | undefined)?.type === 'text-delta') {
        seen.push((chunk as { delta: string }).delta)
        if ((chunk as { delta: string }).delta.includes('début')) break
      }
    }
    await reader.cancel()
    expect(seen[0]).toBe(r11('fr'))
    expect(await read()).toBe(false)
    const after = value(await readConversation(kit.db, rights, c.id)) as {
      messages: { role: string; parts: { type: string; text?: string }[] }[]
    }
    const lastOne = after.messages.at(-1)
    expect(lastOne?.role).toBe('assistant')
    expect(JSON.stringify(lastOne?.parts).includes('Un début de réponse')).toBe(true)
  })

  it('shows nothing more under an answer the model broke off', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    let asked = 0
    const broken = new MockLanguageModelV4({
      doStream: async () => {
        asked += 1
        if (asked > 1) throw new Error('asked again')
        return {
          stream: simulateReadableStream({
            chunks: [
              { type: 'text-start', id: 't' },
              { type: 'text-delta', id: 't', delta: 'Un début' },
              { type: 'error', error: new Error('provider down') },
            ] as never[],
          }),
        }
      },
    })
    const chunks = await drain(
      value(
        await takeTurn(
          kit.db,
          rights,
          { conversationId: c.id, text: 'Bonjour', channel: 'chat', locale: 'fr' },
          { model: broken, lexicon },
        ),
      ),
    )
    expect(chunks.some((x) => x.type === 'error')).toBe(true)
    expect(asked).toBe(1)
  })

  it('keeps a whole answer whole when what is shown under it fails', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    let asked = 0
    const model = new MockLanguageModelV4({
      doStream: async () => {
        asked += 1
        if (asked > 1) throw new Error('provider down')
        return { stream: simulateReadableStream({ chunks: say('Réponse complète.') as never[] }) }
      },
    })
    const chunks = await drain(
      value(
        await takeTurn(
          kit.db,
          rights,
          { conversationId: c.id, text: 'Bonjour', channel: 'chat', locale: 'fr' },
          { model, lexicon },
        ),
      ),
    )
    expect(asked).toBe(2)
    expect(chunks.some((x) => x.type === 'error')).toBe(false)
    expect(chunks.at(-1)?.type).toBe('finish')
    expect(JSON.stringify(chunks).includes('Réponse complète.')).toBe(true)
  })

  it('does not ask the model when the reader went during the reads made beforehand', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    let asked = 0
    const model = new MockLanguageModelV4({
      doStream: async () => {
        asked += 1
        return { stream: simulateReadableStream({ chunks: say('Bonjour.') as never[] }) }
      },
    })
    const outcome = await takeTurn(
      kit.db,
      rights,
      { conversationId: c.id, text: 'Bonjour', channel: 'chat', locale: 'fr' },
      { model, lexicon },
    )
    const reader = value(outcome).getReader()
    // The turn's start is written before the reads; the reader goes at once.
    await reader.read()
    await reader.cancel()
    // The reads end on their own, well within this: the model is never asked after them.
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(asked).toBe(0)
  })

  it('frees the conversation when the reader goes, or when a stopped server left its lock', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    const input = { conversationId: c.id, channel: 'chat' as const, locale: 'fr' as const }
    let signal: AbortSignal | undefined
    let called = () => {}
    const asked = new Promise<void>((resolve) => {
      called = resolve
    })
    const never = new MockLanguageModelV4({
      doStream: async (options) => {
        signal = options.abortSignal
        called()
        return { stream: new ReadableStream({ start() {} }) }
      },
    })
    const gone = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Bonjour' },
      { model: never, lexicon },
    )
    const reader = value(gone).getReader()
    await reader.read()
    // The reader goes once the model is asked (after the reads made beforehand, `preload.ts`).
    await asked
    await reader.cancel()
    const read = async () =>
      (value(await readConversation(kit.db, rights, c.id)) as { answering: boolean }).answering
    expect(await read()).toBe(false)
    // The model is stopped with its reader.
    expect(signal?.aborted).toBe(true)

    // A lock older than a turn's bound holds nothing.
    await kit.db
      .update(t.aiConversation)
      .set({ answeringSince: new Date(Date.now() - TURN_LOCK_MS - 1000) })
      .where(eq(t.aiConversation.id, c.id))
    expect(await read()).toBe(false)
    const after = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Bonjour' },
      { model: scripted([say('Bonjour.')]).model, lexicon },
    )
    await drain(value(after))
    expect(await read()).toBe(false)

    // A turn that overran its bound, ending while the next one runs, frees only its own lock.
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const late = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          async start(controller) {
            await held
            for (const chunk of say('Trop tard.')) controller.enqueue(chunk as never)
            controller.close()
          },
        }),
      }),
    })
    const overrun = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Première' },
      { model: late, lexicon },
    )
    const overrunning = drain(value(overrun))
    await kit.db
      .update(t.aiConversation)
      .set({ answeringSince: new Date(Date.now() - TURN_LOCK_MS - 1000) })
      .where(eq(t.aiConversation.id, c.id))
    const current = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Seconde' },
      { model: never, lexicon },
    )
    const currentReader = value(current).getReader()
    await currentReader.read()
    release()
    await overrunning
    expect(await read()).toBe(true)
    await currentReader.cancel()
    expect(await read()).toBe(false)
  })

  it('stops the turn when its caller goes, even when nobody reads its stream', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const read = async (id: string) =>
      value(await readConversation(kit.db, rights, id)) as {
        answering: boolean
        messages: { role: string; parts: { type: string; text?: string }[] }[]
      }
    // The model never answers: only the caller's going can end the turn.
    const hanging = () => {
      let signal: AbortSignal | undefined
      let called = () => {}
      const asked = new Promise<void>((resolve) => {
        called = resolve
      })
      const model = new MockLanguageModelV4({
        doStream: async (options) => {
          signal = options.abortSignal
          called()
          return { stream: new ReadableStream({ start() {} }) }
        },
      })
      return { model, asked, signal: () => signal }
    }
    for (const channel of ['video', 'chat'] as const) {
      const c = value(await openConversation(kit.db, rights, { channel }))
      const caller = new AbortController()
      const kept: Promise<unknown>[] = []
      const { model, asked, signal } = hanging()
      const outcome = await takeTurn(
        kit.db,
        rights,
        { conversationId: c.id, text: 'Où en est mon portefeuille', channel, locale: 'fr' },
        { model, lexicon, signal: caller.signal, keepAlive: (work) => kept.push(work) },
      )
      expect(outcome.ok).toBe(true)
      await asked
      // The worker cuts its request; the response's stream is never read.
      caller.abort()
      expect(kept.length).toBe(1)
      await kept[0]
      expect(signal()?.aborted).toBe(true)
      const after = await read(c.id)
      expect(after.answering).toBe(false)
      // In the video session, a question given up before any word of hers is forgotten: the
      // worker sends the user's words again, whole. In the chat, it stays, R11 under it.
      expect(after.messages.map((m) => m.role)).toEqual(
        channel === 'video' ? [] : ['user', 'assistant'],
      )
    }

    // A question given up once she spoke is kept with her words as far as they went.
    const c = value(await openConversation(kit.db, rights, { channel: 'video' }))
    const caller = new AbortController()
    const kept: Promise<unknown>[] = []
    const started = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'text-start', id: 't' } as never)
            controller.enqueue({
              type: 'text-delta',
              id: 't',
              delta: 'Votre portefeuille',
            } as never)
          },
        }),
      }),
    })
    const spoken = await takeTurn(
      kit.db,
      rights,
      { conversationId: c.id, text: 'Mon portefeuille', channel: 'video', locale: 'fr' },
      { model: started, lexicon, signal: caller.signal, keepAlive: (work) => kept.push(work) },
    )
    const reader = value(spoken).getReader()
    for (;;) {
      const { value: chunk } = await reader.read()
      if ((chunk as UIMessageChunk | undefined)?.type === 'text-delta') break
    }
    caller.abort()
    await kept[0]
    const after = await read(c.id)
    expect(after.answering).toBe(false)
    expect(after.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(JSON.stringify(after.messages[1]?.parts).includes('Votre portefeuille')).toBe(true)
  })

  it('stops a turn whose caller went before it began, and keeps a chat question with an answer before', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const read = async (id: string) =>
      value(await readConversation(kit.db, rights, id)) as {
        answering: boolean
        messages: { role: string }[]
      }
    const never = () =>
      new MockLanguageModelV4({
        doStream: async () => ({ stream: new ReadableStream({ start() {} }) }),
      })
    // The worker cut its request before the response's headers (the trial: 272 ms).
    const video = value(await openConversation(kit.db, rights, { channel: 'video' }))
    const gone = new AbortController()
    gone.abort()
    const kept: Promise<unknown>[] = []
    const outcome = await takeTurn(
      kit.db,
      rights,
      { conversationId: video.id, text: 'Où en est', channel: 'video', locale: 'fr' },
      { model: never(), lexicon, signal: gone.signal, keepAlive: (work) => kept.push(work) },
    )
    expect(outcome.ok).toBe(true)
    await kept[0]
    const cut = await read(video.id)
    expect(cut.answering).toBe(false)
    expect(cut.messages).toEqual([])

    // Cut after her reads, before any word: neither the question nor her reads stay.
    const reads = value(await openConversation(kit.db, rights, { channel: 'video' }))
    const cutter = new AbortController()
    const readKept: Promise<unknown>[] = []
    let steps = 0
    let second = () => {}
    const reading = new Promise<void>((resolve) => {
      second = resolve
    })
    const reader = new MockLanguageModelV4({
      doStream: async () => {
        steps += 1
        if (steps === 1)
          return {
            stream: simulateReadableStream({
              chunks: call('explain_term', { term: 'dpi' }) as never[],
            }),
          }
        second()
        return { stream: new ReadableStream({ start() {} }) }
      },
    })
    const readTurn = await takeTurn(
      kit.db,
      rights,
      { conversationId: reads.id, text: 'Le DPI', channel: 'video', locale: 'fr' },
      { model: reader, lexicon, signal: cutter.signal, keepAlive: (work) => readKept.push(work) },
    )
    const readStream = value(readTurn).getReader()
    void (async () => {
      for (;;) if ((await readStream.read()).done) return
    })()
    await reading
    cutter.abort()
    await readKept[0]
    expect((await read(reads.id)).messages).toEqual([])

    // A chat question given up is kept, even with no word of hers: an answer came before it.
    const chat = value(await openConversation(kit.db, rights, {}))
    await drain(
      value(
        await takeTurn(
          kit.db,
          rights,
          { conversationId: chat.id, text: 'Bonjour', channel: 'chat', locale: 'fr' },
          { model: scripted([say('Bonjour.')]).model, lexicon },
        ),
      ),
    )
    const left = new AbortController()
    const chatKept: Promise<unknown>[] = []
    const asked = await takeTurn(
      kit.db,
      rights,
      { conversationId: chat.id, text: 'Et ensuite', channel: 'chat', locale: 'fr' },
      { model: never(), lexicon, signal: left.signal, keepAlive: (work) => chatKept.push(work) },
    )
    expect(asked.ok).toBe(true)
    left.abort()
    await chatKept[0]
    const after = await read(chat.id)
    expect(after.answering).toBe(false)
    expect(after.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
  })

  it('stops waiting for the conversation when its caller goes', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, { channel: 'video' }))
    const input = { conversationId: c.id, channel: 'video' as const, locale: 'fr' as const }
    const busy = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Première' },
      {
        model: new MockLanguageModelV4({
          doStream: async () => ({ stream: new ReadableStream({ start() {} }) }),
        }),
        lexicon,
      },
    )
    const busyReader = value(busy).getReader()
    await busyReader.read()
    const caller = new AbortController()
    setTimeout(() => caller.abort(), 300)
    const began = Date.now()
    const refused = await takeTurn(
      kit.db,
      rights,
      { ...input, text: 'Seconde' },
      { model: scripted([say('Non.')]).model, lexicon, signal: caller.signal },
    )
    expect(refused.ok).toBe(false)
    expect(Date.now() - began < 2_000).toBe(true)
    await busyReader.cancel()
  })

  it('reads no reasoning an answer kept before held, back to the model', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const c = value(await openConversation(kit.db, rights, {}))
    await kit.db.insert(t.aiMessage).values([
      {
        conversationId: c.id,
        role: 'user',
        parts: [{ type: 'text', text: 'Bonjour' }],
        channel: 'chat',
        createdAt: new Date(Date.now() - 2000),
      },
      {
        conversationId: c.id,
        role: 'assistant',
        parts: [
          { type: 'reasoning', text: 'UNE-LONGUE-REFLEXION', state: 'done' },
          { type: 'text', text: 'Bonjour.', state: 'done' },
        ],
        channel: 'chat',
        createdAt: new Date(Date.now() - 1000),
      },
    ])
    const { model, prompts } = scripted([say('Bien sûr.')])
    const outcome = await takeTurn(
      kit.db,
      rights,
      { conversationId: c.id, text: 'Et ensuite ?', channel: 'chat', locale: 'fr' },
      { model, lexicon },
    )
    await drain(value(outcome))
    expect(JSON.stringify(prompts[0]).includes('UNE-LONGUE-REFLEXION')).toBe(false)
    expect(JSON.stringify(prompts[0]).includes('Bonjour.')).toBe(true)
    const read = value(await readConversation(kit.db, rights, c.id)) as {
      messages: { parts: { type: string }[] }[]
    }
    expect(read.messages.flatMap((m) => m.parts).some((p) => p.type === 'reasoning')).toBe(false)
  })

  it('speaks short sentences in the video session, writes in the chat', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const base = { rights, locale: 'fr' as const, today: '2026-12-01' }
    const spoken = instructions({ ...base, channel: 'video' })
    const written = instructions({ ...base, channel: 'chat' })
    expect(spoken.includes('video call')).toBe(true)
    // She greeted the user when the call opened (#395): never again.
    expect(spoken.includes('never greet again')).toBe(true)
    expect(written.includes('never greet again')).toBe(false)
    // « No symbols » alone made her drop the apostrophe, and the voice spelled « d abord » (8 December).
    expect(spoken.includes('every apostrophe kept')).toBe(true)
    expect(spoken.includes('no symbols;')).toBe(false)
    expect(spoken.includes('chat panel')).toBe(false)
    expect(written.includes('chat panel')).toBe(true)
    // Airier answers (D1 (suite) v24 `AssistantPoignee`, 6.190): an idea a paragraph, lists, digits.
    expect(written.includes('one idea per paragraph, three sentences at most')).toBe(true)
    expect(written.includes('Numbers in digits')).toBe(true)
    expect(spoken.includes('one idea per paragraph')).toBe(false)
    expect(written.includes('video call')).toBe(false)
    // A button beside the video (#861, D1 (suite) v6): she proposes the screen by its name.
    expect(written.includes('a button under your answer offers it')).toBe(true)
    expect(spoken.includes('a button under your answer')).toBe(false)
    expect(spoken.includes('a button beside the video offers it')).toBe(true)
    expect(spoken.includes('not beside the video')).toBe(false)
    expect(spoken.includes('never speak of a button')).toBe(true)
  })

  it('has her write before her view and her suggestions, and read together (latency)', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const base = { rights, locale: 'fr' as const, today: '2026-12-01' }
    for (const [channel, where] of [
      ['chat', 'which appears under your words'],
      ['video', 'which appears beside the video'],
    ] as const) {
      const said = instructions({ ...base, channel })
      expect(said.includes('Write your answer first'), channel).toBe(true)
      expect(said.includes(where), channel).toBe(true)
      expect(said.includes('Never announce or describe a view'), channel).toBe(true)
      expect(said.includes('call them all together in one step'), channel).toBe(true)
      expect(said.includes('After the view, comment it'), channel).toBe(false)
    }
    // The view's own description, which the model reads too, says the same.
    const view = String(
      assistantTools(await ctxOf(PEOPLE.client, 'investor')).render_view?.description,
    )
    expect(view.includes('your words never announce it')).toBe(true)
    expect(view.includes('Then comment the view')).toBe(false)
    const written = instructions({ ...base, channel: 'chat' })
    expect(written.includes('Once your answer is written, you may call suggest_follow_ups')).toBe(
      true,
    )
    // The rules stay numbered one after another.
    const numbers = written
      .split('\n')
      .map((l) => /^(\d+)\. /.exec(l)?.[1])
      .filter(Boolean)
      .map(Number)
    expect(numbers).toEqual(numbers.map((_, i) => i + 1))
  })
})
