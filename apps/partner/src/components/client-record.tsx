'use client'

import type { Locale } from '@1vest/i18n'
import { AppTabsNav, Button, Dialog, IconButton, Menu } from '@1vest/ui'
import NextLink from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { AttachDialog, type AttachProps } from './household-attach'

/** The tabs of a client's record (PAR-21): the current one by the address. */
export function ClientTabs({
  label,
  tabs,
  locale,
}: {
  label: string
  tabs: { href: string; label: string; said?: string; dot?: boolean | 'error' }[]
  locale: Locale
}) {
  const path = usePathname()
  const base = tabs[0]?.href ?? ''
  return (
    <AppTabsNav
      label={label}
      linkAs={NextLink}
      space="client"
      tabs={tabs.map(({ dot, ...tab }) => ({
        ...tab,
        current: tab.href === base ? path === base : path.startsWith(tab.href),
        ...(dot ? { dot: dot === 'error' ? ('error' as const) : ('info' as const) } : {}),
      }))}
      locale={locale}
    />
  )
}

/**
 * « Autres actions » (PAR-21 state 2): « Changer de cabinet » opens the dialog of state 3,
 * shown and not carried out.
 */
export function MoreActions({
  labels,
  attach,
  addCompany,
  locale,
}: {
  labels: { more: string; changeFirm: string; body: string; contact: string; close: string }
  /** « Ajouter une société » (D2 v153 PAR-21 · États, state 2): PAR-22 for this client. */
  addCompany?: { label: string; href: string } | null
  /** « Rattacher à un foyer » (D2 v150 state 3), for a person of the firm. */
  attach?: (AttachProps & { label: string }) | null
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [dialog, setDialog] = useState(false)
  const [joining, setJoining] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return
      if (event instanceof MouseEvent && box.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', away)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', away)
    }
  }, [open])
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [open])
  return (
    <div className="par-more" ref={box}>
      <IconButton
        icon="more"
        label={labels.more}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      />
      {open && (
        <div className="par-more__menu">
          <Menu
            label={labels.more}
            items={[
              ...(addCompany
                ? [
                    {
                      label: addCompany.label,
                      onSelect: () => {
                        setOpen(false)
                        router.push(addCompany.href)
                      },
                    },
                  ]
                : []),
              ...(attach
                ? [
                    {
                      label: attach.label,
                      onSelect: () => {
                        setOpen(false)
                        setJoining(true)
                      },
                    },
                  ]
                : []),
              {
                label: labels.changeFirm,
                onSelect: () => {
                  setOpen(false)
                  setDialog(true)
                },
              },
            ]}
          />
        </div>
      )}
      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title={labels.changeFirm}
        actions={
          <Button variant="secondary" onClick={() => setDialog(false)}>
            {labels.close}
          </Button>
        }
        locale={locale}
      >
        <p>{labels.body}</p>
        <p>{labels.contact}</p>
      </Dialog>
      {attach && (
        <AttachDialog
          attach={attach}
          open={joining}
          onClose={() => setJoining(false)}
          locale={locale}
        />
      )}
    </div>
  )
}
