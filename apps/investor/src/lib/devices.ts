import type { MessageKey } from '@1vest/i18n'
import type { DeviceRow } from '@/components/security'
import { onBiometric } from './biometric'
import type { DeviceSession } from './core'
import type { Texts } from './text'

const HARDWARE: Record<string, 'computer' | 'tablet' | 'phone'> = {
  Mac: 'computer',
  Windows: 'computer',
  Linux: 'computer',
  iPad: 'tablet',
  iPhone: 'phone',
  Android: 'phone',
}

/**
 * INV-103's « Appareils connectés » (D1 v219 `SecuritePreferences`, `MSecuritePreferences`): this
 * device first, then the most recent. A browser is named by the hardware it runs on, the app by
 * its system; this one says « Connectée maintenant », the app its Face ID and its first sign-in,
 * a browser its last. The town is not said: `core` keeps none.
 */
export function deviceRows(sessions: DeviceSession[], x: Texts, gender: 'f' | 'm'): DeviceRow[] {
  return [...sessions]
    .sort(
      (a, b) => Number(b.current) - Number(a.current) || b.lastSeenAt.localeCompare(a.lastSeenAt),
    )
    .map((s) => {
      const which = s.current ? 'this' : 'other'
      const kind =
        s.kind === 'app'
          ? s.device === 'iPhone' || s.device === 'iPad' || s.device === 'Android'
            ? s.device
            : 'unknown'
          : (HARDWARE[s.device ?? ''] ?? 'unknown')
      const at = (key: MessageKey, when: string) =>
        x.say(key, { date: x.day(when), time: x.hour(when) })
      const meta = s.current
        ? x.say(`inv.sec.now.${gender}`)
        : s.kind === 'app'
          ? [
              s.biometrics
                ? x.say(onBiometric('inv.sec.faceid', kind === 'Android' ? 'android' : 'faceid'))
                : '',
              at('inv.sec.first', s.firstSeenAt),
            ]
              .filter(Boolean)
              .join(' ')
          : at('inv.sec.last', s.lastSeenAt)
      return {
        id: s.id,
        icon: s.kind === 'app' ? 'smartphone' : 'language',
        title: x.say(`inv.sec.${s.kind}.${kind}.${which}` as MessageKey),
        meta,
        current: s.current,
      }
    })
}
