// Investor PRD 11.2, rule 6: a light haptic on success, error and signature.
import * as Haptics from 'expo-haptics'
import type { Haptic } from '../generated/grammar'

export function haptic(kind: Haptic) {
  const done =
    kind === 'success'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : kind === 'error'
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  done.catch(() => undefined)
}
