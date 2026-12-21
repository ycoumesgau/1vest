'use client'

import type { Locale } from '@1vest/i18n'
import { Toast, Toasts } from '@1vest/ui'
import { useEffect, useState } from 'react'

/**
 * « Envoyé à … pour confirmation. Il est prévenu par e-mail. » (D2 v173 `PAR-26-suite` state 1):
 * a toast with no action, gone after 6 seconds or by « Fermer » (D2 v179 16 b). `param` leaves
 * the address at once, so that a reload or a link copied does not show it again; the page is
 * not read anew for it.
 */
export function AidSentToast({
  text,
  param,
  locale,
}: {
  text: string
  param: string
  locale: Locale
}) {
  const [open, setOpen] = useState(true)
  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.has(param)) {
      url.searchParams.delete(param)
      window.history.replaceState(null, '', `${url.pathname}${url.search}`)
    }
    const timer = window.setTimeout(() => setOpen(false), 6000)
    return () => window.clearTimeout(timer)
  }, [param])
  if (!open) return null
  return (
    <Toasts>
      <Toast icon="check-circle" onClose={() => setOpen(false)} locale={locale}>
        {text}
      </Toast>
    </Toasts>
  )
}
