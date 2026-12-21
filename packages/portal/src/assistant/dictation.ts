'use client'

import { type DictationFailure, insertWords, type MicRefusal } from '@1vest/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { usePortalDictation, usePortalMicRefusal } from '../dictation/provider'
import { inMicrophoneShell } from '../native/web'

/**
 * The dictation of a question (D0 v52 ChatPanel; D1 `AssistantDictee`, `AssistantDicteeTexte`,
 * `AssistantMicroRefuse`): the portal's Voxtral engine, the one its TextAreas use. « Terminer » or
 * the recognition's own end puts the words in the field, to read before sending (`dictated`);
 * « Annuler » and Escape keep nothing; nothing is ever sent by the dictation. A refused
 * microphone draws the kit's banner, the field still usable. No engine (a browser that cannot
 * dictate, `core` not offering it): no microphone.
 */

/** How long the last words are awaited after « Terminer », as the kit's TextArea (D0 v90). */
export const LAST_WORDS_MS = 3000
/** The silence after which a dictation ends by itself, like « Terminer » (D0 v52, v81: 10 s). */
export const SILENCE_MS = 10_000

export type ChatDictation = {
  onDictate?: () => void
  dictation?: { heard?: string; onCancel: () => void; onFinish: () => void }
  /** In the mobile app, the phone's settings give the microphone back, not a browser's (#714). */
  micRefused?: { device: 'browser' | 'phone'; onDismiss: () => void }
  /** In the app, the banner's « Ouvrir les réglages » (D0 v116, #734). */
  micRefusal?: MicRefusal
  /** The field holds dictated words, until it is sent or emptied. */
  dictated: boolean
}

export function useChatDictation(input: string, setInput: (value: string) => void): ChatDictation {
  const engine = usePortalDictation()
  const micRefusal = usePortalMicRefusal()
  const [heard, setHeard] = useState<string | null>(null)
  const [dictated, setDictated] = useState(false)
  const [refused, setRefused] = useState<'refused' | 'missing' | null>(null)
  const run = useRef(0)
  const stop = useRef<(() => void) | null>(null)
  const words = useRef('')
  const endRef = useRef<(keep: boolean) => void>(() => {})
  const field = useRef(input)
  field.current = input
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const quiet = useRef<ReturnType<typeof setTimeout> | null>(null)
  const calm = useCallback(() => {
    if (quiet.current) clearTimeout(quiet.current)
    quiet.current = null
  }, [])

  const finish = useCallback(
    (keep: boolean) => {
      run.current += 1
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
      calm()
      const said = words.current.trim()
      words.current = ''
      stop.current = null
      setHeard(null)
      if (keep && said) {
        setInput(insertWords(field.current, said, null).text)
        setDictated(true)
      }
    },
    [setInput, calm],
  )

  // Sent or emptied: the next text is typed.
  useEffect(() => {
    if (!input) setDictated(false)
  }, [input])

  // A dictation under way stops with the panel.
  useEffect(
    () => () => {
      run.current += 1
      stop.current?.()
      if (timer.current) clearTimeout(timer.current)
      calm()
    },
    [calm],
  )

  const start = useCallback(() => {
    if (!engine || stop.current) return
    const id = run.current + 1
    run.current = id
    words.current = ''
    setRefused(null)
    setHeard('')
    const live = () => run.current === id
    // Each voice heard starts the silence again; at its end, the words go to the field.
    const listen = () => {
      calm()
      quiet.current = setTimeout(() => {
        if (live()) endRef.current(true)
      }, SILENCE_MS)
    }
    stop.current = engine({
      heard: () => {
        if (live()) listen()
      },
      words: (text) => {
        if (!live()) return
        listen()
        if (!text.trim()) return
        words.current = words.current ? `${words.current} ${text}` : text
        setHeard(words.current)
      },
      // Its own end (the silence, the longest dictation): the words go to the field.
      end: () => {
        if (live()) finish(true)
      },
      failed: (why: DictationFailure) => {
        if (!live()) return
        if (why === 'refused' || why === 'missing') setRefused(why)
        finish(true)
      },
    })
    listen()
  }, [engine, finish, calm])

  const end = useCallback(
    (keep: boolean) => {
      const halt = stop.current
      if (!halt) return
      if (!keep) {
        finish(false)
        halt()
        return
      }
      // « Terminer »: the last phrase may still come, 3 s at most. Any end of this run clears the
      // timer (`finish`), and no next run starts before it: the timer cannot reach another run.
      calm()
      timer.current = setTimeout(() => finish(true), LAST_WORDS_MS)
      halt()
    },
    [
      finish, // « Terminer »: the last phrase may still come, 3 s at most. Any end of this run clears the
      // timer (`finish`), and no next run starts before it: the timer cannot reach another run.
      calm,
    ],
  )

  endRef.current = end

  // Back from the phone's settings, the microphone allowed (D0 v116): the banner goes.
  const wasRefusal = useRef(micRefusal)
  useEffect(() => {
    if (wasRefusal.current && !micRefusal) setRefused(null)
    wasRefusal.current = micRefusal
  }, [micRefusal])

  return {
    onDictate: engine ? start : undefined,
    dictation:
      heard === null
        ? undefined
        : { heard: heard || undefined, onCancel: () => end(false), onFinish: () => end(true) },
    micRefused: refused
      ? { device: inMicrophoneShell() ? 'phone' : 'browser', onDismiss: () => setRefused(null) }
      : undefined,
    // Only with its own refusal: a missing microphone has no setting to open, and another field's
    // return from the settings is not the chat's to say.
    ...(micRefusal && refused === 'refused' ? { micRefusal } : {}),
    dictated,
  }
}
