'use client'

import type { Locale } from '@1vest/i18n'
import { SidePanel } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'

/**
 * A read-only panel opened by the page's address (`?rachat=…`, D2 v182 `PAR-21-rachat-fin`): the
 * server renders its content, closing goes back to the page without it. The page under it does
 * not change (not modal on a clear backdrop, D0 v117); on a phone it is the full-screen sheet.
 */
export function UrlPanel({
  close,
  title,
  sub,
  failed = false,
  size,
  foot,
  buttons,
  children,
  locale,
}: {
  /** Where closing leads: the page without the panel. */
  close: string
  title: string
  sub?: string
  /** Its read failed (`core` out of reach): the kit's sentence and « Réessayer ». */
  failed?: boolean
  /** The wide panels' size (window − 240 px, 720 to 960 px; D2 v217 state 1). */
  size?: 'wide'
  /** The foot's sentence and buttons (D2 v212 2: why « Renvoyer » is off, « Fermer »). */
  foot?: ReactNode
  buttons?: ReactNode
  children?: ReactNode
  locale: Locale
}) {
  const router = useRouter()
  return (
    <SidePanel
      open
      clear
      onClose={() => router.push(close, { scroll: false })}
      title={title}
      sub={sub}
      size={size}
      foot={foot}
      buttons={buttons}
      state={failed ? 'failed' : 'ready'}
      onRetry={failed ? () => router.refresh() : undefined}
      locale={locale}
    >
      {children}
    </SidePanel>
  )
}
