import { createMistral } from '@ai-sdk/mistral'
import { generateText } from 'ai'
import type { Translator } from '../domain/holdings/translation'
import { READING_BASE_URL, READING_MODEL } from './mistral'

/**
 * BO-63's machine translation of a holding's activity, French to English (D3 v145 « IA ·
 * Traduction automatique du français », v151 state 5; #437 step 2c, #489): the reading's engine,
 * host and model (`mistral.ts`), no telemetry, nothing of the provider's message on a failure.
 */
export const TRANSLATION_TIMEOUT_MS = 20_000
/**
 * The English a person writes is at most 200 characters (`holdings.ts`); a published French may
 * be longer (a report's, up to 500), and its English may then be up to twice its length.
 */
const EN_MAX = 200
export const englishMax = (french: string) => Math.max(EN_MAX, 2 * french.length)

const ASK =
  'Translate into English the few words below, which describe the activity of a company held ' +
  'by an investment fund. Keep every name, figure and acronym as written; add nothing. Answer ' +
  'with the translation alone, on one line.'

export class TranslationUnavailable extends Error {
  constructor() {
    super('the machine translation is not available')
  }
}

export function mistralTranslator(options: {
  apiKey: string
  fetch?: typeof fetch
  timeoutMs?: number
}): Translator {
  const mistral = createMistral({
    apiKey: options.apiKey,
    baseURL: READING_BASE_URL,
    fetch: options.fetch,
  })
  return {
    async translate(french: string): Promise<string> {
      let text: string
      try {
        const result = await generateText({
          model: mistral(READING_MODEL),
          system: ASK,
          prompt: french,
          temperature: 0,
          maxRetries: 1,
          abortSignal: AbortSignal.timeout(options.timeoutMs ?? TRANSLATION_TIMEOUT_MS),
          telemetry: { isEnabled: false, recordInputs: false, recordOutputs: false },
        })
        text = result.text
      } catch {
        throw new TranslationUnavailable()
      }
      const english = text
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^["«“]\s*|\s*["»”]$/g, '')
      if (!english || english.length > englishMax(french)) throw new TranslationUnavailable()
      return english
    },
  }
}
