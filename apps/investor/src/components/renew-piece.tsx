'use client'

import type { Locale } from '@1vest/i18n'
import { Button, StatusBanner } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

/**
 * « Mettre à jour » or « Remplacer la pièce » of the identity document, with no update open yet
 * (D1 `Accueil`, `InfosAJour`, v219 `Dossier`, v228 `MiseAJourRevue`): `core` opens the update
 * first, then INV-106 asks the new piece, in one click. A link would land on INV-106 with nothing open, which sends her back.
 */
export function RenewPiece({
  open,
  href,
  label,
  failed,
  variant = 'secondary',
  locale,
}: {
  open: () => Promise<{ ok: boolean }>
  /** INV-106 « Mise à jour de vos informations ». */
  href: string
  label: string
  /** Said under the button when `core` could not open it (a network or a race). */
  failed: string
  /** `link`: a footnote link, as the journey's INV-50 draws « Mettre à jour » (D1 `InfosAJour`). */
  variant?: 'primary' | 'secondary' | 'link'
  locale: Locale
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState(false)
  const go = () =>
    start(async () => {
      setError(false)
      const done = await open().catch(() => ({ ok: false }))
      if (!done.ok) return setError(true)
      router.push(href)
    })
  return (
    <>
      {variant === 'link' ? (
        <button
          type="button"
          className="iv-link iv-t-footnote"
          aria-busy={pending}
          disabled={pending}
          onClick={go}
        >
          {label}
        </button>
      ) : (
        <Button variant={variant} size="sm" busy={pending} onClick={go}>
          {label}
        </Button>
      )}
      <span aria-live="polite">
        {error && (
          <StatusBanner tone="error" locale={locale}>
            {failed}
          </StatusBanner>
        )}
      </span>
    </>
  )
}
