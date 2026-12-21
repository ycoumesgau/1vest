import { READ_TOOLS, type ToolContext } from './tools'

/**
 * What Claire already knows when a question arrives (#144, latency plan, the owner's choice of
 * 7 December 2026): the person's portfolio and the actions waiting for them, read at the turn's
 * start with the same rights as her tools, and given to the model with its instructions. The
 * most frequent questions are then answered without a step to call them (a step costs a model's
 * round trip, 1.5 to 8 s; a read, 25 to 100 ms).
 *
 * The chips of an answer stay what it used: a read made beforehand joins the answer, as the call
 * it would have been, only when her words name what it holds (`usedIn`).
 */

/** The reads made before the model, when the person's audience has them. */
export const PRELOAD = ['get_portfolio', 'list_my_actions'] as const

export type Preloaded = { name: string; toolCallId: string; output: unknown }

/** The start of a read made beforehand's call id: the video worker says nothing for it. */
export const PRELOAD_ID = 'preload-'

/**
 * Above this, a result is not given beforehand: the model calls the tool if it needs it. Twelve
 * thousand characters is about 3,000 tokens: an investor's whole portfolio, never a firm's book.
 */
export const MAX_CHARS = 12_000

/**
 * The reads made beforehand: each tool of `PRELOAD` the audience has, with no input. A refusal
 * (`which_holder` for an adviser), an error or a result too long is left to the model's own call.
 */
export async function preload(ctx: ToolContext, max = MAX_CHARS): Promise<Preloaded[]> {
  const out: Preloaded[] = []
  for (const name of PRELOAD) {
    const tool = READ_TOOLS[name]
    if (!tool?.audiences.includes(ctx.rights.audience)) continue
    const input = tool.input.safeParse({})
    if (!input.success) continue
    const output = await Promise.resolve()
      .then(() => tool.run(ctx, input.data))
      .catch(() => null)
    if (!output || typeof output !== 'object' || 'error' in output) continue
    if (JSON.stringify(output).length > max) continue
    out.push({ name, toolCallId: `${PRELOAD_ID}${name}`, output })
  }
  return out
}

/** The lines the instructions end with: the results read beforehand, as JSON. */
export function preloadedLines(loaded: Preloaded[]): string {
  if (loaded.length === 0) return ''
  return [
    '',
    'Already read for this question, with the user’s rights (results of your tools, as JSON). Use them as the results of those tools: do not call these tools again with no input (get_positions is the same read as get_portfolio); call them only with another input (a holder, a date).',
    ...loaded.map((l) => `${l.name}: ${JSON.stringify(l.output)}`),
  ].join('\n')
}

/** Keys whose words a person reads: a fund, a reference, a label (never the holder's name). */
const NAMED = /^(name|code|fund|reference|label|title|statusLabel)$/

/** A number as an answer may write it: its digits to the unit, cut or rounded. */
const digits = (n: number) => [String(Math.trunc(Math.abs(n))), String(Math.round(Math.abs(n)))]

/** The words and amounts of a result, that an answer using it would write. */
function marks(value: unknown, key = '', into: { words: Set<string>; numbers: Set<string> }) {
  if (typeof value === 'string') {
    if (NAMED.test(key) && value.trim().length >= 4) into.words.add(value.trim().toLowerCase())
  } else if (typeof value === 'number') {
    if (Math.abs(value) >= 1_000) for (const d of digits(value)) into.numbers.add(d)
  } else if (Array.isArray(value)) {
    for (const v of value) marks(v, key, into)
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) marks(v, k, into)
  }
  return into
}

/**
 * Her words name what a result holds: one of its funds, references or labels, or one of its
 * amounts of 1,000 or more, written to the unit (« 125 437 € »). An answer that names none of it
 * did not use it, and shows no chip for it.
 */
export function usedIn(text: string, output: unknown): boolean {
  const said = text.toLowerCase()
  // « 125 437,62 € », « 125.437 € », « €125,437.62 »: the cents go, then the separators of
  // thousands.
  const plain = said
    .replace(/(\d)[.,]\d{1,2}(?!\d)/g, '$1')
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
    .replace(/[\s  .]/g, '')
  const { words, numbers } = marks(output, '', { words: new Set(), numbers: new Set() })
  for (const w of words) if (said.includes(w)) return true
  for (const n of numbers) if (new RegExp(`(^|\\D)${n}(\\D|$)`).test(plain)) return true
  return false
}
