'use client'

import { useShellPlatform } from '@1vest/portal/native'
import { useEffect } from 'react'

/** D0 v107: the keyboard is open when the visual viewport is 150 px or more below the window. */
export const keyboardShown = (windowHeight: number, viewportHeight: number) =>
  windowHeight - viewportHeight > 150

/**
 * The app's floating tab bar (D0 v107, #483), switched on by the shell's user agent: in the app
 * the root carries `data-os`, on which the kit floats the bar; a phone's browser keeps the flat
 * one. The shell says when the keyboard opens (`data-keyboard`); otherwise, as D0 draws it, the
 * visual viewport tells, and this removes only the mark it set itself.
 */
export function AppEdges() {
  const os = useShellPlatform()
  useEffect(() => {
    if (!os) return
    const root = document.documentElement
    root.setAttribute('data-os', os)
    const viewport = window.visualViewport
    let ours = false
    const follow = () => {
      if (!viewport) return
      const open = keyboardShown(window.innerHeight, viewport.height)
      if (open && !root.hasAttribute('data-keyboard')) {
        root.setAttribute('data-keyboard', 'open')
        ours = true
      } else if (!open && ours) {
        root.removeAttribute('data-keyboard')
        ours = false
      }
    }
    follow()
    viewport?.addEventListener('resize', follow)
    return () => {
      viewport?.removeEventListener('resize', follow)
      if (ours) root.removeAttribute('data-keyboard')
      root.removeAttribute('data-os')
    }
  }, [os])
  return null
}
