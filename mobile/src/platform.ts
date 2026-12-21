// What differs on Android (#375), read from the phone here so that no caller passes it.
import { Platform } from 'react-native'
import { ANDROID_PUSH } from './config'
import { tokens } from './generated/tokens'

/**
 * Whether this build can deliver a notification. On Android only a build that carries Firebase's
 * push (FCM, owner 2026-12-01): elsewhere a « yes » would bring nothing.
 */
export const pushOffered = () => Platform.OS !== 'android' || ANDROID_PUSH

/** Whether the shell asks MOB-02's notifications question: once, while undecided, if offered. */
export const asksNotifications = (
  asked: boolean,
  permission: 'granted' | 'denied' | 'undetermined',
) => pushOffered() && !asked && permission === 'undetermined'

/**
 * The band's safe-area edge, under the top one the shell always keeps: the page reaches the
 * screen's bottom edge (D0 v109: nothing is painted under the floating bar, #483), but above
 * Android's three buttons: there the shell keeps a solid band under them, or the buttons, drawn on
 * the page, could not be seen (owner, 2026-12-02, a Redmi Note 8 Pro; D0 v112).
 */
export const bandEdges = (nav: 'buttons' | null = null): 'bottom'[] =>
  nav === 'buttons' ? ['bottom'] : []

/** The page's theme, as the page says it (`session`), light until it does. */
export type PageTheme = 'light' | 'dark'

/** The band under Android's three buttons, in the page's theme (D0 v112: the theme's `bg`). */
export const bandColour = (theme: PageTheme): string =>
  theme === 'dark' ? tokens.dark.bg : tokens.colour.bg

/**
 * The colour of Android's three buttons, readable on what lies under them: the band in the page's
 * theme, or a screen of the shell over it (`over`, `shellOver`). `expo-navigation-bar`'s
 * `setStyle` names the buttons' colour: `'dark'` draws dark
 * buttons for a light background (its Kotlin: `hasLightBackground = style == "dark"`).
 */
export const buttonsColour = (theme: PageTheme, over: PageTheme | null = null): 'light' | 'dark' =>
  (over ?? theme) === 'dark' ? 'light' : 'dark'

/**
 * The page's bottom safe area (`--iv-safe-bottom`, D0 v107), in CSS pixels: the system's own,
 * which the web view reaches; none above Android's buttons, which the web view stops above;
 * unknown (null) when the system gave none, so that the page keeps `env(safe-area-inset-bottom)`.
 */
export const pageSafeBottom = (
  systemBottom: number | undefined,
  nav: 'buttons' | null = null,
): number | null =>
  nav === 'buttons' ? 0 : systemBottom === undefined ? null : Math.max(0, Math.round(systemBottom))

/**
 * Whether the screen's bottom is Android's three buttons (D0 v109: the floating bar then keeps
 * 8 px above them, `data-nav="buttons"`, here above the shell's band), read from the system's bottom inset: 48 dp for the
 * buttons, 24 dp or less for the gesture bar. Unknown on Android (the inset not yet laid out at
 * launch): the band, so that the buttons are never drawn over. An iPhone: nothing.
 */
export const pageNav = (systemBottom: number | undefined): 'buttons' | null =>
  Platform.OS === 'android' && (systemBottom === undefined || systemBottom >= 40) ? 'buttons' : null

/**
 * Which keyboard events say it opens and closes: iOS tells before (`Will`), Android only after
 * (`Did`). The floating bar hides while it is open (D0 v107).
 */
export const keyboardEvents = (): {
  event: 'keyboardWillShow' | 'keyboardWillHide' | 'keyboardDidShow' | 'keyboardDidHide'
  open: boolean
}[] =>
  Platform.OS === 'ios'
    ? [
        { event: 'keyboardWillShow', open: true },
        { event: 'keyboardWillHide', open: false },
      ]
    : [
        { event: 'keyboardDidShow', open: true },
        { event: 'keyboardDidHide', open: false },
      ]

/**
 * The web view's scroll deceleration: iOS only. Android's web view declares the property as a
 * number and does not convert iOS's « normal »: the string crashed the app at launch
 * (ClassCastException, String to Double, Android 10, 02/12/2026).
 */
export const webDeceleration = (): 'normal' | undefined =>
  Platform.OS === 'ios' ? 'normal' : undefined

/**
 * Whether a screen of the shell lies over the page, under Android's buttons: the cover, the lock
 * and a question (`AppLock`, `bg`), offline (`surface`) and the scanner, whose bottom is its white
 * sheet (`surface`): all light. Null when the page shows.
 */
export const shellOver = (on: {
  cover: boolean
  locked: boolean
  asking: boolean
  scanning: boolean
  offline: boolean
}): PageTheme | null =>
  on.cover || on.locked || on.asking || on.scanning || on.offline ? 'light' : null
