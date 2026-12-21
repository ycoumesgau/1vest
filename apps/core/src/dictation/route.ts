import { json } from '../api/handler'
import type { DictationSettings } from '../domain/dictation/settings'
import { readCapped } from './body'
import { transcribePhrase } from './voxtral'
import { checkWav, MAX_BYTES } from './wav'

const AUDIO_TYPES = ['audio/wav', 'audio/x-wav', 'audio/wave']
const invalid = (reason: string) => json(400, { error: 'invalid', fields: { audio: reason } })

/**
 * What `core` writes of a dictation: sizes, durations and outcomes, never the audio, the words or
 * who spoke (investor PRD 9.6).
 */
function note(fields: Record<string, number | string | null>) {
  console.info(JSON.stringify({ event: 'dictation.phrase', ...fields }))
}

/**
 * The transcription of one phrase, for a session already checked: refused when the dictation is
 * not offered (503), when the body is not a WAV the route takes (400); the provider's failure
 * answers 502. The audio lives in this function's memory only, and the words in its answer.
 */
export async function transcribeDictation(
  request: Request,
  settings: DictationSettings,
  env: Record<string, string | undefined> = process.env,
  transport?: typeof fetch,
  timeoutMs?: number,
): Promise<Response> {
  const apiKey = env.MISTRAL_API_KEY?.trim()
  if (!settings.offered || !apiKey) return json(503, { error: 'dictation_unavailable' })
  const type = (request.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase()
  if (!type || !AUDIO_TYPES.includes(type)) return invalid('wav')
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (declared > MAX_BYTES) return invalid('too_long')
  // Read up to the bound only: a body sent without its length is not held whole.
  const bytes = await readCapped(request, MAX_BYTES)
  if (!bytes) return invalid('too_long')
  const wav = checkWav(bytes)
  if (!wav.ok) {
    note({ bytes: bytes.byteLength, outcome: wav.reason })
    return invalid(wav.reason)
  }
  const started = Date.now()
  const result = await transcribePhrase(bytes, { apiKey, fetch: transport, timeoutMs })
  const ms = Date.now() - started
  if (!result.ok) {
    note({
      bytes: bytes.byteLength,
      seconds: wav.seconds,
      ms,
      outcome: 'failed',
      status: result.status,
    })
    return json(502, { error: 'transcription_failed' })
  }
  note({ bytes: bytes.byteLength, seconds: wav.seconds, ms, outcome: 'ok' })
  return json(200, { text: result.text })
}
