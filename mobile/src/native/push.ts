// Notifications through Expo's push service (#392): the permission, then the token, which the
// portal registers with `core` (#391). Without the Expo project (until the owner creates it),
// there is no token and the portal is told so.
import * as Notifications from 'expo-notifications'
import { EAS_PROJECT_ID } from '../config'
import { linkedPath, portalPath } from '../links'

export type Permission = 'granted' | 'denied' | 'undetermined'

export async function permission(): Promise<Permission> {
  try {
    const { status } = await Notifications.getPermissionsAsync()
    return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined'
  } catch {
    return 'undetermined'
  }
}

export async function askPermission(): Promise<Permission> {
  try {
    const { status } = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    })
    return status === 'granted' ? 'granted' : 'denied'
  } catch {
    return 'denied'
  }
}

export async function pushToken(): Promise<string | null> {
  if (!EAS_PROJECT_ID || (await permission()) !== 'granted') return null
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID })).data
  } catch {
    return null
  }
}

/** The portal path a notification names (`data.path`, #392), or null. */
export const notificationPath = (
  response: Notifications.NotificationResponse | null,
  portal: string,
) => {
  const data = response?.notification.request.content.data as
    | { path?: unknown; url?: unknown }
    | undefined
  return (
    portalPath(data?.path) ?? (typeof data?.url === 'string' ? linkedPath(data.url, portal) : null)
  )
}

/** In the foreground, a notification shows as a banner, and its badge is kept. */
export function showInForeground() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: true,
    }),
  })
}
