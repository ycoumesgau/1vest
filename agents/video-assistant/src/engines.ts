import { TEST_ROOM_PREFIX } from './brain/choose.js'

/**
 * The speech engines a test room may ask for instead of the settings', for the owner's comparison
 * of 1 December 2026 (#374: « Oui, en salle de test seulement »): models LiveKit hosts and bills
 * (LiveKit Inference), French-capable; EU only with the project's region restriction [V]. A room
 * `core` opens always gets the settings' engines. The owner proposed Deepgram and AssemblyAI
 * himself (« on peut tester les deux »).
 * ElevenLabs is not here: LiveKit Inference retired it on 31 August 2026, and its own plugin
 * needs the owner's key.
 */
export const HOSTED_STT = [
  'deepgram/nova-3',
  'assemblyai/assemblyai-stt-3-7-realtime-agent',
  // Mistral's, to compare again with the default engines.
  'voxtral-mini-transcribe-realtime-3',
] as const

/** Model and voice, as LiveKit writes them (`model:voice`); all are French women's voices. */
export const HOSTED_TTS = {
  // Cartesia's « French Conversational Lady ».
  cartesia: { model: 'cartesia/sonic-3.6', voice: 'a249eaff-1e96-4d2c-b23b-12efa4f66f41' },
  // Two more mature Cartesia voices, after the owner found the first one too young (2 December):
  // « Calm French Woman » and « French Narrator Lady » (ids as SignalWire lists them).
  'cartesia-calm': { model: 'cartesia/sonic-3.6', voice: 'a8a1eb38-5f15-4c1d-8722-7ac0f329727d' },
  'cartesia-narrator': {
    model: 'cartesia/sonic-3.6',
    voice: '8832a0b5-47b2-4751-bb22-6a8e2149303d',
  },
  // Voxtral TTS 3 « Marie », the first choice, to compare again.
  'mistral-marie': { model: 'voxtral-mini-tts-3', voice: 'voice_592' },
  // Gradium's own « Solène » (fr-FR), from LiveKit's suggested voices: not Cartesia's « Solène »,
  // the default voice (`DEFAULT_VOICE`, trial G of 2 December).
  gradium: { model: 'gradium/default', voice: 'YhIHaAfQ0cQPDV9R' },
} as const

export type Engines = {
  stt?: (typeof HOSTED_STT)[number]
  tts?: { model: string; voice: string }
}

/** Any voice of Cartesia's library by its id (`cartesia:<uuid>`), for the owner to try his picks. */
const CARTESIA_VOICE = /^cartesia:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/

/**
 * The engines a room's user asks for in their attributes (`stt`, `tts`), kept only in a test room
 * and only from the lists above or a Cartesia voice id; anything else falls back to the settings.
 */
export function enginesFor(room: string, attributes: Record<string, string>): Engines {
  if (!room.startsWith(TEST_ROOM_PREFIX)) return {}
  const stt = HOSTED_STT.find((model) => model === attributes.stt)
  const asked = attributes.tts ?? ''
  const picked = CARTESIA_VOICE.exec(asked)?.[1]
  const tts = Object.hasOwn(HOSTED_TTS, asked)
    ? HOSTED_TTS[asked as keyof typeof HOSTED_TTS]
    : picked
      ? { model: HOSTED_TTS.cartesia.model, voice: picked }
      : undefined
  return { ...(stt && { stt }), ...(tts && { tts }) }
}
