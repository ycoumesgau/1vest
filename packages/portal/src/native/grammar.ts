// The bridge between the investor portal and the mobile shell (investor PRD 11.2, rule 1; ADR
// `2026-12-01-mobile-bridge.md`): a closed list of typed messages, each read and checked on both
// sides; anything else is dropped. This file is the one source: the shell (`mobile/`, outside the
// workspace) reads a copy written by `mobile/scripts/sync.mjs`, which its check compares.
//
// No import: the copy must compile in the shell as it does here.

/** The shell adds `OnevestDemoApp/<version>` to its web view's user agent (#310). */
export const SHELL_MARKER = 'OnevestDemoApp'

/** Every message carries this tag: a message without it is not the bridge's. */
export const BRIDGE_TAG = 'iv-bridge-1'

/** The event the shell dispatches on the page's `window` with a message in `detail`. */
export const SHELL_EVENT = 'iv-shell'

/** The haptics of investor PRD 11.2, rule 6. */
export const HAPTICS = ['success', 'error', 'signature'] as const
export type Haptic = (typeof HAPTICS)[number]

/** The page's themes the shell knows: the band under Android's three buttons (D0 v112). */
const THEMES = ['light', 'dark'] as const

/**
 * What a biometric confirmation confirms (MOB-04: INV-54 and INV-68 sign, INV-57 a mandate, the
 * file's confirmation, INV-26 a redemption, D1 v256 #641), as `core` names it in the challenge's
 * message (`2026-12-01-face-id-proof.md`).
 */
export const ACTS = ['sign', 'mandate', 'file', 'redemption'] as const
export type Act = (typeof ACTS)[number]

/**
 * The text the shell signs after Face ID, given as is by `core`: the act, its order or file (a
 * redemption: the keyed digest of the act, 32 bytes in base64url), and the single-use challenge
 * (32 bytes in base64url). The shell composes nothing.
 */
const CHALLENGE_MESSAGE =
  /^1vest:face-id:v1:(?:(sign|mandate|file):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(redemption):[A-Za-z0-9_-]{43}):[A-Za-z0-9_-]{43}$/

/** The act a challenge's message names, or null when it is not one `core` gives. */
export const challengeAct = (message: unknown): Act | null => {
  if (typeof message !== 'string') return null
  const found = message.match(CHALLENGE_MESSAGE)
  return ((found?.[1] ?? found?.[2]) as Act | undefined) ?? null
}

/** HMAC-SHA256 in base64url, unpadded: 43 characters. */
const PROOF = /^[A-Za-z0-9_-]{43}$/
/** The phone's 32-byte secret in base64url, unpadded: 43 characters. */
const SIGNING_KEY = /^[A-Za-z0-9_-]{43}$/

/** The most pages one scan brings back (an identity card is two; a proof of address four). */
export const MAX_SCAN_PAGES = 4

/** From the portal to the shell. */
export type WebMessage =
  /**
   * Lock state: the shell locks only a signed-in space. `theme`, the page's chosen theme, colours
   * the band under Android's three buttons (D0 v112); absent, light.
   */
  | { type: 'session'; signedIn: boolean; theme?: 'light' | 'dark' }
  /**
   * Ask for a scan of `pages` pages (MOB-03); answered by `scan.result` or `scan.cancelled`.
   * `step` names the step that asked, in the page's language (« Identité »), shown by the shell.
   */
  | { type: 'scan.request'; id: string; pages: number; step: string }
  /**
   * Ask for Face ID over a challenge's `message` (MOB-04); answered by `biometric.result` with
   * the proof. The act is the message's.
   */
  | { type: 'biometric.request'; id: string; message: string }
  /** After the first submission (MOB-02): the shell asks for notifications, then says `device`. */
  | { type: 'push.ask' }
  /** What the shell knows of the device; answered by `device`. */
  | { type: 'device.ask' }
  /** A choice changed in INV-103; answered by `device`. */
  | { type: 'settings'; faceId?: boolean; notifications?: boolean }
  /** An address outside the portal, opened in the phone's browser. */
  | { type: 'link.open'; url: string }
  /** A light haptic (rule 6). */
  | { type: 'haptic'; kind: Haptic }
  /**
   * The app's page in the phone's settings, where the microphone is allowed (D1 v267
   * `AssistantVideoMicroEtats`, « Ouvrir les réglages », #714); the shell says `app.active` on return.
   */
  | { type: 'settings.open' }

/** A page of a scan: a JPEG, in base64, as the phone's scanner cropped it. */
export type ScanPage = { mimeType: 'image/jpeg'; base64: string }

/** From the shell to the portal. */
export type ShellMessage =
  | {
      type: 'device'
      /** The shell's version (`expo.version`). */
      version: string
      /** The iPhone, or Android (owner, 2026-12-01, #375). */
      platform: 'ios' | 'android'
      /** The phone's model as the system names it (« iPhone 15 »), never the user's own name. */
      label: string | null
      /** On (chosen and enrolled), off (refused or « Plus tard »), or not on this phone. */
      faceId: 'on' | 'off' | 'unavailable'
      notifications: 'on' | 'off' | 'denied'
      /** Expo's push token, once notifications are on; null otherwise. */
      pushToken: string | null
      /**
       * The phone's secret, once, right after Face ID is turned on and again at each new sign-in: 32 random bytes kept in the
       * keychain behind Face ID, relayed by the portal's server to `core` (#393).
       */
      signingKey?: string
    }
  /**
   * The app is in front again and the page uncovered (back from the phone's settings, or the app
   * switcher, past the lock): the page reads what it asked again, the microphone (#714).
   */
  | { type: 'app.active' }
  | { type: 'scan.result'; id: string; pages: ScanPage[] }
  | { type: 'scan.cancelled'; id: string }
  | {
      type: 'biometric.result'
      id: string
      ok: boolean
      /** HMAC-SHA256 of the request's message under the phone's secret, when `ok`. */
      proof?: string
      /** Why not, when `ok` is false. */
      reason?: 'cancelled' | 'failed' | 'unavailable'
    }

type Raw = Record<string, unknown>

const ID = /^[A-Za-z0-9_-]{1,64}$/
/** Expo's push token as it issues them. */
const PUSH_TOKEN = /^ExponentPushToken\[[A-Za-z0-9_-]{1,200}\]$/
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
/** A page as a JPEG in base64: at most 12 MB of text (about 9 MB of image). */
export const MAX_PAGE_CHARS = 12_000_000

/** A whole message as text: every page at its cap, and room for the rest. */
export const MAX_MESSAGE_CHARS = MAX_PAGE_CHARS * MAX_SCAN_PAGES + 10_000
/** No message of the page carries an image: a short one, whatever it claims. */
export const MAX_WEB_MESSAGE_CHARS = 10_000

const isRaw = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The message as an object, from its JSON or as given; null when it is not the bridge's. */
const envelope = (value: unknown, cap: number): Raw | null => {
  let raw = value
  if (typeof raw === 'string') {
    if (raw.length > cap) return null
    try {
      raw = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!isRaw(raw) || raw.tag !== BRIDGE_TAG || typeof raw.type !== 'string') return null
  return raw
}

const id = (raw: Raw) => (typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : null)
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value)
const optionalBoolean = (value: unknown) => value === undefined || typeof value === 'boolean'

/** An absolute `https` address with no user or password in it; null otherwise. */
export const httpsUrl = (value: unknown): string | null => {
  if (typeof value !== 'string' || value.length > 2000) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return url.href
  } catch {
    return null
  }
}

/** A message of the portal, read and checked: null for anything not on the list. */
export function readWebMessage(value: unknown): WebMessage | null {
  const raw = envelope(value, MAX_WEB_MESSAGE_CHARS)
  if (!raw) return null
  switch (raw.type) {
    case 'session': {
      if (typeof raw.signedIn !== 'boolean') return null
      // A theme not on the list is dropped, never the session: the lock does not hang on a colour.
      return oneOf(THEMES, raw.theme)
        ? { type: 'session', signedIn: raw.signedIn, theme: raw.theme }
        : { type: 'session', signedIn: raw.signedIn }
    }
    case 'scan.request': {
      const at = id(raw)
      const pages = raw.pages
      if (!at || typeof pages !== 'number' || !Number.isInteger(pages)) return null
      if (pages < 1 || pages > MAX_SCAN_PAGES) return null
      const step = typeof raw.step === 'string' ? raw.step.trim() : ''
      if (!step || step.length > 60) return null
      return { type: 'scan.request', id: at, pages, step }
    }
    case 'biometric.request': {
      const at = id(raw)
      return at && challengeAct(raw.message) && typeof raw.message === 'string'
        ? { type: 'biometric.request', id: at, message: raw.message }
        : null
    }
    case 'push.ask':
      return { type: 'push.ask' }
    case 'device.ask':
      return { type: 'device.ask' }
    case 'settings': {
      if (!optionalBoolean(raw.faceId) || !optionalBoolean(raw.notifications)) return null
      const out: WebMessage = { type: 'settings' }
      if (typeof raw.faceId === 'boolean') out.faceId = raw.faceId
      if (typeof raw.notifications === 'boolean') out.notifications = raw.notifications
      return out
    }
    case 'link.open': {
      const url = httpsUrl(raw.url)
      return url ? { type: 'link.open', url } : null
    }
    case 'haptic':
      return oneOf(HAPTICS, raw.kind) ? { type: 'haptic', kind: raw.kind } : null
    case 'settings.open':
      return { type: 'settings.open' }
    default:
      return null
  }
}

const page = (value: unknown): ScanPage | null =>
  isRaw(value) &&
  value.mimeType === 'image/jpeg' &&
  typeof value.base64 === 'string' &&
  value.base64.length > 0 &&
  value.base64.length <= MAX_PAGE_CHARS &&
  value.base64.length % 4 === 0 &&
  BASE64.test(value.base64)
    ? { mimeType: 'image/jpeg', base64: value.base64 }
    : null

/** A message of the shell, read and checked: null for anything not on the list. */
export function readShellMessage(value: unknown): ShellMessage | null {
  const raw = envelope(value, MAX_MESSAGE_CHARS)
  if (!raw) return null
  switch (raw.type) {
    case 'device': {
      const { version, label, faceId, notifications, pushToken } = raw
      if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) return null
      const platform = oneOf(['ios', 'android'] as const, raw.platform) ? raw.platform : null
      if (!platform) return null
      if (label !== null && (typeof label !== 'string' || label.length > 80)) return null
      if (!oneOf(['on', 'off', 'unavailable'] as const, faceId)) return null
      if (!oneOf(['on', 'off', 'denied'] as const, notifications)) return null
      if (pushToken !== null && (typeof pushToken !== 'string' || !PUSH_TOKEN.test(pushToken)))
        return null
      const out: ShellMessage = {
        type: 'device',
        version,
        platform,
        label,
        faceId,
        notifications,
        pushToken,
      }
      if (raw.signingKey === undefined) return out
      // A secret comes only with Face ID on: it is what Face ID guards.
      if (faceId !== 'on' || typeof raw.signingKey !== 'string') return null
      return SIGNING_KEY.test(raw.signingKey) ? { ...out, signingKey: raw.signingKey } : null
    }
    case 'scan.result': {
      const at = id(raw)
      if (!at || !Array.isArray(raw.pages)) return null
      if (raw.pages.length < 1 || raw.pages.length > MAX_SCAN_PAGES) return null
      const pages = raw.pages.map(page)
      return pages.every((p): p is ScanPage => p !== null)
        ? { type: 'scan.result', id: at, pages }
        : null
    }
    case 'scan.cancelled': {
      const at = id(raw)
      return at ? { type: 'scan.cancelled', id: at } : null
    }
    case 'app.active':
      return { type: 'app.active' }
    case 'biometric.result': {
      const at = id(raw)
      if (!at || typeof raw.ok !== 'boolean') return null
      if (raw.ok)
        return raw.reason === undefined && typeof raw.proof === 'string' && PROOF.test(raw.proof)
          ? { type: 'biometric.result', id: at, ok: true, proof: raw.proof }
          : null
      if (raw.proof !== undefined) return null
      const reason = raw.reason
      return oneOf(['cancelled', 'failed', 'unavailable'] as const, reason)
        ? { type: 'biometric.result', id: at, ok: false, reason }
        : null
    }
    default:
      return null
  }
}

/** A message as it goes on the wire, tagged. */
export const wire = (message: WebMessage | ShellMessage): string =>
  JSON.stringify({ tag: BRIDGE_TAG, ...message })

/** The shell's version as its user agent marker carries it, or null outside the shell. */
export const shellVersion = (userAgent: string | null | undefined): string | null => {
  const found = (userAgent ?? '').match(new RegExp(`${SHELL_MARKER}/(\\d+\\.\\d+\\.\\d+)`))
  return found?.[1] ?? null
}
