// The shell's side of the bridge (ADR `2026-12-01-mobile-bridge.md`): a message is read only from
// a page of the portal, and only if the grammar knows it; an answer goes back as an event on the
// page's `window`, its JSON escaped as a string, never as code.
import {
  readWebMessage,
  SHELL_EVENT,
  type ShellMessage,
  type WebMessage,
  wire,
} from './generated/grammar'

/** Whether the page that posted is the portal's (its origin, never its host name alone). */
export function fromPortal(url: string | undefined, portal: string): boolean {
  if (!url) return false
  try {
    return new URL(url).origin === portal
  } catch {
    return false
  }
}

/** What the web view hands over: the message, and the address of the frame that posted it. */
export type Posted = { data: unknown; url?: string }

/**
 * A message of the page, if it came from the portal, is on the list and the space is not
 * covered; null otherwise. While the lock, a question or a scan covers the page, the page cannot
 * act (a page cannot turn Face ID off behind the lock).
 */
export function received(posted: Posted, portal: string, covered: boolean): WebMessage | null {
  if (covered || !fromPortal(posted.url, portal)) return null
  return readWebMessage(posted.data)
}

/**
 * The page's theme from its `session`, read even while the page is covered: the lock starts over
 * a page that says it on load, and a colour is no act (D0 v112, the band under Android's buttons).
 * Null for any other message.
 */
export function sessionTheme(posted: Posted, portal: string): 'light' | 'dark' | null {
  if (!fromPortal(posted.url, portal)) return null
  const message = readWebMessage(posted.data)
  return message?.type === 'session' ? (message.theme ?? 'light') : null
}

/** The script that hands a message to the page. */
export function toPage(message: ShellMessage, portal: string): string {
  const detail = JSON.stringify(wire(message))
  // Only into the portal's page: on Android a slow decision lets another origin load (#375).
  return `if(window.location.origin===${JSON.stringify(portal)}){window.dispatchEvent(new CustomEvent(${JSON.stringify(SHELL_EVENT)},{detail:${detail}}));}true;`
}

/** The script that sends the page to an address of the portal. */
export function goTo(portal: string, path: string): string {
  return `window.location.assign(${JSON.stringify(`${portal}${path}`)});true;`
}

/** The script that signs out through the portal's own form (`/auth/deconnexion`, a POST). */
export const signOut = (portal: string) =>
  `if(window.location.origin===${JSON.stringify(portal)})(function(){var f=document.createElement('form');f.method='post';f.action='/auth/deconnexion';document.body.appendChild(f);f.submit();})();true;`

/**
 * The script that gives each page of the portal the system's bottom safe area, as
 * `--iv-safe-bottom` (D0 v107, #483), when the system gave it: the page then keeps its bars above
 * it, the web view reaching the screen's edge. The page itself recognises the app by its user
 * agent (`data-os`). Run before the page loads and again once loaded, since Android does not
 * promise the first run; setting it twice changes nothing.
 */
export function pageEdges(
  portal: string,
  safeBottom: number | null,
  nav: 'buttons' | null = null,
): string {
  const bottom =
    safeBottom === null
      ? ''
      : `document.documentElement.style.setProperty('--iv-safe-bottom',${JSON.stringify(`${safeBottom}px`)});`
  // Android with three buttons: the floating bar keeps 8 px above them (D0 v109).
  const buttons =
    nav === 'buttons' ? "document.documentElement.setAttribute('data-nav','buttons');" : ''
  return `if(window.location.origin===${JSON.stringify(portal)}){${bottom}${buttons}}true;`
}

/** The script that tells the page the keyboard is open or closed: the floating bar hides. */
export function keyboardTo(portal: string, open: boolean): string {
  const set = open ? "r.setAttribute('data-keyboard','open')" : "r.removeAttribute('data-keyboard')"
  return `if(window.location.origin===${JSON.stringify(portal)}){var r=document.documentElement;${set};}true;`
}
