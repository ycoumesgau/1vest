// The shell's own choices, on the phone (the keychain, without Face ID): whether Face ID was
// chosen, whether each question of MOB-02 was asked, the last known session state and when the
// last data came. Nothing of the space itself is kept.
import * as SecureStore from 'expo-secure-store'

export type Choices = {
  faceId: boolean
  faceIdAsked: boolean
  notificationsAsked: boolean
  /** The investor's choice in INV-103; the system's permission is read apart. */
  notifications: boolean
  signedIn: boolean
  /**
   * Three Face ID failures were reached, or « Se connecter avec un code » was chosen: the lock
   * stays until the portal's sign-in page shows, across a relaunch.
   */
  lockedOut: boolean
  /** Face ID failures on the lock so far, kept across a relaunch. */
  failures: number
  /** Milliseconds since 1970, of the last page loaded. */
  lastData: number | null
}

const KEY = 'iv-shell-choices'
export const defaults: Choices = {
  faceId: false,
  faceIdAsked: false,
  notificationsAsked: false,
  notifications: false,
  signedIn: false,
  lockedOut: false,
  failures: 0,
  lastData: null,
}

export async function readChoices(): Promise<Choices> {
  try {
    const raw = await SecureStore.getItemAsync(KEY)
    const parsed = raw ? (JSON.parse(raw) as Partial<Choices>) : {}
    return { ...defaults, ...parsed }
  } catch {
    // Unreadable choices fail closed: the e-mail code, never an open space.
    return { ...defaults, lockedOut: true }
  }
}

export async function writeChoices(choices: Choices): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEY, JSON.stringify(choices))
  } catch {
    // Kept for this launch only.
  }
}
