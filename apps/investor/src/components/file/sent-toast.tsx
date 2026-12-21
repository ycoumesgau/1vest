'use client'

import type { Locale } from '@1vest/i18n'
import { Toast, Toasts } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

/**
 * « Votre dossier est envoyé. » on the home a confirmed file lands on (D1 v206
 * `AccueilDossierEnvoye`), until closed; closing it drops `?dossier=envoye`, so that a reload
 * does not say it again. « Modification annulée. » on INV-101 likewise (#974, `page`).
 */
export function SentToast({
  text,
  page = '/',
  locale,
}: {
  text: string
  /** The page it is on, which closing reloads without its query. */
  page?: string
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(true)
  return (
    <Toasts>
      {open && (
        <Toast
          icon="check-circle"
          onClose={() => {
            setOpen(false)
            router.replace(page, { scroll: false })
          }}
          locale={locale}
        >
          {text}
        </Toast>
      )}
    </Toasts>
  )
}
