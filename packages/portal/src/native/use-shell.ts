'use client'

// The hooks a page of the portal mounts to reach the mobile shell (ADR
// `2026-12-01-mobile-bridge.md`), so that the page's own file keeps one line for it.
import { useCallback, useEffect, useState } from 'react'
import type { ShellMessage } from './grammar'
import { inShell, onShell, pageFile, postToShell, scanInShell, shellPlatform } from './web'

/** Whether the page runs in the shell; false at the first render, as on the server. */
export function useInShell(): boolean {
  const [app, setApp] = useState(false)
  useEffect(() => setApp(inShell()), [])
  return app
}

/** The shell's platform once mounted (`shellPlatform`); null outside the shell and at first render. */
export function useShellPlatform(): 'ios' | 'android' | null {
  const [platform, setPlatform] = useState<'ios' | 'android' | null>(null)
  useEffect(() => setPlatform(shellPlatform()), [])
  return platform
}

/**
 * The step a page shows: the journey's current step (`aria-current="step"` inside its rail only,
 * since a status timeline marks its own current step the same way), else the
 * page's title; what the phone's scanner names (MOB-03: « L'image part vers l'étape … »).
 */
export function stepOnPage(
  doc: Document | null = typeof document === 'undefined' ? null : document,
) {
  const current = doc?.querySelector('.iv-journey__rail [aria-current="step"]')
  const label = current?.lastElementChild?.firstChild?.textContent ?? current?.textContent
  const title = doc?.querySelector('h1')?.textContent
  return (label ?? title ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)
}

/**
 * MOB-03 from a drop zone: in the shell, the phone's scanner, one page, as a JPEG `File` named
 * after the step; null when cancelled, refused or outside the shell. `fallback` names the step
 * when the page shows none.
 */
export async function scanPiece(
  fallback: string,
  at?: Parameters<typeof scanInShell>[1],
  doc?: Document | null,
): Promise<File | null> {
  const step = stepOnPage(doc) || fallback.trim().slice(0, 60)
  const [page] = (await scanInShell({ pages: 1, step }, at)) ?? []
  if (!page) return null
  try {
    return pageFile(page, `${step}.jpg`)
  } catch {
    return null
  }
}
export { type FaceIdAnswer, faceIdInShell } from './web'

/** What the shell says of the phone (`device`), less its secret. */
export type ShellDevice = Omit<Extract<ShellMessage, { type: 'device' }>, 'type' | 'signingKey'>

/**
 * INV-103 « Sur cet appareil » (`MSecuritePreferences`): the phone's choices as the shell says them
 * (asked once mounted, then each `device` it posts), and `change`, which posts `settings`; the
 * shell answers with `device` once done or refused (turning Face ID off asks Face ID first). Null
 * outside the shell and until it answers; `pending` while a change waits for its answer.
 */
export function useShellDevice(at?: Parameters<typeof postToShell>[1]) {
  const [device, setDevice] = useState<ShellDevice | null>(null)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    const stop = onShell((message) => {
      if (message.type !== 'device') return
      const { type: _type, signingKey: _key, ...rest } = message
      setDevice(rest)
      setPending(false)
    }, at)
    postToShell({ type: 'device.ask' }, at)
    return stop
  }, [at])
  const change = useCallback(
    (settings: { faceId?: boolean; notifications?: boolean }) => {
      if (postToShell({ type: 'settings', ...settings }, at)) setPending(true)
    },
    [at],
  )
  return { device, pending, change }
}

/**
 * « Ouvrir les réglages » (D1 v267 `AssistantVideoMicroEtats`, #714): the app's page in the phone's
 * settings, where the microphone is allowed; false outside the shell.
 */
export function openPhoneSettings(at?: Parameters<typeof postToShell>[1]): boolean {
  return postToShell({ type: 'settings.open' }, at)
}

/**
 * Calls `back` each time the shell says the app is in front again and the page uncovered (back
 * from the phone's settings): the page reads the microphone's state again (#714). Nothing outside
 * the shell.
 */
export function useBackInFront(back: () => void, at?: Parameters<typeof postToShell>[1]) {
  useEffect(
    () =>
      onShell((message) => {
        if (message.type === 'app.active') back()
      }, at),
    [back, at],
  )
}
