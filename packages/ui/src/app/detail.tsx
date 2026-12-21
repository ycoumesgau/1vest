'use client'

import type { MessageKey } from '@1vest/i18n'
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import { dialogSheetMedia, firstField, freeKey, type RowGuard } from '../helpers'
import type { IconName } from '../icons'
import { useLeaving, useMedia } from '../layer'
import { type Unsaved, useUnsavedQuestion } from '../unsaved'
import { IconButton } from './actions'
import { SidePanel } from './feedback'
import { FormActions, type FormSubmit } from './formactions'

/** A neighbour of a detail: its name (« Ordre précédent »); without `onClick`, it is the end. */
export type PanelStep = { label: string; onClick?: () => void }

// The arrows drawn as icons (D0 v82): a font's arrow sat low in its key.
const arrows: Record<string, { icon: IconName; said: MessageKey }> = {
  '↑': { icon: 'arrow-upward', said: 'ui.keys.up' },
  '↓': { icon: 'arrow-downward', said: 'ui.keys.down' },
  '←': { icon: 'arrow-back', said: 'ui.keys.left' },
  '→': { icon: 'arrow-forward', said: 'ui.keys.right' },
}

/**
 * Keys (D0 v58): the keys a detail answers, under it, `p.iv-keys`: each key in a `kbd`, then
 * what it does. An arrow is a 14 px icon centred in its key, `kbd.iv-kbd--icon`, named for
 * screen readers (« Flèche vers le haut », D0 v82).
 */
export function Keys({ keys, locale }: { keys: { keys: string[]; label: string }[] } & WithLocale) {
  return (
    <p className="iv-keys">
      {keys.flatMap((entry) => [
        ...entry.keys.map((key) => {
          const arrow = Object.hasOwn(arrows, key) ? arrows[key] : undefined
          return arrow ? (
            <kbd key={`${entry.label}-${key}`} className="iv-kbd--icon">
              <Icon name={arrow.icon} />
              <span className="iv-sr">{tx(arrow.said, locale)}</span>
            </kbd>
          ) : (
            <kbd key={`${entry.label}-${key}`}>{key}</kbd>
          )
        }),
        <span key={entry.label}>{entry.label}</span>,
      ])}
    </p>
  )
}

/**
 * The head's place of a detail that walks a list (D0 v58): its position (« Ordre 1 sur 8 »), the
 * previous and the next one (`aria-disabled` at the ends), and « Fermer ». Up and down beside a
 * table, left and right in the side by side.
 */
export function PanelNav({
  position,
  positionId,
  previous,
  next,
  closeLabel,
  onClose,
  axis = 'vertical',
}: {
  position: ReactNode
  positionId?: string
  previous: PanelStep
  next: PanelStep
  closeLabel: string
  onClose: () => void
  axis?: 'vertical' | 'horizontal'
}) {
  const step = (
    neighbour: PanelStep,
    icon: 'chevron-up' | 'chevron-down' | 'chevron-left' | 'chevron-right',
  ) => (
    <IconButton
      icon={icon}
      label={neighbour.label}
      aria-disabled={neighbour.onClick ? undefined : true}
      onClick={neighbour.onClick}
    />
  )
  return (
    <div className="iv-sidepanel__nav">
      <span id={positionId}>{position}</span>
      {step(previous, axis === 'vertical' ? 'chevron-up' : 'chevron-left')}
      {step(next, axis === 'vertical' ? 'chevron-down' : 'chevron-right')}
      <IconButton icon="close" label={closeLabel} onClick={onClose} aria-keyshortcuts="Escape" />
    </div>
  )
}

/** A block of a detail (D0 v58): `section.iv-sidepanel__sec`, its 16 px title, a rule between two. */
export function PanelSection({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="iv-sidepanel__sec">
      {title && <h3>{title}</h3>}
      {children}
    </section>
  )
}

export type { Unsaved } from '../unsaved'

/**
 * The walk of a row's detail through its table: all four, or none for a panel with no row
 * (#513).
 */
type RowSteps =
  | {
      /** « Ordre 1 sur 8 ». */
      position: ReactNode
      previous: PanelStep
      next: PanelStep
      /** What ↑ and ↓ do: « changer d'ordre ». */
      keysLabel: string
    }
  | { position?: undefined; previous?: undefined; next?: undefined; keysLabel?: undefined }

/**
 * RowPanel (D0 v58, v62 to v64): the detail of a table's row, never under the table: a SidePanel over
 * it, fixed on the window's right edge from `--iv-sticky-top` down, under the modals; `size`:
 * 720 px `wide` (several blocks), 372 px `narrow` (a short form that leaves what it comments in
 * view, D0 v70), 560 px otherwise. The table stays readable on its left: `aria-modal="false"`, no scrim. The open row carries `aria-current="true"`
 * (DataTable's `open`) and its link `aria-expanded="true"` and `aria-controls` this panel's `id`.
 *
 * - The head: the title and `sub` (the reference and the object), then the position, the
 *   previous and the next row, « Fermer ». The foot: the keys, then the actions; as a row's
 *   form (`submit`), « Annuler » then « Enregistrer », stacked once they do not fit (D0 v71).
 * - ↑ and ↓ go to the neighbouring row while the focus is in the table or in the panel's head;
 *   in its body they scroll it (D0 v63), and the foot says « depuis le tableau ». Escape closes
 *   and gives the focus back to the row. The panel follows the row: its title takes the focus
 *   and says the position. « Annuler » drops the entry and closes without the question (D0 v64).
 * - `unsaved`: an entry is not saved; going to another row or closing asks first « Enregistrer
 *   vos modifications ? » (D0 v62): never closed in silence. Escape in the question keeps the
 *   panel as it was. A move the screen makes itself (a click on another row) goes through
 *   `guard` with `throughGuard`, and asks the same.
 * - `row`: the row's identity. Two rows may share a title (two orders of one investor), and a
 *   title may follow the entry: only another row moves the focus to the title.
 *
 * Without a row (#513, D3 v151 `BO-63-ajouter`: an entry that adds one), `position`, `previous`,
 * `next` and `keysLabel` are left out together: the head holds the title, `sub` and « Fermer »,
 * the foot the actions only; ↑ and ↓ do nothing; Escape in the panel closes it; the title takes
 * the focus as it opens.
 *
 * On a phone a row's detail is a page or a BottomSheet, never this panel.
 */
export function RowPanel({
  id,
  row,
  guard,
  open,
  onClose,
  title,
  sub,
  size,
  position,
  previous,
  next,
  keysLabel,
  of = 'table',
  actions,
  submit,
  unsaved,
  children,
  locale,
}: {
  /** The panel's id, which the open row's link names in `aria-controls`. */
  id: string
  /** The open row's key. */
  row: string | number
  /** Filled while open with the question about an unsaved entry, for the screen's own moves. */
  guard?: RowGuard
  open: boolean
  onClose: () => void
  title: ReactNode
  /** « Souscription SOUS-2026-00037. 1vest Capital Europe 3, part A ». */
  sub?: ReactNode
  /** `wide`: 720 px (D0 v58); `narrow`: 372 px, laid over the column it replaces (D0 v70). */
  size?: 'narrow' | 'wide'
  /**
   * The rows' container: a table (`.iv-datatable-wrap`, `table`), or a list of control lines
   * (`.iv-checks`, D3 BO-21-regarder: « depuis la liste, changer de point »).
   */
  of?: 'table' | 'list'
  actions?: ReactNode
  /**
   * As a row's form: its main action (« Enregistrer »). The foot's actions are then
   * `FormActions` (D0 v71): « Annuler », which drops the entry and closes without the question
   * (D0 v64), then this one; stacked the whole width, the main action on top, once they do not
   * fit on one line (the narrow panel). `actions` does not apply.
   */
  submit?: FormSubmit
  /**
   * An entry not saved: `onSave` (false, or a promise of false, keeps the row: an entry to
   * correct, a save refused) or `onDiscard`.
   */
  unsaved?: Unsaved
  /** PanelSection blocks. */
  children: ReactNode
} & RowSteps &
  WithLocale) {
  const walks = previous !== undefined && next !== undefined
  const panel = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const leave = useLeaving(open, panel)
  const { ask, asking, question } = useUnsavedQuestion(unsaved, open, locale)
  const now = useRef({ previous, next, onClose })
  now.current = { previous, next, onClose }
  const link = useCallback(() => {
    const name = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id
    // The open row's link; a link that names the panel without being expanded comes after.
    return (
      document.querySelector<HTMLElement>(`[aria-controls="${name}"][aria-expanded="true"]`) ??
      document.querySelector<HTMLElement>(`[aria-controls="${name}"]`)
    )
  }, [id])
  // Closed, the focus goes back to the open row's link, found before the screen takes it off,
  // once the page is live (after the question about an unsaved entry, it is still inert): the
  // effect below.
  const toRow = useRef<HTMLElement | null>(null)
  const close = useCallback(
    () =>
      ask(() => {
        toRow.current = link()
        now.current.onClose()
      }),
    [ask, link],
  )
  const move = useCallback((step?: PanelStep) => step?.onClick && ask(step.onClick), [ask])
  useEffect(() => {
    if (!open || !guard) return
    guard.current = ask
    return () => {
      if (guard.current === ask) guard.current = null
    }
  }, [open, guard, ask])
  // The row's link, kept while open: a screen that closes the panel itself (an action of its
  // foot) may take `aria-controls` off before the panel knows it is closed.
  const lastRow = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (open) lastRow.current = link()
  })
  const wasOpen = useRef(open)
  useLayoutEffect(() => {
    const was = wasOpen.current
    wasOpen.current = open
    if (open || !was) return
    // Closed by the screen with the focus in the panel (or lost with it): back to the row.
    const active = document.activeElement
    const lost = !active || active === document.body || Boolean(panel.current?.contains(active))
    const back = lastRow.current
    if (lost && back?.isConnected && toRow.current === null) back.focus()
  }, [open])
  useEffect(() => {
    if (asking || !toRow.current) return
    if (document.activeElement !== toRow.current) toRow.current.focus()
    toRow.current = null
  })
  // Opened, or on another row: the title takes the focus, the text goes back to its top.
  const shown = useRef<string | number | null>(null)
  useEffect(() => {
    if (!open) {
      shown.current = null
      return
    }
    if (row === shown.current) return
    shown.current = row
    if (body.current) body.current.scrollTop = 0
    // Without scrolling: the panel is fixed and in view, a scrolling box around it stays put.
    heading.current?.focus({ preventScroll: true })
  })
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      // A key a control owns stays its own (`freeKey`: a search field's Escape, an arrow in a
      // field, Ctrl, ⌘ or Alt). The question about an unsaved entry answers its keys alone: the
      // focus is in it, out of the panel and the table.
      if (!freeKey(event)) return
      const target = event.target instanceof Element ? event.target : null
      const table = link()?.closest(of === 'list' ? '.iv-checks' : '.iv-datatable-wrap, table')
      const inPanel = Boolean(target && panel.current?.contains(target))
      const inTable = Boolean(target && table?.contains(target))
      if (!inPanel && !inTable) return
      // A FormPanel open over it (a form opened from the row's) has the keys: the row stays.
      if (document.querySelector('[data-formpanel]:not(.is-leaving)')) return
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      } else if (
        walks &&
        (event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
        // From the table or the panel's head only: in the body, the arrows scroll it (D0 v63).
        (inTable || Boolean(target?.closest('.iv-sidepanel__head')))
      ) {
        event.preventDefault()
        move(event.key === 'ArrowUp' ? now.current.previous : now.current.next)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, link, close, move, of, walks])
  if (!leave.shown) return null
  return (
    <div
      className={cx('iv-rowpanel', size && `iv-rowpanel--${size}`)}
      inert={leave.leaving || undefined}
    >
      <div
        ref={panel}
        id={id}
        className={cx(
          'iv-sidepanel',
          size && `iv-sidepanel--${size}`,
          leave.leaving ? 'is-leaving' : 'is-entering',
        )}
        role="dialog"
        aria-modal="false"
        aria-labelledby={`${id}-t`}
      >
        <div className="iv-sidepanel__head">
          <div className="iv-sidepanel__titles">
            <h2
              ref={heading}
              className="iv-sidepanel__title"
              id={`${id}-t`}
              tabIndex={-1}
              aria-describedby={walks ? `${id}-p` : undefined}
            >
              {title}
            </h2>
            {sub && <span className="iv-sidepanel__sub">{sub}</span>}
          </div>
          {previous && next ? (
            <PanelNav
              position={position}
              positionId={`${id}-p`}
              previous={{ ...previous, onClick: previous.onClick && (() => move(previous)) }}
              next={{ ...next, onClick: next.onClick && (() => move(next)) }}
              closeLabel={tx('ui.close', locale)}
              onClose={close}
            />
          ) : (
            <div className="iv-sidepanel__nav">
              <IconButton
                icon="close"
                label={tx('ui.close', locale)}
                onClick={close}
                aria-keyshortcuts="Escape"
              />
            </div>
          )}
        </div>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the text scrolls alone, by the keyboard too */}
        <div ref={body} className="iv-sidepanel__body" tabIndex={0}>
          {children}
        </div>
        <div className="iv-sidepanel__foot">
          {walks && (
            <Keys
              locale={locale}
              keys={[
                {
                  keys: ['↑', '↓'],
                  label: fill(
                    tx(of === 'list' ? 'ui.rowpanel.keys.list' : 'ui.rowpanel.keys.from', locale),
                    { label: keysLabel ?? '' },
                  ),
                },
                { keys: [tx('ui.keys.escape', locale)], label: tx('ui.keys.close', locale) },
              ]}
            />
          )}
          {submit ? (
            <FormActions
              onCancel={() => {
                unsaved?.onDiscard()
                onClose()
              }}
              submit={submit}
              locale={locale}
            />
          ) : (
            actions && (
              // The actions' row as D0 draws it: 8 px between the buttons. Without keys beside
              // it, on the right, as a form's foot (D3 v151 `BO-63-ajouter`, #513).
              <div
                className="iv-hstack"
                style={walks ? { gap: 8 } : { gap: 8, marginInlineStart: 'auto' }}
              >
                {actions}
              </div>
            )
          )}
        </div>
      </div>
      {question}
    </div>
  )
}

/**
 * FormPanel (D0 v70 to v72): a short form opened from another, in the narrow SidePanel (372 px),
 * with no scrim and not modal (`aria-modal="false"`). It is fixed on the window's right edge from
 * `--iv-sticky-top`: it covers the column it replaces when that column is the screen's right-hand
 * one, 372 px at most (ReviewLayout's fields), so what it comments stays bright and live
 * beside it (a piece: its zoom, its next page), and a click there does not close it. One form in
 * view at a time.
 *
 * Opened, the focus goes to its first field (`firstField`). Escape (from the panel or from the
 * page beside it, as RowPanel hears it from its table) or « Fermer » close it, after the question
 * « Enregistrer vos modifications ? » when an entry is not saved; « Annuler », the drop asked
 * for, closes it at once (D0 v74). The focus goes back to the button that opened it. Its foot holds « Annuler » then the main action, on the right
 * (D0 v71); stacked, each the whole width, the main action on top. Under 600 px nothing is left
 * beside it: it is the rising sheet, modal like every sheet (D0 v70: « au téléphone, une
 * BottomSheet »), with the same foot, the same question and the same return.
 */
export function FormPanel({
  id,
  open,
  onClose,
  title,
  sub,
  submit,
  unsaved,
  children,
  locale,
}: {
  id: string
  open: boolean
  onClose: () => void
  title: ReactNode
  /** Under the title: what the form is about (« Justificatif de domicile, page 1 »). */
  sub?: ReactNode
  /** The main action: « Refuser la pièce ». */
  submit: FormSubmit
  unsaved?: Unsaved
  /** The form's fields. */
  children: ReactNode
} & WithLocale) {
  const phone = useMedia(dialogSheetMedia)
  const desk = open && !phone
  const panel = useRef<HTMLDivElement>(null)
  const leave = useLeaving(desk, panel)
  // The desk panel's question: under 600 px the sheet (a SidePanel) holds its own, so a window
  // that crosses 600 px drops the one asked here.
  const { ask, question } = useUnsavedQuestion(unsaved, desk, locale)
  const now = useRef(onClose)
  now.current = onClose
  // The button that opened it, kept as it opens: the focus goes back there once it is closed,
  // when it was in the panel (or lost with it), after the question about an unsaved entry too.
  // A focus the person moved elsewhere on the live page stays where it is.
  const opener = useRef<HTMLElement | null>(null)
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    const was = wasOpen.current
    wasOpen.current = desk
    if (desk && !was) {
      const active = document.activeElement
      opener.current =
        active instanceof HTMLElement && !panel.current?.contains(active) ? active : null
      if (panel.current) firstField(panel.current)?.focus({ preventScroll: true })
      return
    }
    if (desk || !was) return
    const active = document.activeElement
    const lost = !active || active === document.body || Boolean(panel.current?.contains(active))
    if (lost && opener.current?.isConnected) opener.current.focus()
  }, [desk])
  const close = useCallback(() => ask(() => now.current()), [ask])
  // « Annuler » is the drop asked for (D0 v74): it closes without the question.
  const cancel = () => {
    unsaved?.onDiscard()
    now.current()
  }
  useEffect(() => {
    if (!desk) return
    // Heard on the window, after the page's own listeners on the document: a menu or a popup
    // that closes on Escape (EntitySwitcher, PhaseBar) calls `preventDefault`, and `freeKey`
    // leaves the key to it; a modal stops it.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !freeKey(event)) return
      // A modal open over the page (the question, a Dialog) answers its own keys.
      const target = event.target instanceof Element ? event.target : null
      const inPanel = Boolean(target && panel.current?.contains(target))
      if (!inPanel && target?.closest('[data-iv-modals], [aria-modal="true"]')) return
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [desk, close])
  if (phone)
    return (
      <SidePanel
        open={open}
        onClose={onClose}
        title={title}
        sub={sub}
        submit={submit}
        unsaved={unsaved}
        start={firstField}
        locale={locale}
      >
        {children}
      </SidePanel>
    )
  if (!leave.shown) return null
  return (
    <div className="iv-rowpanel iv-rowpanel--narrow" inert={leave.leaving || undefined}>
      <div
        ref={panel}
        id={id}
        className={cx(
          'iv-sidepanel iv-sidepanel--narrow',
          leave.leaving ? 'is-leaving' : 'is-entering',
        )}
        role="dialog"
        aria-modal="false"
        aria-labelledby={`${id}-t`}
        data-formpanel=""
      >
        <div className="iv-sidepanel__head">
          <div className="iv-sidepanel__titles">
            <h2 className="iv-sidepanel__title" id={`${id}-t`} tabIndex={-1}>
              {title}
            </h2>
            {sub && <span className="iv-sidepanel__sub">{sub}</span>}
          </div>
          <IconButton
            icon="close"
            label={tx('ui.close', locale)}
            onClick={close}
            aria-keyshortcuts="Escape"
          />
        </div>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the form scrolls alone, by the keyboard too */}
        <div className="iv-sidepanel__body" tabIndex={0}>
          {children}
        </div>
        <div className="iv-sidepanel__foot">
          <FormActions onCancel={cancel} submit={submit} locale={locale} />
        </div>
      </div>
      {question}
    </div>
  )
}
