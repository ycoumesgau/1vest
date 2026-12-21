// The portal's side of the bridge to the mobile shell (ADR `2026-12-01-mobile-bridge.md`), in the
// browser: whether the page runs in the shell, a message posted to it, and its answers read from
// the `iv-shell` event, each checked by the grammar. Outside the shell every call is a no-op, so
// a page keeps its web behaviour.
import {
  readShellMessage,
  readWebMessage,
  type ScanPage,
  SHELL_EVENT,
  type ShellMessage,
  shellVersion,
  type WebMessage,
  wire,
} from './grammar'

export type { ScanPage } from './grammar'

/** What the web view gives the page to post with (`react-native-webview`). */
type Poster = { postMessage: (data: string) => void }
type Host = {
  navigator?: { userAgent?: string }
  ReactNativeWebView?: Poster
  addEventListener: (type: string, listener: (event: Event) => void) => void
  removeEventListener: (type: string, listener: (event: Event) => void) => void
}

const host = (): Host | null => (typeof window === 'undefined' ? null : (window as unknown as Host))

/** Whether this page runs in the shell: its user agent marker, and the web view's poster. */
export function inShell(at: Host | null = host()): boolean {
  return Boolean(at?.ReactNativeWebView && shellVersion(at.navigator?.userAgent))
}

/** The first shell that declares the microphone and opens the phone's settings (#714). */
export const MICROPHONE_SHELL = '0.2.0'

/**
 * Whether this page runs in a shell that declares the microphone (#714): an older build has no
 * microphone switch in the phone's settings, nor `settings.open`, so the page keeps the browser's
 * states there.
 */
export function inMicrophoneShell(at: Host | null = host()): boolean {
  if (!at || !inShell(at)) return false
  const have = (shellVersion(at.navigator?.userAgent) ?? '0.0.0').split('.').map(Number)
  const need = MICROPHONE_SHELL.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if ((have[i] ?? 0) !== (need[i] ?? 0)) return (have[i] ?? 0) > (need[i] ?? 0)
  }
  return true
}

/**
 * The shell's platform, from the web view's own user agent (Android's carries « Android »), or
 * null outside the shell. Android says « empreinte ou visage » where the iPhone says Face ID
 * (owner, 2026-12-01, #375).
 */
export function shellPlatform(at: Host | null = host()): 'ios' | 'android' | null {
  if (!at || !inShell(at)) return null
  return shellPlatformOf(at.navigator?.userAgent)
}

/** The same, from a user agent alone (a request's, on the server): null without the marker. */
export function shellPlatformOf(userAgent: string | null | undefined): 'ios' | 'android' | null {
  if (!shellVersion(userAgent)) return null
  return /\bAndroid\b/.test(userAgent ?? '') ? 'android' : 'ios'
}

/** Posts a message to the shell; false outside it. */
export function postToShell(message: WebMessage, at: Host | null = host()): boolean {
  if (!at || !inShell(at)) return false
  // What the shell would drop (a blank step, a bad id) is not posted: nothing would answer it.
  const data = wire(message)
  if (!readWebMessage(data)) return false
  at.ReactNativeWebView?.postMessage(data)
  return true
}

/** Listens to the shell's messages, each read by the grammar; returns the way to stop. */
export function onShell(listener: (message: ShellMessage) => void, at: Host | null = host()) {
  if (!at) return () => {}
  const handle = (event: Event) => {
    const message = readShellMessage((event as CustomEvent<unknown>).detail)
    if (message) listener(message)
  }
  at.addEventListener(SHELL_EVENT, handle)
  return () => at.removeEventListener(SHELL_EVENT, handle)
}

/** An id for a request, within the grammar's alphabet. */
export const requestId = (random: () => number = Math.random) =>
  `r${Date.now().toString(36)}${Math.floor(random() * 1e9).toString(36)}`

/**
 * Asks the shell for a scan (MOB-03) and waits for its pages: null when cancelled, or outside the
 * shell. `step` names the step that asked, in the page's language.
 */
/** The scan waiting for its answer: a new one ends it (the shell runs one scan at a time). */
let waiting: (() => void) | null = null

export function scanInShell(
  ask: { pages: number; step: string },
  at: Host | null = host(),
): Promise<ScanPage[] | null> {
  if (!at || !inShell(at)) return Promise.resolve(null)
  const id = requestId()
  waiting?.()
  return new Promise((resolve) => {
    const end = (pages: ScanPage[] | null) => {
      stop()
      if (waiting === drop) waiting = null
      resolve(pages)
    }
    const drop = () => end(null)
    const stop = onShell((message) => {
      if (message.type === 'scan.result' && message.id === id) end(message.pages)
      else if (message.type === 'scan.cancelled' && message.id === id) end(null)
    }, at)
    waiting = drop
    const step = ask.step.trim().slice(0, 60)
    if (!postToShell({ type: 'scan.request', id, pages: ask.pages, step }, at)) end(null)
  })
}

/** How long a Face ID request is waited for: the life of `core`'s challenge (two minutes). */
export const FACE_ID_WAIT_MS = 120_000

/** The answer of Face ID over a challenge: its proof, or why not. */
export type FaceIdAnswer =
  | { ok: true; proof: string }
  | { ok: false; reason: 'cancelled' | 'failed' | 'unavailable' }

/**
 * Asks the shell for Face ID over a challenge's `message` (MOB-04, `2026-12-01-face-id-proof.md`)
 * and waits for its proof; `unavailable` outside the shell or when the message is not one `core`
 * gives. One at a time: Face ID covers the page, and the shell reads nothing meanwhile.
 */
export function faceIdInShell(
  message: string,
  at: Host | null = host(),
  wait = FACE_ID_WAIT_MS,
): Promise<FaceIdAnswer> {
  const unavailable: FaceIdAnswer = { ok: false, reason: 'unavailable' }
  if (!at || !inShell(at)) return Promise.resolve(unavailable)
  const id = requestId()
  return new Promise((resolve) => {
    // A request the shell dropped (the app sent to the background meanwhile) is not waited for
    // past the challenge's life: the page says the signature failed and offers the code.
    const late = setTimeout(() => {
      stop()
      resolve(unavailable)
    }, wait)
    const stop = onShell((answer) => {
      if (answer.type !== 'biometric.result' || answer.id !== id) return
      stop()
      clearTimeout(late)
      resolve(
        answer.ok && answer.proof
          ? { ok: true, proof: answer.proof }
          : { ok: false, reason: answer.reason ?? 'failed' },
      )
    }, at)
    if (!postToShell({ type: 'biometric.request', id, message }, at)) {
      stop()
      clearTimeout(late)
      resolve(unavailable)
    }
  })
}

/** A scanned page as a file, to send like a dropped one. */
export function pageFile(page: ScanPage, name: string): File {
  const bytes = Uint8Array.from(atob(page.base64), (c) => c.charCodeAt(0))
  return new File([bytes], name, { type: page.mimeType })
}
