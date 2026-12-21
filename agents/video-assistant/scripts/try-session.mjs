// Tries one video session against LIVEKIT_URL, with the worker running (`pnpm dev`): opens a test
// room (`video-test-…`, the only kind the stub brain answers in), dispatches the agent, joins as a
// tester, waits for the opening line, says one question synthesized by Mistral, and reports what
// came back: who joined, Runway's video frames, the audio heard, the captions. No new screen
// (#374: « Try it with LiveKit's hosted agents playground or a script »). It costs Runway credits
// (about 0.20 USD a minute): `--seconds` bounds it (default 60). Nothing is saved.
//   node scripts/try-session.mjs [--seconds 60] [--locale fr] [--question "…"]
import { setTimeout as sleep } from 'node:timers/promises'
import {
  AudioFrame,
  AudioSource,
  AudioStream,
  LocalAudioTrack,
  Room,
  RoomEvent,
  TrackKind,
  TrackPublishOptions,
  TrackSource,
  VideoStream,
} from '@livekit/rtc-node'
import { Mistral } from '@mistralai/mistralai'
import { audioBytes } from '@mistralai/mistralai/extra/realtime'
import { AccessToken, AgentDispatchClient, RoomServiceClient } from 'livekit-server-sdk'

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`)
  return at > 0 ? process.argv[at + 1] : fallback
}
const seconds = Number(arg('seconds', '60'))
const locale = arg('locale', 'fr')
const question = arg(
  'question',
  locale === 'en' ? 'What is in my portfolio?' : 'Que contient mon portefeuille ?',
)
const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env
if (!url || !key || !secret)
  throw new Error('Missing settings: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET')
const http = url.replace(/^wss:/, 'https:')
const RATE = 24_000

/** The question as 24 kHz mono 16-bit samples, from Mistral's speech (EU host). */
async function speak(text) {
  const client = new Mistral({
    apiKey: process.env.MISTRAL_API_KEY,
    serverURL: 'https://api.eu.mistral.ai',
  })
  const stream = await client.audio.speech.complete({
    model: process.env.VIDEO_TTS_MODEL ?? 'voxtral-mini-tts-3',
    input: text,
    voiceId: locale === 'en' ? 'en_paul_neutral' : 'fr_marie_neutral',
    responseFormat: 'pcm',
    stream: true,
  })
  const parts = []
  for await (const { data } of stream)
    if (data.type === 'speech.audio.delta') parts.push(audioBytes(data))
  const bytes = Buffer.concat(parts)
  const floats = new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4))
  return Int16Array.from(floats, (s) => Math.max(-32768, Math.min(32767, Math.round(s * 32767))))
}

const t0 = Date.now()
const at = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`
const report = {
  room: `video-test-${Date.now()}`,
  joined: [],
  video: {},
  audio: {},
  captions: [],
  errors: [],
}

// Synthesized before the room opens: a Mistral failure leaves no room and no waiting agent.
const samples = await speak(question)
const rooms = new RoomServiceClient(http, key, secret)
await rooms.createRoom({ name: report.room, emptyTimeout: 30, maxParticipants: 4 })
await new AgentDispatchClient(http, key, secret).createDispatch(report.room, 'video-assistant')
const token = new AccessToken(key, secret, {
  identity: 'tester',
  ttl: '10m',
  attributes: { locale },
})
token.addGrant({ roomJoin: true, room: report.room, canPublish: true, canSubscribe: true })

const room = new Room()
let greeted
const greeting = new Promise((resolve) => {
  greeted = resolve
})
room.on(RoomEvent.ParticipantConnected, (p) =>
  report.joined.push({ identity: p.identity, kind: p.kind, at: at() }),
)
room.on(RoomEvent.TrackSubscribed, async (track, _pub, p) => {
  const kind = track.kind === TrackKind.KIND_VIDEO ? 'video' : 'audio'
  const entry = { first: at(), frames: 0 }
  report[kind][p.identity] = entry
  const stream = kind === 'video' ? new VideoStream(track) : new AudioStream(track)
  for await (const event of stream) {
    entry.frames++
    if (kind === 'video' && !entry.size) entry.size = `${event.frame.width}x${event.frame.height}`
  }
})
room.registerTextStreamHandler('lk.transcription', async (reader, info) => {
  const text = await reader.readAll()
  report.captions.push({ from: info.identity, at: at(), text })
  if (info.identity !== 'tester' && report.captions.filter((c) => c.from !== 'tester').length === 1)
    greeted()
})
await room.connect(url, await token.toJwt(), { autoSubscribe: true, dynacast: false })
report.joined.push(
  ...[...room.remoteParticipants.values()].map((p) => ({
    identity: p.identity,
    kind: p.kind,
    at: at(),
  })),
)

const source = new AudioSource(RATE, 1)
const track = LocalAudioTrack.createAudioTrack('microphone', source)
const options = new TrackPublishOptions()
options.source = TrackSource.SOURCE_MICROPHONE
await room.localParticipant.publishTrack(track, options)

const silence = async (ms) => {
  for (let i = 0; i < ms / 10; i++)
    await source.captureFrame(new AudioFrame(new Int16Array(240), RATE, 1, 240))
}
const deadline = t0 + seconds * 1000
try {
  await Promise.race([greeting, sleep(45_000)])
  await silence(1500)
  report.asked = { at: at(), text: question }
  for (let i = 0; i + 240 <= samples.length; i += 240) {
    await source.captureFrame(new AudioFrame(samples.slice(i, i + 240), RATE, 1, 240))
  }
  while (Date.now() < deadline) await silence(500)
} catch (error) {
  report.errors.push(String(error))
} finally {
  await room.disconnect()
  await rooms.deleteRoom(report.room).catch(() => {})
  console.log(JSON.stringify(report, null, 2))
  process.exit(0)
}
