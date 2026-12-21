'use client'

import type { Locale } from '@1vest/i18n'
import { Toast, Toasts } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

/**
 * « Virement simulé » (D3 v214 `BO-80-ordre-paye`): the transfer simulated from an order's panel
 * paid it in full; in place of the page's banner, until closed. Closing it drops `?fait=`, so that
 * a reload does not say it again.
 */
export function SimulatedToast({
  title,
  text,
  page,
  locale,
}: {
  title: string
  text: string
  /** The page it is on, without `?fait=`, which closing reloads. */
  page: string
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(true)
  return (
    <Toasts>
      {open && (
        <Toast
          title={title}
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
