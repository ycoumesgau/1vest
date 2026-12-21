import { describe, expect, it } from 'vitest'
import { mintTurnToken, readTurnToken } from './video'

/** #395, point 2: the worker's turn token, read back only as it was minted, and before its end. */
const secret = 's'.repeat(40)
const now = new Date('2026-12-01T10:00:00Z')
const claims = {
  userId: '11111111-1111-4111-8111-111111111111',
  conversationId: '22222222-2222-4222-8222-222222222222',
  room: 'video-33333333-3333-4333-8333-333333333333',
  expiresAt: new Date('2026-12-01T10:12:00Z'),
}

describe('the turn token', () => {
  it('reads back its claims until its end', () => {
    const token = mintTurnToken(secret, claims)
    expect(token).toMatch(/^vt1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/)
    expect(readTurnToken(secret, token, now)).toEqual(claims)
    expect(readTurnToken(secret, token, new Date('2026-12-01T10:11:59Z'))).toEqual(claims)
    expect(readTurnToken(secret, token, claims.expiresAt)).toBe(null)
  })

  it('refuses another key, a changed claim, or anything else', () => {
    const token = mintTurnToken(secret, claims)
    expect(readTurnToken('t'.repeat(40), token, now)).toBe(null)
    const [, body, mac] = token.split('.') as [string, string, string]
    const other = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(body, 'base64url').toString()),
        u: claims.conversationId,
      }),
    ).toString('base64url')
    expect(readTurnToken(secret, `vt1.${other}.${mac}`, now)).toBe(null)
    // Claims of the wrong shape, even signed: a room not opened by core, a missing end.
    for (const wrong of [
      { ...claims, room: 'video-test-1' },
      { ...claims, room: 'other' },
      { ...claims, userId: 'someone' },
    ]) {
      const signed = mintTurnToken(secret, wrong)
      expect(readTurnToken(secret, signed, now)).toBe(null)
    }
    for (const bad of [
      undefined,
      42,
      '',
      'vt1..',
      `vt2.${body}.${mac}`,
      `${token}x`,
      token.replace('vt1.', ''),
    ])
      expect(readTurnToken(secret, bad, now)).toBe(null)
  })
})
