'use client'

import type { Locale } from '@1vest/i18n'
import {
  BottomSheet,
  Button,
  Check,
  IconButton,
  SegmentedControl,
  Select,
  Toast,
  Toasts,
} from '@1vest/ui'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState, useTransition } from 'react'

/**
 * PAR-11's filters (D2 v144 « PAR-11 » and its states): « Toutes » or « Non lues », one category,
 * each kept in the address; « Tout marquer comme lu » marks the unread lines shown, says how many
 * (state 2), and the filter stays. Under 600 px the category opens from the filter's button.
 */
export function NotificationFilters({
  unread,
  showUnread,
  category,
  categories,
  texts,
  locale,
  markAllRead,
  canMark,
}: {
  unread: number
  showUnread: boolean
  category: string | null
  categories: { value: string; label: string }[]
  texts: {
    shown: string
    all: string
    unread: string
    category: string
    allCategories: string
    filter: string
    markAll: string
    marked: { one: string; many: string }
    failed: string
  }
  locale: Locale
  /** Marks every unread line of the category (or of all) in `core`, beyond the pages shown. */
  /** Whether an unread line is left to mark in the view (the bell's count, or the category's). */
  canMark: boolean
  markAllRead: (category: string | null) => Promise<{ ok: true; count: number } | { ok: false }>
}) {
  const router = useRouter()
  const path = usePathname()
  const query = useSearchParams()
  const [moving, start] = useTransition()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [done, setDone] = useState<number | null>(null)
  const [sheet, setSheet] = useState(false)
  const go = (name: string, value: string | null) => {
    const next = new URLSearchParams(query.toString())
    if (value) next.set(name, value)
    else next.delete(name)
    next.delete('pages')
    const search = next.toString()
    start(() => router.replace(search ? `${path}?${search}` : path, { scroll: false }))
  }
  const options = [{ value: '', label: texts.allCategories }, ...categories]
  const markAll = async () => {
    setBusy(true)
    setFailed(false)
    const answer = await markAllRead(category).catch(() => ({ ok: false as const }))
    setBusy(false)
    if (!answer.ok) return setFailed(true)
    setDone(answer.count)
    router.refresh()
  }
  return (
    <>
      <div className="iv-hstack par-notif__bar" aria-busy={moving || undefined}>
        <SegmentedControl
          label={texts.shown}
          value={showUnread ? 'unread' : 'all'}
          options={[
            { value: 'all', label: texts.all },
            { value: 'unread', label: texts.unread },
          ]}
          onChange={(next) => go('vue', next === 'unread' ? 'non-lues' : null)}
        />
        <Select
          className="par-notif__category"
          label={texts.category}
          value={category ?? ''}
          options={options}
          onChange={(event) => go('categorie', event.target.value || null)}
          locale={locale}
        />
        <IconButton
          className="par-notif__filter"
          icon="filter"
          label={texts.filter}
          onClick={() => setSheet(true)}
        />
        <span className="par-notif__grow" />
        {canMark && (
          <Button variant="tertiary" size="sm" busy={busy} onClick={() => void markAll()}>
            {texts.markAll}
          </Button>
        )}
      </div>
      {failed && (
        <p className="iv-t-footnote par-notif__refused" role="alert">
          {texts.failed}
        </p>
      )}
      <BottomSheet
        open={sheet}
        onClose={() => setSheet(false)}
        title={texts.category}
        locale={locale}
      >
        <fieldset className="iv-vstack par-notif__sheet">
          <legend className="iv-sr">{texts.category}</legend>
          {options.map((o) => (
            <Check
              key={o.value || 'all'}
              type="radio"
              name="categorie"
              label={o.label}
              checked={(category ?? '') === o.value}
              onChange={() => {
                setSheet(false)
                go('categorie', o.value || null)
              }}
            />
          ))}
        </fieldset>
      </BottomSheet>
      <Toasts>
        {done !== null && (
          <Toast icon="check-circle" onClose={() => setDone(null)} locale={locale}>
            {(done === 1 ? texts.marked.one : texts.marked.many).replace('{{n}}', String(done))}
          </Toast>
        )}
      </Toasts>
    </>
  )
}
