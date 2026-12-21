'use client'

import { type Locale, t } from '@1vest/i18n'
import {
  ResetCancelledToast,
  ResetDialog,
  type ResetDialogState,
  ResetDoneToast,
  type ResetReader,
  ResetToast,
  StatusBanner,
  Toasts,
} from '@1vest/ui'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { startJourney } from './go'

/*
 * The resets announced ten seconds ahead in a portal's pages (D0 v159 `DemoReset`; owner,
 * 15 December 2026): the message on every open page, and « Remettre la démo à zéro et rejouer »
 * on a played journey's card. The calls go to this portal's `/parcours/remise` routes.
 */

const NOTICE = '/parcours/remise'
const CARD = '/parcours/remise/demande'
const FINISH = '/parcours/remise/fin'
/** How often an open page asks: with the notice's 1 s cache, about six of the ten seconds are left at worst. */
const POLL_MS = 3000
/** « Remise à zéro annulée. » goes by itself after five seconds (D0 v159). */
const CANCELLED_MS = 5000
/** The tab that announced a reset shows its own countdown, never the message (`runAt`). */
const MINE = 'iv-reset-mine'
/** A reset ran while this tab was open: its sign-in says so, once (D0 v160). */
const DONE = 'iv-reset-done'
/** The mark of a reset seen to its end serves the sign-in that follows it, not a later one. */
const DONE_MS = 10 * 60 * 1000
/** The portal's sign-in, where « Se reconnecter » leads. */
const SIGN_IN = '/connexion'

/** A reset seen to its end: whose session it ended, and which reset it was. */
type Ended = { reader: 'demo' | 'erased'; gesture: string }

/** The sign-in after a reset (D0 v160): whose session it ended, once, if this tab saw it end. */
export function takeResetDone(): Ended | null {
  try {
    const raw = window.sessionStorage.getItem(DONE)
    window.sessionStorage.removeItem(DONE)
    const seen = JSON.parse(raw ?? 'null') as {
      reader?: unknown
      gesture?: unknown
      at?: unknown
    } | null
    if (typeof seen?.at !== 'number' || Date.now() - seen.at > DONE_MS) return null
    if (seen.reader !== 'demo' && seen.reader !== 'erased') return null
    return { reader: seen.reader, gesture: typeof seen.gesture === 'string' ? seen.gesture : '' }
  } catch {
    return null
  }
}

function markResetDone(reader: ResetReader, gesture: string) {
  try {
    window.sessionStorage.setItem(DONE, JSON.stringify({ reader, gesture, at: Date.now() }))
  } catch {
    // Without storage the sign-in says nothing more: no harm.
  }
}

/** `done`: the core read the reset's own line, written when it ran (issue #1229). */
type Notice = {
  state: 'announced' | 'running' | 'cancelled' | 'done'
  gesture: string
  runAt: string
} | null

/**
 * The tab announced the reset that runs at `runAt`: its pages leave the message out, the
 * cancelled one too. Kept after a cancel or a failure, so the last answer read before the cancel
 * never shows this tab its own announcement.
 */
export function markResetMine(runAt: string) {
  try {
    window.sessionStorage.setItem(MINE, runAt)
  } catch {
    // A browser that keeps nothing shows the message as well: no harm.
  }
}

/** The reset this tab announced last (its time), if any. */
export function readResetMine(): string | null {
  try {
    return window.sessionStorage.getItem(MINE)
  } catch {
    return null
  }
}

function forgetResetMine() {
  try {
    window.sessionStorage.removeItem(MINE)
  } catch {
    // Nothing kept, nothing to forget.
  }
}

function isMine(runAt: string) {
  return readResetMine() === runAt
}

/** The seconds left until `runAt`, by the server's clock as the last answer gave it. */
function useCountdown(runAt: string | null, offset: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!runAt) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [runAt])
  if (!runAt) return 0
  return Math.max(0, (new Date(runAt).getTime() - (now + offset)) / 1000)
}

/**
 * The message of a reset announced, on every open page of the three portals (D0 v159): asked
 * every three seconds while the page is seen. `kept`: an account a real person created, whose data
 * the soft reset keeps and the full one erases (D3 v233). At 0 and while it runs, « Remise à zéro
 * en cours… »; once the core says it ran, the end (D0 v160, v161). A page ends only the reset it
 * saw announced or running: one cancelled or failed while it was hidden ends nothing, and a read
 * that fails changes nothing.
 */
export function ResetNotice({ kept = false, locale }: { kept?: boolean; locale: Locale }) {
  const [notice, setNotice] = useState<Notice>(null)
  const [offset, setOffset] = useState(0)
  const [cancelled, setCancelled] = useState<string | null>(null)
  const [done, setDone] = useState<ResetReader | null>(null)
  // The reset this page saw (its time), whom it was for and which it was.
  const seen = useRef<string | null>(null)
  const readerOf = useRef<ResetReader>('demo')
  const gestureOf = useRef('')
  useEffect(() => {
    let stop = false
    // While a reset runs, the read waits for its end: one at a time.
    let asking = false
    const ask = () => {
      if (document.visibilityState !== 'visible' || asking) return
      asking = true
      fetch(NOTICE)
        // Read whole even when refused: an unread body keeps the request open.
        .then((r) => r.json().then((b) => (r.ok ? b : null)))
        .then((body: { notice: Notice; now: string } | null) => {
          if (stop || !body) return
          setOffset(new Date(body.now).getTime() - Date.now())
          setNotice(body.notice)
        })
        .catch(() => undefined)
        .finally(() => {
          asking = false
        })
    }
    ask()
    const timer = window.setInterval(ask, POLL_MS)
    document.addEventListener('visibilitychange', ask)
    return () => {
      stop = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [])
  // The end's message stays until the next navigation (D0 v161).
  const path = usePathname()
  const at = useRef(path)
  useEffect(() => {
    if (at.current === path) return
    at.current = path
    setDone(null)
  }, [path])
  const ours = !!notice && !isMine(notice.runAt)
  const announced = ours && notice?.state === 'announced' ? notice : null
  // While it runs (D0 v160, v161), whoever reads it.
  const running = ours && notice?.state === 'running' ? notice : null
  const reader: ResetReader = !kept ? 'demo' : notice?.gesture === 'full' ? 'erased' : 'kept'
  const live = announced ?? running
  // Each answer read, once: what it starts, what it ends.
  useEffect(() => {
    if (live) {
      seen.current = live.runAt
      readerOf.current = reader
      gestureOf.current = live.gesture
    } else if (notice?.state === 'done' && seen.current === notice.runAt) {
      seen.current = null
      markResetDone(readerOf.current, gestureOf.current)
      setDone(readerOf.current)
    } else if (notice?.state === 'cancelled' && seen.current === notice.runAt) {
      // « Annulée » only where the announcement was seen, for five seconds.
      seen.current = null
      setCancelled(notice.runAt)
    } else if (!notice) {
      // Nothing announced any more: there is nothing to end.
      seen.current = null
    }
  }, [live, notice, reader])
  useEffect(() => {
    if (!cancelled) return
    const timer = window.setTimeout(() => setCancelled(null), CANCELLED_MS)
    return () => window.clearTimeout(timer)
  }, [cancelled])
  const seconds = useCountdown(announced?.runAt ?? null, offset)
  if (announced && seconds > 0)
    return (
      <Toasts>
        <ResetToast seconds={seconds} reader={reader} locale={locale} />
      </Toasts>
    )
  // At 0, before a runner takes it, it reads as running already.
  if (live)
    return (
      <Toasts>
        <ResetToast seconds={0} running reader={reader} locale={locale} />
      </Toasts>
    )
  if (cancelled)
    return (
      <Toasts>
        <ResetCancelledToast onClose={() => setCancelled(null)} locale={locale} />
      </Toasts>
    )
  // An erased account has nothing left to reload: its next action lands on the sign-in, which
  // says so (D0 v161).
  if (done && done !== 'erased')
    return (
      <Toasts>
        <ResetDoneToast
          href={done === 'kept' ? window.location.href : SIGN_IN}
          onReload={done === 'kept' ? () => window.location.reload() : undefined}
          locale={locale}
        />
      </Toasts>
    )
  return null
}

type Replay = { id: string; entry?: string; title: string; state: ResetDialogState }

const post = (url: string, body: unknown) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

/**
 * « Remettre la démo à zéro et rejouer » (D0 v159) on a journey played once between two resets:
 * the people active read, the confirmation, the soft reset announced and counted down from ten,
 * « Annuler la remise à zéro », then at 0 the reset and the journey from step 1.
 */
export function useReplayReset(titleOf: (id: string) => string, locale: Locale) {
  const [replay, setReplay] = useState<Replay | null>(null)
  const [runAt, setRunAt] = useState<{ at: string; offset: number } | null>(null)
  const ran = useRef<string | null>(null)
  const seconds = useCountdown(runAt?.at ?? null, runAt?.offset ?? 0)
  const set = (state: ResetDialogState) => setReplay((r) => (r ? { ...r, state } : r))
  const onReset = useCallback(
    (id: string, entry?: string) => {
      setReplay({ id, entry, title: titleOf(id), state: { phase: 'reading' } })
      fetch(CARD, { cache: 'no-store' })
        // Read whole even when refused: an unread body keeps the request open.
        .then((r) => r.json().then((b) => (r.ok ? b : null)))
        .then((body: { active: { people: number; inJourney: number } } | null) =>
          setReplay((r) =>
            r?.id === id ? { ...r, state: { phase: 'confirm', active: body?.active ?? null } } : r,
          ),
        )
        .catch(() =>
          setReplay((r) =>
            r?.id === id ? { ...r, state: { phase: 'confirm', active: null } } : r,
          ),
        )
    },
    [titleOf],
  )
  const confirm = async () => {
    if (!replay) return
    const sent = await post(CARD, {}).catch(() => null)
    if (sent?.status === 409) {
      // Another reset is announced: its message says when it runs.
      setReplay(null)
      return
    }
    const body = sent?.ok
      ? ((await sent.json().catch(() => null)) as { runAt: string; now: string } | null)
      : null
    if (!body) {
      set({ phase: 'failed' })
      return
    }
    markResetMine(body.runAt)
    setRunAt({ at: body.runAt, offset: new Date(body.now).getTime() - Date.now() })
    set({ phase: 'counting', seconds: 10 })
  }
  const abort = async () => {
    setRunAt(null)
    setReplay(null)
    await post(FINISH, { action: 'cancel' }).catch(() => null)
  }
  // At 0, the reset runs (once), then the journey opens at step 1.
  useEffect(() => {
    if (!runAt || !replay || seconds > 0 || ran.current === runAt.at) return
    ran.current = runAt.at
    setReplay((r) => (r ? { ...r, state: { phase: 'running' } } : r))
    const { id, entry } = replay
    const run = async (tries: number): Promise<boolean> => {
      const done = await post(FINISH, { action: 'run' }).catch(() => null)
      if (done?.status === 425 && tries > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 500))
        return run(tries - 1)
      }
      return Boolean(done?.ok)
    }
    void run(4).then(async (ok) => {
      setRunAt(null)
      if (!ok) {
        setReplay((r) => (r ? { ...r, state: { phase: 'failed' } } : r))
        return
      }
      if (!(await startJourney(id, entry))) window.location.reload()
    })
  }, [runAt, replay, seconds])
  const dialog = replay ? (
    <ResetDialog
      open
      journey={replay.title}
      state={replay.state.phase === 'counting' ? { phase: 'counting', seconds } : replay.state}
      onConfirm={() => void confirm()}
      onClose={() => setReplay(null)}
      onAbort={() => void abort()}
      locale={locale}
    />
  ) : null
  return { onReset, dialog }
}

type Words = { title: string; text: string }

/**
 * The sign-in after a reset (INV-01, PAR-01, BO-01; D0 v160, D3 v235 and v237 state 5): an
 * information banner under the title, once, with « Masquer le message ». `given` is what the page
 * was sent with (BO-94's `?remise=`, `?reprise=`); otherwise it shows if this tab saw a reset run,
 * or announced the one that just ran (a reload while it ran lands here). `variants`: a portal's
 * own words by reset (BO-01, D3 v237), else D0 v160's by whose session it ended.
 */
export function ResetSignIn({
  given,
  variants,
  locale,
}: {
  given?: Words
  variants?: Readonly<Record<string, Words>>
  locale: Locale
}) {
  const [shown, setShown] = useState<Words | null>(given ?? null)
  useEffect(() => {
    let stop = false
    const words = ({ reader, gesture }: Ended): Words =>
      variants?.[gesture] ?? {
        title: t('ui.reset.signin.title', locale),
        text: t(`ui.reset.signin.${reader}`, locale),
      }
    const seen = takeResetDone()
    const mine = readResetMine()
    // Once (D3 v235): the address that asked for it forgets it, so a reload does not show it again.
    if (given) {
      const url = new URL(window.location.href)
      url.searchParams.delete('remise')
      url.searchParams.delete('reprise')
      window.history.replaceState(null, '', url)
    } else if (seen) setShown(words(seen))
    else if (mine)
      // This tab announced a reset and left its page before the end: the core says if it ran.
      fetch(NOTICE)
        // Read whole even when refused: an unread body keeps the request open.
        .then((r) => r.json().then((b) => (r.ok ? b : null)))
        .then((body: { notice: Notice } | null) => {
          const notice = body?.notice
          if (stop || notice?.state !== 'done' || notice.runAt !== mine) return
          forgetResetMine()
          setShown(
            words({
              reader: notice.gesture === 'full' ? 'erased' : 'demo',
              gesture: notice.gesture,
            }),
          )
        })
        .catch(() => undefined)
    return () => {
      stop = true
    }
  }, [given, variants, locale])
  if (!shown) return null
  return (
    <div className="iv-reset-signin">
      <StatusBanner
        tone="info"
        title={shown.title}
        onDismiss={() => setShown(null)}
        locale={locale}
      >
        {shown.text}
      </StatusBanner>
    </div>
  )
}
