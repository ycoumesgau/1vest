'use client'

import type { DictationEngine, MicRefusal } from '@1vest/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { openPhoneSettings, useBackInFront } from '../native/use-shell'
import { inMicrophoneShell } from '../native/web'

/**
 * Past it, a press of « Ouvrir les réglages » is stale: a return to the app reads nothing (the
 * microphone ADR's ten minutes; the video call keeps its own copy, so that this module does not
 * load the call's client).
 */
export const SETTINGS_RETURN_MS = 10 * 60_000

/**
 * Whether the phone now gives the microphone to the app, asked on return from its settings: the
 * microphone is opened and closed at once, nothing heard nor sent (the microphone ADR: asked, not
 * the permission read, which in WKWebView may say « prompt » for a microphone the phone refuses).
 * Granted or not: never a dictation.
 */
export async function microphoneAllowed(at: Navigator = navigator): Promise<boolean> {
  try {
    const stream = await at.mediaDevices.getUserMedia({ audio: true })
    for (const track of stream.getTracks()) track.stop()
    return true
  } catch {
    return false
  }
}

/**
 * D0 v116 (#734) in the mobile app: the kit's `micRefusal` for every TextArea and the assistant's
 * composer. In the shell that declares the microphone it is set (`canAsk: false` until the shell
 * says the system may ask again), so a refusal names the phone's settings and offers « Ouvrir les
 * réglages ». Back from them (only after that press), the microphone is read again: allowed, the
 * prop goes, which the kit says; refused again later, it comes back. Outside the shell, absent: a
 * browser's sentence. The engine is wrapped only to hear a refusal.
 */
export function useAppMicRefusal(
  engine: DictationEngine | undefined,
  read: () => Promise<boolean> = microphoneAllowed,
): { engine: DictationEngine | undefined; micRefusal: MicRefusal | undefined } {
  const [app, setApp] = useState(false)
  const [allowed, setAllowed] = useState(false)
  useEffect(() => setApp(inMicrophoneShell()), [])
  const toSettings = useRef<number | null>(null)
  const onOpenSettings = useCallback(() => {
    toSettings.current = openPhoneSettings() ? Date.now() : null
  }, [])
  const reading = useRef(read)
  reading.current = read
  const back = useCallback(() => {
    const at = toSettings.current
    toSettings.current = null
    if (at === null || Date.now() - at > SETTINGS_RETURN_MS) return
    void reading.current().then((yes) => {
      if (yes) setAllowed(true)
    })
  }, [])
  useBackInFront(back)
  const wrapped = useMemo<DictationEngine | undefined>(
    () =>
      engine &&
      ((on) =>
        engine({
          ...on,
          failed: (why) => {
            // Refused again after it was allowed: the phone's sentence comes back.
            if (why === 'refused') setAllowed(false)
            on.failed(why)
          },
        })),
    [engine],
  )
  const micRefusal = useMemo<MicRefusal | undefined>(
    () => (app && !allowed ? { place: 'app', canAsk: false, onOpenSettings } : undefined),
    [app, allowed, onOpenSettings],
  )
  return { engine: wrapped, micRefusal }
}
