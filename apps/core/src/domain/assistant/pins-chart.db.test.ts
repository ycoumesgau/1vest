import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import { openConversation } from './conversations'
import { listPins, pinnedSpec, pinView } from './pins'
import type { ToolContext } from './tools'

/** One chart of a view pinned alone (the owner, 8 December 2026). */

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 120_000)
afterAll(async () => {
  await kit?.close()
})

const lexicon = async () => []

const spec = {
  title: 'Votre portefeuille',
  components: [
    {
      type: 'donut',
      title: 'Par fonds',
      source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_fund' },
    },
    {
      type: 'bar_chart',
      source: { tool: 'get_portfolio', input: {}, dataset: 'value_by_strategy' },
    },
  ],
}

async function drawn(): Promise<{ ctx: ToolContext; conversationId: string }> {
  const rights = await kit.rights(PEOPLE.client, 'investor')
  const c = value(await openConversation(kit.db, rights, {}))
  await kit.db.insert(t.aiMessage).values({
    conversationId: c.id,
    role: 'assistant',
    parts: [{ type: 'tool-render_view', toolCallId: 'v1', state: 'output-available', input: spec }],
  })
  return { ctx: { db: kit.db, rights, locale: 'fr', lexicon }, conversationId: c.id }
}

describe('a pinned chart', () => {
  it('keeps one chart alone, under its title, then the view’s when it has none', () => {
    expect(pinnedSpec(spec, 0)).toEqual({
      title: 'Par fonds',
      components: [{ type: 'donut', source: spec.components[0]?.source }],
    })
    expect(pinnedSpec(spec, 1)).toEqual({
      title: 'Votre portefeuille',
      components: [spec.components[1]],
    })
    expect(pinnedSpec(spec, 2)).toBe(null)
  })

  it('pins each chart of an answer apart, once, beside the whole view', async () => {
    const { ctx, conversationId } = await drawn()
    const first = value(await pinView(ctx, { conversationId, toolCallId: 'v1', component: 0 }))
    expect([first.title, first.created]).toEqual(['Par fonds', true])
    const [row] = await kit.db.select().from(t.pinnedView).where(eq(t.pinnedView.id, first.id))
    expect(row?.component).toBe(0)
    expect((row?.specification as { components?: unknown[] } | undefined)?.components?.length).toBe(
      1,
    )
    // The same chart again is the same pin; the other chart, and the whole view, their own.
    const again = value(await pinView(ctx, { conversationId, toolCallId: 'v1', component: 0 }))
    expect([again.id, again.created]).toEqual([first.id, false])
    const second = value(await pinView(ctx, { conversationId, toolCallId: 'v1', component: 1 }))
    expect([second.id === first.id, second.title]).toEqual([false, 'Votre portefeuille'])
    const whole = value(await pinView(ctx, { conversationId, toolCallId: 'v1' }))
    expect([whole.id === first.id, whole.id === second.id, whole.created]).toEqual([
      false,
      false,
      true,
    ])
    const again2 = value(await pinView(ctx, { conversationId, toolCallId: 'v1' }))
    expect(again2.id).toBe(whole.id)
    // The home lists which chart each pin keeps, and draws it alone.
    const listed = value(await listPins(ctx)).items.filter(
      (p) => p.conversationId === conversationId,
    )
    expect(listed.map((p) => p.component)).toEqual([0, 1, null])
    const one = listed[0]?.view
    expect(one !== undefined && !('error' in one) && one.components.length).toBe(1)
  })

  it('makes one pin of two clicks on the same chart, or on the whole view', async () => {
    const { ctx, conversationId } = await drawn()
    for (const component of [1, undefined]) {
      const both = await Promise.all(
        [0, 1].map(() => pinView(ctx, { conversationId, toolCallId: 'v1', component })),
      )
      const [a, b] = both.map((o) => value(o))
      expect([a?.id === b?.id, [a?.created, b?.created].filter(Boolean).length]).toEqual([true, 1])
    }
    const rows = await kit.db
      .select()
      .from(t.pinnedView)
      .where(eq(t.pinnedView.conversationId, conversationId))
    expect(rows.length).toBe(2)
  })

  it('keeps the whole view as the model wrote it', async () => {
    const { ctx, conversationId } = await drawn()
    const whole = value(await pinView(ctx, { conversationId, toolCallId: 'v1' }))
    const [row] = await kit.db.select().from(t.pinnedView).where(eq(t.pinnedView.id, whole.id))
    expect([row?.specification, row?.component]).toEqual([spec, null])
  })

  it('refuses a place the view does not have, or that is no place', async () => {
    const { ctx, conversationId } = await drawn()
    const absent = await pinView(ctx, { conversationId, toolCallId: 'v1', component: 2 })
    expect(absent.ok === false && absent.status === 400).toBe(true)
    expect(JSON.stringify(absent).includes('not_in_view')).toBe(true)
    // Past a view's six places, before any read: never a database error.
    for (const component of [-1, 1.5, '1', true, 6, 32768, 1e21]) {
      const wrong = await pinView(ctx, { conversationId, toolCallId: 'v1', component })
      expect(wrong.ok === false && wrong.status === 400, String(component)).toBe(true)
      expect(JSON.stringify(wrong).includes('"component":"index"'), String(component)).toBe(true)
    }
  })
})
