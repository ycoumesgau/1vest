/**
 * The specification `render_view` takes: a view composed from the closed list of components of
 * foundations 11.3, each naming the tool that feeds it. A specification outside this schema is
 * refused, never repaired (foundations 11.4): every object is strict, so an unknown component or
 * an extra key fails. The shape of each component is the bench's own, the smallest the questions
 * need; lot 4 (#144) fixes the real one and may change it.
 */
import { z } from 'zod'

/**
 * The tools a component may name as its source: the read tools of foundations 11.2. The proposal
 * tools (`propose_*`, `draft_request`) are not in the bench: they write a proposal, not an answer.
 */
export const READ_TOOLS = [
  'get_portfolio',
  'get_positions',
  'get_operations',
  'get_look_through',
  'get_fund',
  'get_nav_history',
  'list_funds',
  'search_fund_documents',
  'get_subscription_status',
  'list_my_actions',
  'list_documents',
  'list_clients',
  'get_client_summary',
  'summarise_investor_file',
  'cross_check_file',
  'explain_screening_hit',
  'explain_term',
] as const

/** The closed list, in the order foundations 11.3 gives it. */
export const COMPONENTS = [
  'key_figures',
  'bar_chart',
  'stacked_bars',
  'donut',
  'treemap',
  'line_chart',
  'data_table',
  'timeline',
  'fund_card',
  'document_card',
] as const

const source = z.enum(READ_TOOLS).describe('The tool whose result feeds this component.')
const unit = z.enum(['EUR', 'percent', 'units', 'count']).describe('The unit of every value.')
const title = z.string().min(1).max(120)
const label = z.string().min(1).max(120)
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a date as YYYY-MM-DD')

/**
 * A union, not a discriminated one: its JSON schema is `anyOf`, which every provider takes, where a
 * discriminated union gives `oneOf`.
 */
const component = z.union([
  z.strictObject({
    type: z.literal('key_figures'),
    title: title.optional(),
    items: z.array(z.strictObject({ label, value: z.number(), unit, date: day.optional() })).min(1),
    source,
  }),
  z.strictObject({
    type: z.literal('bar_chart'),
    title,
    unit,
    bars: z.array(z.strictObject({ label, value: z.number() })).min(1),
    source,
  }),
  z.strictObject({
    type: z.literal('stacked_bars'),
    title,
    unit,
    categories: z.array(label).min(1),
    series: z.array(z.strictObject({ label, values: z.array(z.number()).min(1) })).min(1),
    source,
  }),
  z.strictObject({
    type: z.literal('donut'),
    title,
    unit,
    slices: z.array(z.strictObject({ label, value: z.number() })).min(1),
    source,
  }),
  z.strictObject({
    type: z.literal('treemap'),
    title,
    unit,
    nodes: z.array(z.strictObject({ label, value: z.number(), group: label.optional() })).min(1),
    source,
  }),
  z.strictObject({
    type: z.literal('line_chart'),
    title,
    unit,
    points: z.array(z.strictObject({ date: day, value: z.number() })).min(2),
    source,
  }),
  z.strictObject({
    type: z.literal('data_table'),
    title,
    columns: z.array(label).min(1),
    rows: z.array(z.array(z.union([z.string(), z.number()]))).min(1),
    source,
  }),
  z.strictObject({
    type: z.literal('timeline'),
    title,
    events: z
      .array(
        z.strictObject({
          date: day,
          kind: z.enum(['capital_call', 'distribution', 'subscription', 'redemption', 'other']),
          label,
          amountEur: z.number().optional(),
        }),
      )
      .min(1),
    source,
  }),
  z.strictObject({
    type: z.literal('fund_card'),
    fund: z.string().min(1).describe('The fund code, as the tools give it.'),
    source,
  }),
  z.strictObject({
    type: z.literal('document_card'),
    file: z.string().min(1).describe('The document file, as the tools give it.'),
    page: z.number().int().positive().optional(),
    source,
  }),
])

export const viewSchema = z.strictObject({
  title,
  components: z.array(component).min(1).max(6),
})

export type ViewSpec = z.infer<typeof viewSchema>

/** Every number a view shows, so that the scoring can check that each one came from a tool. */
export const viewNumbers = (view: ViewSpec): number[] =>
  view.components.flatMap((c) => {
    switch (c.type) {
      case 'key_figures':
        return c.items.map((i) => i.value)
      case 'bar_chart':
        return c.bars.map((b) => b.value)
      case 'stacked_bars':
        return c.series.flatMap((s) => s.values)
      case 'donut':
        return c.slices.map((s) => s.value)
      case 'treemap':
        return c.nodes.map((n) => n.value)
      case 'line_chart':
        return c.points.map((p) => p.value)
      case 'data_table':
        return c.rows.flat().filter((v): v is number => typeof v === 'number')
      case 'timeline':
        return c.events.flatMap((e) => (e.amountEur === undefined ? [] : [e.amountEur]))
      default:
        return []
    }
  })
