'use client'

import { type ElementType, Fragment, useId, useRef, useState } from 'react'
import { Button, IconButton } from '../app/actions'
import { Dialog, StatusBanner, Toast, Toasts } from '../app/feedback'
import { SearchField } from '../app/inputs'
import { cx, fill, tx, type WithLocale } from '../core'

/** A conversation of the list: its title, and the hour or date of its last question. */
export type ConversationRow = {
  id: string
  title: string
  /** « 09:41 », « 24/11 », « 18/11/2026 », with « · vidéo » for a video session. */
  when: string
  href: string
}

/** The rows of one day: « Aujourd'hui », « Hier », « Cette semaine », « Plus ancien ». */
export type ConversationGroup = { heading: string; rows: ConversationRow[] }

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * ConversationList (D0 v103, #446): a person's conversations with the assistant, in the three
 * applications: find one, open it, start one, delete one. The copilot's list of the back office
 * (D3 v148 `bo-convs`), lifted.
 *
 * A `nav` named by its title (`h2`, « Conversations » in the back office, « Vos conversations »
 * elsewhere) with « Nouvelle »; `searchable`, a field that filters at each key, accents aside, and
 * says the count politely; then each day, an `h3` that names its list. A row is the link (44 px at
 * least, `aria-current="page"` on the open one) and, out of the link, « Supprimer la conversation
 * « … » », shown on hover and focus in place of the hour (always, on a phone). In the foot,
 * `note`, the application's sentence on how long conversations are kept.
 *
 * `bare` (`.iv-convs--bare`): in a full BottomSheet on a phone, with no box nor title (the sheet
 * has them); « Nouvelle conversation » is then the sheet's foot, not the list's.
 *
 * States: none (`__none`, « Aucune conversation pour l'instant. »), a search with no result
 * (`__none`, `role="status"`, « Effacer la recherche »). `onDelete` asks first, in a Dialog (« La
 * suppression ne s'annule pas. »); once done, the row goes, a Toast says « Conversation
 * supprimée » and the focus goes to the next row (or « Nouvelle »); refused, an error banner. If
 * it was the open conversation, the application opens a new one. `confirmNote` adds the
 * application's sentence on what a delete keeps (D2 v156: the views pinned to the home).
 */
export function ConversationList({
  title,
  groups,
  current,
  onNew,
  searchable,
  onDelete,
  note,
  confirmNote,
  bare,
  linkAs: As = 'a',
  locale,
}: {
  title: string
  groups: ConversationGroup[]
  /** The open conversation's id. */
  current?: string | null
  onNew?: () => void
  searchable?: boolean
  /** Deletes a conversation once confirmed; false when it was refused. */
  onDelete?: (row: ConversationRow) => Promise<boolean>
  note?: string
  /** The application's sentence after the Dialog's, on what a delete keeps (D2 v156). */
  confirmNote?: string
  bare?: boolean
  /** The link's element (`next/link` in an application). */
  linkAs?: ElementType
} & WithLocale) {
  const id = useId()
  const root = useRef<HTMLElement>(null)
  const [query, setQuery] = useState('')
  const [asked, setAsked] = useState<ConversationRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [failed, setFailed] = useState(false)
  const words = fold(query).split(/\s+/).filter(Boolean)
  const shown = groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => words.every((word) => fold(row.title).includes(word))),
    }))
    .filter((group) => group.rows.length > 0)
  const all = groups.flatMap((group) => group.rows)
  const found = shown.reduce((count, group) => count + group.rows.length, 0)
  const confirm = async () => {
    if (!asked || !onDelete) return
    const order = shown.flatMap((group) => group.rows.map((row) => row.id))
    const next = order[order.indexOf(asked.id) + 1] ?? order[order.indexOf(asked.id) - 1]
    setBusy(true)
    const ok = await onDelete(asked)
    setBusy(false)
    setAsked(null)
    setFailed(!ok)
    setDone(ok)
    if (!ok) return
    // The Dialog gives the focus back as it closes: the row's place is taken after it.
    requestAnimationFrame(() => {
      const target =
        (next &&
          root.current?.querySelector<HTMLElement>(`[data-conversation="${CSS.escape(next)}"]`)) ||
        root.current?.querySelector<HTMLElement>('[data-convs-new]') ||
        root.current
      target?.focus()
    })
  }
  const newButton = onNew && !bare && (
    <Button variant="secondary" size="sm" icon="add" data-convs-new="" onClick={onNew}>
      {tx('ui.convs.new', locale)}
    </Button>
  )
  return (
    <nav
      ref={root}
      tabIndex={-1}
      className={cx(!bare && 'iv-box', 'iv-convs', bare && 'iv-convs--bare')}
      aria-labelledby={bare ? undefined : `${id}-t`}
      aria-label={bare ? title : undefined}
    >
      {!bare && (
        <div className="iv-convs__head">
          <h2 className="iv-box__title" id={`${id}-t`}>
            {title}
          </h2>
          {newButton}
        </div>
      )}
      {failed && (
        <StatusBanner
          tone="error"
          title={tx('ui.convs.failed', locale)}
          onDismiss={() => setFailed(false)}
          locale={locale}
        />
      )}
      {searchable && all.length > 0 && (
        <SearchField
          label={tx('ui.convs.search', locale)}
          aria-label={tx('ui.convs.search.label', locale)}
          value={query}
          onChange={setQuery}
          locale={locale}
        />
      )}
      <p className="iv-sr" role="status">
        {words.length > 0 && found > 0 ? fill(tx('ui.convs.found', locale), { count: found }) : ''}
      </p>
      {all.length === 0 ? (
        <div className="iv-convs__none">
          <p>{tx('ui.convs.none', locale)}</p>
        </div>
      ) : (
        found === 0 && (
          <div className="iv-convs__none" role="status">
            <p>{fill(tx('ui.convs.nomatch', locale), { query: query.trim() })}</p>
            <Button variant="tertiary" size="sm" onClick={() => setQuery('')}>
              {tx('ui.convs.clear', locale)}
            </Button>
          </div>
        )
      )}
      {shown.map((group, g) => (
        <Fragment key={group.heading}>
          <h3 className="iv-convs__group" id={`${id}-g${g}`}>
            {group.heading}
          </h3>
          <ul className="iv-convs__list" aria-labelledby={`${id}-g${g}`}>
            {group.rows.map((row) => (
              <li key={row.id} className="iv-convs__row">
                <As
                  className="iv-convs__link"
                  href={row.href}
                  aria-current={row.id === current ? 'page' : undefined}
                  data-conversation={row.id}
                >
                  <span className="iv-convs__t">{row.title}</span>
                  <span className="iv-convs__h">{row.when}</span>
                </As>
                {onDelete && (
                  <IconButton
                    icon="delete"
                    className="iv-convs__del"
                    label={fill(tx('ui.convs.delete', locale), { title: row.title })}
                    onClick={() => setAsked(row)}
                  />
                )}
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
      {note && <p className="iv-convs__note">{note}</p>}
      <Dialog
        open={asked !== null}
        onClose={() => !busy && setAsked(null)}
        role="alertdialog"
        title={tx('ui.convs.confirm.title', locale)}
        actions={
          <>
            <Button key="cancel" variant="tertiary" disabled={busy} onClick={() => setAsked(null)}>
              {tx('ui.convs.confirm.cancel', locale)}
            </Button>
            <Button key="delete" variant="danger" disabled={busy} onClick={() => void confirm()}>
              {tx('ui.convs.confirm.delete', locale)}
            </Button>
          </>
        }
        locale={locale}
      >
        <p>
          {fill(tx('ui.convs.confirm.body', locale), { title: asked?.title ?? '' })}
          {confirmNote && ` ${confirmNote}`}
        </p>
      </Dialog>
      <Toasts>
        {done && (
          <Toast
            title={tx('ui.convs.deleted', locale)}
            onClose={() => setDone(false)}
            locale={locale}
          />
        )}
      </Toasts>
    </nav>
  )
}
