import { TokenVerifier } from 'livekit-server-sdk'
import { describe, expect, it } from 'vitest'
import { apiUrl, liveKitRooms, videoRoomsFrom } from './livekit'

/** #395: the room LiveKit is asked for, and the visitor's token: this room only, the microphone only. */
const config = { url: 'wss://demo.livekit.example', key: 'APItestkey0001', secret: 'x'.repeat(40) }

function fakeService() {
  const created: Record<string, unknown>[] = []
  const deleted: string[] = []
  return {
    created,
    deleted,
    service: {
      createRoom: async (options: Record<string, unknown>) => {
        created.push(options)
        return {} as never
      },
      deleteRoom: async (room: string) => {
        deleted.push(room)
      },
    },
  }
}

describe('LiveKit for the video session', () => {
  it('creates the room with the worker dispatched, and a token for that room only', async () => {
    const fake = fakeService()
    const rooms = liveKitRooms(config, fake.service as never)
    const { token } = await rooms.open({
      room: 'video-abc',
      identity: 'visitor-0123456789abcdef',
      locale: 'en',
      metadata: '{"conversationId":"c"}',
      joinSeconds: 900,
    })
    const [room] = fake.created as {
      name: string
      emptyTimeout: number
      departureTimeout: number
      maxParticipants: number
      agents: { agentName: string; metadata: string }[]
    }[]
    expect([room?.name, room?.emptyTimeout, room?.departureTimeout, room?.maxParticipants]).toEqual(
      ['video-abc', 60, 20, 3],
    )
    expect(room?.agents.map((a) => [a.agentName, a.metadata])).toEqual([
      ['video-assistant', '{"conversationId":"c"}'],
    ])
    const claims = await new TokenVerifier(config.key, config.secret).verify(token)
    expect(claims.sub).toBe('visitor-0123456789abcdef')
    expect(claims.attributes).toEqual({ locale: 'en' })
    expect((claims.exp ?? 0) - (claims.nbf ?? 0)).toBe(900)
    expect(claims.video).toEqual({
      room: 'video-abc',
      roomJoin: true,
      canPublish: true,
      canPublishSources: ['microphone'],
      canSubscribe: true,
      canPublishData: false,
      canUpdateOwnMetadata: false,
    })
    // The metadata, which holds the turn token, is not in the visitor's token.
    expect(token.includes('conversationId')).toBe(false)
    expect(JSON.stringify(claims).includes('conversationId')).toBe(false)
    await rooms.close('video-abc')
    expect(fake.deleted).toEqual(['video-abc'])
  })

  it('is configured from the environment, or not at all', () => {
    expect(apiUrl('wss://demo.livekit.example')).toBe('https://demo.livekit.example')
    expect(apiUrl('ws://localhost:7880')).toBe('http://localhost:7880')
    const env = {
      LIVEKIT_URL: config.url,
      LIVEKIT_API_KEY: config.key,
      LIVEKIT_API_SECRET: config.secret,
    }
    expect(videoRoomsFrom(env)?.url).toBe(config.url)
    for (const missing of Object.keys(env)) {
      expect(videoRoomsFrom({ ...env, [missing]: ' ' })).toBe(null)
    }
  })
})
