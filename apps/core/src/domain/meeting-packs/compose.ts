import { generateText, type LanguageModel, Output } from 'ai'
import { z } from 'zod'
import type { PackSectionKind } from '../db/schema'
import type { Facts } from './facts'

/**
 * The model's part of a meeting pack (PAR-71, rules 1 and 2): the short commentary of each
 * section it is asked for, and a draft of « Mot du conseiller », from the figures the tools read.
 * It writes no figure of its own, no projection of performance, no recommendation. A text the
 * adviser wrote is not asked again (D2 v163 `PAR-71-regenerer`).
 */

export const TEXT_MAX = 600
export const NOTE_MAX = 800
const TIMEOUT_MS = 60_000

export type Ask = {
  locale: 'fr' | 'en'
  today: string
  purpose: string
  purposeText: string | null
  /** Who the meeting is for, as the pack names them. */
  forName: string
  adviser: string
  /** The sections whose text is asked, with their figures. */
  sections: { key: string; kind: PackSectionKind; facts: Facts | null }[]
  /** Whether a draft of the note is asked (the adviser has not written one). */
  note: boolean
}

export type Composed = { texts: Map<string, string>; note: string | null }

const PURPOSES: Record<string, string> = {
  annual_review: 'the yearly review of the client’s holdings',
  fund_presentation: 'the presentation of a fund',
  file_update: 'the update of the client’s file',
  other: 'another purpose, in the adviser’s words',
}

const KINDS: Record<PackSectionKind, string> = {
  portfolio:
    'Your portfolio: value and positions; the operations since the last meeting when a last meeting is given (none given: say nothing of changes)',
  look_through: 'What you hold through your funds: an estimate by company and sector',
  fund_life:
    'Life of your funds: latest values, reports, the distributions of the last twelve months',
  fund_presented: 'Fund presented',
  file: 'Your file: what is up to date, what is due, what to bring',
  next_steps: 'Next steps: open subscriptions and what is expected from the client',
}

const OUTPUT = z.object({
  sections: z.array(z.object({ key: z.string(), text: z.string() })),
  note: z.string().nullable(),
})

export function prompt(ask: Ask): string {
  const lang =
    ask.locale === 'fr' ? 'French, with « vous », to the client' : 'English, to the client'
  return [
    'You write the short commentaries of a meeting pack a wealth adviser prepares for a client, in a demonstration platform where the management company, its funds and its clients are all fictitious.',
    `The meeting: ${PURPOSES[ask.purpose] ?? ask.purpose}${ask.purposeText ? ` (« ${ask.purposeText} »)` : ''}. For: ${ask.forName}. Adviser: ${ask.adviser}. Today is ${ask.today}.`,
    `Write in ${lang}.`,
    '',
    'Rules:',
    '1. Write two or three short sentences per section, from its figures only. Never invent a figure, a date or a name: every number you write is one of the figures given, with its date. The page prints the figures above your text, as key figures, tables and bars: comment on them, do not list them again.',
    '2. No projection of performance, no recommendation, no advice, no opinion on whether a fund suits the client, no tax advice, no comparison with another product.',
    '3. An exposure through the funds is an estimate: say so.',
    '4. A section without figures gets a sentence saying there is nothing to show for it, nothing else.',
    ask.note
      ? '5. Also write « note »: three sentences at most from the adviser to the client, saying what the meeting will go through, in the order of the sections; no figure.'
      : '5. Set « note » to null.',
    '6. Answer in JSON: { "sections": [{ "key": the section’s key, "text": its commentary }], "note": … }, one entry per section given, in their order.',
    '',
    'Sections:',
    ...ask.sections.map(
      (s) => `- key ${s.key}, ${KINDS[s.kind]}: ${JSON.stringify(s.facts ?? {}).slice(0, 6000)}`,
    ),
  ].join('\n')
}

/** One call of the model: the texts by section key, and the note when it was asked. */
export async function compose(model: LanguageModel, ask: Ask): Promise<Composed> {
  if (ask.sections.length === 0 && !ask.note) return { texts: new Map(), note: null }
  const result = await generateText({
    model,
    output: Output.object({ schema: OUTPUT }),
    prompt: prompt(ask),
    temperature: 0.2,
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    telemetry: { isEnabled: false, recordInputs: false, recordOutputs: false },
  })
  const out = result.output as z.infer<typeof OUTPUT>
  const asked = new Set(ask.sections.map((s) => s.key))
  const texts = new Map<string, string>()
  for (const s of out.sections ?? []) {
    const text = s.text.trim().slice(0, TEXT_MAX)
    if (asked.has(s.key) && text) texts.set(s.key, text)
  }
  const note = ask.note ? (out.note?.trim().slice(0, NOTE_MAX) ?? null) || null : null
  return { texts, note }
}
