// The shell's Face ID decisions (#426), effects recorded.
import { describe, expect, it, vi } from 'vitest'
import { answerBiometric, type FaceIdEffects, onSignedIn, turnOff, turnOn } from './face-id-flow'
import type { Outcome } from './native/biometrics'
import type { Proof } from './native/signing'

const effects = (
  outcome: Outcome = 'ok',
  proof: Proof = { ok: true, proof: 'p' },
  ready = true,
) => {
  const log: string[] = []
  const fx: FaceIdEffects = {
    confirm: vi.fn(async () => outcome),
    ready: vi.fn(async () => ready),
    draw: vi.fn(async () => {
      log.push('draw')
      return 'k'
    }),
    drop: vi.fn(async () => {
      log.push('drop')
    }),
    prove: vi.fn(async () => proof),
    setFaceId: vi.fn((on: boolean) => {
      log.push(`faceId:${on}`)
    }),
    sendDevice: vi.fn(async (key: string | null) => {
      log.push(`device:${key}`)
    }),
    haptic: vi.fn((kind: string) => {
      log.push(`haptic:${kind}`)
    }),
  }
  return { fx, log }
}

describe('turning Face ID on', () => {
  it('draws the secret after Face ID and gives it once', async () => {
    const { fx, log } = effects('ok')
    await turnOn(fx)
    expect(log).toEqual(['faceId:true', 'haptic:success', 'draw', 'device:k'])
  })

  it('draws nothing when Face ID did not confirm', async () => {
    for (const outcome of ['cancelled', 'failed', 'lockout', 'unavailable'] as const) {
      const { fx, log } = effects(outcome)
      await turnOn(fx)
      expect(log).toEqual(['faceId:false', 'device:null'])
    }
  })
})

describe('turning Face ID off', () => {
  it('drops the secret after Face ID, or when the phone has none', async () => {
    for (const outcome of ['ok', 'unavailable'] as const) {
      const { fx, log } = effects(outcome)
      expect(await turnOff(fx)).toBe(true)
      expect(log).toEqual(['faceId:false', 'drop'])
    }
  })

  it('keeps Face ID and its secret on a cancel, a failure or a lockout', async () => {
    for (const outcome of ['cancelled', 'failed', 'lockout'] as const) {
      const { fx, log } = effects(outcome)
      expect(await turnOff(fx)).toBe(false)
      expect(log).toEqual([])
    }
  })
})

describe('a new session', () => {
  it('draws a new secret, Face ID chosen and available', async () => {
    const { fx, log } = effects()
    await onSignedIn(false, true, fx)
    expect(log).toEqual(['draw', 'device:k'])
  })

  it('draws none on a later page, without Face ID, or without the phone’s', async () => {
    const runs = [
      [true, true, true],
      [false, false, true],
      [false, true, false],
    ] as const
    for (const [was, on, ready] of runs) {
      const { fx, log } = effects('ok', { ok: true, proof: 'p' }, ready)
      await onSignedIn(was, on, fx)
      expect(log).toEqual([])
    }
  })
})

describe('answering a biometric request', () => {
  it('proves the message when Face ID is chosen, without a haptic', async () => {
    const { fx, log } = effects()
    expect(await answerBiometric('r1', 'm', true, fx)).toEqual({
      type: 'biometric.result',
      id: 'r1',
      ok: true,
      proof: 'p',
    })
    expect(fx.prove).toHaveBeenCalledWith('m')
    expect(log).toEqual([])
  })

  it('reads no secret when Face ID was not chosen', async () => {
    const { fx } = effects()
    expect(await answerBiometric('r1', 'm', false, fx)).toEqual({
      type: 'biometric.result',
      id: 'r1',
      ok: false,
      reason: 'unavailable',
    })
    expect(fx.prove).not.toHaveBeenCalled()
  })

  it('vibrates on a Face ID failure only', async () => {
    const reasons = ['failed', 'cancelled', 'unavailable'] as const
    const haptics = []
    for (const reason of reasons) {
      const { fx, log } = effects('ok', { ok: false, reason })
      const answer = await answerBiometric('r1', 'm', true, fx)
      expect(answer).toEqual({ type: 'biometric.result', id: 'r1', ok: false, reason })
      haptics.push(log.length)
    }
    expect(haptics).toEqual([1, 0, 0])
  })
})
