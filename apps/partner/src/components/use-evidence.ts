'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { EvidenceAnswer } from '../app/(parcours)/souscriptions/[id]/remplir/actions'
import type { Proposal } from '../lib/fill'
import { prepareDocument } from '../lib/upload-actions'
import { sendToCore } from './send-to-core'

type Drop = (input: {
  id: string
  uploaded?: unknown
  documentId?: string
}) => Promise<EvidenceAnswer>

const keep = async () => undefined

export type EvidencePhase = 'sending' | 'reading' | 'done' | 'error'

/**
 * The evidence of « Remplir pour le client » (#239, D2 PAR-33-remplir), the document first: its
 * bytes go from the browser to `core` as soon as it is dropped, it is filed on the order, then
 * read, and what the reading proposes comes to `onRead` to prefill the answers. A new drop, a
 * removal or a cancel lets go of what was under way: an answer of an earlier turn is not taken.
 */
export function useEvidence(
  place: { holderId: string; subscriptionId: string },
  drop: Drop,
  onRead: (reading: Proposal) => void,
  /** Withdraws an evidence filed and let go (« Retirer le document »). */
  withdraw: (input: { documentId: string }) => Promise<void> = keep,
) {
  const [file, setFile] = useState<File | null>(null)
  const [phase, setPhase] = useState<EvidencePhase | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [capped, setCapped] = useState(false)
  const [documentId, setDocumentId] = useState<string | null>(null)
  const [reading, setReading] = useState<(Proposal & { read: number }) | null>(null)
  const [unread, setUnread] = useState<'unavailable' | 'readings' | 'failed' | null>(null)
  const turn = useRef(0)
  /** The evidence filed in hand: withdrawn when it is let go before « Enregistrer ». */
  const filed = useRef<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const told = useRef(onRead)
  const letGoRef = useRef(withdraw)
  useEffect(() => {
    told.current = onRead
    letGoRef.current = withdraw
  })
  // Leaving the page (the rail, the browser's back) lets go of what was under way, as « Retirer
  // le document » does: an evidence filed and not saved does not stay on the order. A saving
  // also draws the form again (`FillForm`'s key): the evidence it gave an origin is then final,
  // and core refuses its withdrawal (409), which is left be.
  useEffect(
    () => () => {
      turn.current += 1
      abort.current?.abort()
      const id = filed.current
      filed.current = null
      if (id) void letGoRef.current({ documentId: id }).catch(() => undefined)
    },
    [],
  )

  const reset = useCallback(() => {
    setFile(null)
    setPhase(null)
    setProgress(0)
    setError(null)
    setDocumentId(null)
    setReading(null)
    setUnread(null)
  }, [])

  /** Reads the evidence filed (`documentId`) or files the bytes sent first, then reads. */
  const read = useCallback(
    async (mine: number, input: { uploaded: unknown } | { documentId: string }) => {
      setPhase('reading')
      const answer = await drop({
        id: place.subscriptionId,
        ...input,
      }).catch((): EvidenceAnswer => ({ ok: false, error: 'plain' }))
      if (mine !== turn.current) {
        // Let go while it was filed and read: it does not stay on the order.
        if (answer.ok) void withdraw({ documentId: answer.documentId }).catch(() => undefined)
        return
      }
      if (!answer.ok) {
        setError(answer.error)
        setPhase('error')
        return
      }
      filed.current = answer.documentId
      setDocumentId(answer.documentId)
      setReading(answer.reading)
      setUnread(answer.unread ?? null)
      setPhase('done')
      if (answer.reading) told.current(answer.reading)
    },
    [drop, place.subscriptionId, withdraw],
  )

  /** The evidence filed in hand, withdrawn as it is let go. */
  const letGo = useCallback(() => {
    const id = filed.current
    filed.current = null
    if (id) void withdraw({ documentId: id }).catch(() => undefined)
  }, [withdraw])

  const take = useCallback(
    async (files: File[]) => {
      const mine = ++turn.current
      letGo()
      abort.current?.abort()
      abort.current = null
      reset()
      setCapped(false)
      const chosen = files[0]
      if (!chosen) return
      setFile(chosen)
      setPhase('sending')
      const controller = new AbortController()
      abort.current = controller
      const uploaded = await sendToCore(
        chosen,
        place,
        prepareDocument,
        { current: null },
        {
          progress: (pct) => {
            if (mine === turn.current) setProgress(pct)
          },
          signal: controller.signal,
        },
      )
      if (mine !== turn.current) return
      abort.current = null
      if ('error' in uploaded) {
        // The day's cap (D0 v95): the file did not go, the zone comes back under the banner.
        if (uploaded.error === 'daily_cap') {
          reset()
          setCapped(true)
        } else if (uploaded.error === 'cancelled') reset()
        else {
          setError(uploaded.error)
          setPhase('error')
        }
        return
      }
      await read(mine, { uploaded })
    },
    [place, read, reset, letGo],
  )

  const remove = useCallback(() => {
    turn.current += 1
    abort.current?.abort()
    abort.current = null
    letGo()
    reset()
  }, [reset, letGo])

  /** A reading that did not happen, tried again on the evidence already filed. */
  const retry = useCallback(() => {
    // Offered only on an evidence filed and unread (state c), so its id is in hand.
    if (!documentId) return
    void read(++turn.current, { documentId })
  }, [documentId, read])

  return {
    file,
    phase,
    progress,
    error,
    capped,
    dismissCap: () => setCapped(false),
    documentId,
    reading,
    unread,
    take,
    retry,
    /** Lets go of the evidence, wherever it stands (its bytes going, its reading): the zone
     * comes back, and the answers stay as they are. */
    remove,
    busy: phase === 'sending' || phase === 'reading',
  }
}
