'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { IconButton } from '../app/actions'
import { Dialog } from '../app/feedback'
import { cx, fill, Icon, tx, type WithLocale } from '../core'

/*
 * The resets of the demonstration announced ten seconds ahead (D0 v159 `DemoReset`; owner,
 * 15 December 2026): the message every open page of the three portals shows, and the
 * confirmation and countdown of « Remettre la démo à zéro et rejouer » on a played journey's
 * card. The pieces hold no clock: the portal gives them the seconds left. The two toasts go in a
 * Toasts region, which announces them (the screen reader hears the sentence once).
 */

/** Whose page shows it: a demo profile or a visitor, an account kept, an account erased. */
export type ResetReader = 'demo' | 'kept' | 'erased'

/**
 * The message of a reset announced (D0 v159): no button (only who started it cancels it), the
 * seconds left in its title, hidden from a screen reader, which hears one sentence once; the
 * bronze bar under it empties. `reader` `kept` (D0 v159) is an account a real person created: its
 * data are kept; `erased`, the same on the full reset, which erases it (D3 v233, state 3).
 */
export function ResetToast({
  seconds,
  reader = 'demo',
  running = false,
  locale,
}: {
  seconds: number
  reader?: ResetReader
  /** At 0, while the reset runs (D0 v160): no seconds, the icon turns, a segment slides. */
  running?: boolean
} & WithLocale) {
  const left = Math.max(0, Math.min(10, Math.ceil(seconds)))
  if (running)
    return (
      <div className="iv-toast iv-toast--reset iv-toast--running">
        <Icon name="refresh" className="iv-reset__spin" />
        <span className="iv-toast__msg">
          <b>{tx('ui.reset.running', locale)}</b>
          <span>{tx(`ui.reset.running.${reader}`, locale)}</span>
        </span>
        <span className="iv-toast__timer iv-toast__timer--run" aria-hidden="true" />
      </div>
    )
  return (
    <div className="iv-toast iv-toast--reset">
      <Icon name="refresh" />
      <span className="iv-toast__msg">
        <b>
          <span className="iv-sr">{tx('ui.reset.toast.sr', locale)}</span>
          <span aria-hidden="true">{fill(tx('ui.reset.toast.title', locale), { n: left })}</span>
        </b>
        <span>{tx(`ui.reset.toast.${reader}`, locale)}</span>
      </span>
      <span className="iv-toast__timer" aria-hidden="true" style={{ width: `${left * 10}%` }} />
    </div>
  )
}

/**
 * « La démo est remise à zéro. » (D0 v160, v161), once it ran while the page was open: a demo
 * profile's session ended, « Se reconnecter » leads to the sign-in (`href`); a real account's
 * was kept, « Recharger la page » (`onReload`). It stays until followed or the next action.
 */
export function ResetDoneToast({
  href,
  onReload,
  locale,
}: { href: string; onReload?: () => void } & WithLocale) {
  return (
    <div className="iv-toast iv-toast--reset">
      <Icon name="check-circle" />
      <span className="iv-toast__msg">
        <b>{tx('ui.reset.done', locale)}</b>
        <span>{tx(onReload ? 'ui.reset.done.kept' : 'ui.reset.done.text', locale)}</span>
      </span>
      {onReload ? (
        <a
          className="iv-toast__action"
          href={href}
          onClick={(event) => {
            event.preventDefault()
            onReload()
          }}
        >
          {tx('ui.reset.done.reload', locale)}
        </a>
      ) : (
        <a className="iv-toast__action" href={href}>
          {tx('ui.reset.done.signin', locale)}
        </a>
      )}
    </div>
  )
}

/** « Remise à zéro annulée. » (D0 v159): « Fermer », and it goes by itself after 5 seconds. */
export function ResetCancelledToast({ onClose, locale }: { onClose: () => void } & WithLocale) {
  return (
    <div className="iv-toast iv-toast--reset">
      <Icon name="check-circle" />
      <span className="iv-toast__msg">
        <b>{tx('ui.reset.toast.cancelled', locale)}</b>
        <span>{tx('ui.reset.toast.cancelled.text', locale)}</span>
      </span>
      <IconButton icon="close" label={tx('ui.close', locale)} onClick={onClose} />
    </div>
  )
}

/** The people active, as `core` counts them; `null` when they could not be read. */
export type ResetActive = { people: number; inJourney: number } | null

/** The people active (D0 v159): an information banner, never a block, or a quiet note. */
function ActivePeople({ active, locale }: { active: ResetActive } & WithLocale) {
  if (!active)
    return (
      <div className="iv-banner" role="status">
        <Icon name="info" />
        <div className="iv-banner__body">{tx('ui.reset.unread', locale)}</div>
      </div>
    )
  if (active.people === 0)
    return (
      <p className="iv-reset__quiet">
        <Icon name="check-circle" size="sm" />
        {tx('ui.reset.quiet', locale)}
      </p>
    )
  const one = active.people === 1
  return (
    <div className="iv-banner" role="status">
      <Icon name="info" />
      <div className="iv-banner__body">
        <b>
          {one
            ? tx('ui.reset.active.one', locale)
            : fill(tx('ui.reset.active', locale), { n: active.people })}
          {active.inJourney > 0 &&
            fill(tx('ui.reset.active.journey', locale), { n: active.inJourney })}
          {tx('ui.reset.active.end', locale)}
        </b>
        {tx(one ? 'ui.reset.active.text.one' : 'ui.reset.active.text', locale)}
      </div>
    </div>
  )
}

export type ResetDialogState =
  /** The people are being read: the confirmation waits for them. */
  | { phase: 'reading' }
  | { phase: 'confirm'; active: ResetActive }
  /** Announced: the seconds left; at 0 the reset runs. */
  | { phase: 'counting'; seconds: number }
  /** At 0, until the reset ends (D0 v160): no button, nothing stops it any more. */
  | { phase: 'running' }
  /** It did not go through: nothing was erased (D3 v233, state 6). */
  | { phase: 'failed' }

/**
 * « Remettre la démo à zéro et rejouer ? » (D0 v159): what is reset and what is kept, the
 * journey that then starts at step 1, the people active; after « Remettre à zéro », the same
 * dialog counts the ten seconds down with « Annuler la remise à zéro » alone.
 */
export function ResetDialog({
  open,
  journey,
  state,
  onConfirm,
  onClose,
  onAbort,
  locale,
}: {
  open: boolean
  /** The journey played again, by its title. */
  journey: string
  state: ResetDialogState
  /** « Remettre à zéro », or « Réessayer » after a failure. */
  onConfirm: () => void
  /** « Annuler », before the countdown. */
  onClose: () => void
  /** « Annuler la remise à zéro », during it. */
  onAbort: () => void
} & WithLocale) {
  const counting = state.phase === 'counting'
  const running = state.phase === 'running'
  const status = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (running) status.current?.focus()
  }, [running])
  let body: ReactNode
  let actions: ReactNode
  if (running) {
    body = (
      <div className="iv-reset__count" role="status" tabIndex={-1} ref={status}>
        <p>
          <b className="iv-reset__runline">
            <Icon name="refresh" className="iv-reset__spin" />
            {tx('ui.reset.running', locale)}
          </b>
        </p>
        <span className="iv-reset__track" aria-hidden="true">
          <span className="iv-reset__fill iv-reset__fill--run" />
        </span>
        <p>{fill(tx('ui.reset.running.card', locale), { journey })}</p>
      </div>
    )
    actions = null
  } else if (counting) {
    const left = Math.max(0, Math.min(10, Math.ceil(state.seconds)))
    body = (
      <div className="iv-reset__count" role="status">
        <span className="iv-sr">{tx('ui.reset.count.sr', locale)}</span>
        <p aria-hidden="true">
          <b>{fill(tx('ui.reset.count', locale), { n: left })}</b>
        </p>
        <span className="iv-reset__track" aria-hidden="true">
          <span className="iv-reset__fill" style={{ width: `${left * 10}%` }} />
        </span>
        <p>{tx('ui.reset.count.text', locale)}</p>
      </div>
    )
    actions = (
      <button
        key="abort"
        type="button"
        className="iv-button iv-button--secondary"
        aria-disabled={left === 0 || undefined}
        onClick={() => left > 0 && onAbort()}
      >
        {tx('ui.reset.abort', locale)}
      </button>
    )
  } else {
    body = (
      <>
        <p>{tx('ui.reset.dialog.text', locale)}</p>
        <p>{fill(tx('ui.reset.dialog.then', locale), { journey })}</p>
        {state.phase === 'failed' ? (
          <div className="iv-banner iv-banner--error" role="alert">
            <Icon name="error" />
            <div className="iv-banner__body">
              <b>{tx('ui.reset.failed', locale)}</b> {tx('ui.reset.failed.text', locale)}
            </div>
          </div>
        ) : state.phase === 'confirm' ? (
          <ActivePeople active={state.active} locale={locale} />
        ) : null}
      </>
    )
    const reading = state.phase === 'reading'
    actions = (
      <>
        <button
          key="close"
          type="button"
          className="iv-button iv-button--secondary"
          onClick={onClose}
        >
          {tx('ui.cancel', locale)}
        </button>
        <button
          key="go"
          type="button"
          className={cx('iv-button iv-button--primary', reading && 'iv-journeycard__busy')}
          aria-disabled={reading || undefined}
          onClick={() => !reading && onConfirm()}
        >
          {reading ? (
            <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
          ) : (
            <Icon name="refresh" size="sm" />
          )}
          {tx(state.phase === 'failed' ? 'ui.reset.retry' : 'ui.reset.confirm', locale)}
        </button>
      </>
    )
  }
  return (
    <Dialog
      open={open}
      onClose={running ? () => undefined : counting ? onAbort : onClose}
      title={tx('ui.reset.dialog.title', locale)}
      className="iv-reset"
      actions={actions}
      locale={locale}
    >
      <div className={cx('iv-dialog__body iv-reset__body', running && 'iv-reset__body--run')}>
        {body}
      </div>
    </Dialog>
  )
}
