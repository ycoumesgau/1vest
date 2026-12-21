// Face ID through `expo-local-authentication`: a local lock and a signature confirmation, never a
// second factor (auth ADR). No passcode fallback: three failures lead to the e-mail code (MOB-01).
import * as LocalAuthentication from 'expo-local-authentication'
import { Platform } from 'react-native'
import type { TextKey } from '../generated/texts'
import { onPlatform, say } from '../texts'

export type Outcome = 'ok' | 'cancelled' | 'failed' | 'lockout' | 'unavailable'

/**
 * Whether this phone has Face ID (or Touch ID) set up. On Android, only a strong biometric
 * (Class 3: a fingerprint or a secure face unlock) counts, as the keychain's secret needs it; a
 * camera face unlock alone is as no biometrics (owner, 2026-12-01, #375).
 */
export async function biometricsReady(): Promise<boolean> {
  try {
    if (!(await LocalAuthentication.hasHardwareAsync())) return false
    if (Platform.OS === 'android')
      return (
        (await LocalAuthentication.getEnrolledLevelAsync()) ===
        LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG
      )
    return await LocalAuthentication.isEnrolledAsync()
  } catch {
    return false
  }
}

export async function confirm(prompt: TextKey): Promise<Outcome> {
  if (!(await biometricsReady())) return 'unavailable'
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: say(onPlatform(prompt, Platform.OS)),
      disableDeviceFallback: true,
      // Android: the same strong biometric as the keychain's secret (iOS ignores it).
      biometricsSecurityLevel: 'strong',
      cancelLabel: say('mob.system.cancel'),
    })
    if (result.success) return 'ok'
    switch (result.error) {
      case 'user_cancel':
      case 'system_cancel':
      case 'app_cancel':
        return 'cancelled'
      case 'lockout':
        return 'lockout'
      case 'not_enrolled':
      case 'not_available':
      case 'passcode_not_set':
        return 'unavailable'
      default:
        return 'failed'
    }
  } catch {
    return 'failed'
  }
}
