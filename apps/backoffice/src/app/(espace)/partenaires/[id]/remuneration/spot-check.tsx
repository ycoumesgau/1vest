'use client'

import type { Locale } from '@1vest/i18n'
import { Check, Dialog, Icon, SidePanel, StatusBanner } from '@1vest/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useMemo, useRef, useState, useTransition } from 'react'
import { dayOf, draw, dueError } from '../../../../../lib/spot-check'
import type { SpotCheckRefusal } from './actions'

/** A household of the panel: its row's words, and whether it can be ticked. */
export type PanelRow = {
  id: string
  name: string
  /** « En nom propre. Revue faite le 30/06/2026, en visio. Compte rendu non joint ». */
  small: string
  /** « Déjà demandé le … » (greyed, not ticked) or « Demandé le … : compte rendu reçu … ». */
  asked: string | null
  disabled: boolean
  /** Folded for the search: its name and its clients'. */
  search: string
}

export type PanelTexts = {
  title: string
  close: string
  lede: string
  mode: string
  modeDraw: string
  modeDrawHelp: string
  modePick: string
  modePickHelp: string
  drawnOne: string
  drawnMany: string
  drawnNone: string
  redraw: string
  q: string
  qPlaceholder: string
  list: string
  countNone: string
  countOne: string
  countMany: string
  listEmpty: string
  due: string
  duePlaceholder: string
  dueHelp: string
  note: string
  cancel: string
  submitNone: string
  submitOne: string
  submitMany: string
  errorNone: string
  errorFormat: string
  errorPast: string
  errorBeyond: string
  refusedTitle: string
  refusedText: string
  /** « Un contrôle est en cours » (state 7), or none. */
  ongoingTitle: string
  ongoing: string | null
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const fill = (text: string, n: number, total = 0) =>
  text.replace('{{n}}', String(n)).replace('{{total}}', String(total))

/**
 * BO-51 « Contrôler par sondage » (D3 v200 `BO-51-sondage`, `-liste`, `-etats`, `-390`): the
 * kit's modal side panel at 1280 px, the rising sheet at 390. Households drawn at random (the
 * default) or chosen from the list, the answer date, and « Envoyer N demandes ». The checks run as
 * the button is pressed, the focus going to the first field in error; `core` checks again and,
 * refusing, nothing leaves and the choices stay (state 5). Opened by the page's address.
 */
export function SpotCheckPanel({
  rows,
  pool,
  size,
  seed,
  dueDefault,
  today,
  horizonDays,
  hidden,
  close,
  texts,
  action,
  locale,
}: {
  rows: PanelRow[]
  /** The households the draw takes from, in the list's order. */
  pool: string[]
  size: number
  seed: number
  /** « 14/12/2026 »: today plus the default days. */
  dueDefault: string
  today: string
  horizonDays: number
  hidden: { firm: string; year: number; version: number }
  close: string
  texts: PanelTexts
  action: (form: FormData) => Promise<SpotCheckRefusal>
  locale: Locale
}) {
  const router = useRouter()
  const body = useRef<HTMLDivElement>(null)
  // v202 `-suivi-etats-suite` 1: no household left to draw leaves « Choisis dans la liste » alone;
  // a pool no larger than the draw takes it whole, with no « Tirer à nouveau ».
  const drawable = pool.length > 0
  const whole = pool.length <= size
  const [mode, setMode] = useState<'draw' | 'pick'>(drawable ? 'draw' : 'pick')
  const [drawn, setDrawn] = useState(() => draw(pool, size, seed))
  // The draw's ticks and the list's are kept apart: switching keeps both (D3 v200, assumed).
  const [kept, setKept] = useState<string[]>(drawn)
  const [picked, setPicked] = useState<string[]>([])
  const [q, setQ] = useState('')
  const [due, setDue] = useState(dueDefault)
  const [errors, setErrors] = useState<{ households?: string; due?: string }>({})
  const [refused, setRefused] = useState(false)
  const [busy, start] = useTransition()
  const chosen = mode === 'draw' ? kept : picked
  const shown = useMemo(() => {
    const f = fold(q)
    return f ? rows.filter((r) => r.search.includes(f)) : rows
  }, [q, rows])
  const label = (id: string) => rows.find((r) => r.id === id)
  const submit =
    chosen.length === 0
      ? texts.submitNone
      : chosen.length === 1
        ? texts.submitOne
        : fill(texts.submitMany, chosen.length)
  const leave = () => router.push(close, { scroll: false })
  const redraw = () => {
    // A new draw replaces the list, all of it ticked.
    const next = draw(pool, size, Math.floor(Math.random() * 2 ** 31))
    setDrawn(next)
    setKept(next)
    setErrors((e) => ({ ...e, households: undefined }))
  }
  const dueMessage = (code: 'format' | 'past' | 'beyond') =>
    code === 'format' ? texts.errorFormat : code === 'past' ? texts.errorPast : texts.errorBeyond
  const send = () => {
    if (busy) return
    const dueCode = dueError(due, today, horizonDays)
    const found = {
      households: chosen.length === 0 ? texts.errorNone : undefined,
      due: dueCode ? dueMessage(dueCode) : undefined,
    }
    setErrors(found)
    if (found.households || found.due) {
      const first = found.households
        ? mode === 'pick'
          ? '#bo51s-q'
          : 'input[name="bo51s-drawn"]'
        : '#bo51s-due'
      body.current?.querySelector<HTMLElement>(first)?.focus()
      return
    }
    const form = new FormData()
    form.set('firm', hidden.firm)
    form.set('year', String(hidden.year))
    form.set('version', String(hidden.version))
    form.set('dueOn', dayOf(due) ?? '')
    for (const id of chosen) form.append('household', id)
    start(async () => {
      const answer = await action(form)
      // Sent, the action leaves for the tab; refused, the panel says why and keeps the choices.
      if (answer.field === 'dueOn') {
        const code = answer.code.split('.').at(-1)
        setErrors({
          due: dueMessage(code === 'past' || code === 'beyond' ? code : 'format'),
        })
        body.current?.querySelector<HTMLElement>('#bo51s-due')?.focus()
      } else if (answer.field === 'households') {
        setErrors({ households: texts.errorNone })
      } else {
        setRefused(true)
        body.current?.scrollTo?.({ top: 0 })
      }
    })
  }
  const count =
    picked.length === 0
      ? fill(texts.countNone, 0, rows.length)
      : picked.length === 1
        ? fill(texts.countOne, 1, rows.length)
        : fill(texts.countMany, picked.length, rows.length)
  const householdsError = errors.households ? 'bo51s-households-error' : undefined
  const dueIds = ['bo51s-due-help', errors.due ? 'bo51s-due-error' : null].filter(Boolean)
  return (
    <SidePanel
      open
      onClose={leave}
      title={texts.title}
      submit={{ label: submit, onClick: send, busy, cancel: 'tertiary' }}
      locale={locale}
    >
      <div ref={body} className="bo-stack bo51s">
        {refused && (
          <StatusBanner tone="error" title={texts.refusedTitle} locale={locale}>
            {texts.refusedText}
          </StatusBanner>
        )}
        {texts.ongoing && (
          <StatusBanner tone="info" title={texts.ongoingTitle} locale={locale}>
            {texts.ongoing}
          </StatusBanner>
        )}
        <p>{texts.lede}</p>
        <fieldset className="iv-field bo51s-mode">
          <legend className="iv-field__label">{texts.mode}</legend>
          {drawable && (
            <Check
              type="radio"
              name="dlg-tirage"
              label={texts.modeDraw}
              description={texts.modeDrawHelp}
              checked={mode === 'draw'}
              onChange={() => setMode('draw')}
            />
          )}
          <Check
            type="radio"
            name="dlg-tirage"
            label={texts.modePick}
            description={texts.modePickHelp}
            checked={mode === 'pick'}
            onChange={() => setMode('pick')}
          />
        </fieldset>
        {mode === 'draw' ? (
          <fieldset
            className={`iv-field bo51s-drawn${errors.households ? ' iv-field--error' : ''}`}
            aria-describedby={householdsError}
          >
            <legend className="iv-field__label">
              {drawn.length === 0
                ? texts.drawnNone
                : drawn.length === 1
                  ? texts.drawnOne
                  : fill(texts.drawnMany, drawn.length)}
            </legend>
            {drawn.map((id) => {
              const row = label(id)
              return (
                <Check
                  key={id}
                  name="bo51s-drawn"
                  label={row?.name ?? id}
                  description={row?.small}
                  checked={kept.includes(id)}
                  onChange={(event) => {
                    const on = event.currentTarget.checked
                    setKept((now) => (on ? [...now, id] : now.filter((x) => x !== id)))
                    if (on) setErrors((e) => ({ ...e, households: undefined }))
                  }}
                />
              )
            })}
            {!whole && (
              <div>
                <button type="button" className="iv-button iv-button--secondary" onClick={redraw}>
                  <Icon name="refresh" />
                  {texts.redraw}
                </button>
              </div>
            )}
            {errors.households && (
              <p className="iv-field__error" role="alert" id="bo51s-households-error">
                {errors.households}
              </p>
            )}
          </fieldset>
        ) : (
          <div className="bo-stack bo51s-pick">
            <div className="iv-field">
              <label className="iv-field__label" htmlFor="bo51s-q">
                {texts.q}
              </label>
              <div className="iv-input iv-input--search">
                <Icon name="search" size="sm" />
                <input
                  id="bo51s-q"
                  type="search"
                  value={q}
                  placeholder={texts.qPlaceholder}
                  aria-describedby={householdsError}
                  aria-invalid={errors.households ? true : undefined}
                  onChange={(event) => setQ(event.currentTarget.value)}
                />
              </div>
            </div>
            <p className="bo-sub" aria-live="polite">
              {count}
            </p>
            <fieldset
              className={`iv-field${errors.households ? ' iv-field--error' : ''}`}
              aria-label={texts.list}
            >
              {shown.length === 0 && <p className="iv-muted">{texts.listEmpty}</p>}
              {shown.map((row) => (
                <Check
                  key={row.id}
                  label={row.name}
                  description={
                    row.asked ? (
                      <>
                        {row.small}
                        <br />
                        {row.asked}
                      </>
                    ) : (
                      row.small
                    )
                  }
                  checked={picked.includes(row.id)}
                  disabled={row.disabled}
                  onChange={(event) => {
                    const on = event.currentTarget.checked
                    setPicked((now) => (on ? [...now, row.id] : now.filter((x) => x !== row.id)))
                    if (on) setErrors((e) => ({ ...e, households: undefined }))
                  }}
                />
              ))}
              {errors.households && (
                <p className="iv-field__error" role="alert" id="bo51s-households-error">
                  {errors.households}
                </p>
              )}
            </fieldset>
          </div>
        )}
        <div className={`iv-field${errors.due ? ' iv-field--error' : ''}`}>
          <label className="iv-field__label" htmlFor="bo51s-due">
            {texts.due}
          </label>
          <div className="iv-input">
            <input
              id="bo51s-due"
              type="text"
              inputMode="numeric"
              placeholder={texts.duePlaceholder}
              value={due}
              aria-describedby={dueIds.join(' ')}
              aria-invalid={errors.due ? true : undefined}
              onChange={(event) => {
                setDue(event.currentTarget.value)
                if (errors.due) setErrors((e) => ({ ...e, due: undefined }))
              }}
            />
          </div>
          {errors.due && (
            <p className="iv-field__error" role="alert" id="bo51s-due-error">
              {errors.due}
            </p>
          )}
          <p className="iv-field__help" id="bo51s-due-help">
            {texts.dueHelp}
          </p>
        </div>
        <p className="iv-note">
          <Icon name="info" />
          <span>{texts.note}</span>
        </p>
      </div>
    </SidePanel>
  )
}

/**
 * « Réponse du cabinet, Thibault Lescure » (D3 v200 `BO-51-sondage-suivi-etats`, state 3): the
 * kit's dialog, read only, opened by the page's address; « Fermer » goes back to the list.
 */
export function ReplyDialog({
  title,
  close,
  closeLabel,
  write = null,
  children,
  locale,
}: {
  title: string
  close: string
  closeLabel: string
  /** « Écrire au cabinet » (v202 `BO-51-sondage-reponse-390`): opens the request's thread. */
  write?: { href: string; label: string } | null
  children: ReactNode
  locale: Locale
}) {
  const router = useRouter()
  const leave = () => router.push(close, { scroll: false })
  return (
    <Dialog
      open
      onClose={leave}
      title={title}
      phoneSheet
      actions={
        <>
          {write && (
            <Link
              className="iv-button iv-button--secondary"
              href={write.href}
              scroll={false}
              aria-haspopup="dialog"
            >
              {write.label}
            </Link>
          )}
          <button
            type="button"
            className={`iv-button ${write ? 'iv-button--tertiary' : 'iv-button--secondary'}`}
            onClick={leave}
          >
            {closeLabel}
          </button>
        </>
      }
      locale={locale}
    >
      {children}
    </Dialog>
  )
}
