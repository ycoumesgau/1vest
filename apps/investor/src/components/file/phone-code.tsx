'use client'

import { QrCode } from '@1vest/portal/native/qr'
import { Button, Handover } from '@1vest/ui'
import { useEffect, useRef, useState } from 'react'
import type { CaptureLinkState } from './capture-actions'

/** How often the drop zone asks where its link is: the photo shows « within seconds » (1.13). */
export const POLL_MS = 2000
/** Answers in a row `core` refuses (a session ended, a link a reset removed) before the code goes. */
export const LOST_AFTER = 3

export type PhoneCodeTexts = {
  title: string
  text: string
  qr: string
  waiting: string
  connected: string
  expired: string
  failed: string
  again: string
  /** The row's name of a photo from the phone: « Photo prise avec le téléphone ». */
  photo: string
}

/** What a drop zone needs to hand a piece to the phone (MOB-06): its link, and where it is. */
export type PieceCapture = {
  open: () => Promise<{ ok: true; id: string; path: string } | { ok: false }>
  state: (id: string) => Promise<CaptureLinkState | null>
  texts: PhoneCodeTexts
}

type Shown =
  | { kind: 'opening' }
  | { kind: 'code'; id: string; url: string; connected: boolean }
  | { kind: 'expired' }
  | { kind: 'failed' }
  | { kind: 'received' }

/**
 * « Prendre la photo avec mon téléphone » beside a drop zone (D0 `FileDrop`, « Passage au
 * téléphone »): the QR code of a capture link, « En attente de votre téléphone… », then
 * « Téléphone connecté. En attente de la photo… ». Each photo the phone sends is handed to the
 * zone, the latest last, until the phone says « Terminer » or the link expires; the code then
 * leaves the page. An expired code offers a new one (#785, interim).
 */
export function PhoneCode({
  capture,
  onPhoto,
}: {
  capture: PieceCapture
  /** Each photo filed, by its place in the sitting: 0 is the first, 1 the other face… */
  onPhoto: (documentId: string, index: number) => void
}) {
  const [shown, setShown] = useState<Shown>({ kind: 'opening' })
  const [round, setRound] = useState(0)
  /** The photos already handed to the zone, by place: a retaken one is handed again. */
  const handed = useRef<string[]>([])
  const photo = useRef(onPhoto)
  photo.current = onPhoto
  const source = useRef(capture)
  source.current = capture

  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` asks a new code on « Afficher un nouveau code »
  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let lost = 0
    const follow = async (id: string, url: string) => {
      const now = await source.current.state(id).catch(() => null)
      if (!live) return
      if (!now) {
        lost += 1
        if (lost >= LOST_AFTER) return setShown({ kind: 'failed' })
        timer = setTimeout(() => void follow(id, url), POLL_MS)
        return
      }
      lost = 0
      now.documentIds.forEach((documentId, index) => {
        if (handed.current[index] === documentId) return
        handed.current[index] = documentId
        photo.current(documentId, index)
      })
      if (now.state === 'expired') return setShown({ kind: 'expired' })
      if (now.state === 'finished') return setShown({ kind: 'received' })
      // A photo received hides the code; the zone still takes the next ones until « Terminer ».
      if (now.state === 'received') setShown({ kind: 'received' })
      else setShown({ kind: 'code', id, url, connected: now.state === 'opened' })
      timer = setTimeout(() => void follow(id, url), POLL_MS)
    }
    void source.current
      .open()
      .catch(() => ({ ok: false }) as const)
      .then((link) => {
        if (!live) return
        if (!link.ok) return setShown({ kind: 'failed' })
        handed.current = []
        const url = `${window.location.origin}${link.path}`
        setShown({ kind: 'code', id: link.id, url, connected: false })
        timer = setTimeout(() => void follow(link.id, url), POLL_MS)
      })
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [round])

  const t = capture.texts
  if (shown.kind === 'opening' || shown.kind === 'received') return null
  if (shown.kind === 'expired' || shown.kind === 'failed')
    return (
      <div className="inv-stack inv-gap12">
        <p className="iv-t-footnote inv-flat" role="status">
          {shown.kind === 'expired' ? t.expired : t.failed}
        </p>
        <div>
          <Button
            variant="tertiary"
            size="sm"
            icon="smartphone"
            onClick={() => {
              setShown({ kind: 'opening' })
              setRound((n) => n + 1)
            }}
          >
            {t.again}
          </Button>
        </div>
      </div>
    )
  return (
    <Handover
      title={t.title}
      qr={<QrCode value={shown.url} label={t.qr} />}
      state={
        shown.connected
          ? { kind: 'connected', text: t.connected }
          : { kind: 'waiting', text: t.waiting }
      }
    >
      {t.text}
    </Handover>
  )
}
