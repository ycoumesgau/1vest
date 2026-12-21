import { MockLanguageModelV4 } from 'ai/test'
import { describe, expect, it } from 'vitest'
import {
  filled,
  pickReadyView,
  READY_VIEWS,
  readySpec,
  readyViewsFor,
  showable,
  wordsOf,
} from './ready-views'
import { READ_TOOLS } from './tools'
import { accepts, type Dataset, ranked, viewSchema } from './view'

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
}

const picking = (view: string) => {
  const calls: { tools: string[]; toolChoice: unknown }[] = []
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      calls.push({
        tools: (options.tools ?? []).map((t) => t.name),
        toolChoice: options.toolChoice,
      })
      return {
        content: [
          {
            type: 'tool-call',
            toolCallId: 'p',
            toolName: 'pick_view',
            input: JSON.stringify({ view }),
          },
        ],
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage,
        warnings: [],
      }
    },
  })
  return { model, calls }
}

describe('the ready views', () => {
  it('are views render_view would take, from tools their audiences hold, in both languages', () => {
    const ids = new Set<string>()
    for (const view of READY_VIEWS) {
      expect(ids.has(view.id)).toBe(false)
      ids.add(view.id)
      for (const locale of ['fr', 'en'] as const) {
        const spec = readySpec(view.id, locale)
        expect(viewSchema.safeParse(spec).success).toBe(true)
        expect(spec?.title.startsWith('assistant.')).toBe(false)
      }
      for (const c of view.components) {
        const tool = READ_TOOLS[c.tool]
        for (const audience of view.audiences) {
          expect(tool?.audiences.includes(audience)).toBe(true)
        }
        // With no input: a ready view never names a subject.
        expect(tool?.input.safeParse({}).success).toBe(true)
        expect(Boolean(tool?.datasets?.[c.dataset])).toBe(true)
      }
    }
    expect(readySpec('nope', 'fr')).toBe(null)
    expect(accepts('donut', 'series')).toBe(true)
  })

  it('offers the investor and the adviser theirs, the back office none', () => {
    expect(readyViewsFor('investor').map((v) => v.id)).toEqual([
      'portfolio_allocation',
      'look_through',
      'positions',
      'operations',
      'subscriptions',
    ])
    expect(readyViewsFor('partner').map((v) => v.id)).toEqual(['clients_value'])
    expect(readyViewsFor('backoffice')).toEqual([])
  })
})

describe('the pick of a ready view', () => {
  const asked = [{ role: 'user' as const, text: 'La vue par transparence ?' }]

  it('forces its one tool and answers the id picked, or null for none', async () => {
    const yes = picking('look_through')
    expect(
      await pickReadyView({ model: yes.model, audience: 'investor', conversation: asked }),
    ).toBe('look_through')
    expect(yes.calls[0]).toEqual({
      tools: ['pick_view'],
      toolChoice: { type: 'tool', toolName: 'pick_view' },
    })
    const no = picking('none')
    expect(
      await pickReadyView({ model: no.model, audience: 'investor', conversation: asked }),
    ).toBe(null)
  })

  it('answers null without a call when nothing can be picked', async () => {
    const m = picking('look_through')
    // An id of another audience, refused by the tool's own schema.
    expect(await pickReadyView({ model: m.model, audience: 'partner', conversation: asked })).toBe(
      null,
    )
    const calls = m.calls.length
    expect(
      await pickReadyView({ model: m.model, audience: 'backoffice', conversation: asked }),
    ).toBe(null)
    expect(
      await pickReadyView({
        model: m.model,
        audience: 'investor',
        conversation: [...asked, { role: 'assistant', text: 'Voici.' }],
      }),
    ).toBe(null)
    expect(m.calls.length).toBe(calls)
  })

  it('reads the words of a history, without its tools', () => {
    expect(
      wordsOf([
        { role: 'user', parts: [{ type: 'text', text: 'Bonjour' }] },
        {
          role: 'assistant',
          parts: [{ type: 'tool-get_portfolio' }, { type: 'text', text: 'Votre portefeuille' }],
        },
        { role: 'system', parts: [{ type: 'text', text: 'non' }] },
      ]),
    ).toEqual([
      { role: 'user', text: 'Bonjour' },
      { role: 'assistant', text: 'Votre portefeuille' },
    ])
  })
})

describe('a ready view with nothing to draw', () => {
  const view = (data: Dataset) => ({
    title: 'Vue',
    components: [
      { type: 'donut' as const, title: null, source: { tool: 't', dataset: 'd' }, data },
    ],
  })
  it('is shown only filled and refused by nothing', () => {
    const one = view({ kind: 'series', unit: 'EUR', items: [{ label: 'VCE 3', value: 10 }] })
    expect(showable(one)).toBe(true)
    expect(showable(view({ kind: 'series', unit: 'EUR', items: [] }))).toBe(false)
    expect(showable({ error: 'view_refused' })).toBe(false)
    expect(showable(null)).toBe(false)
  })

  it('is not shown: no line, no point, figures all at zero', () => {
    expect(filled(view({ kind: 'series', unit: 'EUR', items: [] }))).toBe(false)
    expect(filled(view({ kind: 'table', columns: ['a'], rows: [] }))).toBe(false)
    expect(filled(view({ kind: 'events', items: [] }))).toBe(false)
    expect(
      filled(view({ kind: 'figures', items: [{ label: 'value', value: 0, unit: 'EUR' }] })),
    ).toBe(false)
    expect(
      filled(view({ kind: 'series', unit: 'EUR', items: [{ label: 'VCE 3', value: 10 }] })),
    ).toBe(true)
    expect(
      filled(view({ kind: 'figures', items: [{ label: 'value', value: 12, unit: 'EUR' }] })),
    ).toBe(true)
  })
})

describe('a series in a view', () => {
  it('is ranked largest first, with no line at zero', () => {
    expect(
      ranked({
        kind: 'series',
        unit: 'EUR',
        items: [
          { label: 'Lituanie', value: 0 },
          { label: 'Allemagne', value: 8160.45 },
          { label: 'France', value: 90351.81 },
          { label: 'Suède', value: 1961.41 },
        ],
      }),
    ).toEqual({
      kind: 'series',
      unit: 'EUR',
      items: [
        { label: 'France', value: 90351.81 },
        { label: 'Allemagne', value: 8160.45 },
        { label: 'Suède', value: 1961.41 },
      ],
    })
    const table = { kind: 'table' as const, columns: ['a'], rows: [[2], [1]] }
    expect(ranked(table)).toBe(table)
    // Every line at zero: nothing to draw.
    expect(ranked({ kind: 'series', unit: 'EUR', items: [{ label: 'Lituanie', value: 0 }] })).toBe(
      null,
    )
  })

  it("reads a report's own « Autres » last, whatever its size", () => {
    const series = ranked({
      kind: 'series',
      unit: 'EUR',
      items: [
        { label: 'Finance', value: 4722 },
        { label: 'Autres', value: 7593 },
        { label: 'Industrie', value: 27546 },
        { label: 'Other', value: 10 },
        { label: 'Divers', value: 9 },
        { label: 'Others', value: 8 },
      ],
    })
    expect(series?.kind === 'series' && series.items.map((i) => i.label)).toEqual([
      'Industrie',
      'Finance',
      'Autres',
      'Other',
      'Divers',
      'Others',
    ])
  })
})
