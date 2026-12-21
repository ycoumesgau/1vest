'use client'

import type { Locale } from '@1vest/i18n'
import {
  type DemoBannerGuide,
  DemoMailButton,
  DemoMailbox,
  dialogSheetMedia,
  EntryHome,
  type EntryJourney,
  type EntrySpace,
  type JourneyActions,
  JourneysPanel,
  JourneysSeen,
  type MailboxItem,
  ProjectPitch,
  tx,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react'
import type { Audience } from '../core'
import { useMedia } from '../shell'
import type { EntryJourneyData } from './entry'
import { postTo, startJourney } from './go'
import { useReplayReset } from './reset'

/**
 * The guide layer in a page (PRD 50; D0 v120 to v125): the banner's « Parcours guidés » menu
 * with the demonstration mailbox and the DL-13 switch, and the guided home. Every call goes to
 * this portal's own `/parcours/…` routes, which call `core` with the browser's mark.
 */

/** Where the guide's links lead: the home of the demonstration and its sections. */
export type GuideLinks = { home: string; seen: string }

/** Where the home opens the presentation video: the banner's « Revoir la présentation ». */
export const VIDEO_HASH = '#presentation'

type Line = {
  id: string
  to: string
  subject: string
  at: string
  run: string | null
  how: 'code' | 'link'
}

/**
 * The mailbox's last opening on this browser, as it was kept before D0 v164: what arrived before
 * it stays read. Since then, an e-mail is read once it is opened (`OPENED_KEY`).
 */
const SEEN_KEY = 'iv_mailbox_seen'
/** The e-mails this browser opened (D0 v164: the counter drops as e-mails are opened). */
const OPENED_KEY = 'iv_mailbox_opened'
/** The ids kept: the box shows far fewer. */
const OPENED_KEPT = 200
const POLL_OPEN_MS = 10_000
const POLL_CLOSED_MS = 60_000

/**
 * The page's mailboxes speak through events: an e-mail opened in one counts in all, a read list
 * is every counter's, and the top bar's DemoMailButton asks the guide's layer for its window.
 */
const OPENED_EVENT = 'iv-mailbox-opened'
const LINES_EVENT = 'iv-mailbox-lines'
/** The top bar's button asks for the window; `detail` is the button, given the focus back. */
export const MAILBOX_OPEN_EVENT = 'iv-mailbox-open'
/** The guide's window opened or closed; `detail` is `{ open, id }`. */
export const MAILBOX_STATE_EVENT = 'iv-mailbox-state'

const openedOf = (): string[] => {
  try {
    const kept = JSON.parse(window.localStorage.getItem(OPENED_KEY) ?? '[]') as unknown
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

const timeOf = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at))

/** The frame's sandbox: no script, no access to this portal; its links open in a new tab. */
export const MAIL_SANDBOX = 'allow-popups allow-popups-to-escape-sandbox'

/**
 * The e-mail's document with its links opening in a new tab: `<base>` goes in its head, so that
 * the doctype stays first and the e-mail renders as its reader gets it.
 */
export function mailDocument(html: string) {
  const base = '<base target="_blank">'
  const head = /<head(\s[^>]*)?>/i.exec(html)
  if (head) return html.replace(head[0], `${head[0]}${base}`)
  return `${base}${html}`
}

/** An e-mail in its frame: the e-mail as its reader gets it, its links in a new tab. */
export function MailFrame({ subject, html }: { subject: string; html: string }) {
  return (
    <iframe
      className="iv-portal-mailframe"
      title={subject}
      sandbox={MAIL_SANDBOX}
      srcDoc={mailDocument(html)}
    />
  )
}

/**
 * The mailbox's lines, read again while it is open (and, seldom, while closed: its counter).
 * « Nouveau » is an e-mail this browser has not opened (D0 v164): opening the box does not
 * reset the counter, opening an e-mail does. Every mailbox of the page shares what one reads.
 */
export function useMailbox(open: boolean, locale: Locale) {
  const [lines, setLines] = useState<Line[] | null>(null)
  // D0 v127: the list not read yet is « Lecture des e-mails… », a failed read « Réessayer »; a
  // later read that fails keeps the list it had.
  const [failed, setFailed] = useState(false)
  const [round, setRound] = useState(0)
  const [seen, setSeen] = useState(0)
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set())
  useEffect(() => {
    setSeen(Number(window.localStorage.getItem(SEEN_KEY) ?? 0) || 0)
    const again = () => setOpened(new Set(openedOf()))
    const shared = (event: Event) => {
      const items = (event as CustomEvent<Line[]>).detail
      if (Array.isArray(items)) setLines(items)
    }
    again()
    const stored = (event: StorageEvent) => {
      if (event.key === OPENED_KEY) again()
    }
    window.addEventListener(OPENED_EVENT, again)
    window.addEventListener(LINES_EVENT, shared)
    window.addEventListener('storage', stored)
    return () => {
      window.removeEventListener(OPENED_EVENT, again)
      window.removeEventListener(LINES_EVENT, shared)
      window.removeEventListener('storage', stored)
    }
  }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` is « Réessayer », a read at once
  useEffect(() => {
    let stop = false
    const read = async () => {
      if (document.visibilityState === 'hidden') return
      try {
        const response = await fetch(`/parcours/boite?lang=${locale}`, { cache: 'no-store' })
        if (!response.ok) throw new Error('unread')
        const items = ((await response.json()) as { items: Line[] }).items
        if (stop) return
        setFailed(false)
        // Every counter of the page takes it (this one too, by the event).
        window.dispatchEvent(new CustomEvent(LINES_EVENT, { detail: items }))
      } catch {
        // The next read tries again; the list keeps what it had.
        if (!stop) setFailed(true)
      }
    }
    void read()
    const timer = window.setInterval(read, open ? POLL_OPEN_MS : POLL_CLOSED_MS)
    return () => {
      stop = true
      window.clearInterval(timer)
    }
  }, [open, locale, round])
  const retry = useCallback(() => {
    setFailed(false)
    setRound((n) => n + 1)
  }, [])
  const markOpened = useCallback((id: string) => {
    const kept = openedOf()
    if (kept.includes(id)) return
    try {
      window.localStorage.setItem(OPENED_KEY, JSON.stringify([...kept, id].slice(-OPENED_KEPT)))
    } catch {
      // Storage full or blocked: the e-mail stays counted, nothing else breaks.
      return
    }
    window.dispatchEvent(new Event(OPENED_EVENT))
  }, [])
  const isNew = useCallback(
    (l: Line) => Date.parse(l.at) > seen && !opened.has(l.id),
    [seen, opened],
  )
  const unread = (lines ?? []).filter(isNew).length
  const list: 'loading' | 'failed' | undefined =
    lines !== null ? undefined : failed ? 'failed' : 'loading'
  return { lines, unread, isNew, markOpened, list, retry }
}

/**
 * The guide's window answers the top bar's DemoMailButton (D0 v164): the button's press opens it,
 * its closing gives the focus back to the button, and the button hears whether it is open.
 */
export function useMailboxOpener(open: boolean, show: () => void, id: string) {
  const from = useRef<HTMLElement | null>(null)
  const showing = useRef(show)
  showing.current = show
  useEffect(() => {
    const ask = (event: Event) => {
      const button = (event as CustomEvent<HTMLElement>).detail
      from.current = button instanceof HTMLElement ? button : null
      showing.current()
    }
    window.addEventListener(MAILBOX_OPEN_EVENT, ask)
    return () => window.removeEventListener(MAILBOX_OPEN_EVENT, ask)
  }, [])
  const was = useRef(open)
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(MAILBOX_STATE_EVENT, { detail: { open, id } }))
    if (was.current && !open && from.current) {
      from.current.focus()
      from.current = null
    }
    was.current = open
  }, [open, id])
}

/**
 * The top bar's DemoMailButton (D0 v164), in the three portals once journeys are offered: the
 * same count as the guide's, and the guide's window (the free visit's or the run's).
 */
export function MailboxButton({ locale }: { locale: Locale }) {
  const box = useMailbox(false, locale)
  const [state, setState] = useState<{ open: boolean; id?: string }>({ open: false })
  useEffect(() => {
    const heard = (event: Event) => {
      const detail = (event as CustomEvent<{ open: boolean; id: string }>).detail
      if (detail) setState(detail)
    }
    window.addEventListener(MAILBOX_STATE_EVENT, heard)
    return () => window.removeEventListener(MAILBOX_STATE_EVENT, heard)
  }, [])
  return (
    <DemoMailButton
      count={box.unread}
      expanded={state.open}
      controls={state.id}
      onOpen={(button) =>
        window.dispatchEvent(new CustomEvent(MAILBOX_OPEN_EVENT, { detail: button }))
      }
      locale={locale}
    />
  )
}

/** DL-10: the window of the demonstration mailbox, its message in a sandboxed frame. */
export function MailboxWindow({
  open,
  free = true,
  onClose,
  lines,
  isNew,
  onOpened,
  id,
  list,
  onRetry,
  first = false,
  locale,
}: {
  open: boolean
  /**
   * Opened by the guide for the file's client: on the newest e-mail not opened yet, the one that
   * brings the code or the link, never on an empty pane (the review of 16 December 2026).
   */
  first?: boolean
  /** A free visit's mailbox; in a journey, the run's (D0 v120 and v121). */
  free?: boolean
  onClose: () => void
  lines: Line[] | null
  /** Not opened yet on this browser (D0 v164). */
  isNew: (line: Line) => boolean
  /** An e-mail opened: it is read. */
  onOpened: (id: string) => void
  /** The window's id, for the top bar's button. */
  id?: string
  list: 'loading' | 'failed' | undefined
  onRetry: () => void
  locale: Locale
}) {
  const [current, setCurrent] = useState<string>()
  const phone = useMedia(dialogSheetMedia)
  const [message, setMessage] = useState<{ subject: string; html: string } | 'failed' | null>(null)
  // Once per opening: a visitor who goes back to the list stays on it.
  const [landed, setLanded] = useState(false)
  useEffect(() => {
    if (!open) {
      setLanded(false)
      return
    }
    if (!first || landed || !lines) return
    setLanded(true)
    // On the newest e-mail not opened, whichever was read at the last opening.
    const newest = lines.find(isNew)
    if (newest) {
      setCurrent(newest.id)
      onOpened(newest.id)
    }
  }, [open, first, landed, lines, isNew, onOpened])
  useEffect(() => {
    setMessage(null)
    if (!current) return
    let stop = false
    void fetch(`/parcours/boite/${encodeURIComponent(current)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!stop) setMessage(body ? (body as { subject: string; html: string }) : 'failed')
      })
      .catch(() => {
        if (!stop) setMessage('failed')
      })
    return () => {
      stop = true
    }
  }, [current])
  const line = (lines ?? []).find((l) => l.id === current)
  const items: MailboxItem[] = (lines ?? []).map((l) => ({
    id: l.id,
    to: l.to,
    subject: l.subject,
    time: timeOf(l.at, locale),
    dateTime: l.at,
    unread: isNew(l),
  }))
  return (
    <DemoMailbox
      open={open}
      onClose={onClose}
      free={free}
      items={items}
      current={current}
      onOpenItem={(item) => {
        setCurrent(item)
        if (item) onOpened(item)
      }}
      phone={phone}
      list={list}
      onRetry={onRetry}
      id={id}
      how={
        line && message && message !== 'failed'
          ? {
              icon: line.how === 'code' ? 'key' : 'link',
              text: tx(
                line.how === 'code' ? 'ui.guide.mail.how.code' : 'ui.guide.mail.how.link',
                locale,
              ),
            }
          : undefined
      }
      message={
        message === 'failed' ? (
          <p className="iv-portal-mailfailed" role="status">
            {tx('ui.guide.mail.failed', locale)}
          </p>
        ) : message ? (
          <MailFrame subject={message.subject} html={message.html} />
        ) : undefined
      }
      locale={locale}
    />
  )
}

/**
 * The banner's « Parcours guidés » in a free visit (D0 v120 to v123): its menu, the mailbox
 * window it opens, the switch « Afficher les dossiers des autres visiteurs ».
 */
export function useGuideBanner({
  links,
  others,
  video,
  locale,
}: {
  links: GuideLinks
  others: boolean
  /** The presentation video's address is set: « Revoir la présentation » in the menu. */
  video: boolean
  locale: Locale
}): { guide: DemoBannerGuide; mailbox: ReactNode } {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(others)
  const box = useMailbox(open, locale)
  const journeys = useJourneysPanel(locale)
  const windowId = useId()
  useMailboxOpener(open, () => setOpen(true), windowId)
  const close = () => setOpen(false)
  return {
    guide: {
      // D0 v138: « Choisir un parcours » opens the journeys' panel in place.
      onCatalogue: journeys.show,
      onMailbox: () => setOpen(true),
      newMail: box.unread,
      onProgress: () => window.location.assign(links.seen),
      ...(video ? { onVideo: () => window.location.assign(`${links.home}${VIDEO_HASH}`) } : {}),
      others: {
        on: shown,
        onToggle: (on) => {
          setShown(on)
          void fetch('/parcours/autres', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ on }),
          })
            .then((response) => {
              if (!response.ok) throw new Error('refused')
              router.refresh()
            })
            // Not kept: the switch shows what is in force.
            .catch(() => setShown(!on))
        },
      },
    },
    mailbox: (
      <>
        <MailboxWindow
          open={open}
          onClose={close}
          lines={box.lines}
          isNew={box.isNew}
          onOpened={box.markOpened}
          id={windowId}
          list={box.list}
          onRetry={box.retry}
          locale={locale}
        />
        {journeys.panel}
      </>
    ),
  }
}

/** The guide's gestures from a journey's detail: through this portal's `/parcours/…` routes. */
export const journeyActions: JourneyActions = {
  onStart: startJourney,
  onResume: (id) => postTo('/parcours/reprendre', { journey: id }),
  // « Lire le parcours » (PRD 6.6): a run of its own that reads what the group's produced.
  onRead: (id) => startJourney(id, 'read'),
}

/** A journey as the kit takes it: its day's limit as the catalogue's card says it (DL-16). */
export function entryJourney({ limit, ...j }: EntryJourneyData): EntryJourney {
  return limit
    ? {
        ...j,
        limit: (
          <>
            <b>{limit.title}</b> {limit.text}
          </>
        ),
      }
    : j
}

/** The sign-in pages' « Choisir un parcours » opens the banner's panel (one panel per page). */
const JOURNEYS_EVENT = 'ez:journeys'
export const openJourneys = () => window.dispatchEvent(new Event(JOURNEYS_EVENT))

/**
 * The guided journeys' panel from the banner (D0 v138): list then detail, read from this portal's
 * `/parcours/catalogue` as it opens (a GET that only reads; no session).
 */
export function useJourneysPanel(locale: Locale) {
  const [open, setOpen] = useState(false)
  const [journey, setJourney] = useState<string>()
  const [data, setData] = useState<{
    journeys: EntryJourneyData[]
    progress: { done: number; total: number }
  } | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [round, setRound] = useState(0)
  const show = useCallback(() => {
    setJourney(undefined)
    setOpen(true)
  }, [])
  useEffect(() => {
    window.addEventListener(JOURNEYS_EVENT, show)
    return () => window.removeEventListener(JOURNEYS_EVENT, show)
  }, [show])
  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` is « Réessayer », a read at once
  useEffect(() => {
    if (!open) return
    let stop = false
    setState((s) => (data && s === 'ready' ? s : 'loading'))
    fetch(`/parcours/catalogue?lang=${locale}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('unread'))))
      .then((body: { journeys: EntryJourneyData[]; progress: { done: number; total: number } }) => {
        if (stop) return
        // No journey read (`core` unreached reads as none): the panel says so, with « Réessayer ».
        if (body.journeys.length === 0) {
          setState('failed')
          return
        }
        setData(body)
        setState('ready')
      })
      .catch(() => {
        if (!stop) setState('failed')
      })
    return () => {
      stop = true
    }
  }, [open, locale, round])
  // D0 v159: « Remettre la démo à zéro et rejouer » on J7, J8 and J9 once played; the panel only,
  // never the demonstration's home (owner, 15 December 2026).
  const journeys = data?.journeys
  const titleOf = useCallback(
    (id: string) => journeys?.find((j) => j.id === id)?.title ?? '',
    [journeys],
  )
  const replay = useReplayReset(titleOf, locale)
  return {
    show,
    panel: (
      <>
        <JourneysPanel
          open={open}
          onClose={() => setOpen(false)}
          journeys={(data?.journeys ?? []).map(entryJourney)}
          journey={journey}
          onJourney={setJourney}
          list
          progress={data?.progress}
          state={state}
          onRetry={() => setRound((n) => n + 1)}
          actions={{ ...journeyActions, onReset: replay.onReset }}
          hrefOf={(id) => (id ? `#parcours-${id}` : '#parcours')}
          locale={locale}
        />
        {replay.dialog}
      </>
    ),
  }
}

/**
 * The panel alone, while a journey plays here: the guide's bar replaces the banner's menu, but
 * « Suivre un parcours guidé » (« Changer de profil ») and the sign-in's guide line still open it.
 */
export function JourneysPanelAlone({ locale }: { locale: Locale }) {
  return useJourneysPanel(locale).panel
}

/**
 * « Présentation du projet » on the home (D0 v140, DL-02): its window holds the video, the
 * ecosystem diagram and the why; the banner's « Revoir la présentation » opens it by
 * `#presentation`. A video asked to play marks the presentation seen.
 */
function HomePitch({
  video,
  offered,
  locale,
}: {
  video: string | null
  offered: boolean
  locale: Locale
}) {
  const [open, setOpen] = useState(false)
  const told = useRef(false)
  useEffect(() => {
    if (window.location.hash === VIDEO_HASH) setOpen(true)
  }, [])
  // Once the window has closed and given the focus back to its opener (which brings the pitch
  // back into view), the section is scrolled to and its heading takes the focus (the owner on
  // 16 December 2026: the buttons only closed the window).
  const to = (id: string) => () =>
    window.setTimeout(() => {
      const section = document.getElementById(id)
      if (!section) return
      const heading = section.querySelector<HTMLElement>('h2')
      if (heading) {
        heading.tabIndex = -1
        heading.focus({ preventScroll: true })
      }
      section.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  return (
    <ProjectPitch
      video={video}
      offered={offered}
      open={open}
      onOpenChange={setOpen}
      onPlay={() => {
        if (told.current) return
        told.current = true
        void fetch('/parcours/video', { method: 'POST' }).catch(() => undefined)
      }}
      onFree={to('libre')}
      onGuide={to('parcours')}
      locale={locale}
    />
  )
}

/**
 * The demonstration's home (D0 v138, EntryHome): « Entrer librement » posts the person to their
 * space's `/auth/profil` (an address of its own host: the session is that host's), « Suivre un
 * parcours guidé » opens a journey's detail in place.
 */
export function EntryHomePage({
  spaces,
  actions,
  journeys,
  progress,
  seen,
  signIn,
  video,
  videoSeen,
  end,
  footer,
  locale,
}: {
  spaces: EntrySpace[]
  /** Each space's `/auth/profil`, with its host. */
  actions: Record<Audience, string>
  journeys: EntryJourneyData[]
  progress: { done: number; doing: number }
  seen: string
  signIn: string
  video: string | null
  videoSeen: boolean
  end: ReactNode
  footer: ReactNode
  locale: Locale
}) {
  const form = useRef<HTMLFormElement>(null)
  const [picked, setPicked] = useState<{ id: string; action: string } | null>(null)
  useEffect(() => {
    if (picked) form.current?.requestSubmit()
  }, [picked])
  return (
    <>
      <EntryHome
        spaces={spaces}
        journeys={journeys.map(entryJourney)}
        onPick={(person, space) => setPicked({ id: person.id, action: actions[space.id] })}
        actions={journeyActions}
        seen={seen}
        signIn={signIn}
        progress={progress}
        pitch={<HomePitch video={video} offered={journeys.length > 0} locale={locale} />}
        end={end}
        footer={footer}
        locale={locale}
      />
      <form ref={form} method="post" action={picked?.action} hidden>
        <input type="hidden" name="profile" value={picked?.id ?? ''} />
      </form>
    </>
  )
}

type SeenItem = {
  id: string
  kind: 'explore' | 'play'
  title: string
  step?: number
  steps?: number
  doneOn?: string
  /** The guide's route its action posts the journey to: « Reprendre » or « Rejouer ». */
  action: string
}

/** « Ce que j'ai vu »'s lists, each row's « Reprendre » or « Rejouer » posted to its route. */
export function SeenJourneysList({
  doing,
  done,
  locale,
}: {
  doing: SeenItem[]
  done: SeenItem[]
  locale: Locale
}) {
  const act = ({ action, ...j }: SeenItem) => ({
    ...j,
    onAction: () => postTo(action, { journey: j.id }),
  })
  return <JourneysSeen doing={doing.map(act)} done={done.map(act)} locale={locale} />
}
