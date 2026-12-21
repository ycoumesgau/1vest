import { createMistral } from '@ai-sdk/mistral'
import { transcribe } from 'ai'

/**
 * The transcription of a dictation (dictation ADR): Voxtral, by Mistral, the product owner's
 * choice of 29 November 2026, called through the AI SDK from `core` only (inference ADR).
 *
 * - The EU endpoint: Mistral offers one, so the dictation uses it (investor PRD 9.6).
 * - A model zero data retention covers: Mistral's retention page excludes the models in Labs
 *   and Public Preview. Voxtral Mini Transcribe 3 is in Public Preview (read on 29 November
 *   2026), so the dictation pins Voxtral Mini Transcribe 2, generally released, retired by
 *   Mistral on 30 April 2027. A change of model is a reviewed change of this line.
 * - No telemetry: the AI SDK records nothing of the audio or the words.
 */
export const TRANSCRIPTION_BASE_URL = 'https://api.eu.mistral.ai/v1'
export const TRANSCRIPTION_MODEL = 'voxtral-mini-2602'
/** How long the provider has to answer one phrase. */
export const TRANSCRIPTION_TIMEOUT_MS = 20_000

export type Transcribed = { ok: true; text: string } | { ok: false; status: number | null }

/**
 * Transcribes one phrase. The words are returned, never logged; a failure gives the provider's
 * status (or none, for a timeout or a network error), never its message, which may quote input.
 */
export async function transcribePhrase(
  audio: Uint8Array,
  options: { apiKey: string; fetch?: typeof fetch; timeoutMs?: number },
): Promise<Transcribed> {
  const mistral = createMistral({
    apiKey: options.apiKey,
    baseURL: TRANSCRIPTION_BASE_URL,
    fetch: options.fetch,
  })
  try {
    const result = await transcribe({
      model: mistral.transcription(TRANSCRIPTION_MODEL),
      audio,
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(options.timeoutMs ?? TRANSCRIPTION_TIMEOUT_MS),
      telemetry: { isEnabled: false, recordInputs: false, recordOutputs: false },
    })
    return { ok: true, text: result.text.trim() }
  } catch (error) {
    const status = error as { statusCode?: unknown; lastError?: { statusCode?: unknown } }
    const code = status.statusCode ?? status.lastError?.statusCode
    return { ok: false, status: typeof code === 'number' ? code : null }
  }
}
