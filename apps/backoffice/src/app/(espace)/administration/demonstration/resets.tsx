'use client'

import { type Locale, t } from '@1vest/i18n'
import { markResetMine, readResetMine } from '@1vest/portal/client'
import { Dialog, Icon, StatusBanner, Toast, Toasts } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import type { ResetPreview } from '../../../../lib/core'
import { CHECKPOINTS } from '../../../../lib/reset-signin'
import { demoResetAnnounce, demoResetCancel, demoResetPreview, demoResetRun } from '../../actions'

type Gesture = 'demo' | 'full' | (typeof CHECKPOINTS)[number]

/** The notice every page reads (`/parcours/remise`), and BO-01. */
const NOTICE = '/parcours/remise'
const SIGN_IN = '/connexion'

type Phase =
  | { at: 'idle' }
  | { at: 'reading'; gesture: Gesture }
  | { at: 'confirm'; gesture: Gesture; preview: ResetPreview | null }
  | { at: 'counting'; gesture: Gesture; runAt: number; people: number | null }
  /** At 0, until the reset ends (D3 v235): nothing stops it any more. */
  | { at: 'running'; gesture: Gesture; since: number }
  | { at: 'failed'; gesture: Gesture }

const say = (key: string, locale: Locale, values?: Record<string, string | number>) => {
  let text = t(key as Parameters<typeof t>[0], locale) ?? ''
  for (const [name, value] of Object.entries(values ?? {}))
    text = text.replaceAll(`{{${name}}}`, String(value))
  return text
}

/**
 * BO-94 (D3 v233): « Remise à zéro de la démo » (no code) beside « Remise à zéro complète » (the
 * presenter's code, asked by the page first), and the three checkpoints on the soft reset. Each
 * confirmation says what is erased and kept and who is active (never a block); confirmed, a
 * warning banner atop the page counts ten seconds down with « Annuler », the other buttons off;
 * at 0 an information banner says it runs (D3 v235), then the sign-in page says it is done.
 */
export function DemoResets({
  admin,
  last,
  fullConfirm,
  locale,
}: {
  admin: boolean
  /** « Dernière remise à zéro », as the server wrote it; null when unread. */
  last: string | null
  /** The presenter's code was just checked: the full reset's confirmation opens. */
  fullConfirm: boolean
  locale: Locale
}) {
  const router = useRouter()
  const [phase, setPhase] = useState<Phase>({ at: 'idle' })
  const [cancelled, setCancelled] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const cancel = useRef<HTMLButtonElement>(null)
  const ran = useRef(false)
  // The reset this page follows (its time, as the core wrote it): the one this tab announced, here
  // or before a reload. Another administrator's reset shows only its toast (D0 v159), never this
  // page's banners. `polled`: the run's own call is gone, the notice says how it ends.
  const mine = useRef<string | null>(null)
  const polled = useRef(false)
  const s = (key: string, values?: Record<string, string | number>) => say(key, locale, values)
  const open = useCallback((gesture: Gesture) => {
    setPhase({ at: 'reading', gesture })
    demoResetPreview(gesture)
      .then((preview) => setPhase({ at: 'confirm', gesture, preview }))
      .catch(() => setPhase({ at: 'confirm', gesture, preview: null }))
  }, [])
  // After « Vérifier le code », the full reset's confirmation, once.
  const asked = useRef(false)
  useEffect(() => {
    if (!fullConfirm || asked.current) return
    asked.current = true
    open('full')
    router.replace('/administration/demonstration', { scroll: false })
  }, [fullConfirm, open, router])
  const counting = phase.at === 'counting'
  useEffect(() => {
    if (!counting) return
    cancel.current?.focus()
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [counting])
  useEffect(() => {
    if (!cancelled) return
    const timer = window.setTimeout(() => setCancelled(false), 5000)
    return () => window.clearTimeout(timer)
  }, [cancelled])
  const left = counting ? Math.max(0, Math.ceil((phase.runAt - now) / 1000)) : 0
  // At 0 the reset runs, once; done, the server sends this page to the sign-in.
  useEffect(() => {
    if (phase.at !== 'counting' || left > 0 || ran.current) return
    ran.current = true
    const gesture = phase.gesture
    setPhase({ at: 'running', gesture, since: Date.now() })
    const run = async (tries: number): Promise<void> => {
      const answer = await demoResetRun()
      if (answer?.error === 'too_early' && tries > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 500))
        return run(tries - 1)
      }
      ran.current = false
      setPhase({ at: 'failed', gesture })
    }
    void run(4).catch(() => {
      // A redirect moves the page on. Any other end of the call (the network, the function's
      // time) leaves the end to the notice, which this page follows from now on.
      ran.current = false
      polled.current = true
    })
  }, [phase, left])
  // A reload while its reset runs shows the same banner (D3 v235) once the page is served (its
  // reads wait for the reset's end, which most often sends it to the sign-in first); its end sends
  // the page to the sign-in, as the run does, its failure says so.
  const running = phase.at === 'running'
  useEffect(() => {
    mine.current = readResetMine()
    let stop = false
    // While a reset runs, the read waits for its end: one at a time, and only while seen.
    let asking = false
    const ask = () => {
      if (document.visibilityState !== 'visible' || asking) return
      asking = true
      fetch(NOTICE)
        // Read whole even when refused: an unread body keeps the request open.
        .then((r) => r.json().then((b) => (r.ok ? b : null)))
        .then(
          (body: { notice: { state: string; gesture: Gesture; runAt: string } | null } | null) => {
            // A failed read changes nothing.
            if (stop || !body) return
            const notice = body.notice
            // While its own call runs, the call says how it ends.
            if (ran.current || !mine.current) return
            const ours = notice?.runAt === mine.current
            if (notice?.state === 'running' && ours) {
              const at = { gesture: notice.gesture, since: new Date(notice.runAt).getTime() }
              // Never over an open confirmation or a failure shown.
              setPhase((p) => {
                if (p.at !== 'idle' && !(p.at === 'running' && polled.current)) return p
                polled.current = true
                return { at: 'running', ...at }
              })
            } else if (notice?.state === 'done' && ours) {
              const g = notice.gesture
              window.location.assign(
                g === 'demo' || g === 'full'
                  ? `${SIGN_IN}?remise=${g}`
                  : `${SIGN_IN}?reprise=${encodeURIComponent(g)}`,
              )
            } else if (
              polled.current &&
              ((notice?.state === 'cancelled' && ours) ||
                // Gone while it ran: its end was missed, and only a failure leaves no « done ».
                !notice)
            ) {
              // Failed, all or nothing, nothing erased (D3 v235, state 6).
              polled.current = false
              mine.current = null
              setPhase((p) => (p.at === 'running' ? { at: 'failed', gesture: p.gesture } : p))
            }
          },
        )
        .catch(() => undefined)
        .finally(() => {
          asking = false
        })
    }
    ask()
    const timer = window.setInterval(ask, 3000)
    document.addEventListener('visibilitychange', ask)
    return () => {
      stop = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [])
  // Past 30 seconds, a line says it goes on (D3 v235 [P]).
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [running])
  const runBanner = useRef<HTMLDivElement>(null)
  // Its own run takes the focus; one read from another page's reset does not.
  useEffect(() => {
    if (running && !polled.current) runBanner.current?.focus()
  }, [running])
  const confirm = async (gesture: Gesture, people: number | null) => {
    const answer = await demoResetAnnounce(gesture).catch(() => ({ error: 'failed' as const }))
    if ('error' in answer) {
      // Another reset is announced: its message is on the page; this one is not.
      setPhase(answer.error === 'pending' ? { at: 'idle' } : { at: 'failed', gesture })
      return
    }
    markResetMine(answer.runAt)
    mine.current = answer.runAt
    polled.current = false
    const offset = new Date(answer.now).getTime() - Date.now()
    setNow(Date.now())
    setPhase({ at: 'counting', gesture, runAt: new Date(answer.runAt).getTime() - offset, people })
  }
  const abort = async () => {
    setPhase({ at: 'idle' })
    await demoResetCancel().catch(() => undefined)
    setCancelled(true)
  }
  const busy = phase.at === 'counting' || phase.at === 'running'
  const button = (gesture: Gesture, label: string, variant: string, extra?: string) =>
    admin && (
      <div className="iv-box__foot">
        <button
          type="button"
          className={`iv-button iv-button--${variant}`}
          aria-disabled={busy || undefined}
          onClick={() => {
            if (busy) return
            if (gesture === 'full') router.push('/administration/demonstration?confirmer=full')
            else open(gesture)
          }}
        >
          {label}
          {extra && <span className="iv-sr">{extra}</span>}
        </button>
      </div>
    )
  const pointName = (gesture: Gesture) => s(`bo.demo.point.${gesture}`)
  const isPoint = (gesture: Gesture) => gesture !== 'demo' && gesture !== 'full'
  return (
    <>
      {phase.at === 'counting' && (
        <div className="iv-banner iv-banner--warning iv-wide" role="status" aria-live="polite">
          <Icon name="hourglass" />
          <div className="iv-banner__body">
            <span className="iv-sr">
              {left <= 3
                ? s('bo.demo.count.sr.three')
                : isPoint(phase.gesture)
                  ? s('bo.demo.count.sr.point', { point: pointName(phase.gesture) })
                  : s(`bo.demo.count.sr.${phase.gesture}`)}
            </span>
            <span aria-hidden="true">
              <b>
                {isPoint(phase.gesture)
                  ? s('bo.demo.count.point', { point: pointName(phase.gesture), n: left })
                  : s(`bo.demo.count.${phase.gesture}`, { n: left })}
              </b>{' '}
              {phase.people === null
                ? null
                : phase.people === 0
                  ? s('bo.demo.count.nobody')
                  : phase.people === 1
                    ? s('bo.demo.count.people.one')
                    : s('bo.demo.count.people', { n: phase.people })}
            </span>
            <div className="iv-progress" aria-hidden="true">
              <span style={{ width: `${(10 - left) * 10}%` }} />
            </div>
          </div>
          <div className="iv-banner__actions">
            <button
              ref={cancel}
              type="button"
              className="iv-button iv-button--secondary iv-button--sm"
              aria-disabled={left === 0 || undefined}
              onClick={() => left > 0 && void abort()}
            >
              {s('bo.demo.count.cancel')}
            </button>
          </div>
        </div>
      )}
      {phase.at === 'running' && (
        <div
          ref={runBanner}
          className="iv-banner iv-banner--info iv-wide"
          role="status"
          aria-live="polite"
          tabIndex={-1}
        >
          <Icon name="refresh" className="iv-reset__spin" />
          <div className="iv-banner__body">
            <b>{s('ui.reset.running')}</b>{' '}
            {isPoint(phase.gesture)
              ? s('bo.demo.running.point', { point: pointName(phase.gesture) })
              : s(`bo.demo.running.${phase.gesture}`)}
            <div
              className="iv-progress iv-progress--indeterminate bo-progress-run"
              aria-hidden="true"
            >
              <span />
            </div>
            {now - phase.since > 30_000 && <p className="bo-sub">{s('bo.demo.running.long')}</p>}
          </div>
        </div>
      )}
      {phase.at === 'failed' && (
        <StatusBanner tone="error" title={s('ui.reset.failed')} locale={locale}>
          {s('ui.reset.failed.text')}{' '}
          <button
            type="button"
            className="iv-button iv-button--secondary iv-button--sm"
            onClick={() =>
              phase.gesture === 'full'
                ? router.push('/administration/demonstration?confirmer=full')
                : open(phase.gesture)
            }
          >
            {s('ui.reset.retry')}
          </button>
        </StatusBanner>
      )}
      <StatusBanner
        tone="warning"
        wide
        role="note"
        title={s('bo.demo.admins.title')}
        locale={locale}
      >
        {s('bo.demo.admins.text')}
      </StatusBanner>
      <div className="bo-cols bo-cols--2 bo-cols--stretch">
        <section className="iv-box" aria-labelledby="bo94-soft">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="bo94-soft">
              {s('bo.demo.soft')}
            </h2>
          </div>
          <p>{s('bo.demo.soft.text')}</p>
          <p className="bo-sub">{s('bo.demo.soft.code')}</p>
          {button('demo', s('bo.demo.soft.button'), 'primary')}
        </section>
        <section className="iv-box" aria-labelledby="bo94-full">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="bo94-full">
              {s('bo.demo.full')}
            </h2>
          </div>
          <p>{s('bo.demo.full.text')}</p>
          <p className="bo-sub">
            <Icon name="lock" size="sm" /> {s('bo.demo.full.code')}
          </p>
          {button('full', s('bo.demo.full.button'), 'danger')}
        </section>
      </div>
      {admin && (
        <dl className="iv-kv bo-kv-top">
          <dt>{s('bo.demo.last')}</dt>
          <dd>{last ?? s('bo.unavailable')}</dd>
        </dl>
      )}
      <section aria-labelledby="bo94-points">
        <div className="iv-pointshead">
          <h3 id="bo94-points">{s('bo.demo.points')}</h3>
          <span>{s('bo.demo.points.text')}</span>
        </div>
        <div className="bo-cols bo-cols--3 bo-cols--stretch">
          {CHECKPOINTS.map((key) => (
            <div className="iv-box" key={key}>
              <div className="iv-box__head">
                <h3 className="iv-box__title">{pointName(key)}</h3>
              </div>
              <p>{s(`bo.demo.point.${key}.text`)}</p>
              {button(
                key,
                s('bo.demo.point.restore'),
                'secondary',
                s('bo.quote', { text: pointName(key) }),
              )}
            </div>
          ))}
        </div>
      </section>
      {(phase.at === 'reading' || phase.at === 'confirm') && (
        <Confirmation
          gesture={phase.gesture}
          preview={phase.at === 'confirm' ? phase.preview : undefined}
          onClose={() => setPhase({ at: 'idle' })}
          onConfirm={(people) => void confirm(phase.gesture, people)}
          locale={locale}
        />
      )}
      {cancelled && (
        <Toasts>
          <Toast title={s('bo.demo.cancelled')} onClose={() => setCancelled(false)} locale={locale}>
            {s('bo.demo.cancelled.text')}
          </Toast>
        </Toasts>
      )}
    </>
  )
}

/**
 * The confirmation (D3 v233 states 1, 7 and 8): the presenter's dialog without its code, what is
 * erased and kept with the server's numbers, the people active, the sessions that end.
 */
function Confirmation({
  gesture,
  preview,
  onClose,
  onConfirm,
  locale,
}: {
  gesture: Gesture
  /** Undefined while it is read; null when it could not be. */
  preview: ResetPreview | null | undefined
  onClose: () => void
  onConfirm: (people: number | null) => void
  locale: Locale
}) {
  const s = (key: string, values?: Record<string, string | number>) => say(key, locale, values)
  const full = gesture === 'full'
  const point = gesture !== 'demo' && !full
  const files = preview?.demoFiles ?? null
  const accounts = preview?.accounts ?? null
  const count = (n: number | null, many: string, one: string) => (
    <li>
      {n !== null && <b>{n}</b>}
      {s(n === 1 ? one : many)}
    </li>
  )
  const filesLine = count(files, 'bo.demo.erase.files', 'bo.demo.erase.files.one')
  const accountsLine = count(accounts, 'bo.demo.erase.accounts', 'bo.demo.erase.accounts.one')
  const active = preview?.active
  const reading = preview === undefined
  let people: ReactNode = null
  if (!reading) {
    if (!active) {
      people = (
        <StatusBanner tone="info" role="note" locale={locale}>
          {s('ui.reset.unread')}
        </StatusBanner>
      )
    } else if (active.people === 0) {
      people = (
        <p className="iv-note">
          <Icon name="info" size="sm" />
          <span>{s('bo.demo.active.none')}</span>
        </p>
      )
    } else {
      const which =
        active.inJourney > 0 && active.onAccount > 0
          ? s('bo.demo.active.journey.account', { n: active.inJourney, m: active.onAccount })
          : active.inJourney > 0
            ? s('bo.demo.active.journey', { n: active.inJourney })
            : active.onAccount > 0
              ? s('bo.demo.active.account', { m: active.onAccount })
              : ''
      people = (
        <StatusBanner tone="info" role="note" title={s('bo.demo.active.title')} locale={locale}>
          {active.people === 1
            ? s('bo.demo.active.one')
            : s('bo.demo.active', { n: active.people })}
          {which}
          {s(active.people === 1 ? 'bo.demo.active.end.one' : 'bo.demo.active.end')}
        </StatusBanner>
      )
    }
  }
  const title = full
    ? s('bo.demo.full.confirm')
    : point
      ? s('bo.demo.point.confirm', { point: s(`bo.demo.point.${gesture}`) })
      : s('bo.demo.soft.confirm')
  const go = full
    ? s('bo.demo.full.button')
    : point
      ? s('bo.demo.point.restore')
      : s('bo.demo.soft.go')
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      phoneSheet
      role={full ? 'alertdialog' : 'dialog'}
      className="iv-presenter"
      actions={
        <>
          <button
            key="no"
            type="button"
            className="iv-button iv-button--tertiary"
            onClick={onClose}
          >
            {s('bo.cancel')}
          </button>
          <button
            key="go"
            type="button"
            className={`iv-button iv-button--${full ? 'danger' : 'primary'}`}
            aria-disabled={reading || undefined}
            onClick={() => !reading && onConfirm(active ? active.people : null)}
          >
            {reading && <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />}
            {go}
          </button>
        </>
      }
      locale={locale}
    >
      <p>{s(point ? 'bo.demo.erase.point' : 'bo.demo.erase.reset')}</p>
      <ul className="iv-presenter__counts">
        {full && accountsLine}
        {filesLine}
        {gesture === 'demo' && <li>{s('bo.demo.erase.typed')}</li>}
      </ul>
      {full ? (
        <p>{s('bo.demo.erase.reset.then')}</p>
      ) : (
        <>
          <p>{s(point ? 'bo.demo.keep.point' : 'bo.demo.keep')}</p>
          <ul className="iv-presenter__counts">
            {count(accounts, 'bo.demo.erase.accounts', 'bo.demo.erase.accounts.one')}
            {gesture === 'demo' && <li>{s('bo.demo.keep.progress')}</li>}
          </ul>
        </>
      )}
      {people}
      {point ? (
        <p>{s(`bo.demo.point.${gesture}.then`)}</p>
      ) : (
        <p>{s(full ? 'bo.demo.sessions.full' : 'bo.demo.sessions.demo')}</p>
      )}
    </Dialog>
  )
}
