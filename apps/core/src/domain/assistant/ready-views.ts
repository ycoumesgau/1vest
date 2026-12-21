import { type MessageKey, t as text } from '@1vest/i18n'
import { generateText, type LanguageModel, type ModelMessage, tool } from 'ai'
import { z } from 'zod'
import type { Audience } from '../auth/signIn'
import type { Locale } from './tools'
import type { ComponentType, Dataset, ResolvedView, ViewSpec } from './view'

/**
 * Claire's ready views (#144, the owner's report of 8 December 2026): the views the most
 * frequent questions call for, written here once instead of by the model at every turn. A ready
 * view is an ordinary specification of `render_view` (`view.ts`): the same read tools fill it
 * under the session's rights, so it is pinned and printed as any view, and no figure of it comes
 * from the model. Only the choice of one is asked of the model, in a call of its own made while
 * she writes her answer (`pickReadyView`), so the view is there the moment her words end, with
 * no step of the model after them.
 *
 * A view that needs a subject the question names (one fund, one holder, a year) is not ready:
 * the model draws it, as before. Each view is offered only to the audiences whose tools fill it
 * with no input (an adviser's portfolio needs a client: none of the investor's is offered).
 */

type ReadyComponent = {
  type: ComponentType
  /** The component's title, by key; none when the view's title says it. */
  title?: MessageKey
  tool: string
  dataset: string
}

type ReadyView = {
  id: string
  audiences: readonly Audience[]
  /** For the model that picks: what the view shows and the questions it answers. */
  answers: string
  title: MessageKey
  components: readonly ReadyComponent[]
}

export const READY_VIEWS: readonly ReadyView[] = [
  {
    id: 'portfolio_allocation',
    audiences: ['investor'],
    answers:
      'The breakdown (allocation, « répartition ») of the whole portfolio: its total value, paid in, distributed and gain, the value by fund and by strategy. For « où en est mon portefeuille », « répartition de mon portefeuille », « combien vaut mon portefeuille ».',
    title: 'assistant.ready.portfolio_allocation',
    components: [
      { type: 'key_figures', tool: 'get_portfolio', dataset: 'totals' },
      {
        type: 'donut',
        title: 'assistant.ready.portfolio_allocation.by_fund',
        tool: 'get_portfolio',
        dataset: 'value_by_fund',
      },
      {
        type: 'bar_chart',
        title: 'assistant.ready.portfolio_allocation.by_strategy',
        tool: 'get_portfolio',
        dataset: 'value_by_strategy',
      },
    ],
  },
  {
    id: 'look_through',
    audiences: ['investor'],
    answers:
      'The look-through view (« vue par transparence ») of the whole portfolio: the estimated exposure through the funds by sector, by company and by country. For « vue par transparence », « dans quelles entreprises suis-je investi », « mon exposition par secteur ou par pays ».',
    title: 'assistant.ready.look_through',
    components: [
      {
        type: 'treemap',
        title: 'assistant.ready.look_through.by_sector',
        tool: 'get_look_through',
        dataset: 'by_sector',
      },
      {
        type: 'bar_chart',
        title: 'assistant.ready.look_through.by_company',
        tool: 'get_look_through',
        dataset: 'by_company',
      },
      {
        type: 'bar_chart',
        title: 'assistant.ready.look_through.by_country',
        tool: 'get_look_through',
        dataset: 'by_country',
      },
    ],
  },
  {
    id: 'positions',
    audiences: ['investor'],
    answers:
      'The table of every position: fund, class, units, value, unit value (« valeur de la part ») and its date. For « mes positions », « le détail de mes parts », « la valeur de chaque ligne ».',
    title: 'assistant.ready.positions',
    components: [{ type: 'data_table', tool: 'get_portfolio', dataset: 'positions_table' }],
  },
  {
    id: 'operations',
    audiences: ['investor'],
    answers:
      'The timeline of all operations: subscriptions, capital calls, distributions, redemptions. For « mes opérations », « mes appels de fonds et distributions », « l’historique de mes mouvements ».',
    title: 'assistant.ready.operations',
    components: [{ type: 'timeline', tool: 'get_operations', dataset: 'timeline' }],
  },
  {
    id: 'subscriptions',
    audiences: ['investor'],
    answers:
      'The table of all subscriptions: fund, amount, status. For « où en sont mes souscriptions », « la liste de mes souscriptions ».',
    title: 'assistant.ready.subscriptions',
    components: [{ type: 'data_table', tool: 'get_subscription_status', dataset: 'table' }],
  },
  {
    id: 'clients_value',
    audiences: ['partner'],
    answers:
      'The value held by each client of the firm, as a chart and a table. For « l’encours de mes clients », « mes clients par encours », « la liste de mes clients ».',
    title: 'assistant.ready.clients_value',
    components: [
      { type: 'bar_chart', tool: 'list_clients', dataset: 'value_by_client' },
      { type: 'data_table', tool: 'list_clients', dataset: 'table' },
    ],
  },
]

/** The ready views an audience is offered. */
export const readyViewsFor = (audience: Audience): ReadyView[] =>
  READY_VIEWS.filter((v) => v.audiences.includes(audience))

/** A ready view as the specification of `render_view`, in the session's language. */
export function readySpec(id: string, locale: Locale): ViewSpec | null {
  const view = READY_VIEWS.find((v) => v.id === id)
  if (!view) return null
  return {
    title: text(view.title, locale),
    components: view.components.map((c) => ({
      type: c.type,
      ...(c.title ? { title: text(c.title, locale) } : {}),
      source: { tool: c.tool, input: {}, dataset: c.dataset },
    })),
  }
}

/** The call id of a ready view in an answer: not a provider's, so never sent back to a model. */
export const READY_ID = 'ready-'

/** The answer of the pick when no ready view fits. */
const NONE = 'none'
/** The pick's own tool. */
const PICK = 'pick_view'
/** The messages of the conversation the pick reads: enough for « et par transparence ? ». */
const CONTEXT = 6
/** A pick past this is given up: the model draws the view after her words, as before. */
export const PICK_TIMEOUT_MS = 15_000

/** The words of a message, without its tools: what the pick reads. */
type Said = { role: 'user' | 'assistant'; text: string }

/**
 * Asks the model which ready view answers the person's last message, or none. A call of its own,
 * short, made beside her answer and never shown; any failure is « none ».
 */
export async function pickReadyView(input: {
  model: LanguageModel
  audience: Audience
  conversation: Said[]
  signal?: AbortSignal
  providerOptions?: Record<string, Record<string, string>>
}): Promise<string | null> {
  const views = readyViewsFor(input.audience)
  const said = input.conversation.filter((m) => m.text.trim()).slice(-CONTEXT)
  if (views.length === 0 || said.at(-1)?.role !== 'user') return null
  const ids = views.map((v) => v.id) as [string, ...string[]]
  try {
    const result = await generateText({
      model: input.model,
      system: [
        'You choose whether one of the ready views below shows what the user’s LAST message asks for. A view appears beside the answer another assistant writes; you write nothing.',
        'Pick a view only when the last message asks about the whole of what it shows: not one fund, one company, one holder, one client, a year, a date, a document, a term or the explanation of a word. When the last message asks about something else, or you are in doubt, answer none.',
        ...views.map((v) => `- ${v.id}: ${v.answers}`),
      ].join('\n'),
      messages: said.map(
        (m): ModelMessage =>
          m.role === 'user'
            ? { role: 'user', content: m.text.slice(0, 2000) }
            : { role: 'assistant', content: m.text.slice(0, 2000) },
      ),
      tools: {
        [PICK]: tool({
          description: 'The ready view that answers the last message, or none.',
          inputSchema: z.object({ view: z.enum([...ids, NONE]) }),
        }),
      },
      toolChoice: { type: 'tool', toolName: PICK },
      temperature: 0,
      maxRetries: 0,
      abortSignal: input.signal
        ? AbortSignal.any([input.signal, AbortSignal.timeout(PICK_TIMEOUT_MS)])
        : AbortSignal.timeout(PICK_TIMEOUT_MS),
      ...(input.providerOptions ? { providerOptions: input.providerOptions } : {}),
    })
    const picked = (result.toolCalls[0]?.input as { view?: unknown } | undefined)?.view
    return typeof picked === 'string' && ids.includes(picked) ? picked : null
  } catch {
    return null
  }
}

/** The words of the messages of a history, as the pick reads them. */
export function wordsOf(
  messages: { role: string; parts: readonly { type: string; text?: unknown }[] }[],
): Said[] {
  return messages
    .filter(
      (m): m is typeof m & { role: Said['role'] } => m.role === 'user' || m.role === 'assistant',
    )
    .map((m) => ({
      role: m.role,
      text: m.parts
        .filter((p) => p.type === 'text' && typeof p.text === 'string')
        .map((p) => p.text as string)
        .join('\n'),
    }))
}

/** Whether a dataset holds something to draw: a line, a point, a figure that is not zero. */
function holds(data: Dataset): boolean {
  switch (data.kind) {
    case 'figures':
      return data.items.some((i) => i.value !== 0)
    case 'series':
    case 'events':
    case 'funds':
    case 'documents':
      return data.items.length > 0
    case 'table':
      return data.rows.length > 0
    case 'stack':
      return data.categories.length > 0
    case 'line':
      return data.points.length > 0
  }
}

/**
 * A ready view is shown only when each of its components has something to draw: a person with no
 * position, or funds that publish no breakdown, gets the model's answer alone (and its own view,
 * if any), never empty charts.
 */
export const filled = (view: ResolvedView): boolean => view.components.every((c) => holds(c.data))

/** What a ready view's filling answered, shown only when refused by nothing and filled. */
export const showable = (view: ResolvedView | { error: string } | null): view is ResolvedView =>
  view !== null && !('error' in view) && filled(view)
