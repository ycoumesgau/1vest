import { type ToolSet, tool } from 'ai'
import type { Audience } from '../auth/signIn'
import {
  PREPARE_DESCRIPTION,
  PREPARE_PACK,
  type PrepareInput,
  preparedForModel,
  prepareInput,
  preparePack,
} from './meeting-pack-tool'
import type { Channel } from './prompt'
import { DRAFT_TOOL, type DraftInput, draftInput, draftsHere, proposeDraft } from './proposals'
import {
  checkScreen,
  FOLLOW_UPS_DESCRIPTION,
  followUpsInput,
  OPEN_SCREEN_DESCRIPTION,
  type ScreenRefusal,
  type ScreenTarget,
  screenInput,
} from './screens'
import { READ_TOOLS, type ReadTool, readToolsFor, type ToolContext } from './tools'
import {
  accepts,
  asTable,
  bounded,
  type ResolvedComponent,
  type ResolvedView,
  ranked,
  type ViewSpec,
  viewSchema,
} from './view'

/**
 * The tools a session's assistant holds (foundations 11.1, point 4): the read tools of its
 * audience, `render_view`, `open_screen` and `suggest_follow_ups` (#448, the video session's too); in an
 * adviser's chat, `prepare_meeting_pack` (PAR-70, `meeting-pack-tool.ts`); for the
 * back office's copilot beside a file, `draft_request`, its one proposal (BO-46): a draft kept for
 * the user to open in BO-24, never sent, never written in a file. The same catalogue serves the chat, the video session and the
 * back office's copilot; a tool another audience holds is not given, and a call of it fails.
 */

/**
 * Why a view is refused, as a screen can word it (#510), what holds now: `out_of_reach`, a tool
 * finds nothing of what the view names under the session's rights today (a holder, a client, an
 * order or a fund it does not read); `no_data`, nothing of that kind here (not published, or not
 * yet); `invalid`, the view itself cannot be drawn, or its input names no single thing. A view
 * an answer stored before this code carries no `reason`: a reader takes it as `invalid`.
 */
export const VIEW_REFUSALS = ['out_of_reach', 'no_data', 'invalid'] as const
export type ViewRefusalReason = (typeof VIEW_REFUSALS)[number]

/** What a refused view answers: a reason the model can act on, never a repaired view. */
export type ViewRefusal = { error: 'view_refused'; reason: ViewRefusalReason; reasons: string[] }

/** The reason of a view refused for several: the first of `VIEW_REFUSALS` that applies. */
const firstReason = (found: Set<ViewRefusalReason>): ViewRefusalReason =>
  VIEW_REFUSALS.find((r) => found.has(r)) ?? 'invalid'

/**
 * Fills a view from its tools, under the session's rights: each component's tool is one of the
 * audience's, its input valid for that tool, its dataset one the tool lists and of a kind the
 * component draws. One component refused refuses the view (foundations 11.4).
 */
/** The components the PDF prints as tables, every line of them. */
const PRINTED_AS_TABLES = new Set<string>(['data_table', 'treemap', 'timeline'])

export async function resolveView(
  ctx: ToolContext,
  spec: unknown,
  /**
   * For the PDF (D0 v104): what prints as a table keeps every line (« toutes les lignes »);
   * a chart is cut to what it can show, as on screen.
   */
  options: { print?: boolean } = {},
): Promise<ResolvedView | ViewRefusal> {
  const parsed = viewSchema.safeParse(spec)
  if (!parsed.success) {
    return {
      error: 'view_refused',
      reason: 'invalid',
      reasons: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`),
    }
  }
  const view: ViewSpec = parsed.data
  const mine = new Map(readToolsFor(ctx.rights.audience))
  const reasons: string[] = []
  const found = new Set<ViewRefusalReason>()
  const components: ResolvedComponent[] = []
  // A tool asked twice with the same input in one view runs once.
  const runs = new Map<string, Promise<unknown>>()
  for (const [i, c] of view.components.entries()) {
    const tool = mine.get(c.source.tool)
    if (!tool) {
      found.add('invalid')
      reasons.push(`components.${i}.source.tool: not one of your tools`)
      continue
    }
    const dataset = tool.datasets?.[c.source.dataset]
    if (!dataset) {
      const listed = Object.keys(tool.datasets ?? {})
      found.add('invalid')
      reasons.push(
        `components.${i}.source.dataset: ${c.source.tool} lists ${listed.length ? listed.join(', ') : 'no dataset'}`,
      )
      continue
    }
    const input = tool.input.safeParse(c.source.input)
    if (!input.success) {
      found.add('invalid')
      reasons.push(`components.${i}.source.input: not a valid input of ${c.source.tool}`)
      continue
    }
    const key = `${c.source.tool}:${JSON.stringify(input.data)}`
    if (!runs.has(key)) runs.set(key, tool.run(ctx, input.data))
    const result = await runs.get(key)
    if (result && typeof result === 'object' && 'error' in result) {
      // Not found under today's rights: out of reach. Any other answer (`which_holder`, a
      // missing id) says the view's input no longer names one thing: the view is invalid.
      found.add(result.error === 'not_found' ? 'out_of_reach' : 'invalid')
      reasons.push(`components.${i}: ${c.source.tool} answered ${String(result.error)}`)
      continue
    }
    const read = dataset.of(result, ctx)
    let data = read && ranked(read)
    if (!data) {
      found.add('no_data')
      reasons.push(`components.${i}: ${c.source.tool} has no ${c.source.dataset} here`)
      continue
    }
    if (c.type === 'data_table') data = asTable(data)
    if (!accepts(c.type, data.kind)) {
      found.add('invalid')
      reasons.push(`components.${i}: a ${c.type} does not draw ${c.source.dataset}`)
      continue
    }
    components.push({
      type: c.type,
      title: c.title ?? null,
      source: { tool: c.source.tool, dataset: c.source.dataset },
      data: options.print && PRINTED_AS_TABLES.has(c.type) ? data : bounded(data),
    })
  }
  if (reasons.length > 0) return { error: 'view_refused', reason: firstReason(found), reasons }
  return { title: view.title, components }
}

/** What the model reads of a view it drew: enough to comment on it, with its figures. */
export const viewForModel = (view: ResolvedView | ViewRefusal) =>
  'error' in view
    ? view
    : {
        shown: true,
        title: view.title,
        components: view.components.map((c) => ({
          type: c.type,
          title: c.title,
          from: `${c.source.tool}.${c.source.dataset}`,
          data: c.data,
        })),
      }

const datasetsLine = (t: ReadTool) => {
  const names = Object.entries(t.datasets ?? {})
  return names.length === 0
    ? ''
    : ` Datasets for render_view: ${names.map(([n, d]) => `${n} (${d.description})`).join('; ')}.`
}

const DRAFT_DESCRIPTION =
  'Draft a targeted request (BO-24) for the user to reread, edit and send themselves: what is asked (a piece of the file, a line of the subscription’s control, or free), of whom, a one-sentence summary and the message. A request on the file is compliance’s; the middle office drafts on one of the holder’s subscriptions (target subscription, its subscriptionId from summarise_investor_file, where canRequest is true). It sends nothing and writes nothing in the file. Draft only when the user asks for a request.'

/** The proposals an audience's copilot holds: the back office's draft request (foundations 11.2). */
const PROPOSAL_AUDIENCES: Record<string, readonly Audience[]> = { [DRAFT_TOOL]: ['backoffice'] }

const RENDER_VIEW_DESCRIPTION =
  'Draw a view in the conversation from the closed list of components (key_figures, bar_chart, stacked_bars, donut, treemap, line_chart, data_table, timeline, fund_card, document_card). Each component names one of your read tools, its input and one of its datasets: the server runs the tool and fills the component, so you never write a number in a view. It is asked once your answer is written, and appears with it: your words never announce it.'

/** The assistant's tools for a session, each running under its rights. */
export function assistantTools(ctx: ToolContext, channel: Channel = 'chat'): ToolSet {
  const tools: ToolSet = {}
  for (const [name, t] of readToolsFor(ctx.rights.audience)) {
    tools[name] = tool({
      description: `${t.description}${datasetsLine(t)}`,
      inputSchema: t.input,
      execute: async (input: Record<string, unknown>) => t.run(ctx, input),
    })
  }
  if (PROPOSAL_AUDIENCES[DRAFT_TOOL]?.includes(ctx.rights.audience) && draftsHere(ctx.context)) {
    tools[DRAFT_TOOL] = tool({
      description: DRAFT_DESCRIPTION,
      inputSchema: draftInput,
      execute: async (input: DraftInput) => proposeDraft(ctx, input),
    })
  }
  // PAR-70 state 5: an adviser's chat prepares a meeting pack, once the turn can assemble it.
  if (ctx.rights.audience === 'partner' && channel === 'chat' && ctx.assemblePack) {
    tools[PREPARE_PACK] = tool({
      description: PREPARE_DESCRIPTION,
      inputSchema: prepareInput,
      execute: async (input: PrepareInput) => preparePack(ctx, input),
      toModelOutput: ({ output }) => ({
        type: 'json',
        value: preparedForModel(output as Parameters<typeof preparedForModel>[0]) as never,
      }),
    })
  }
  tools.render_view = tool({
    description: RENDER_VIEW_DESCRIPTION,
    inputSchema: viewSchema,
    execute: async (spec: ViewSpec) => resolveView(ctx, spec),
    toModelOutput: ({ output }) => ({
      type: 'json',
      value: viewForModel(output as ResolvedView | ViewRefusal) as never,
    }),
  })
  tools.open_screen = tool({
    description: OPEN_SCREEN_DESCRIPTION,
    inputSchema: screenInput(ctx.rights.audience),
    execute: async (input: { screen: string; id?: string; filter?: string }) =>
      checkScreen(ctx, input),
    // The model reads that a button is offered, never that a screen opened.
    toModelOutput: ({ output }) => ({
      type: 'json',
      value: ('error' in (output as object)
        ? output
        : {
            offered: (output as ScreenTarget).screen,
            note:
              channel === 'video'
                ? 'A button beside the video offers it, under your answer: name the screen you propose, never a button.'
                : 'A button under your answer offers it; the user opens it.',
          }) as never,
    }),
  })
  // In the video session too: the model meets them in the written history and called them there
  // (the owner's test, 7 December 2026); they wait in the written conversation, and the turn ends
  // on them, after the words already said.
  tools[FOLLOW_UPS] = tool({
    description: FOLLOW_UPS_DESCRIPTION,
    inputSchema: followUpsInput,
    execute: async ({ questions }: { questions: string[] }) => ({ questions }),
    toModelOutput: () => ({ type: 'json', value: { shown: true } }),
  })
  return tools
}

/** The questions to ask next, shown under an answer once it is written (`turns.ts`). */
export const FOLLOW_UPS = 'suggest_follow_ups'

export type { ScreenRefusal, ScreenTarget }

/** The names of an audience's tools, for a test or a prompt. */
export const toolNamesFor = (audience: Audience, channel: Channel = 'chat'): string[] => [
  ...readToolsFor(audience).map(([n]) => n),
  ...Object.entries(PROPOSAL_AUDIENCES)
    .filter(([, audiences]) => audiences.includes(audience))
    .map(([n]) => n),
  ...(audience === 'partner' && channel === 'chat' ? [PREPARE_PACK] : []),
  'render_view',
  'open_screen',
  FOLLOW_UPS,
]

export { READ_TOOLS }
