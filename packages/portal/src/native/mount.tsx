'use client'

// The bridge's mounting points for the portal's pages (ADR `2026-12-01-mobile-bridge.md`). Each
// renders nothing and posts one message to the shell when the page runs in it; in a browser it
// does nothing.
import { useEffect, useRef } from 'react'
import type { ShellMessage } from './grammar'
import { inShell, onShell, postToShell } from './web'

/** What the shell says of the phone (`device`), as the page relays it to its server. */
export type DeviceMessage = Extract<ShellMessage, { type: 'device' }>

/**
 * On a signed-in page: the shell may lock this space (MOB-01). Only « signed in » is said: the
 * shell learns the end of a session from the portal's sign-in page itself, never from a page.
 *
 * With `onDevice`, the page also relays what the shell says of the phone to its server, which
 * registers it with `core` (#391): its push token, Face ID and, once, its secret (#393). The
 * shell is asked on each signed-in page; the server sends `core` only what this session has not
 * relayed yet.
 */
export function ShellSignedIn({
  onDevice,
}: {
  onDevice?: (device: DeviceMessage) => Promise<{ ok: boolean }>
} = {}) {
  const relay = useRef(onDevice)
  relay.current = onDevice
  useEffect(() => {
    if (!inShell()) return
    // Listening first: the shell answers « signed in » with the phone's secret on a new session.
    const stop = onShell((message) => {
      const send = relay.current
      if (message.type === 'device' && send) void send(message).catch(() => {})
    })
    // The page's theme, for the shell's band (D0 v112): the chosen one (`data-theme` on the
    // root), else, on Auto, the phone's (`prefers-color-scheme`, which the kit's styles follow);
    // said again when either changes (INV-103 saves the appearance without remounting this layout).
    const root = document.documentElement
    const system = window.matchMedia?.('(prefers-color-scheme: dark)')
    const say = () => {
      const chosen = root.dataset.theme
      const dark = chosen === 'dark' || (chosen === undefined && system?.matches === true)
      postToShell({ type: 'session', signedIn: true, ...(dark ? { theme: 'dark' as const } : {}) })
    }
    say()
    if (relay.current) postToShell({ type: 'device.ask' })
    const theme = new MutationObserver(say)
    theme.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    system?.addEventListener('change', say)
    return () => {
      theme.disconnect()
      system?.removeEventListener('change', say)
      stop()
    }
  }, [])
  return null
}

/** After a submission (MOB-02, PRD 1.11): the shell asks for notifications, once. */
export function ShellAskPush() {
  useEffect(() => {
    postToShell({ type: 'push.ask' })
  }, [])
  return null
}
