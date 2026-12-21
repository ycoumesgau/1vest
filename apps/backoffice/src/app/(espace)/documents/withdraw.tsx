'use client'

import type { Locale } from '@1vest/i18n'
import { Dialog, Icon, Menu, type MenuEntry, StatusBanner, TextArea } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react'
import { formatsOf } from '../../../lib/formats'
import { withdrawDocument } from './actions'
import { usePhone } from './depot/cancel'
import { keepRefs } from './refs'

/** What the dialog says of the document, worded by the page (D3 v202 `BO-70-retirer`). */
export type WithdrawnLine = {
  id: string
  title: string
  fileName: string | null
  /** « Rattaché à Gaspard Lemarié, SOUS-2026-00033. » */
  attached: string
  /** « Publié le 10/11/2026 par Sarah B. » */
  published: string
  /** « Qui ne le voit plus ». */
  who: string
}

const REASON_MAX = 300

/**
 * « Actions » of a line of BO-70 (D3 v202 `BO-70-retrait-etats` 1, 6, 7): « Ouvrir le document »,
 * « Voir dans le journal d'audit » for who reads it, then, apart and in red, « Retirer le
 * document » for the middle office, on a published document only. Who may not withdraw does not
 * see the entry: no greyed action, no message.
 */
export function RowActions({
  line,
  withdrawn,
  mayWithdraw,
  audit,
  done,
  locale,
}: {
  line: WithdrawnLine
  withdrawn: boolean
  mayWithdraw: boolean
  /** The audit log's address for this document; null for who does not read the log. */
  audit: string | null
  /** The list's address after the withdrawal, with its toast. */
  done: string
  locale: Locale
}) {
  const say = useMemo(() => formatsOf(locale).say, [locale])
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  // Fixed under its button, out of the table's scrolling region, which would cut it (v202 state 1).
  const [at, setAt] = useState<{ top: number; right: number } | null>(null)
  useEffect(() => {
    if (!open) return
    const shut = () => setOpen(false)
    window.addEventListener('resize', shut)
    window.addEventListener('scroll', shut, true)
    return () => {
      window.removeEventListener('resize', shut)
      window.removeEventListener('scroll', shut, true)
    }
  }, [open])
  useEffect(() => {
    if (!open) return
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  const items: MenuEntry[] = [
    {
      label: say('bo.wd.menu.open'),
      icon: 'visibility',
      onSelect: () => {
        close()
        // As the line's own link: the same tab.
        window.location.assign(`/piece/${encodeURIComponent(line.id)}`)
      },
    },
    ...(audit
      ? [
          {
            label: say('bo.wd.menu.audit'),
            icon: 'history' as const,
            onSelect: () => {
              close()
              router.push(audit)
            },
          },
        ]
      : []),
    ...(mayWithdraw && !withdrawn
      ? [
          'separator' as const,
          {
            label: say('bo.wd.menu.withdraw'),
            icon: 'delete' as const,
            danger: true,
            onSelect: () => {
              setOpen(false)
              setAsking(true)
            },
          },
        ]
      : []),
  ]
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) return
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.stopPropagation()
      close()
      return
    }
    const entries = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const at = entries.indexOf(document.activeElement as HTMLElement)
    const to =
      event.key === 'ArrowDown'
        ? (at + 1) % entries.length
        : event.key === 'ArrowUp'
          ? (at - 1 + entries.length) % entries.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? entries.length - 1
              : -1
    if (to < 0) return
    event.preventDefault()
    entries[to]?.focus({ preventScroll: true })
  }
  const label = say(withdrawn ? 'bo.wd.menu.withdrawn' : 'bo.wd.menu', { title: line.title })
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the menu's keys, on its wrapper
    <div className="bo70-actions-cell" ref={box} onKeyDown={keys}>
      <button
        ref={button}
        type="button"
        className="iv-iconbtn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          const r = button.current?.getBoundingClientRect()
          if (r) setAt({ top: r.bottom + 4, right: window.innerWidth - r.right })
          setOpen((o) => !o)
        }}
      >
        <Icon name="more" />
      </button>
      {open && (
        <div
          className="bo70-menu"
          id={menuId}
          style={at ? { top: at.top, right: at.right } : undefined}
        >
          <Menu label={label} items={items} />
        </div>
      )}
      {asking && (
        <WithdrawDialog
          line={line}
          onClose={() => {
            setAsking(false)
            button.current?.focus()
          }}
          done={done}
          locale={locale}
        />
      )}
    </div>
  )
}

/**
 * « Retirer le document ? » (D3 v202 `BO-70-retirer`, a sheet at 390 px `-retirer-390`; states
 * 2 to 4): what the withdrawal does, the reason, required and said at the click, then the list
 * with its toast. A refusal keeps the reason and leaves « Retirer le document » active.
 */
function WithdrawDialog({
  line,
  onClose,
  done,
  locale,
}: {
  line: WithdrawnLine
  onClose: () => void
  done: string
  locale: Locale
}) {
  const say = useMemo(() => formatsOf(locale).say, [locale])
  const router = useRouter()
  const phone = usePhone()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [field, setField] = useState<'required' | 'too_long' | null>(null)
  const [refused, setRefused] = useState<'right' | 'gone' | 'failed' | null>(null)
  const go = async () => {
    // Already withdrawn by someone else: a second click would end on the same refusal.
    if (busy || refused === 'gone') return
    if (!reason.trim()) {
      setField('required')
      return
    }
    setField(null)
    setRefused(null)
    setBusy(true)
    const answer = await withdrawDocument(line.id, reason.trim()).catch(
      () => ({ error: 'failed' }) as const,
    )
    if ('ok' in answer) {
      router.push(done, { scroll: false })
      onClose()
      return
    }
    setBusy(false)
    if (answer.error === 'required' || answer.error === 'too_long') setField(answer.error)
    else setRefused(answer.error)
    // The list behind the dialog drops the line someone else withdrew.
    if (answer.error === 'gone') router.refresh()
  }
  return (
    <Dialog
      open
      wide
      stack
      onClose={onClose}
      title={say('bo.wd.title')}
      locale={locale}
      actions={
        <>
          {/* « Annuler » stays active while it runs (state 3): the list follows the answer. */}
          <button type="button" className="iv-button iv-button--tertiary" onClick={onClose}>
            {say('bo.wd.cancel')}
          </button>
          <button
            type="button"
            className="iv-button iv-button--danger"
            aria-disabled={busy || refused === 'gone' || undefined}
            onClick={() => void go()}
          >
            {busy && <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />}
            {say(busy ? 'bo.wd.busy' : 'bo.wd.go')}
          </button>
        </>
      }
    >
      {refused && (
        <StatusBanner tone="error" title={say('bo.wd.refused.title')} locale={locale}>
          {say(`bo.wd.refused.${refused}`)}
        </StatusBanner>
      )}
      <p>
        <b>{line.title}</b>
        {keepRefs(
          `${line.fileName ? say('bo.wd.summary.file', { file: line.fileName }) : say('bo.wd.summary.end')} ${line.attached} ${line.published}`,
        )}
      </p>
      <dl className={phone ? 'iv-kv iv-kv--stacked' : 'iv-kv'}>
        <dt>{say('bo.wd.who.label')}</dt>
        <dd>{line.who}</dd>
        <dt>{say('bo.wd.stays.label')}</dt>
        <dd>{say(phone ? 'bo.wd.stays.short' : 'bo.wd.stays')}</dd>
        <dt>{say('bo.wd.told.label')}</dt>
        <dd>{say('bo.wd.told')}</dd>
      </dl>
      <TextArea
        label={say('bo.wd.reason')}
        help={say('bo.wd.reason.help')}
        error={field ? say(`bo.wd.reason.${field}`) : undefined}
        keepHelp={field !== null}
        value={reason}
        onChange={(next) => {
          setReason(next)
          if (field === 'required' && next.trim()) setField(null)
        }}
        maxLength={REASON_MAX}
        rows={phone ? 4 : 3}
        className="bo-fill"
        locale={locale}
      />
      <p className="bo-sub">{say('bo.wd.note')}</p>
    </Dialog>
  )
}
