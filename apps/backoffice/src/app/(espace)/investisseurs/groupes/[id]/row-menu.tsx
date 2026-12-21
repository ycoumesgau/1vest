'use client'

import { IconButton, type IconName, Menu, type MenuEntry } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { resendInvitation } from './actions'

/** An entry of a row's menu: a page to open, or « Renvoyer l'invitation ». */
export type RowEntry = {
  label: string
  icon: IconName
  danger?: boolean
} & ({ href: string } | { resend: { groupId: string; invitationId: string } })

/**
 * « ⋯ » of a row of « Personnes et accès » (D3 v226 `BO-32-groupe-etats` 2) and its menu, beside
 * the button: each entry opens its page, « Renvoyer l'invitation » sends it from here. Escape or a
 * click away closes it; Escape gives the focus back to « ⋯ ».
 */
export function RowMenu({ label, entries }: { label: string; entries: RowEntry[] }) {
  const [open, setOpen] = useState(false)
  const [, start] = useTransition()
  const router = useRouter()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return
      if (event instanceof MouseEvent && box.current?.contains(event.target as Node)) return
      setOpen(false)
      if (event instanceof KeyboardEvent)
        box.current?.querySelector<HTMLElement>('button[aria-haspopup="menu"]')?.focus()
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', away)
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', away)
    }
  }, [open])
  const items: MenuEntry[] = entries.map((entry) => ({
    label: entry.label,
    icon: entry.icon,
    danger: entry.danger,
    onSelect: () => {
      setOpen(false)
      if ('href' in entry) router.push(entry.href)
      else start(() => resendInvitation(entry.resend.groupId, entry.resend.invitationId))
    },
  }))
  return (
    <div className="bo-grp-more" ref={box}>
      <IconButton
        icon="more"
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      />
      {open && (
        <div className="bo-grp-menu">
          <Menu label={label} items={items} />
        </div>
      )}
    </div>
  )
}
