import { describe, expect, it } from 'vitest'
import { testRoomToken } from './open-test-room.mjs'

const decode = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString('utf8'))

describe('the test room’s token', () => {
  it('joins one room only, for 15 minutes, and dispatches the agent from its configuration', async () => {
    const jwt = await testRoomToken({
      key: 'k-test',
      secret: 's-test-s-test-s-test-s-test-s-test',
      room: 'video-test-1',
      locale: 'fr',
      tts: 'cartesia-calm',
    }).toJwt()
    const claims = decode(jwt)
    expect(claims.video).toEqual({
      roomJoin: true,
      room: 'video-test-1',
      canPublish: true,
      canSubscribe: true,
    })
    expect(claims.exp - claims.nbf).toBe(15 * 60)
    expect(claims.attributes).toEqual({ locale: 'fr', tts: 'cartesia-calm' })
    expect(claims.roomConfig).toMatchObject({
      emptyTimeout: 30,
      departureTimeout: 30,
      maxParticipants: 4,
      agents: [{ agentName: 'video-assistant' }],
    })
  })
})
