'use client'

import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import type { Uploaded } from '../lib/upload'
import { prepareFileDocument } from '../lib/upload-actions'
import { carry, sendToCore } from './send-to-core'

type Sent = { current: { file: File; uploaded: Uploaded } | null }
type Filed = { file: File; id: string }

/** What a step of PAR-24 knows of one of its documents, for its row or its drop zone. */
export type FileDocument = {
  file: File | null
  take: (files: File[]) => void
  sending: boolean
  progress: number
  error: string | null
  cancel: () => void
}

/** The answer of a save of a step, as far as its documents are concerned. */
type Answer = { spent?: boolean; filed?: Record<string, string> } | null

/**
 * The documents of a step of PAR-24 (D2 v120), sent from the browser to `core` (#185), for one
 * document or the host's three:
 * - each chosen file goes in turn to `core`'s signed URL, its row « Envoi… » with its bar;
 * - one send at a time; the form read once the bytes are there;
 * - a document `core` filed is named by its id afterwards (`{name}.filed`), never filed twice;
 * - a key the server tried and did not file (`spent`) is never offered again.
 * `prepare` gives the form's data with the documents carried, or nothing when a send failed.
 */
export function useFileDocuments(
  place: { holderId: string; investorFileId: string },
  names: readonly string[],
) {
  const [files, setFiles] = useState<Record<string, File | null>>({})
  const [progress, setProgress] = useState<Record<string, number>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const sent = useRef<Record<string, Sent>>({})
  const filed = useRef<Record<string, Filed>>({})
  const abort = useRef<AbortController | null>(null)
  const waiting = useRef(false)
  const current = useRef(files)
  current.current = files
  const take = useCallback((name: string, chosen: File[]) => {
    setFiles((all) => ({ ...all, [name]: chosen[0] ?? null }))
    setErrors(({ [name]: _, ...rest }) => rest)
  }, [])
  /** What a save answered: the ids filed are kept for their files, a spent key is dropped. */
  const settle = useCallback((answer: Answer) => {
    for (const [name, id] of Object.entries(answer?.filed ?? {})) {
      const file = current.current[name]
      if (file) filed.current[name] = { file, id }
    }
    if (answer?.spent) sent.current = {}
  }, [])
  const prepare = async (form: HTMLFormElement): Promise<FormData | null> => {
    if (waiting.current) return null
    const chosen = names.flatMap((name) => {
      const file = files[name]
      return file && filed.current[name]?.file !== file ? [{ name, file }] : []
    })
    waiting.current = true
    const controller = new AbortController()
    abort.current = controller
    const uploads: { name: string; uploaded: Uploaded }[] = []
    try {
      for (const { name, file } of chosen) {
        setProgress((all) => ({ ...all, [name]: 0 }))
        sent.current[name] ??= { current: null }
        const uploaded = await sendToCore(file, place, prepareFileDocument, sent.current[name], {
          progress: (pct) => setProgress((all) => ({ ...all, [name]: pct })),
          signal: controller.signal,
        })
        setProgress(({ [name]: _, ...rest }) => rest)
        if ('error' in uploaded) {
          if (uploaded.error !== 'cancelled') {
            setErrors((all) => ({ ...all, [name]: uploaded.error }))
          }
          return null
        }
        uploads.push({ name, uploaded })
      }
    } finally {
      // A send that threw (the network gone, the session ended) leaves no bar behind: a bar
      // left keeps the step `sending`, and « Continuer » busy until a reload (#709).
      const names = new Set(chosen.map((c) => c.name))
      setProgress((all) => Object.fromEntries(Object.entries(all).filter(([n]) => !names.has(n))))
      abort.current = null
      waiting.current = false
    }
    setErrors({})
    const data = new FormData(form)
    for (const { name, uploaded } of uploads) carry(data, name, uploaded)
    for (const name of names) {
      const known = filed.current[name]
      if (known && known.file === files[name]) data.set(`${name}.filed`, known.id)
    }
    return data
  }
  const sending = Object.keys(progress).length > 0
  const of = (name: string): FileDocument => ({
    file: files[name] ?? null,
    take: (chosen) => take(name, chosen),
    sending: name in progress,
    progress: progress[name] ?? 0,
    error: errors[name] ?? null,
    cancel: () => abort.current?.abort(),
  })
  return { of, prepare, settle, files, sending }
}

/**
 * Sends the step's form by `submit` once its documents are at `core` (« Continuer »), outside
 * React's form action so the rows' bars move while the bytes go.
 */
export function useSubmitWithDocuments(
  docs: ReturnType<typeof useFileDocuments>,
  state: Answer,
  submit: (form: FormData) => void,
) {
  const { settle } = docs
  useEffect(() => settle(state), [state, settle])
  return async (form: HTMLFormElement) => {
    const data = await docs.prepare(form)
    if (data) startTransition(() => submit(data))
  }
}
