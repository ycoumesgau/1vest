'use client'

import type { Locale } from '@1vest/i18n'
import { DocumentLine } from '@1vest/portal/documents'
import { type ReactNode, useSyncExternalStore } from 'react'
import { agreementHref } from './agreement-href'

const PHONE = '(max-width: 599.98px)'
const subscribe = (done: () => void) => {
  const media = window.matchMedia(PHONE)
  media.addEventListener('change', done)
  return () => media.removeEventListener('change', done)
}
const usePhone = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )

/**
 * A version of the firm's agreement on PAR-51 (D2 v172): its row, whose title opens the PDF in
 * the viewer (D2 v213 PAR-visionneuse), and « Télécharger », which saves it. Under 600 px its
 * shorter title (D2 v188 `PAR-51-a-venir`, 7 e).
 */
export function AgreementRow({
  id,
  title,
  shortTitle,
  meta,
  status,
  downloadLabel,
  locale,
}: {
  id: string
  title: string
  shortTitle?: string
  meta: ReactNode
  status?: ReactNode
  downloadLabel: string
  locale: Locale
}) {
  const phone = usePhone()
  return (
    <DocumentLine
      href={agreementHref(id)}
      title={phone && shortTitle ? shortTitle : title}
      type="PDF"
      meta={meta}
      status={status}
      downloadLabel={downloadLabel}
      locale={locale}
    />
  )
}
