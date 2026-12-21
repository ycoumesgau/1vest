'use client'

import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import type { Uploaded } from '../lib/upload'
import { prepareDocument } from '../lib/upload-actions'
import { carry, sendToCore } from './send-to-core'

/**
 * The form of a document (PAR-32, PAR-34), the document sent from the browser to `core` before
 * the form (#185), held in one place for both forms:
 * - the file chosen, its row « Envoi… » with its bar while the bytes go, a cancel, and why it
 *   was refused; the day's cap (#216) apart, as D0 v95 draws it: the file is let go and the drop
 *   zone comes back under a banner, which comes back at the next try;
 * - one send at a time, the button busy while the bytes go;
 * - the form read once the bytes are there, so what was changed meanwhile goes with it;
 * - a key the server tried to file (`spent`) never offered again: a new try sends the bytes
 *   again, under a new key.
 * It sends from the form's `onSubmit`, outside React's form action, so the row and the button
 * render while the bytes go.
 */
export function useDocumentForm(
  place: { holderId: string; subscriptionId: string },
  /** The form's name for the document: its key goes as `{name}Key`, `{name}Type`, `{name}Title`. */
  name: string,
  action: {
    state: { spent?: boolean } | null
    busy: boolean
    submit: (form: FormData) => void
  },
) {
  const [file, setFile] = useState<File | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [capped, setCapped] = useState(false)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const waiting = useRef(false)
  const { state, busy, submit } = action
  useEffect(() => {
    if (state?.spent) sent.current = null
  }, [state])
  const take = useCallback((files: File[]) => {
    setFile(files[0] ?? null)
    setError(null)
    setCapped(false)
  }, [])
  /**
   * Sends the form, the document first. `withoutDocument` sends the form alone, for a refusal
   * the server says before any byte should go (PAR-34's empty answer).
   */
  const send = async (form: HTMLFormElement, withoutDocument = false) => {
    if (waiting.current || busy) return
    // Under the day's cap, a press sends nothing while the banner says why: PAR-34 would
    // otherwise close the request with its text alone. Closed, the form sends as before.
    if (capped && !file) return
    if (!file || withoutDocument) {
      const data = new FormData(form)
      return startTransition(() => submit(data))
    }
    waiting.current = true
    const controller = new AbortController()
    abort.current = controller
    setProgress(0)
    const uploaded = await sendToCore(file, place, prepareDocument, sent, {
      progress: setProgress,
      signal: controller.signal,
    })
    abort.current = null
    setProgress(null)
    waiting.current = false
    if ('error' in uploaded) {
      // The day's cap (D0 v95): the file did not go, the zone comes back under the banner.
      if (uploaded.error === 'daily_cap') {
        setFile(null)
        setError(null)
        setCapped(true)
      } else if (uploaded.error !== 'cancelled') setError(uploaded.error)
      return
    }
    setError(null)
    const data = new FormData(form)
    carry(data, name, uploaded)
    startTransition(() => submit(data))
  }
  const sending = progress !== null
  return {
    file,
    take,
    send,
    sending,
    busy: busy || sending,
    progress: progress ?? 0,
    error,
    /** The account's uploads of the day are spent: the banner of D0 v95 shows over the zone. */
    capped,
    dismissCap: () => setCapped(false),
    cancel: () => abort.current?.abort(),
  }
}
