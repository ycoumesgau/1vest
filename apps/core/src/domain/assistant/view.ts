import { z } from 'zod'

/**
 * The views Claire composes (foundations 11.3): a specification that names components of a
 * closed list and, for each, the tool and the dataset that feed it. The model never writes a
 * number into a view: `core` runs the named tool under the session's rights and fills the
 * component from its dataset, so every figure shown comes from a tool (11.3, « Numbers always
 * come from the tools »), and a pinned view refreshes by running the same tools again. A
 * specification outside this schema, or a dataset of the wrong kind for its component, is
 * refused, never repaired (11.4).
 */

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
export type ComponentType = (typeof COMPONENTS)[number]

export type Unit = 'EUR' | 'percent' | 'units' | 'count' | 'multiple'

/**
 * What a tool's dataset holds once computed from its result; numbers are as the tool gave them.
 * `cut`: more lines than a component shows were left out (`MAX_ITEMS`), so no total or share
 * of the lines drawn speaks for the whole.
 */
export type Dataset = (
  | {
      kind: 'figures'
      items: { label: string; value: number; unit: Unit; date?: string | null }[]
    }
  | {
      kind: 'series'
      unit: Unit
      items: { label: string; value: number; group?: string | null }[]
      /** What the figures are at: a report's date, a NAV's date. */
      asOf?: string | null
      /** Each figure is an estimate (INV-22: a weight of the fund applied to a holding). */
      estimate?: boolean
    }
  | {
      kind: 'stack'
      unit: Unit
      categories: string[]
      series: { label: string; values: number[] }[]
    }
  | { kind: 'line'; unit: Unit; label: string; points: { date: string; value: number }[] }
  | {
      kind: 'table'
      columns: string[]
      rows: (string | number | null)[][]
      /** The columns whose total means something, as the tool says: never guessed from a name. */
      sum?: string[]
    }
  | {
      kind: 'events'
      items: {
        date: string
        kind: 'capital_call' | 'distribution' | 'subscription' | 'redemption' | 'other'
        label: string
        amount: number | null
      }[]
    }
  | {
      kind: 'funds'
      items: {
        id: string
        code: string
        name: string
        /** The name the fund goes by in the user's space (« VCE 3 »), where its documents are. */
        shortName?: string | null
        /** The card's facts (D0 v104): the class of the latest NAV, the strategy as published. */
        shareClass?: string | null
        strategy?: string | null
        nav?: { value: number; date: string } | null
      }[]
    }
  | {
      kind: 'documents'
      items: { id: string; title: string; date: string | null; page?: number | null }[]
    }
) & { cut?: boolean }

export type DatasetKind = Dataset['kind']

/** Which datasets each component draws. */
export const ACCEPTS: Record<ComponentType, readonly DatasetKind[]> = {
  key_figures: ['figures'],
  bar_chart: ['series'],
  stacked_bars: ['stack'],
  donut: ['series'],
  treemap: ['series'],
  line_chart: ['line'],
  data_table: ['table', 'series', 'figures'],
  timeline: ['events'],
  fund_card: ['funds'],
  document_card: ['documents'],
}

const title = z.string().trim().min(1).max(120)

/** The source of a component: a read tool, its input, and the dataset of its result. */
export const sourceSchema = z.strictObject({
  tool: z.string().min(1).max(60).describe('A read tool of yours, by its name.'),
  input: z
    .record(z.string(), z.unknown())
    .describe('The input you would give that tool, as for a call of it.'),
  dataset: z
    .string()
    .min(1)
    .max(60)
    .describe('One of the datasets that tool lists under « datasets ».'),
})

export const componentSchema = z.strictObject({
  type: z.enum(COMPONENTS),
  title: title.optional(),
  source: sourceSchema,
})

/** The most components a view holds. */
export const MAX_COMPONENTS = 6

/** What the model gives `render_view`: a title and one to six components. */
export const viewSchema = z.strictObject({
  title,
  components: z.array(componentSchema).min(1).max(MAX_COMPONENTS),
})

export type ViewSpec = z.infer<typeof viewSchema>
export type ComponentSpec = z.infer<typeof componentSchema>

/** A component filled with its data, as a portal draws it. */
export type ResolvedComponent = {
  type: ComponentType
  title: string | null
  source: { tool: string; dataset: string }
  data: Dataset
}

export type ResolvedView = { title: string; components: ResolvedComponent[] }

/** Whether a component may draw a dataset of this kind. */
export const accepts = (type: ComponentType, kind: DatasetKind): boolean =>
  ACCEPTS[type].includes(kind)

/** A report's own « Autres » (« Other »): the rest of its lines, which a breakdown reads last. */
export const isOther = (label: string) => /^\s*(autres?|divers|others?)\s*$/i.test(label)

/**
 * A series as a breakdown reads (the owner, 8 December 2026): the largest first, a report's own
 * « Autres » last, and no line at zero. Every view's series is ranked so, whatever the order its
 * tool read them in (a report's).
 */
export function ranked(data: Dataset): Dataset | null {
  if (data.kind !== 'series') return data
  const items = data.items
    .filter((i) => i.value !== 0)
    .sort((a, b) => Number(isOther(a.label)) - Number(isOther(b.label)) || b.value - a.value)
  // Every line at zero: nothing of that kind here (`no_data`), never an empty chart.
  if (items.length === 0 && data.items.length > 0) return null
  return { ...data, items }
}

/** At most this many lines in a component: a chart of more says nothing. */
export const MAX_ITEMS = 40

/** Cuts a dataset to what a component can show. */
export function bounded(data: Dataset): Dataset {
  const cut = (n: number) => (n > MAX_ITEMS ? { cut: true } : {})
  switch (data.kind) {
    case 'figures':
    case 'series':
    case 'events':
    case 'funds':
    case 'documents':
      return {
        ...data,
        items: data.items.slice(0, MAX_ITEMS),
        ...cut(data.items.length),
      } as Dataset
    case 'table':
      return { ...data, rows: data.rows.slice(0, MAX_ITEMS), ...cut(data.rows.length) }
    case 'stack':
      return {
        ...data,
        categories: data.categories.slice(0, MAX_ITEMS),
        ...cut(data.categories.length),
      }
    case 'line':
      return data
  }
}

/** Whether figures of this unit add up to a total that means something (never units, multiples). */
export const additive = (unit: Unit): boolean =>
  unit === 'EUR' || unit === 'percent' || unit === 'count'

/**
 * The value column of a series or figures as a table, named by its unit so the portal writes it
 * (#461): euros `value_eur`, a percentage `weight_percent`, units `units`; figures of mixed units,
 * a count or a multiple, `value`.
 */
const VALUE_COLUMN: Record<Unit, string> = {
  EUR: 'value_eur',
  percent: 'weight_percent',
  units: 'units',
  count: 'value',
  multiple: 'value',
}

/** A series or figures as a table, for `data_table`. */
export function asTable(data: Dataset): Dataset {
  const cut = data.cut ? { cut: true } : {}
  if (data.kind === 'series') {
    return {
      kind: 'table',
      columns: ['label', VALUE_COLUMN[data.unit]],
      rows: data.items.map((i) => [i.label, i.value]),
      ...(additive(data.unit) ? { sum: [VALUE_COLUMN[data.unit]] } : {}),
      ...cut,
    }
  }
  if (data.kind === 'figures') {
    const units = new Set(data.items.map((i) => i.unit))
    const [unit] = units
    return {
      kind: 'table',
      columns: ['label', units.size === 1 && unit ? VALUE_COLUMN[unit] : 'value'],
      rows: data.items.map((i) => [i.label, i.value]),
      ...cut,
    }
  }
  return data
}
