'use client'

import type { Locale } from '@1vest/i18n'
import { type IconName, List, ListItem, Prose, SidePanel } from '@1vest/ui'
import {
  type AnchorHTMLAttributes,
  createContext,
  type MouseEvent,
  useContext,
  useState,
} from 'react'

/**
 * INV-104 « Informations légales » (D1 v219 `InformationsLegales`, `MInformationsLegales`): four
 * rows, each opening its page in a side panel, a sheet below 600 px, without leaving the space.
 * Each row is a link to the public page first, so that it works before any script.
 */

export type LegalPage = { href: string; icon: IconName; title: string; meta: string; body: string }

const Opener = createContext<(href: string) => void>(() => undefined)

/** The row's link: it opens the panel in place of the page it names. */
function PanelLink({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  const open = useContext(Opener)
  return (
    <a
      href={href}
      aria-haspopup="dialog"
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event)
        if (event.metaKey || event.ctrlKey || event.shiftKey || !href) return
        event.preventDefault()
        open(href)
      }}
      {...rest}
    />
  )
}

export function LegalPages({ pages, locale }: { pages: LegalPage[]; locale: Locale }) {
  const [open, setOpen] = useState<string | null>(null)
  const page = pages.find((p) => p.href === open)
  return (
    <Opener.Provider value={setOpen}>
      <List>
        {pages.map((p) => (
          <ListItem
            key={p.href}
            href={p.href}
            linkAs={PanelLink}
            icon={p.icon}
            title={p.title}
            meta={p.meta}
          />
        ))}
      </List>
      <SidePanel
        open={page !== undefined}
        onClose={() => setOpen(null)}
        title={page?.title ?? ''}
        locale={locale}
      >
        {page && (
          <Prose locale={locale}>
            <p>{page.body}</p>
          </Prose>
        )}
      </SidePanel>
    </Opener.Provider>
  )
}
