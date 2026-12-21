'use client'

import type { Locale } from '@1vest/i18n'
import { CheckResult, Icon, SidePanel, TextArea } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useState, useSyncExternalStore } from 'react'
import type { CheckKind } from '../../../../../lib/retro'

/**
 * The parts of BO-84 that answer a gesture before the server does: the deposited invoice looked at
 * (« Regarder », D3 v144: « Approuver » stays off until it is), the reason that turns
 * « Refuser le compte » on (D3 v143 `BO-84-releve-compte-verifier`), the side panel itself.
 */

// The invoices looked at in this tab, by statement and person (each approver looks for
// themself): the checks list and the statement's « Approuver » read the same. A convenience of
// the screen, not a control: `core` does not know it.
const looked = new Set<string>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
function look(id: string) {
  looked.add(id)
  for (const listener of listeners) listener()
}
const useLooked = (id: string) =>
  useSyncExternalStore(
    subscribe,
    () => looked.has(id),
    () => false,
  )

export type CheckRow = {
  n: number
  label: string
  source: string
  result: CheckKind
  block?: string
}

const plural = (n: number, one: string, many: string) =>
  (n > 1 ? many : one).replace('{{n}}', String(n))

/**
 * « Ce que 1vest vérifie avant d'approuver » (D3 v143 `-etats` 1, v144 `-etats-suite` 5): the
 * counts by result, each control with its source; a blocking one says what to do, one to look
 * at opens the invoice (« Regarder ») and counts as seen once it is opened.
 */
export function InvoiceChecks({
  statement,
  viewer,
  label,
  rows,
  invoiceHref,
  words,
  locale,
}: {
  statement: string
  /** Who looks: each approver looks at the invoice for themself. */
  viewer?: string | null
  label: string
  rows: CheckRow[]
  invoiceHref: string | null
  words: {
    ok: [string, string]
    look: [string, string]
    block: [string, string]
    lookText: string
    lookAction: string
    lookSeen: string
  }
  locale: Locale
}) {
  const seen = useLooked(`${statement}:${viewer ?? ''}`)
  const count = (kind: CheckKind) => rows.filter((r) => r.result === kind).length
  const pills: [CheckKind, 'check-circle' | 'visibility' | 'block', [string, string]][] = [
    ['ok', 'check-circle', words.ok],
    ['look', 'visibility', words.look],
    ['block', 'block', words.block],
  ]
  return (
    <ul className="iv-checks" aria-label={label}>
      <li className="iv-checks__sum">
        {label}
        {pills
          .filter(([kind]) => count(kind) > 0)
          .map(([kind, icon, [one, many]]) => (
            <span key={kind} className={`iv-checks__pill iv-checks__pill--${kind}`}>
              <Icon name={icon} size="sm" />
              {plural(count(kind), one, many)}
            </span>
          ))}
      </li>
      {rows.map((row) => (
        <li key={row.n}>
          <div className={`iv-checkrow${row.result === 'block' ? ' iv-checkrow--block' : ''}`}>
            <span className="iv-checkrow__n">{row.n}</span>
            <div>
              <span className="iv-checkrow__label">{row.label}</span>
              <span className="iv-checkrow__src">{row.source}</span>
            </div>
            <CheckResult kind={row.result} locale={locale} />
            {row.block && (
              <div className="iv-checkrow__block">
                <span>{row.block}</span>
              </div>
            )}
            {row.result === 'look' && invoiceHref && (
              <div className="iv-checkrow__ack bo-ack">
                <span className="bo-ack__text">{seen ? words.lookSeen : words.lookText}</span>
                <a
                  aria-haspopup="dialog"
                  className="iv-button iv-button--secondary iv-button--sm"
                  href={invoiceHref}
                  onClick={() => look(`${statement}:${viewer ?? ''}`)}
                >
                  {words.lookAction}
                </a>
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

/**
 * « Approuver » (D3 v143, v144): a form posted to `core`; off with its reason while the person gave
 * the first approval, a control blocks, or a control to look at was not looked at yet.
 */
export function ApproveButton({
  statement,
  viewer,
  action,
  label,
  what,
  off,
  why,
  lookFirst,
  lookWhy,
}: {
  statement: string
  viewer?: string | null
  action: (form: FormData) => Promise<void>
  label: string
  what: string
  /**
   * Off whatever is looked at: the first approval is this person's, the second approval is not
   * one of their rights, or a control blocks.
   */
  off: boolean
  why: ReactNode
  /** A control is « À regarder »: off until the invoice is looked at. */
  lookFirst: boolean
  lookWhy: string
}) {
  const seen = useLooked(`${statement}:${viewer ?? ''}`)
  const [sent, setSent] = useState(false)
  const held = off || (lookFirst && !seen)
  const reason = off ? why : held ? lookWhy : null
  const id = `bo84-approve-${statement}`
  return (
    <form
      action={action}
      className="bo84-approve"
      onSubmit={(event) => {
        if (held || sent) event.preventDefault()
        else setSent(true)
      }}
    >
      <input type="hidden" name="statement" value={statement} />
      <button
        type="submit"
        className="iv-button iv-button--primary"
        aria-disabled={held || sent || undefined}
        aria-busy={sent || undefined}
        aria-describedby={reason ? id : undefined}
      >
        {label}
        <span className="iv-sr">{what}</span>
      </button>
      {reason && (
        <p className="iv-field__help bo84-why" id={id}>
          {reason}
        </p>
      )}
    </form>
  )
}

/**
 * « Vérifier le compte de facturation » (D3 v143 `BO-84-releve-compte-verifier`): the wide side
 * panel over the statement. « Valider le compte » posts at once; « Refuser le compte » turns on
 * with a reason, sent to the firm's head. Closing, without deciding, goes back to the statement.
 */
export function AccountPanel({
  close,
  title,
  sub,
  closeLabel,
  statement,
  firm,
  iban,
  validate,
  refuse,
  words,
  decision,
  children,
  locale,
}: {
  close: string
  /** « 4. Votre décision »: its title and what each choice does, over the reason. */
  decision: ReactNode
  title: string
  sub: string
  closeLabel: string
  statement: string
  firm: string
  /** The account the staff read: `core` refuses a decision on another one. */
  iban: string
  validate: (form: FormData) => Promise<void>
  refuse: (form: FormData) => Promise<void>
  words: {
    reason: string
    help: string
    refuse: string
    refuseWhy: string
    validate: string
  }
  children: ReactNode
  locale: Locale
}) {
  const router = useRouter()
  const [reason, setReason] = useState('')
  const [sent, setSent] = useState(false)
  const empty = !reason.trim()
  const hidden = (
    <>
      <input type="hidden" name="statement" value={statement} />
      <input type="hidden" name="firm" value={firm} />
      <input type="hidden" name="iban" value={iban} />
    </>
  )
  return (
    <SidePanel
      open
      onClose={() => router.push(close, { scroll: false })}
      title={title}
      sub={sub}
      size="wide"
      back={closeLabel}
      actions={
        <div className="bo-actions bo84-panel-foot">
          <form
            action={refuse}
            onSubmit={(event) => {
              if (empty || sent) event.preventDefault()
              else setSent(true)
            }}
          >
            {hidden}
            <input type="hidden" name="reason" value={reason} />
            <button
              type="submit"
              className="iv-button iv-button--secondary"
              aria-disabled={empty || sent || undefined}
              aria-describedby={empty ? 'bo84-refuse-why' : undefined}
            >
              {words.refuse}
            </button>
          </form>
          <form
            action={validate}
            onSubmit={(event) => {
              if (sent) event.preventDefault()
              else setSent(true)
            }}
          >
            {hidden}
            <button
              type="submit"
              className="iv-button iv-button--primary"
              aria-disabled={sent || undefined}
              aria-busy={sent || undefined}
            >
              {words.validate}
            </button>
          </form>
          {empty && (
            <p className="iv-field__help bo84-why" id="bo84-refuse-why">
              {words.refuseWhy}
            </p>
          )}
        </div>
      }
      locale={locale}
    >
      {children}
      <section className="iv-sidepanel__sec" aria-labelledby="bo84-dec">
        {decision}
        <TextArea
          label={words.reason}
          help={words.help}
          value={reason}
          onChange={setReason}
          maxLength={300}
          rows={3}
          className="bo-fill"
          locale={locale}
        />
      </section>
    </SidePanel>
  )
}
