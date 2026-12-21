// The Android variant of each Face ID text (owner, 2026-12-01, #375).
import { describe, expect, it } from 'vitest'
import { FACE_ID_KEYS, onBiometric, onEachBiometric, signedWith } from './biometric'
import { texts } from './text'

describe('a Face ID text on Android', () => {
  it('names the fingerprint or the face on Android, Face ID otherwise', () => {
    for (const at of ['fr', 'en'] as const) {
      const x = texts(at)
      for (const key of FACE_ID_KEYS) {
        expect(x.say(onBiometric(key, 'faceid')).includes('Face ID')).toBe(true)
        expect(x.say(onBiometric(key, 'android')).includes('Face ID')).toBe(false)
        expect(onEachBiometric(key, x.say)).toEqual({
          faceid: x.say(onBiometric(key, 'faceid')),
          android: x.say(onBiometric(key, 'android')),
        })
      }
    }
  })
})

describe('signedWith (#494)', () => {
  const line = (action: string, occurredAt: string, after: Record<string, unknown> | null) => ({
    action,
    occurredAt,
    after,
  })

  it('names the phone that signed, from the latest signed line', () => {
    expect(
      signedWith([
        line('subscription.signed', '2026-12-01T10:00:00Z', { method: 'code' }),
        line('subscription.signed', '2026-12-02T10:00:00Z', {
          method: 'face_id',
          platform: 'android',
        }),
      ]),
    ).toEqual({ face: true, platform: 'android' })
    expect(
      signedWith([
        line('subscription.signed', '2026-12-02T10:00:00Z', { method: 'face_id', platform: 'ios' }),
        line('subscription.signed', '2026-12-01T10:00:00Z', { method: 'code' }),
      ]),
    ).toEqual({ face: true, platform: 'faceid' })
  })

  it('reads the mandate when the signed line names no method, and no phone when none is named', () => {
    expect(
      signedWith([
        line('subscription.signed', '2026-12-01T10:00:00Z', {}),
        line('subscription.mandate_signed', '2026-12-01T10:00:00Z', { method: 'face_id' }),
      ]),
    ).toEqual({ face: true })
    expect(
      signedWith([line('subscription.signed', '2026-12-01T10:00:00Z', { method: 'code' })]),
    ).toEqual({
      face: false,
    })
    expect(signedWith([])).toEqual({ face: false })
  })
})
