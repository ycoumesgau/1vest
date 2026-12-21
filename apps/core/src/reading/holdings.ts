import { createMistral } from '@ai-sdk/mistral'
import { generateText, Output } from 'ai'
import { z } from 'zod'
import type { Basis } from '../domain/holdings/holdings'
import type { HoldingsEngine, ReadHolding, ReportRead } from '../domain/holdings/import'
import { ReadingUnavailable, type Scan } from '../domain/subscriptions/paper-reading'
import { READING_BASE_URL, READING_MODEL } from './mistral'

/**
 * BO-63's import (D3 v151, #437 step 2c): the automatic reading of a fund's published report
 * into the lines of its portfolio table. The engine, host and model of every other reading
 * (`mistral.ts`): Mistral Small 4 on the EU endpoint, zero data retention, the report inline,
 * no telemetry. A failure gives nothing of the provider's message.
 *
 * A report is longer than a form: its table may be far in (VCE 3, page 11 of 31), so more
 * pages are read and the provider has longer. What the report does not print stays null: the
 * reading never completes a value (rule 9).
 */
export const HOLDINGS_PAGE_LIMIT = 80
export const HOLDINGS_TIMEOUT_MS = 150_000
/** A report's table has 8 to 30 lines; past this many, the rest is not read. */
export const HOLDINGS_MAX_LINES = 60

const loose = z.string().nullish().catch(null)
const whole = z.union([z.number(), z.string()]).nullish().catch(null)

const REPORT = z.object({
  asOf: loose.describe('The date the portfolio table is at, as YYYY-MM-DD; null if none.'),
  basis: loose.describe(
    'What the weights are a share of: nav (the fund’s net assets), portfolio_value (the ' +
      'portfolio’s value), portfolio_cost (the portfolio’s cost); null when the report does ' +
      'not say or prints no weight.',
  ),
  basisPage: whole.describe('The page, from 1, that says what the weights are a share of.'),
  basisText: loose.describe(
    'The few words that say it, as printed (« en % de l’actif net »); null if none.',
  ),
  lines: z
    .array(
      z.object({
        name: z.string().describe('The company or transaction, as printed.'),
        sector: loose.describe('Its sector, as printed; null if none.'),
        country: loose.describe('Its country, in French, as printed; null if none.'),
        weightPercent: whole.describe(
          'Its weight, in percent, as printed (18.5 for 18,5 %); null if none.',
        ),
        activity: loose.describe(
          'The few words on its activity, in French, as printed; null if none.',
        ),
        page: whole.describe('The page, from 1, where the line is printed.'),
        pageLast: whole.describe('The last page, when the line reads across several; else null.'),
        doubt: loose.describe(
          'When a value is not read with certainty: weight_chart (a weight read from a chart), ' +
            'name, weight, sector, country or activity (that value is hard to read); else null.',
        ),
      }),
    )
    .describe('The lines of the portfolio table, in its order.'),
})

const ASK =
  'Voici le rapport publié d’un fonds de capital-investissement. Trouvez le tableau de son ' +
  'portefeuille (les sociétés ou les transactions détenues) et relevez-en chaque ligne, dans ' +
  'l’ordre du document : le nom, le secteur, le pays, le poids, les quelques mots sur ' +
  'l’activité, la page où la ligne est imprimée. Relevez aussi la date du tableau et ce dont ' +
  'les poids sont une part, avec la page et les mots qui le disent. Recopiez ce qui est imprimé, en français, sans rien traduire ni ' +
  'compléter : une valeur que le document ne publie pas vaut null. Signalez une valeur lue sans ' +
  'certitude. S’il n’y a pas de tableau du portefeuille, rendez une liste vide.'

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const BASES = ['nav', 'portfolio_value', 'portfolio_cost'] as const
const DOUBTS = ['weight_chart', 'name', 'weight', 'sector', 'country', 'activity'] as const

const int = (v: number | string | null | undefined): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}
/** A page from 1, as a line's. */
const pageOf = (v: number | string | null | undefined) => {
  const n = int(v)
  return n !== null && Number.isInteger(n) && n >= 1 && n <= 2000 ? n : null
}
/**
 * A printed text as printed, never cut (rule 9): past a ceiling far above any published one, the
 * value is not kept and the line says to check it.
 */
export const PRINTED_MAX = 500
const words = (v: string | null | undefined) => {
  const s = v?.replace(/\s+/g, ' ').trim()
  return s ? s : null
}
const kept = (s: string | null) => (s !== null && s.length <= PRINTED_MAX ? s : null)
const tooLong = (s: string | null) => s !== null && s.length > PRINTED_MAX
/** A day the calendar has: « 2026-02-30 » is not one. */
const realDay = (d: string) => {
  const at = Date.parse(`${d}T00:00:00Z`)
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === d
}

/** What the provider answered, held to the shapes and bounds the table keeps. */
export function boundedReport(r: z.infer<typeof REPORT>): ReportRead {
  const lines: ReadHolding[] = []
  for (const l of r.lines.slice(0, HOLDINGS_MAX_LINES)) {
    const name = words(l.name)
    if (!name || tooLong(name)) continue
    const percent = int(l.weightPercent)
    const weightBp =
      percent !== null && percent >= 0 && percent <= 100 ? Math.round(percent * 100) : null
    const first = pageOf(l.page)
    const last = int(l.pageLast)
    const pageLast =
      first !== null && last !== null && Number.isInteger(last) && last > first && last <= 2000
        ? last
        : null
    const sector = words(l.sector)
    const country = words(l.country)
    const activity = words(l.activity)
    // A value too long to be the report's is dropped, and the line said to check.
    const dropped = tooLong(activity)
      ? 'activity'
      : tooLong(sector)
        ? 'sector'
        : tooLong(country)
          ? 'country'
          : null
    const doubt =
      dropped ??
      ((DOUBTS as readonly string[]).includes(l.doubt ?? '')
        ? (l.doubt as ReadHolding['doubt'])
        : null)
    lines.push({
      name,
      sector: kept(sector),
      country: kept(country),
      weightBp,
      activity: kept(activity),
      page: first,
      pageLast,
      doubt,
    })
  }
  // A basis is kept with where it is read, as BO-63 shows it to the person checking it (D3 v158,
  // « Lu page 3 du document : « en % de l'actif net » »): without its page and its words, the
  // person chooses it as when none is read.
  const basisPage = pageOf(r.basisPage)
  const basisText = kept(words(r.basisText))
  const basis =
    (BASES as readonly string[]).includes(r.basis ?? '') && basisPage !== null && basisText
      ? (r.basis as Basis)
      : null
  return {
    asOf: r.asOf && ISO_DAY.test(r.asOf) && realDay(r.asOf) ? r.asOf : null,
    basis,
    basisPage: basis ? basisPage : null,
    basisText: basis ? basisText : null,
    lines,
  }
}

export function mistralHoldingsEngine(options: {
  apiKey: string
  fetch?: typeof fetch
  timeoutMs?: number
}): HoldingsEngine {
  const mistral = createMistral({
    apiKey: options.apiKey,
    baseURL: READING_BASE_URL,
    fetch: options.fetch,
  })
  return {
    async report(scan: Scan): Promise<ReportRead> {
      try {
        const result = await generateText({
          model: mistral(READING_MODEL),
          output: Output.object({ schema: REPORT }),
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: ASK },
                { type: 'file', data: new Uint8Array(scan.bytes), mediaType: scan.mimeType },
              ],
            },
          ],
          temperature: 0,
          maxRetries: 1,
          abortSignal: AbortSignal.timeout(options.timeoutMs ?? HOLDINGS_TIMEOUT_MS),
          providerOptions: { mistral: { documentPageLimit: HOLDINGS_PAGE_LIMIT } },
          telemetry: { isEnabled: false, recordInputs: false, recordOutputs: false },
        })
        return boundedReport(result.output as z.infer<typeof REPORT>)
      } catch {
        throw new ReadingUnavailable()
      }
    },
  }
}
