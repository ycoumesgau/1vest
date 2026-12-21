import { z } from 'zod'

/**
 * The worker's settings, from its environment (LiveKit Cloud's agent secrets in production, the
 * cloud environment of the sessions in development). Secrets are read here and never logged:
 * `describe` gives what may be printed.
 */
/** An optional key: blank counts as unset, so a secret emptied to unset it keeps the gateway. */
const ownKey = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
)

const schema = z.object({
  /** Runway's character; the owner manages it in Runway's portal. */
  VIDEO_AVATAR_ID: z.string().uuid(),
  /**
   * The longest session, in seconds: five minutes at most (the owner, 1 December 2026, #374: a
   * demo session is a trial, not a conversation; INV-91 allowed ten). Shorter is allowed for tests,
   * down to 90 s: the warning (45 s before the end) must come after the greeting, which waits up
   * to 18 s for the avatar's video.
   */
  VIDEO_SESSION_SECONDS: z.coerce.number().int().min(90).max(300).default(300),
  /**
   * Speech to text: Deepgram Nova 3, hosted by LiveKit (LiveKit Inference, its gateway pinned in
   * `agent.ts`; EU only with the project's region restriction [V]), the
   * owner's choice of 2 December 2026 (#374) after comparing it live with Voxtral 3 in realtime,
   * which stays on the list (it was his choice of 1 December, outside Mistral's zero retention),
   * with the batch `voxtral-mini-2602` that zero retention covers.
   */
  VIDEO_STT_MODEL: z
    .enum(['deepgram/nova-3', 'voxtral-mini-transcribe-realtime-3', 'voxtral-mini-2602'])
    .default('deepgram/nova-3'),
  /**
   * Text to speech: Cartesia Sonic 3.6, hosted by LiveKit, voice « Solène », the owner's choice of
   * 2 December 2026 (#374) for its speed, after Voxtral TTS 3 « Marie » (still on the list). The
   * engine follows the model. Each list is closed, so that a setting cannot move the text to an
   * engine or a model nobody checked; another is a new provider, for the owner to approve.
   */
  VIDEO_TTS_MODEL: z
    .enum(['cartesia/sonic-3.6', 'voxtral-mini-tts-3'])
    .default('cartesia/sonic-3.6'),
  /** The voice; by default the owner's choice for the model (`DEFAULT_VOICE`). */
  VIDEO_TTS_VOICE: z.string().min(1).optional(),
  /** Voxtral 3's expressiveness, 1 (steady) to 5 (creative): the owner's 3.5 of 1 December 2026. */
  VIDEO_TTS_EXPRESSIVENESS: z.coerce.number().min(1).max(5).default(3.5),
  /** Mistral's EU host, the dictation's; a closed list, so a setting cannot move the audio. */
  MISTRAL_SERVER_URL: z.enum(['https://api.eu.mistral.ai']).default('https://api.eu.mistral.ai'),
  MISTRAL_API_KEY: z.string().min(1),
  RUNWAYML_API_SECRET: z.string().min(1),
  /**
   * The owner's own keys at Deepgram and Cartesia (19 December 2026): with one set, its engine is
   * called directly, off LiveKit Inference, whose free plan holds 2.50 USD of speech a month and
   * answered 429 once it was spent. Without it, the engine stays on LiveKit's gateway.
   */
  DEEPGRAM_API_KEY: ownKey,
  CARTESIA_API_KEY: ownKey,
  /**
   * Debugging: `traces` keeps traces and logs at LiveKit, redacted (no words) and never audio, and
   * only in a test room (`video-test-…`); a room `core` opened keeps nothing whatever this says.
   */
  VIDEO_DEBUG_RECORD: z.enum(['off', 'traces']).default('off'),
  /**
   * Who answers in a room `core` opened: `core`'s assistant (the owner's choice of 1 December 2026
   * on #374). `stub` refuses those rooms; a test room (`video-test-…`) always gets the stub.
   */
  VIDEO_BRAIN: z.enum(['stub', 'core']),
  /** `core`'s base URL, for the `core` brain: `https://`, its production address. */
  CORE_URL: z.string().url().startsWith('https://').optional(),
  /**
   * The worker's own secret, sent beside each turn token (`x-video-worker-secret`); the same
   * value as `core`'s `VIDEO_WORKER_SECRET`, 32 characters at least.
   */
  VIDEO_WORKER_SECRET: z.string().min(32).optional(),
})

/** Runway's API host, pinned, so that `RUNWAYML_BASE_URL` in the environment cannot move it. */
export const RUNWAY_API_URL = 'https://api.dev.runwayml.com'

/** The owner's voices: Cartesia's « Solène » (2 December 2026), Voxtral 3's « Marie » (1 December). */
export const DEFAULT_VOICE = {
  'cartesia/sonic-3.6': 'c9f95851-235c-458c-acfb-67cdb2558538',
  'voxtral-mini-tts-3': 'voice_592',
} as const

export type Config = Omit<z.infer<typeof schema>, 'VIDEO_TTS_VOICE'> & { VIDEO_TTS_VOICE: string }

/** Whether an engine is one LiveKit hosts (LiveKit Inference), rather than Mistral's. */
export const isHosted = (model: string) => model.includes('/')

/** The owner's own key for a hosted engine's provider, when set: that engine is then called directly. */
export function directKey(config: Config, model: string): string | undefined {
  if (model.startsWith('deepgram/')) return config.DEEPGRAM_API_KEY
  if (model.startsWith('cartesia/')) return config.CARTESIA_API_KEY
  return undefined
}

export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    // Names only: a value, secret or not, is never printed.
    const names = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))]
    throw new Error(`Invalid or missing settings: ${names.join(', ')}`)
  }
  if (parsed.data.VIDEO_BRAIN === 'core') {
    const missing = (['CORE_URL', 'VIDEO_WORKER_SECRET'] as const).filter((n) => !parsed.data[n])
    if (missing.length > 0) throw new Error(`Invalid or missing settings: ${missing.join(', ')}`)
  }
  const data = parsed.data
  // A voice of the other engine would leave every session silent: Cartesia's are UUIDs, Mistral's not.
  const uuid = z.string().uuid().safeParse(data.VIDEO_TTS_VOICE).success
  if (data.VIDEO_TTS_VOICE && uuid !== isHosted(data.VIDEO_TTS_MODEL)) {
    throw new Error('Invalid or missing settings: VIDEO_TTS_VOICE')
  }
  return { ...data, VIDEO_TTS_VOICE: data.VIDEO_TTS_VOICE ?? DEFAULT_VOICE[data.VIDEO_TTS_MODEL] }
}

/** What may be logged about the settings: no secret. */
export function describe(config: Config): Record<string, string | number> {
  return {
    avatar: config.VIDEO_AVATAR_ID,
    sessionSeconds: config.VIDEO_SESSION_SECONDS,
    stt: config.VIDEO_STT_MODEL,
    tts: `${config.VIDEO_TTS_MODEL}/${config.VIDEO_TTS_VOICE}/${config.VIDEO_TTS_EXPRESSIVENESS}`,
    // Whether each key is set, never the key.
    direct:
      [config.DEEPGRAM_API_KEY && 'deepgram', config.CARTESIA_API_KEY && 'cartesia']
        .filter(Boolean)
        .join(',') || 'none',
    brain: config.VIDEO_BRAIN,
    debugRecord: config.VIDEO_DEBUG_RECORD,
  }
}
