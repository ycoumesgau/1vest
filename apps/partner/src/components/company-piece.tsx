'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { FileDrop, FileRow, StatusBanner } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { dropCompanyPiece } from '../app/(parcours)/clients/[id]/societe/actions'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../lib/upload'
import { prepareFileDocument } from '../lib/upload-actions'
import { sendToCore } from './send-to-core'

type Trouble = 'content' | 'limit' | 'closed' | 'upload'

const UPLOAD_TROUBLE: Record<string, Trouble> = {
  daily_cap: 'limit',
  limit: 'limit',
  content: 'content',
  too_large: 'content',
  closed: 'closed',
}

const TROUBLE: Record<Trouble, MessageKey> = {
  content: 'partner.company.piece.error.content',
  limit: 'partner.company.piece.error.limit',
  closed: 'partner.company.piece.error.closed',
  upload: 'partner.company.piece.error.upload',
}

/**
 * A piece of the company's file the adviser drops (« Pièce d'abord », D2 v198
 * `PAR-22-societe-etats`): its zone, then its row while the bytes go to `core` and while it is
 * filed on its item (and read, for a RIB); the step is read again once it is there. A refusal
 * says why under the zone, which comes back.
 */
export function CompanyPieceDrop({
  clientId,
  companyId,
  fileId,
  itemId,
  step,
  title,
  hint,
  reading,
  locale,
}: {
  clientId: string
  companyId: string
  fileId: string
  itemId: string
  step: 'ownership' | 'people' | 'funds'
  title: string
  hint: string
  /** The row's words while `core` files and reads it. */
  reading: string
  locale: Locale
}) {
  const router = useRouter()
  const [going, setGoing] = useState<{
    name: string
    phase: 'sending' | 'reading'
    progress: number
  } | null>(null)
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const abort = useRef<AbortController | null>(null)
  const take = async (files: File[]) => {
    const chosen = files[0]
    if (!chosen) return
    setTrouble(null)
    setGoing({ name: chosen.name, phase: 'sending', progress: 0 })
    const controller = new AbortController()
    abort.current = controller
    const uploaded = await sendToCore(
      chosen,
      { holderId: companyId, investorFileId: fileId },
      prepareFileDocument,
      { current: null },
      {
        progress: (pct) => setGoing({ name: chosen.name, phase: 'sending', progress: pct }),
        signal: controller.signal,
      },
    )
    abort.current = null
    if ('error' in uploaded) {
      setGoing(null)
      if (uploaded.error !== 'cancelled') setTrouble(UPLOAD_TROUBLE[uploaded.error] ?? 'upload')
      return
    }
    setGoing({ name: chosen.name, phase: 'reading', progress: 100 })
    const answer = await dropCompanyPiece({ clientId, companyId, itemId, step, uploaded }).catch(
      () => ({ ok: false, error: 'failed' as const }),
    )
    setGoing(null)
    if (!answer.ok) {
      setTrouble(!answer.error || answer.error === 'failed' ? 'upload' : answer.error)
      return
    }
    router.refresh()
  }
  return (
    <>
      {going ? (
        <FileRow
          name={going.name}
          state={going.phase}
          progress={going.progress}
          message={going.phase === 'reading' ? reading : undefined}
          onCancel={() => abort.current?.abort()}
          locale={locale}
        />
      ) : (
        <FileDrop
          title={title}
          overTitle={t('partner.company.piece.over', locale)}
          hint={hint}
          accept={ACCEPTED_DOCUMENTS.join(',')}
          maxBytes={MAX_DOCUMENT_BYTES}
          onFiles={(files) => void take(files)}
          locale={locale}
        />
      )}
      {trouble && (
        <StatusBanner tone="error" wide>
          {t(TROUBLE[trouble], locale)}
        </StatusBanner>
      )}
    </>
  )
}
