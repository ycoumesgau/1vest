'use client'

import type { Locale } from '@1vest/i18n'
import { Badge, Dialog, EmptyState, Icon, ListItem, Menu } from '@1vest/ui'
import Link from 'next/link'
import { type KeyboardEvent, useId, useRef, useState, useTransition } from 'react'
import { formatsOf } from '../../../../lib/formats'
import {
  gesturesOf,
  INVITE_PAGE,
  type LpInvitationRow,
  STATE_TONE,
} from '../../../../lib/lp-invitations'
import { usePhone } from '../../documents/depot/cancel'
import { manageLink } from './actions'

type Words = ReturnType<typeof formatsOf>

/** The line under the group: the fund, then where the row comes from or when its link left. */
function sourceOf(row: LpInvitationRow, w: Words) {
  const i = row.invitation
  if (!i) {
    return w.say('bo.lpi.row.salesforce', { date: w.date(row.createdAt) })
  }
  return i.resentAt
    ? w.say('bo.lpi.row.resent', { sent: w.date(i.sentAt), resent: w.date(i.resentAt) })
    : w.say('bo.lpi.row.sent', { date: w.date(i.sentAt) })
}

/** The badge's words: « Envoyée », « Acceptée le … », « Expirée le … », « Révoquée le … ». */
function stateOf(row: LpInvitationRow, w: Words) {
  const i = row.invitation
  switch (row.state) {
    case 'accepted':
      return w.say('bo.lpi.state.accepted', { date: w.date(i?.acceptedAt ?? '') })
    case 'expired':
      return w.say('bo.lpi.state.expired', { date: w.date(i?.expiresAt ?? '') })
    case 'revoked':
      return w.say('bo.lpi.state.revoked', { date: w.date(i?.revokedAt ?? '') })
    default:
      return w.say(`bo.lpi.state.${row.state}`)
  }
}

/**
 * « Invitations envoyées » (D3 v226 frames 5 and 6, `-390` frame 2): a table at desk width, a
 * list at a phone's where « Renvoyer » and « Révoquer » go into the row's menu. « Révoquer » asks
 * first; the page then says what was done in its toast.
 */
export function InvitationsList({
  rows,
  asOf,
  highlight,
  locale,
}: {
  rows: LpInvitationRow[]
  asOf: string
  highlight: string | null
  locale: Locale
}) {
  const w = formatsOf(locale)
  const { say } = w
  const phone = usePhone()
  const [asking, setAsking] = useState<LpInvitationRow | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const act = (row: LpInvitationRow, action: 'resend' | 'revoke') =>
    start(async () => {
      setFailed(null)
      const answer = await manageLink(row.invitation?.id ?? '', row.subscriptionId, action)
      if (answer?.error) {
        setFailed(answer.error)
        setAsking(null)
      }
    })
  if (rows.length === 0)
    return (
      <EmptyState icon="mail" title={say('bo.lpi.list.empty')} box>
        {say('bo.lpi.list.empty.text')}
      </EmptyState>
    )
  const title = say('bo.lpi.list')
  const refusal = failed && (
    <p className="iv-field__error" role="alert">
      {say(`bo.error.${failed}`) || say('bo.error.failed')}
    </p>
  )
  const dialog = asking && (
    <Dialog
      open
      role="alertdialog"
      phoneSheet
      onClose={() => setAsking(null)}
      title={say('bo.lpi.revoke.title')}
      actions={
        <>
          <button
            type="button"
            className="iv-button iv-button--tertiary"
            onClick={() => setAsking(null)}
          >
            {say('bo.lpi.revoke.cancel')}
          </button>
          <button
            type="button"
            className="iv-button iv-button--primary"
            aria-busy={busy || undefined}
            onClick={() => {
              if (!busy) act(asking, 'revoke')
            }}
          >
            {say('bo.lpi.revoke.go')}
          </button>
        </>
      }
      locale={locale}
    >
      <p>
        {say('bo.lpi.revoke.what', {
          group: asking.group.name,
          fund: asking.fund.name,
          contact: asking.invitation?.contact ?? '',
        })}
      </p>
      <p>{say('bo.lpi.revoke.text')}</p>
    </Dialog>
  )
  const gesture = (row: LpInvitationRow, g: ReturnType<typeof gesturesOf>[number], i: number) => {
    const name = { group: row.group.name, fund: row.fund.name }
    switch (g) {
      case 'invite':
        return (
          <Link
            key={g}
            className="iv-button iv-button--primary iv-button--sm"
            href={`${INVITE_PAGE}?souscription=${row.subscriptionId}#bo23-titre`}
            aria-label={say('bo.lpi.invite.for', name)}
          >
            {say('bo.lpi.invite')}
          </Link>
        )
      case 'open':
        return (
          <Link
            key={g}
            className="iv-button iv-button--tertiary iv-button--sm"
            href={`/souscriptions/${row.subscriptionId}`}
          >
            {say('bo.lpi.open')}
          </Link>
        )
      default:
        return (
          <button
            key={g}
            type="button"
            className={`iv-button iv-button--${i === 0 ? 'secondary' : 'tertiary'} iv-button--sm`}
            aria-label={say(`bo.lpi.${g}.for`, name)}
            aria-busy={busy || undefined}
            onClick={() => {
              if (busy) return
              if (g === 'revoke') setAsking(row)
              else act(row, 'resend')
            }}
          >
            {say(`bo.lpi.${g}`)}
          </button>
        )
    }
  }
  if (phone)
    return (
      <div className="iv-box">
        <h2 className="iv-box__title bo23-list__title">{title}</h2>
        {refusal}
        <ul className="iv-list" aria-label={title}>
          {rows.map((row) => {
            const gestures = gesturesOf(row)
            const meta = [
              row.fund.name,
              row.state === 'to_invite'
                ? say('bo.lpi.row.toInvite.phone')
                : row.state === 'sent'
                  ? [row.invitation?.contact, sourceOf(row, w)].filter(Boolean).join(' · ')
                  : row.state === 'revoked'
                    ? stateOf(row, w)
                    : stateOf(row, w),
            ].join(' · ')
            return (
              <li
                key={row.subscriptionId}
                className={row.subscriptionId === highlight ? 'bo23-row--new' : undefined}
              >
                <ListItem
                  bare
                  title={row.group.name}
                  meta={meta}
                  icon={
                    row.state === 'accepted'
                      ? 'check-circle'
                      : row.state === 'expired'
                        ? 'clock'
                        : 'mail'
                  }
                  trail={
                    // `-390` frame 2 draws no control on an accepted row.
                    gestures[0] === 'open' ? undefined : gestures[0] === 'invite' ? (
                      gesture(row, gestures[0], 0)
                    ) : gestures.length > 0 ? (
                      <RowMenu
                        label={say('bo.lpi.menu', { group: row.group.name })}
                        items={gestures.map((g) => ({
                          label: say(`bo.lpi.${g}`),
                          icon: g === 'revoke' ? 'cancel' : 'send',
                          danger: g === 'revoke',
                          onSelect: () => (g === 'revoke' ? setAsking(row) : act(row, 'resend')),
                        }))}
                      />
                    ) : (
                      <span />
                    )
                  }
                />
              </li>
            )
          })}
        </ul>
        {dialog}
      </div>
    )
  return (
    <div className="bo-stack">
      {refusal}
      {/* biome-ignore lint/a11y/useSemanticElements: the kit's scrolling region of a table */}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus */}
      <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo23-liens">
        <table className="iv-datatable iv-datatable--compact">
          <caption id="bo23-liens">
            {title}
            <small>{say('bo.lpi.list.asOf', { date: w.date(asOf) })}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.lpi.col.group')}</th>
              <th scope="col" className="bo23-col--contact">
                {say('bo.lpi.col.contact')}
              </th>
              <th scope="col" className="bo23-col--state">
                {say('bo.lpi.col.state')}
              </th>
              <th scope="col" className="bo23-col--actions">
                <span className="iv-sr">{say('bo.lpi.col.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.subscriptionId}
                className={row.subscriptionId === highlight ? 'bo23-row--new' : undefined}
              >
                <td>
                  <b>{row.group.name}</b>
                  <span className="bo-sub">
                    {say('bo.lpi.row.fund', { fund: row.fund.name, source: sourceOf(row, w) })}
                  </span>
                </td>
                <td>
                  {row.invitation?.contact ?? (
                    <span className="iv-muted">{say('bo.lpi.row.toChoose')}</span>
                  )}
                  {row.invitation?.hasAccess && row.state === 'sent' && (
                    <span className="bo-sub">{say('bo.lpi.row.hasAccess')}</span>
                  )}
                </td>
                <td>
                  <Badge tone={STATE_TONE[row.state]}>{stateOf(row, w)}</Badge>
                </td>
                <td>
                  {row.state === 'revoked' ? (
                    row.invitation?.revokedBy && (
                      <span className="bo-sub">
                        {say('bo.lpi.row.by', { name: row.invitation.revokedBy })}
                      </span>
                    )
                  ) : (
                    <span className="bo-row bo23-gestures">
                      {gesturesOf(row).map((g, i) => gesture(row, g, i))}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dialog}
    </div>
  )
}

/** A row's « … » at a phone's width: its menu, opened under the button, closed by Escape. */
function RowMenu({
  label,
  items,
}: {
  label: string
  items: { label: string; icon: 'send' | 'cancel'; danger: boolean; onSelect: () => void }[]
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) return
    if (event.key === 'Escape') {
      event.stopPropagation()
      close()
      return
    }
    const entries = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const at = entries.indexOf(document.activeElement as HTMLElement)
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    event.preventDefault()
    entries[(at + step + entries.length) % entries.length]?.focus()
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the menu's keys, on its wrapper
    <div className="bo23-menu" ref={box} onKeyDown={keys}>
      <button
        ref={button}
        type="button"
        className="iv-iconbtn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="more" />
      </button>
      {open && (
        <div className="bo23-menu__list" id={id}>
          <Menu
            label={label}
            items={items.map((item) => ({
              label: item.label,
              icon: item.icon,
              danger: item.danger,
              onSelect: () => {
                setOpen(false)
                item.onSelect()
              },
            }))}
          />
        </div>
      )}
    </div>
  )
}
