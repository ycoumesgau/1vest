'use client'

import type { Locale } from '@1vest/i18n'
import { Button, SegmentedControl, Select, Toast, Toasts } from '@1vest/ui'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState, useTransition } from 'react'
import type { MarkAllAnswer } from './actions'

/**
 * BO-10's filters (D3 v238 `BO-10-notifications-page` and state 5): « Toutes » or « Non lues »,
 * one category, each kept in the address; « Tout marquer comme lu » marks the unread lines of the
 * view and says how many, and shows only while one is left to mark.
 */
export function NotificationFilters({
  showUnread,
  category,
  categories,
  canMark,
  markAllRead,
  texts,
  locale,
}: {
  showUnread: boolean
  category: string | null
  categories: { value: string; label: string }[]
  canMark: boolean
  markAllRead: (category: string | null) => Promise<MarkAllAnswer>
  texts: {
    shown: string
    all: string
    unread: string
    category: string
    allCategories: string
    markAll: string
    marked: { one: string; many: string }
    failed: string
  }
  locale: Locale
}) {
  const router = useRouter()
  const path = usePathname()
  const query = useSearchParams()
  const [moving, start] = useTransition()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [done, setDone] = useState<number | null>(null)
  const go = (name: string, value: string | null) => {
    const next = new URLSearchParams(query.toString())
    if (value) next.set(name, value)
    else next.delete(name)
    next.delete('pages')
    const search = next.toString()
    start(() => router.replace(search ? `${path}?${search}` : path, { scroll: false }))
  }
  const markAll = async () => {
    setBusy(true)
    setFailed(false)
    const answer = await markAllRead(category).catch((): MarkAllAnswer => ({ ok: false }))
    setBusy(false)
    if (!answer.ok) return setFailed(true)
    setDone(answer.count)
    router.refresh()
  }
  return (
    <>
      <div className="bo-notif__bar" aria-busy={moving || undefined}>
        <div className="bo-notif__filters">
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
            className="bo-notif__category"
            label={texts.category}
            value={category ?? ''}
            options={[{ value: '', label: texts.allCategories }, ...categories]}
            onChange={(event) => go('categorie', event.target.value || null)}
            locale={locale}
          />
        </div>
        {canMark && (
          <Button variant="tertiary" size="sm" busy={busy} onClick={() => void markAll()}>
            {texts.markAll}
          </Button>
        )}
      </div>
      {failed && (
        <p className="iv-t-footnote bo-notif__refused" role="alert">
          {texts.failed}
        </p>
      )}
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
