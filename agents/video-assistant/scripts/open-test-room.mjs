// Writes to `--out` a link to LiveKit Meet's custom connection that opens a test room
// (`video-test-…`, the only kind the stub brain answers in) as a tester, with a token valid for
// 15 minutes and for this room only. Nothing runs before the link is opened: the room and the
// agent's dispatch are in the token, so LiveKit creates both when the tester joins, and the room
// ends 30 s after they leave (the owner, 2 December 2026: idle rooms used the plan's minutes).
// The link holds that token: it is written to a file, never printed, and opened in a browser
// by the person testing (#374: « Try it with LiveKit's hosted agents playground or a script »).
import { chmodSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { AccessToken, RoomAgentDispatch, RoomConfiguration } from 'livekit-server-sdk'

/**
 * The tester's token: this one room only, no other grant (LiveKit creates the room from the
 * token's configuration on join, without `roomCreate`, seen 2 December 2026), 15 minutes, and the
 * agent's dispatch in the room's configuration.
 */
export function testRoomToken({ key, secret, room, locale, stt, tts }) {
  const token = new AccessToken(key, secret, {
    identity: 'tester',
    ttl: '15m',
    attributes: { locale, ...(stt && { stt }), ...(tts && { tts }) },
  })
  token.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true })
  token.roomConfig = new RoomConfiguration({
    emptyTimeout: 30,
    departureTimeout: 30,
    maxParticipants: 4,
    agents: [new RoomAgentDispatch({ agentName: 'video-assistant' })],
  })
  return token
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`)
    return at > 0 ? process.argv[at + 1] : fallback
  }
  const out = arg('out')
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env
  if (!out || !url || !key || !secret) {
    throw new Error(
      'Usage: --out <file>, with LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET set',
    )
  }
  const room = `video-test-${Date.now()}`
  const token = testRoomToken({
    key,
    secret,
    room,
    locale: arg('locale', 'fr'),
    stt: arg('stt'),
    tts: arg('tts'),
  })
  const link = new URL('https://meet.livekit.io/custom')
  link.searchParams.set('liveKitUrl', url)
  link.searchParams.set('token', await token.toJwt())
  writeFileSync(out, `${link}\n`, { mode: 0o600 })
  chmodSync(out, 0o600) // an existing file keeps its mode on write
  console.log(`link to ${room} written to ${out}; nothing runs until it is opened`)
}
