'use client'

import { FILL_BLOCK_EVENT } from '@1vest/ui'
import { useCallback, useEffect, useRef, useState } from 'react'

export type Save = (
  data: Record<string, unknown>,
  /** #335: the piece whose reading this save accepts as proposed. */
  options?: { readingOf?: string },
) => Promise<
  { ok: true; at: string } | { ok: false; status: number; fields?: Record<string, string> }
>

export type SaveView = {
  state: 'saving' | 'saved' | 'error'
  /** When the block was last saved (ISO), for « Enregistré à … ». */
  at: string | null
  /** The fields `core` refused, by path, on the last save. */
  fields: Record<string, string>
}

/** How long the step waits after the last change before it saves (everything is saved as it goes). */
export const SAVE_DELAY = 600

/**
 * A block saved in place, by its kind (`detail.kind`): INV-106 counts the block it was opened to
 * change as treated once one of her saves lands (#958), without reading the file again, and puts
 * its point back when the save left a required field empty (`detail.complete` false, #974).
 */
export const BLOCK_SAVED_EVENT = 'inv:block-saved'

/**
 * A block of the file as a step edits it (INV-41 to INV-45): every change is kept on screen at
 * once and saved whole a moment after the last one (`core` takes the whole block), so nothing
 * typed is lost; a failure says so, with « Réessayer ».
 */
export function useBlock(
  initial: Record<string, unknown>,
  save: Save,
  savedAt: string | null,
  {
    unsaved = false,
    kind,
    complete,
  }: {
    /** The step shows a value it proposes (a country from the address): « Continuer » saves it. */
    unsaved?: boolean
    /** The block's kind, which takes the guide's example of it (DL-08, `FILL_BLOCK_EVENT`). */
    kind?: string
    /** Whether the data saved holds every field required, told with `BLOCK_SAVED_EVENT`. */
    complete?: (data: Record<string, unknown>) => boolean
  } = {},
) {
  const [data, setData] = useState(initial)
  const [view, setView] = useState<SaveView>({ state: 'saved', at: savedAt, fields: {} })
  const latest = useRef(initial)
  // #335: the piece whose reading the data waiting accepts; any later change drops it.
  const reading = useRef<string | null>(null)
  const dirty = useRef(unsaved)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    timer.current = undefined
    setView((v) => ({ ...v, state: 'saving' }))
    try {
      const sent = latest.current
      const readingOf = reading.current
      const answer = await (readingOf ? save(sent, { readingOf }) : save(sent))
      if (answer.ok && latest.current === sent) {
        dirty.current = false
        reading.current = null
      }
      if (answer.ok && kind)
        window.dispatchEvent(
          new CustomEvent(BLOCK_SAVED_EVENT, {
            detail: complete ? { kind, complete: complete(sent) } : { kind },
          }),
        )
      setView((v) =>
        answer.ok
          ? { state: 'saved', at: answer.at, fields: {} }
          : { ...v, state: 'error', fields: answer.fields ?? {} },
      )
      return answer.ok
    } catch {
      setView((v) => ({ ...v, state: 'error' }))
      return false
    }
  }, [save, kind, complete])

  const change = useCallback(
    (
      next: Record<string, unknown>,
      /** The piece whose reading `next` holds as proposed (#335). */
      readingOf?: string,
    ) => {
      latest.current = next
      reading.current = readingOf ?? null
      dirty.current = true
      setData(next)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(), SAVE_DELAY)
    },
    [flush],
  )

  /** Saves what waits now (« Continuer »): true when the block is saved. */
  const settle = useCallback(
    async () =>
      !dirty.current && timer.current === undefined && view.state === 'saved' ? true : flush(),
    [flush, view.state],
  )

  // « Remplir avec un exemple » (DL-08): the guide's values over hers, as if typed, saved as
  // typing saves; a piece already named in the block (its document) is kept.
  useEffect(() => {
    if (!kind) return
    const take = (event: Event) => {
      const given = (event as CustomEvent<{ kind?: unknown; data?: unknown }>).detail
      if (given?.kind !== kind || !isRecord(given.data)) return
      const next: Record<string, unknown> = { ...latest.current }
      for (const [key, value] of Object.entries(given.data)) {
        const was = next[key]
        next[key] = isRecord(was) && isRecord(value) ? { ...was, ...value } : value
      }
      change(next)
    }
    window.addEventListener(FILL_BLOCK_EVENT, take)
    return () => window.removeEventListener(FILL_BLOCK_EVENT, take)
  }, [kind, change])

  useEffect(() => () => clearTimeout(timer.current), [])
  return { data, change, view, retry: flush, settle }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
