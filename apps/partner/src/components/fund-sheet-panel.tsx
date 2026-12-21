'use client'

import { type Locale, t } from '@1vest/i18n'
import { Icon, SidePanel } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useState } from 'react'
import './fund-sheet-panel.css'

/**
 * PAR-41 in a wide panel over step 1 of the journey (D2 v211 PAR-volets, states 1 to 3): « Fiche
 * du fonds », the fund and the part under it, an icon to open the fund's page in a new tab, the
 * sheet, and « Revenir à la souscription ». The window's width less 240 px, from 720 to 960 px; a
 * full-screen sheet under 768 px. Escape, the scrim, the cross or the foot close it and give the
 * focus back to the link; the journey's state lives in the address and stays.
 */
export function FundSheetPanel({
  sub,
  page,
  closeTo,
  children,
  locale,
}: {
  /** « 1vest Capital Europe 3 · part A ». */
  sub: string
  /** PAR-41's own page. */
  page: string
  /** Step 1's address without the panel. */
  closeTo: string
  children: ReactNode
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(true)
  return (
    <SidePanel
      open={open}
      onClose={() => {
        setOpen(false)
        router.replace(closeTo, { scroll: false })
      }}
      title={t('partner.fund.panel.title', locale)}
      sub={sub}
      size="wide"
      className="par-fund-panel"
      tools={
        <a
          className="iv-iconbtn"
          href={page}
          target="_blank"
          rel="noopener"
          aria-label={t('partner.fund.panel.open', locale)}
        >
          <Icon name="open-in-new" />
        </a>
      }
      back={t('partner.fund.panel.back', locale)}
      locale={locale}
    >
      <div className="iv-vstack par-fund-panel__sheet">{children}</div>
    </SidePanel>
  )
}
