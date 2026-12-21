// Face ID's readiness and prompt (MOB-01, MOB-04): on Android only a strong biometric counts, for
// the lock as for the signature (owner, 2026-12-01, #375).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const phone = { OS: 'android', level: 3, enrolled: true }
const asked: Record<string, unknown>[] = []
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return phone.OS
    },
  },
}))
vi.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  hasHardwareAsync: async () => true,
  isEnrolledAsync: async () => phone.enrolled,
  getEnrolledLevelAsync: async () => phone.level,
  authenticateAsync: async (options: Record<string, unknown>) => {
    asked.push(options)
    return { success: true }
  },
}))

const { biometricsReady, confirm } = await import('./biometrics')

beforeEach(() => {
  phone.OS = 'android'
  phone.level = 3
  phone.enrolled = true
  asked.length = 0
})

describe('biometrics on Android', () => {
  it('counts only a strong biometric, never a camera face unlock alone', async () => {
    expect(await biometricsReady()).toBe(true)
    for (const level of [0, 1, 2]) {
      phone.level = level
      expect(await biometricsReady()).toBe(false)
      expect(await confirm('mob.system.signature')).toBe('unavailable')
    }
    expect(asked).toEqual([])
  })

  it('asks for the strong biometric, with no passcode fallback', async () => {
    expect(await confirm('mob.system.signature')).toBe('ok')
    expect(asked[0]).toMatchObject({
      biometricsSecurityLevel: 'strong',
      disableDeviceFallback: true,
    })
  })

  it('keeps Face ID’s enrolment on the iPhone', async () => {
    phone.OS = 'ios'
    phone.level = 2
    expect(await biometricsReady()).toBe(true)
    phone.enrolled = false
    expect(await biometricsReady()).toBe(false)
  })
})
