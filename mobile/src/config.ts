// The shell's parameters (investor PRD 11). The portal's address can be changed for a build with
// `extra.portal` in `app.config.ts` (`IV_PORTAL`), never at run time.
import Constants from 'expo-constants'

const extra = (Constants.expoConfig?.extra ?? {}) as {
  portal?: string
  androidPush?: boolean
  eas?: { projectId?: string }
}

/** The investor portal in production (#375): the only origin that may talk to the shell. */
export const PORTAL = new URL(extra.portal ?? 'https://investor.1vest.app').origin

/** Expo's project, for the push token; absent until the Expo organisation exists. */
export const EAS_PROJECT_ID = extra.eas?.projectId ?? null

/** The shell's version, which its user agent marker carries. */
export const VERSION = Constants.expoConfig?.version ?? '0.0.0'

/** Whether this Android build carries Firebase's push (FCM); the iPhone needs none. */
export const ANDROID_PUSH = extra.androidPush === true
