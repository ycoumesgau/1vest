'use client'

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { Button, IconButton } from '../app/actions'
import { Avatar, Dialog } from '../app/feedback'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import { dialogSheetMedia } from '../helpers'
import type { IconName } from '../icons'
import { useMedia, useModal, useModalLayer } from '../layer'
import {
  cornerBy,
  GUIDE_CORNERS,
  type GuideCorner,
  type GuidePlace,
  isTop,
  nearestCorner,
} from './guide-corner'

/*
 * The demonstration layer of the guided journeys (D0 v120 to v125, #823; PRD 50, DL-01 to DL-16).
 * Its signature is the demo blue always paired with bronze and the word « Guide » or
 * « Démonstration » (`.iv-guidetag`); it adds no colour. The pieces hold no state of the journey:
 * the portal's guide gives them what to show and what each gesture does.
 */

// ---------- Shared ----------

export type GuideSpace = 'investor' | 'partner' | 'backoffice'
export type Profession =
  | 'retail'
  | 'institutional'
  | 'adviser'
  | 'head'
  | 'middle'
  | 'compliance'
  | 'sales'
export const PROFESSIONS: readonly Profession[] = [
  'retail',
  'institutional',
  'adviser',
  'head',
  'middle',
  'compliance',
  'sales',
]
const SPACE_ICON: Record<GuideSpace, IconName> = {
  investor: 'portfolio',
  partner: 'group',
  backoffice: 'fact-check',
}

/** « Guide » or « Démonstration » on the demo blue with bronze: the layer's signature. */
export function GuideTag({
  demo,
  inverse,
  locale,
}: { demo?: boolean; inverse?: boolean } & WithLocale) {
  return (
    <span className={cx('iv-guidetag', inverse && 'iv-guidetag--inverse')}>
      {tx(demo ? 'ui.guide.demo' : 'ui.guide.tag', locale)}
    </span>
  )
}

/** A count in words, as D0 writes the catalogue's (« Quatorze parcours d'exemple. »). */
/** A count in words: capitalised at the head of a sentence, lower case inside one. */
function countInWords(n: number, locale?: WithLocale['locale'], head = false): string {
  const words = tx('ui.guide.words', locale).split(',')
  const word = words[n] ?? String(n)
  return head ? word.charAt(0).toUpperCase() + word.slice(1) : word
}

// ---------- JourneyCatalog (DL-01, DL-16) ----------

export type JourneyKind = 'explore' | 'play'

/** Where the visitor stands in a journey (DL-12): « À découvrir », « En cours », « Terminé ». */
export type JourneyProgressState =
  | { state: 'new' }
  | { state: 'doing'; step: number; steps: number }
  | { state: 'done' }

export type JourneyEntry = {
  id: string
  /** « Middle office : contrôler un ordre signé, puis rapprocher le paiement ». */
  label: string
  /** The professions this entry is for. */
  professions: readonly Profession[]
}

export type JourneyCardData = {
  id: string
  kind: JourneyKind
  title: string
  minutes: number
  spaces: readonly GuideSpace[]
  /** « Commence avec Julien Abadie, conseiller ». */
  who: string
  professions: readonly Profession[]
  /** A journey with several entries: « Commencer » opens the choice of the profession. */
  entries?: readonly JourneyEntry[]
  /** The entries in a few words: « conseiller, client, middle office, conformité ». */
  entryNames?: string
  progress: JourneyProgressState
  /**
   * DL-16: `off` when its daily test failed; for J8 and J9, `busy` while a run is in progress,
   * `played` once a run has ended before the next reset.
   */
  availability?: 'open' | 'off' | 'busy' | 'played'
  /** The day's ceiling reached on a function it uses: DemoLimits' message, before « Commencer ». */
  limit?: ReactNode
  /**
   * D0 v130: a journey to play whose start prepares a file, once the day's files are used up, the
   * visitor's (`mine`) or the demonstration's (`all`). « Commencer » and « Rejouer » are off;
   * « Reprendre » stays open, its file already prepared. The ceilings as configured.
   */
  full?: JourneysFull
}

/** D0 v130: whose day's files to play are used up, and the two ceilings as configured. */
export type JourneysFull = { whose: 'mine' | 'all'; perVisitor: number; perDay: number }

/**
 * JourneyCard (D0 v120): one journey of the catalogue, with its state and its action. `onStart`
 * answers whether the file was prepared: the card says « Préparation du dossier… » meanwhile,
 * and « Réessayer » when it failed (nothing was created).
 */
export function JourneyCard({
  journey: j,
  profession,
  onStart,
  onResume,
  onRead,
  onReset,
  idPrefix,
  locale,
}: {
  journey: JourneyCardData
  /** The profession chosen above the catalogue: a journey with entries shows that one's. */
  profession?: Profession
  onStart: (id: string, entry?: string) => Promise<boolean>
  onResume?: (id: string) => void
  /** « Lire le parcours » (DL-16): false when the reading could not open. */
  onRead?: (id: string) => Promise<boolean> | void
  /**
   * « Remettre la démo à zéro et rejouer » (D0 v159): on a journey played once between two
   * resets (J7, J8, J9), under « Lire le parcours ». Its list item takes `.iv-reset-li`.
   */
  onReset?: (id: string, entry?: string) => void
  idPrefix: string
} & WithLocale) {
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'failed'>('idle')
  const [menu, setMenu] = useState(false)
  const [lastEntry, setLastEntry] = useState<string | undefined>()
  const [reading, setReading] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const id = `${idPrefix}-${j.id}`
  const availability = j.availability ?? 'open'
  const chosen = profession ? j.entries?.find((e) => e.professions.includes(profession)) : undefined
  const start = async (entry?: string) => {
    setMenu(false)
    setLastEntry(entry)
    setPhase('preparing')
    const ok = await onStart(j.id, entry).catch(() => false)
    setPhase(ok ? 'idle' : 'failed')
  }
  // « Lire le parcours »: the same phases as a start, its own words.
  const read = async () => {
    setReading(true)
    setPhase('preparing')
    const ok = await Promise.resolve(onRead?.(j.id))
      .then((v) => v !== false)
      .catch(() => false)
    setPhase(ok ? 'idle' : 'failed')
  }
  useEffect(() => {
    if (!menu) return
    menuRef.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus()
  }, [menu])
  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'Escape') {
      event.stopPropagation()
      setMenu(false)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = (at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      items[next]?.focus()
    }
  }
  const doing = j.progress.state === 'doing'
  const full = availability === 'open' && !doing ? j.full?.whose : undefined
  // D0 v130: a journey played to its end keeps « Terminé »; only « Rejouer » is off.
  const done = j.progress.state === 'done'
  const state =
    full && !done ? (
      <span className="iv-journeycard__state iv-journeycard__state--off">
        <Icon name="hourglass" size="sm" />
        {tx(`ui.guide.state.full.${full}`, locale)}
      </span>
    ) : availability === 'off' ? (
      <span className="iv-journeycard__state iv-journeycard__state--off">
        <Icon name="block" size="sm" />
        {tx('ui.guide.state.off', locale)}
      </span>
    ) : availability === 'busy' ? (
      <span className="iv-journeycard__state iv-journeycard__state--busy">
        <Icon name="group" size="sm" />
        {tx('ui.guide.state.busy', locale)}
      </span>
    ) : availability === 'played' ? (
      <span className="iv-journeycard__state iv-journeycard__state--off">
        <Icon name="visibility" size="sm" />
        {tx('ui.guide.state.played', locale)}
      </span>
    ) : j.progress.state === 'doing' ? (
      <span className="iv-journeycard__state iv-journeycard__state--doing">
        <Icon name="circle" size="sm" />
        {fill(tx('ui.guide.state.doing', locale), {
          step: j.progress.step,
          steps: j.progress.steps,
        })}
      </span>
    ) : j.progress.state === 'done' ? (
      <span className="iv-journeycard__state iv-journeycard__state--done">
        <Icon name="check-circle" size="sm" />
        {tx('ui.guide.state.done', locale)}
      </span>
    ) : (
      <span className="iv-journeycard__state">{tx('ui.guide.state.new', locale)}</span>
    )
  const arrow = <Icon name="arrow-forward" size="sm" />
  const why = full
    ? tx(`ui.guide.card.full.${full}`, locale)
    : availability === 'off'
      ? tx('ui.guide.card.off', locale)
      : availability === 'busy'
        ? tx('ui.guide.card.busy', locale)
        : availability === 'played' && phase !== 'failed'
          ? tx('ui.guide.card.played', locale)
          : null
  let action: ReactNode
  if (full) {
    action = (
      <button
        type="button"
        className="iv-button iv-button--secondary"
        aria-disabled="true"
        aria-describedby={`${id}-why`}
      >
        {tx(j.progress.state === 'done' ? 'ui.guide.card.replay' : 'ui.guide.card.start', locale)}
      </button>
    )
  } else if (availability === 'off') {
    action = (
      <button
        type="button"
        className="iv-button iv-button--secondary"
        aria-disabled="true"
        aria-describedby={`${id}-why`}
      >
        {tx('ui.guide.card.start', locale)}
      </button>
    )
  } else if (availability === 'busy') {
    action = (
      <button
        type="button"
        className="iv-button iv-button--primary"
        onClick={() => void start(undefined)}
      >
        {tx('ui.guide.card.join', locale)}
        {arrow}
      </button>
    )
  } else if (availability === 'played' && phase === 'idle') {
    action = (
      <>
        <button
          type="button"
          className="iv-button iv-button--secondary"
          onClick={() => void read()}
        >
          <Icon name="visibility" size="sm" />
          {tx('ui.guide.card.read', locale)}
        </button>
        {onReset && (
          <button
            type="button"
            className="iv-button iv-button--tertiary"
            onClick={() => onReset(j.id, (chosen ?? j.entries?.[0])?.id)}
          >
            <Icon name="refresh" size="sm" />
            {tx('ui.reset.card', locale)}
          </button>
        )}
      </>
    )
  } else if (phase === 'preparing') {
    action = (
      <button
        type="button"
        className="iv-button iv-button--primary iv-journeycard__busy"
        aria-disabled="true"
        aria-describedby={`${id}-why`}
      >
        <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
        {tx(reading ? 'ui.guide.card.read' : 'ui.guide.card.preparing', locale)}
      </button>
    )
  } else if (phase === 'failed') {
    action = (
      <button
        type="button"
        className="iv-button iv-button--primary"
        onClick={() => void (reading ? read() : start(lastEntry))}
      >
        <Icon name="refresh" size="sm" />
        {tx('ui.guide.card.retry', locale)}
      </button>
    )
  } else if (j.progress.state === 'doing') {
    action = (
      <button
        type="button"
        className="iv-button iv-button--primary"
        onClick={() => onResume?.(j.id)}
      >
        {tx('ui.guide.card.resume', locale)}
        {arrow}
      </button>
    )
  } else if (j.entries && j.entries.length > 1 && !chosen) {
    action = (
      <>
        <button
          type="button"
          className={cx(
            'iv-button',
            j.progress.state === 'done' ? 'iv-button--secondary' : 'iv-button--primary',
          )}
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          {tx(j.progress.state === 'done' ? 'ui.guide.card.replay' : 'ui.guide.card.start', locale)}
          <Icon name={menu ? 'chevron-up' : 'chevron-down'} size="sm" />
        </button>
        {menu && (
          <div
            ref={menuRef}
            className="iv-menu iv-journeycard__menu"
            role="menu"
            aria-label={tx('ui.guide.card.startas', locale)}
            onKeyDown={onMenuKey}
          >
            <p className="iv-menu__group">{tx('ui.guide.card.startas', locale)}</p>
            {j.entries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="menuitem"
                onClick={() => void start(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </div>
        )}
      </>
    )
  } else {
    action = (
      <button
        type="button"
        className={cx(
          'iv-button',
          j.progress.state === 'done' ? 'iv-button--secondary' : 'iv-button--primary',
        )}
        onClick={() => void start(chosen?.id ?? j.entries?.[0]?.id)}
      >
        {j.progress.state === 'done'
          ? tx('ui.guide.card.replay', locale)
          : tx('ui.guide.card.start', locale)}
        {j.progress.state !== 'done' && arrow}
      </button>
    )
  }
  const spaces = j.spaces.map((s) => tx(`ui.guide.ecosystem.${s}`, locale)).join(', ')
  return (
    <article
      className={cx(
        'iv-journeycard',
        j.kind === 'play' && 'iv-journeycard--play',
        (availability === 'off' || (full && !done)) && 'is-off',
      )}
      // « Envoyer ce parcours à un collègue » (DL-11) opens the catalogue on this card.
      id={`parcours-${j.id}`}
      aria-labelledby={id}
    >
      <div className="iv-journeycard__top">
        <JourneyKindTag kind={j.kind} locale={locale} />
        {state}
      </div>
      <h3 className="iv-journeycard__title" id={id}>
        {j.title}
      </h3>
      <ul className="iv-journeycard__meta">
        <li>
          <Icon name="clock" size="sm" />
          {fill(tx('ui.guide.card.minutes', locale), { n: j.minutes })}
        </li>
        <li>
          <Icon name={SPACE_ICON[j.spaces[0] ?? 'investor']} size="sm" />
          <span>
            <span className="iv-sr">{tx('ui.guide.card.spaces', locale)}</span>
            {spaces}
          </span>
        </li>
        <li>
          <Icon name="person" size="sm" />
          <span>{j.who}</span>
        </li>
      </ul>
      {availability === 'open' && chosen && j.entries && j.entries.length > 1 ? (
        <p className="iv-journeycard__entries">
          {fill(tx('ui.guide.card.entry', locale), { entry: chosen.label })}
        </p>
      ) : (
        availability === 'open' &&
        j.entries &&
        j.entries.length > 1 &&
        j.entryNames && (
          <p className="iv-journeycard__entries">
            {fill(tx('ui.guide.card.entries', locale), {
              n: j.entries.length,
              names: j.entryNames,
            })}
          </p>
        )
      )}
      {why && (
        <p className="iv-journeycard__why" id={`${id}-why`}>
          {why}
        </p>
      )}
      {!why && phase === 'preparing' && (
        <p className="iv-journeycard__why" id={`${id}-why`} role="status">
          {tx('ui.guide.card.preparing.text', locale)}
        </p>
      )}
      {!why && phase === 'failed' && (
        <p className="iv-journeycard__why iv-journeycard__why--error" role="alert">
          <Icon name="error" size="sm" />
          <span>{tx(reading ? 'ui.guide.card.read.failed' : 'ui.guide.card.failed', locale)}</span>
        </p>
      )}
      {availability === 'open' && doing && j.full && (
        <p className="iv-journeycard__why">{tx('ui.guide.card.full.ready', locale)}</p>
      )}
      {availability === 'open' && !j.full && j.limit && (
        <div className="iv-banner iv-demolimit" role="status">
          <Icon name="info" />
          <div className="iv-banner__body">{j.limit}</div>
        </div>
      )}
      <div className="iv-journeycard__act">{action}</div>
    </article>
  )
}

/** « À explorer » or « À jouer ». */
export function JourneyKindTag({ kind, locale }: { kind: JourneyKind } & WithLocale) {
  return (
    <span
      className={cx(
        'iv-jchip iv-journeycard__kind',
        kind === 'play' && 'iv-jchip--play iv-journeycard__kind--play',
      )}
    >
      {tx(`ui.guide.kind.${kind}`, locale)}
    </span>
  )
}

/**
 * JourneyCatalog (DL-01, D0 v120): « Vous êtes… » by profession, then one card per journey. The
 * count is computed from the journeys offered (« Quatorze parcours d'exemple. »). A profession
 * whose journeys are all unavailable says so and offers « Voir tous les parcours ».
 */
export function JourneyCatalog({
  journeys,
  onStart,
  onResume,
  onRead,
  onReset,
  initialProfession,
  headingLevel = 2,
  locale,
}: {
  journeys: readonly JourneyCardData[]
  onStart: (id: string, entry?: string) => Promise<boolean>
  onResume?: (id: string) => void
  onRead?: (id: string) => Promise<boolean> | void
  /** « Remettre la démo à zéro et rejouer » on a played card (D0 v159). */
  onReset?: (id: string, entry?: string) => void
  initialProfession?: Profession
  headingLevel?: 1 | 2
} & WithLocale) {
  const id = useId()
  const [profession, setProfession] = useState<Profession | undefined>(initialProfession)
  const shown = profession ? journeys.filter((j) => j.professions.includes(profession)) : journeys
  const open = shown.filter((j) => (j.availability ?? 'open') !== 'off')
  // D0 v130: the day's files to play used up, said once atop the journeys.
  const full = journeys.find((j) => j.full)?.full
  const Title = `h${headingLevel}` as const
  const n = journeys.length
  return (
    <section className="iv-journeys" aria-labelledby={`${id}-t`} id="parcours">
      <div className="iv-journeys__head">
        <Title className="iv-journeys__title" id={`${id}-t`}>
          {tx('ui.guide.catalogue', locale)}
          <GuideTag demo locale={locale} />
        </Title>
        <p className="iv-journeys__lead">
          {n === 1
            ? tx('ui.guide.catalogue.count.one', locale)
            : fill(tx('ui.guide.catalogue.count', locale), {
                words: countInWords(n, locale, true),
              })}
        </p>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: a group of toggle chips, not a form group */}
      <div className="iv-guidechips" role="group" aria-labelledby={`${id}-y`}>
        <p className="iv-guidechips__label" id={`${id}-y`}>
          {tx('ui.guide.catalogue.youare', locale)}
        </p>
        <div className="iv-guidechips__list">
          <button
            type="button"
            className="iv-guidechip"
            aria-pressed={!profession}
            onClick={() => setProfession(undefined)}
          >
            {tx('ui.guide.catalogue.all', locale)}
          </button>
          {PROFESSIONS.map((p) => (
            <button
              key={p}
              type="button"
              className="iv-guidechip"
              aria-pressed={profession === p}
              onClick={() => setProfession(p)}
            >
              {tx(`ui.guide.profession.${p}`, locale)}
            </button>
          ))}
        </div>
      </div>
      {open.length === 0 ? (
        <div className="iv-journeys__empty" role="status">
          <p>
            <b>{tx('ui.guide.catalogue.empty', locale)}</b>
          </p>
          <p>{tx('ui.guide.catalogue.empty.text', locale)}</p>
          <button
            type="button"
            className="iv-button iv-button--secondary iv-button--sm"
            onClick={() => setProfession(undefined)}
          >
            {tx('ui.guide.catalogue.empty.all', locale)}
          </button>
        </div>
      ) : (
        <>
          {full && shown.some((j) => j.kind === 'play') && (
            <div className="iv-banner iv-banner--warning iv-journeys__full" role="status">
              <Icon name="hourglass" />
              <div className="iv-banner__body">
                <b>{tx(`ui.guide.full.${full.whose}`, locale)}</b>
                <br />
                {fill(tx(`ui.guide.full.${full.whose}.text`, locale), {
                  n: full.whose === 'mine' ? full.perVisitor : full.perDay,
                })}
              </div>
            </div>
          )}
          <ul className="iv-journeys__grid">
            {shown.map((j) => (
              <li
                key={j.id}
                className={onReset && j.availability === 'played' ? 'iv-reset-li' : undefined}
              >
                <JourneyCard
                  journey={j}
                  profession={profession}
                  onStart={onStart}
                  onResume={onResume}
                  onRead={onRead}
                  onReset={onReset}
                  idPrefix={id}
                  locale={locale}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

// ---------- JourneyProgress (DL-12) and « Ce que j'ai vu » ----------

export type JourneyCollection = {
  id: 'spaces' | 'professions' | 'thread'
  done: number
  of: number
}

function Stamp({ collection: c, locale }: { collection: JourneyCollection } & WithLocale) {
  const complete = c.done >= c.of
  return (
    <li className={cx('iv-stamp', complete && 'is-done')}>
      <span className="iv-stamp__seal" aria-hidden="true">
        <Icon name={complete ? 'check' : 'circle'} />
      </span>
      <span className="iv-stamp__text">
        <b>
          {fill(tx(`ui.guide.collection.${c.id}`, locale), { words: countInWords(c.of, locale) })}
        </b>
        <small>
          {fill(tx(`ui.guide.collection.${c.id}.text`, locale), {
            words: countInWords(c.of, locale),
          })}
        </small>
        <span className="iv-stamp__state">
          {complete ? (
            <>
              <Icon name="check" size="sm" />
              {tx('ui.guide.progress.complete', locale)}
            </>
          ) : (
            fill(tx('ui.guide.progress.of', locale), { n: c.done, total: c.of })
          )}
        </span>
      </span>
    </li>
  )
}

/**
 * JourneyProgress (DL-12, D0 v120): the progress book, « 5 parcours sur 14 », its bar and three
 * collections with a discreet stamp; no points, no ranking, no reward animation.
 */
export function JourneyProgress({
  done,
  total,
  collections,
  seen,
  headingLevel = 2,
  locale,
}: {
  done: number
  total: number
  collections: readonly JourneyCollection[]
  /** « Ce que j'ai vu »: its link (an element of the consumer, a router's link). */
  seen?: ReactNode
  headingLevel?: 2 | 3
} & WithLocale) {
  const id = useId()
  const Title = `h${headingLevel}` as const
  const count = fill(tx('ui.guide.progress.count', locale), { done, total })
  return (
    <section className="iv-progressbook" aria-labelledby={`${id}-p`}>
      <div className="iv-progressbook__head">
        <Title className="iv-progressbook__title" id={`${id}-p`}>
          {tx('ui.guide.progress', locale)} <GuideTag locale={locale} />
        </Title>
        {seen}
      </div>
      <p className="iv-progressbook__count">
        <b>{count}</b>
        {tx('ui.guide.progress.ended', locale)}
      </p>
      <span
        className="iv-progress iv-progressbook__bar"
        role="progressbar"
        aria-label={tx('ui.guide.progress.bar', locale)}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={count}
      >
        <span style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
      </span>
      <ul
        className="iv-progressbook__stamps"
        aria-label={tx('ui.guide.progress.collections', locale)}
      >
        {collections.map((c) => (
          <Stamp key={c.id} collection={c} locale={locale} />
        ))}
      </ul>
    </section>
  )
}

export type SeenJourney = {
  id: string
  kind: JourneyKind
  title: string
  /** In progress: its step; done: the date as shown (« 06/12/2026 »). */
  step?: number
  steps?: number
  doneOn?: string
  onAction: () => void
}

/** « Ce que j'ai vu » (D0 v120): the journeys in progress, then those done, each with its action. */
export function JourneysSeen({
  doing,
  done,
  locale,
}: { doing: readonly SeenJourney[]; done: readonly SeenJourney[] } & WithLocale) {
  const row = (j: SeenJourney, resume: boolean) => (
    <li key={j.id} className="iv-seen__row">
      <JourneyKindTag kind={j.kind} locale={locale} />
      <span className="iv-seen__text">
        <b>{j.title}</b>
        {resume ? (
          <small className="iv-seen__state iv-seen__state--doing">
            <Icon name="circle" size="sm" />
            {fill(tx('ui.guide.state.doing', locale), { step: j.step ?? 1, steps: j.steps ?? 1 })}
          </small>
        ) : (
          <small className="iv-seen__state iv-seen__state--done">
            <Icon name="check-circle" size="sm" />
            {fill(tx('ui.guide.seen.doneon', locale), { date: j.doneOn ?? '' })}
          </small>
        )}
      </span>
      <button
        type="button"
        className={cx(
          'iv-button',
          'iv-button--sm',
          resume ? 'iv-button--primary' : 'iv-button--tertiary',
        )}
        onClick={j.onAction}
      >
        {tx(resume ? 'ui.guide.card.resume' : 'ui.guide.card.replay', locale)}
      </button>
    </li>
  )
  if (doing.length === 0 && done.length === 0)
    return <p className="iv-seen__lead">{tx('ui.guide.seen.none', locale)}</p>
  return (
    <>
      {doing.length > 0 && (
        <>
          <h2 className="iv-seen__h">{tx('ui.guide.seen.doing', locale)}</h2>
          <ul className="iv-seen__list">{doing.map((j) => row(j, true))}</ul>
        </>
      )}
      {done.length > 0 && (
        <>
          <h2 className="iv-seen__h">{tx('ui.guide.seen.done', locale)}</h2>
          <ul className="iv-seen__list">{done.map((j) => row(j, false))}</ul>
        </>
      )}
    </>
  )
}

// ---------- The presentation video (DL-02) ----------

/** The first-visit block on the home: title, duration, « Regarder ». */
export function IntroVideo({ onWatch, locale }: { onWatch: () => void } & WithLocale) {
  return (
    <section className="iv-introvideo" aria-label={tx('ui.guide.video', locale)}>
      <span className="iv-introvideo__poster" aria-hidden="true">
        <span />
        <span />
        <span className="iv-introvideo__play">
          <Icon name="play" />
        </span>
      </span>
      <div className="iv-introvideo__text">
        <GuideTag demo locale={locale} />
        <p className="iv-introvideo__title">{tx('ui.guide.video.title', locale)}</p>
        <p className="iv-introvideo__meta">
          <Icon name="clock" size="sm" />
          {tx('ui.guide.video.meta', locale)}
        </p>
        <button type="button" className="iv-button iv-button--primary" onClick={onWatch}>
          <Icon name="play" size="sm" />
          {tx('ui.guide.video.watch', locale)}
        </button>
      </div>
    </section>
  )
}

/** Once the video was seen: the discreet « Revoir la présentation ». */
export function IntroVideoAgain({ onWatch, locale }: { onWatch: () => void } & WithLocale) {
  return (
    <button type="button" className="iv-link iv-introvideo__again" onClick={onWatch}>
      <Icon name="play" size="sm" />
      {tx('ui.guide.video.again', locale)}
    </button>
  )
}

/**
 * The window that plays the video (D0 v120 `DemoHome-video`), in the host's player as the funds'
 * videos; at its end (the host's `finish` message), « Choisir un parcours » and « Revoir ».
 */
export function IntroVideoDialog({
  open,
  onClose,
  src,
  onEnded,
  onChoose,
  locale,
}: {
  open: boolean
  onClose: () => void
  /** The host player's address. */
  src: string
  /** The video reached its end: the visitor has seen it. */
  onEnded?: () => void
  onChoose: () => void
} & WithLocale) {
  const [ended, setEnded] = useState(false)
  const [round, setRound] = useState(0)
  const frame = useRef<HTMLIFrameElement>(null)
  const ends = useRef(onEnded)
  ends.current = onEnded
  useEffect(() => {
    if (!open) return
    setEnded(false)
    let origin = ''
    try {
      origin = new URL(src).origin
    } catch {
      return
    }
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin) return
      let data: unknown = event.data
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data)
        } catch {
          return
        }
      }
      const name = (data as { event?: unknown } | null)?.event
      if (name === 'ready')
        frame.current?.contentWindow?.postMessage(
          JSON.stringify({ method: 'addEventListener', value: 'finish' }),
          origin,
        )
      if (name === 'finish') {
        setEnded(true)
        ends.current?.()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [open, src])
  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      className="iv-dialog--video"
      title={
        <>
          {tx('ui.guide.video.title', locale)} <GuideTag demo locale={locale} />
        </>
      }
      actions={null}
      locale={locale}
    >
      <div className="iv-videoblock">
        <div className="iv-videoblock__stage">
          {ended ? (
            <div className="iv-introvideo__end">
              <p className="iv-introvideo__endtitle">{tx('ui.guide.video.end', locale)}</p>
              <p>{tx('ui.guide.video.end.text', locale)}</p>
              <div className="iv-introvideo__endacts">
                <button type="button" className="iv-button iv-button--primary" onClick={onChoose}>
                  {tx('ui.guide.video.choose', locale)}
                  <Icon name="arrow-forward" size="sm" />
                </button>
                <button
                  type="button"
                  className="iv-button iv-button--secondary"
                  onClick={() => {
                    setEnded(false)
                    setRound(round + 1)
                  }}
                >
                  <Icon name="refresh" size="sm" />
                  {tx('ui.guide.video.replay', locale)}
                </button>
              </div>
            </div>
          ) : (
            <iframe
              key={round}
              ref={frame}
              className="iv-videoblock__frame"
              src={src}
              title={tx('ui.guide.video.player', locale)}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
            />
          )}
        </div>
      </div>
      <p className="iv-note">
        <Icon name="info" size="sm" />
        <span>{tx('ui.guide.video.note', locale)}</span>
      </p>
    </Dialog>
  )
}

// ---------- The guide's menu (DL-06, DL-13) ----------

export type GuideMenuItem =
  | { icon: IconName; label: string; onSelect: () => void; badge?: string }
  | 'separator'

/**
 * The guide's menu (D0 v120 and v123): its items, the DL-13 switch « Afficher les dossiers des
 * autres visiteurs » and, in the banner, the visit cookie's short sentence (never focused).
 */
export function GuideMenu({
  label,
  items,
  others,
  after,
  note,
  banner,
  place,
  onClose,
  locale,
}: {
  label: string
  items: readonly GuideMenuItem[]
  /** DL-13: the switch, shown or not. */
  others?: { on: boolean; onToggle: (on: boolean) => void }
  /** The items under the switch, after a separator: the guide card's « Quitter le parcours ». */
  after?: readonly GuideMenuItem[]
  /** The visit cookie's sentence, last, under a separator (the banner's menu, D0 v123). */
  note?: boolean
  banner?: boolean
  /** D0 v137: « Place du guide », its corners as radio items, under a separator. */
  place?: {
    label: string
    options: readonly { id: string; label: string; checked: boolean; onPick: () => void }[]
  }
  onClose: () => void
} & WithLocale) {
  const id = useId()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role^=menuitem]')?.focus()
  }, [])
  const onKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('[role^=menuitem]') ?? [])]
    const at = all.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      all[(at + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
    } else if (event.key === 'Tab') onClose()
  }
  const entry = (item: GuideMenuItem, i: number) =>
    item === 'separator' ? (
      // biome-ignore lint/a11y/useSemanticElements: a menu's separator (ARIA menu pattern, D0 v120)
      <div key={`s${i}`} role="separator" />
    ) : (
      <button
        key={item.label}
        type="button"
        role="menuitem"
        onClick={() => {
          onClose()
          item.onSelect()
        }}
      >
        <Icon name={item.icon} />
        <span className="iv-menu__text">{item.label}</span>
        {item.badge && <span className="iv-guidemenu__new">{item.badge}</span>}
      </button>
    )
  return (
    <div
      ref={ref}
      className={cx('iv-menu', 'iv-guidemenu', banner && 'iv-guidemenu--banner')}
      role="menu"
      aria-label={label}
      onKeyDown={onKey}
    >
      {items.map(entry)}
      {place && (
        <>
          {items.length > 0 && (
            // biome-ignore lint/a11y/useSemanticElements: a menu's separator (ARIA menu pattern, D0 v120)
            <div role="separator" />
          )}
          {/* biome-ignore lint/a11y/useSemanticElements: a menu's group of radio items (D0 v137) */}
          <div role="group" aria-labelledby={`${id}-pl`}>
            <p className="iv-guidemenu__label" id={`${id}-pl`} role="presentation">
              {place.label}
            </p>
            {place.options.map((o) => (
              <button
                key={o.id}
                type="button"
                role="menuitemradio"
                aria-checked={o.checked}
                onClick={() => {
                  onClose()
                  o.onPick()
                }}
              >
                <Icon name="check" className={o.checked ? undefined : 'iv-guidemenu__off'} />
                <span className="iv-menu__text">{o.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {others && (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: a menu's separator (ARIA menu pattern, D0 v120) */}
          <div role="separator" />
          <label className="iv-guidemenu__switch" role="none">
            <span className="iv-guidemenu__swtext">
              {tx('ui.guide.others', locale)}
              <small id={`${id}-sh`}>
                {tx(others.on ? 'ui.guide.others.on' : 'ui.guide.others.off', locale)}
              </small>
            </span>
            <input
              type="checkbox"
              role="menuitemcheckbox"
              aria-checked={others.on}
              aria-describedby={`${id}-sh`}
              checked={others.on}
              onChange={(event) => others.onToggle(event.target.checked)}
            />
          </label>
        </>
      )}
      {after && after.length > 0 && (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: a menu's separator (ARIA menu pattern, D0 v120) */}
          <div role="separator" />
          {after.map(entry)}
        </>
      )}
      {note && (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: a menu's separator (ARIA menu pattern, D0 v120) */}
          <div role="separator" />
          <p className="iv-guidemenu__note">
            <Icon name="info" size="sm" />
            {tx('ui.guide.cookie.short', locale)}
          </p>
        </>
      )}
    </div>
  )
}

// ---------- GuideCard (DL-06, DL-08, DL-14) ----------

export type GuideRelayOffer = {
  /** « Sarah Benali, middle office ». */
  who: string
  /** « Back-office : contrôler l'ordre signé ». */
  what: string
  /** « Passer au back-office »; « Continuer avec … » for another role here (D0 v129). */
  action: string
  /** Another role in the same application (D0 v129): « Vous restez dans le back-office ; … ». */
  hint?: string
  onGo: () => void
  onLater?: () => void
}

/**
 * GuideCard (DL-06, D0 v120): the step's instruction in one sentence, where the journey stands,
 * what comes next, « Étape suivante » (open once the step is validated: it never makes the
 * gesture in the visitor's place), the way into the demonstration mailbox and the guide's menu.
 * Not modal, traps no focus; a change of step is announced politely. Folded, it is a pill; at
 * phone width (`sheet`), a bottom sheet folded into a bar.
 */
export function GuideCard({
  journey,
  step,
  steps,
  instruction,
  validated,
  status,
  relay,
  notice,
  hint,
  newMail = 0,
  example,
  piece,
  limit,
  last,
  failed,
  folded,
  sheet,
  menu,
  place,
  onFold,
  onNext,
  onMailbox,
  locale,
}: {
  journey: string
  /** From 1. */
  step: number
  /** Every step's short label (« Conseiller : envoyer à signer »). */
  steps: readonly string[]
  instruction: string
  validated: boolean
  /** The line when the step is validated (« Étape validée : la souscription est renseignée. »). */
  status?: string
  relay?: GuideRelayOffer
  /** « Nouvel e-mail pour … » with « Ouvrir la boîte » (the way into a run client's account). */
  notice?: { to: string; subject: string }
  hint?: string
  newMail?: number
  /** DL-08 on a form's page: offered, or done on the page shown. */
  example?: { done: boolean; onFill: () => void }
  /** A page that asks for a piece: the guide's example of it. */
  /** `hint`: the line under it, when the piece is not made for the file's client (J8's notice). */
  piece?: { name: string; onDeposit: () => void; hint?: string }
  /** A day's cap reached: DemoLimits' message; the journey goes on without the function. */
  limit?: ReactNode
  /** The last step: « Terminer le parcours » instead of « Étape suivante ». */
  last?: boolean
  /**
   * D0 v129: the step or the end was not recorded (refused, no answer). The step stays validated;
   * the error Alert with « Réessayer » takes the place of « Étape suivante » until it succeeds.
   */
  failed?: { onRetry: () => void }
  folded: boolean
  sheet?: boolean
  menu: {
    items: readonly GuideMenuItem[]
    others?: { on: boolean; onToggle: (on: boolean) => void }
    /** Under the switch (D0 v120): « Quitter le parcours ». */
    after?: readonly GuideMenuItem[]
  }
  /** D0 v137: the corner the visitor put the guide in, and the way to move it. */
  place?: GuidePlace
  onFold: (folded: boolean) => void
  onNext: () => void
  onMailbox: () => void
} & WithLocale) {
  const id = useId()
  const [all, setAll] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const where = fill(tx('ui.guide.step', locale), { step, steps: steps.length })
  const then = steps[step]
  // D0 v137: the card by its head, the pill past 6 px; at phone width, the bar up or down.
  const top = Boolean(sheet && place && isTop(place.corner))
  const cardDrag = useGuideDrag(sheet ? undefined : place, false)
  const pillDrag = useGuideDrag(place, Boolean(sheet), 6)
  // Folded or opened during a move (a modal opens): what moved is gone, its move with it.
  const { cancel: cancelCard } = cardDrag
  const { cancel: cancelPill } = pillDrag
  // biome-ignore lint/correctness/useExhaustiveDependencies: at each fold or unfold
  useEffect(() => {
    cancelCard()
    cancelPill()
  }, [folded, cancelCard, cancelPill])
  if (folded)
    return (
      <>
        <button
          type="button"
          className={cx(
            'iv-guidepill',
            sheet && 'iv-guidepill--bar',
            pillDrag.drag && 'is-dragging',
          )}
          data-corner={top ? 'top' : undefined}
          aria-expanded="false"
          aria-controls={`${id}-c`}
          style={pillDrag.style}
          {...pillDrag.handlers}
          onClick={() => {
            if (pillDrag.clicked()) onFold(false)
          }}
        >
          <GuideTag inverse locale={locale} />
          <span>{where}</span>
          <Icon name={top ? 'chevron-down' : 'chevron-up'} size="sm" />
        </button>
        {pillDrag.drag && !sheet && <GuideDrop near={pillDrag.drag.near} pill />}
      </>
    )
  const placeMenu = place
    ? {
        label: tx('ui.guide.place', locale),
        options: (sheet ? (['bottom', 'top'] as const) : GUIDE_CORNERS).map((c) => {
          const corner: GuideCorner =
            c === 'top' || c === 'bottom'
              ? (`${c}-${place.corner.split('-')[1]}` as GuideCorner)
              : c
          return {
            id: c,
            label: tx(`ui.guide.place.${c}`, locale),
            checked:
              c === 'top' || c === 'bottom'
                ? isTop(place.corner) === (c === 'top')
                : c === place.corner,
            onPick: () => {
              if (corner !== place.corner) place.onMove(corner)
            },
          }
        }),
      }
    : undefined
  const mails =
    newMail > 0
      ? newMail === 1
        ? tx('ui.guide.newmail.count.one', locale)
        : fill(tx('ui.guide.newmail.count', locale), { n: newMail })
      : null
  return (
    <section
      className={cx(
        'iv-guidecard',
        sheet && 'iv-guidecard--sheet',
        top && 'iv-guidecard--top',
        cardDrag.drag && 'is-dragging',
      )}
      id={`${id}-c`}
      aria-label={tx('ui.guide.card', locale)}
      style={cardDrag.style}
      // The card follows the pointer it captured from its head (D0 v137).
      onPointerMove={cardDrag.handlers.onPointerMove}
      onPointerUp={cardDrag.handlers.onPointerUp}
      onPointerCancel={cardDrag.handlers.onPointerCancel}
    >
      {sheet && <span className="iv-sheet__handle" aria-hidden="true" />}
      {/* The whole head drags the card, but its buttons (D0 v137). */}
      <header
        className="iv-guidecard__head"
        onPointerDown={(event) => {
          if (sheet || !place) return
          const target = event.target as Element
          if (target.closest('button') && !target.closest('.iv-guidecard__grip')) return
          if (target.closest('[role=menu]')) return
          const card = event.currentTarget.parentElement
          if (card) cardDrag.handlers.onPointerDown(event, card)
        }}
      >
        {place && !sheet && (
          <>
            <button
              type="button"
              className="iv-iconbtn iv-guidecard__grip"
              aria-label={tx('ui.guide.grip', locale)}
              aria-describedby={`${id}-gh`}
              onKeyDown={cardDrag.onKey}
            >
              <Icon name="drag" />
            </button>
            <span className="iv-sr" id={`${id}-gh`}>
              {tx('ui.guide.grip.hint', locale)}
            </span>
          </>
        )}
        <GuideTag inverse locale={locale} />
        <p className="iv-guidecard__journey">{journey}</p>
        <div className="iv-guidecard__tools">
          <button
            ref={menuButton}
            type="button"
            className="iv-iconbtn"
            aria-label={tx('ui.guide.menu', locale)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Icon name="more" />
          </button>
          <IconButton
            icon={top ? 'chevron-up' : 'chevron-down'}
            label={tx('ui.guide.fold', locale)}
            onClick={() => onFold(true)}
          />
        </div>
        {menuOpen && (
          <GuideMenu
            label={tx('ui.guide.menu', locale)}
            items={menu.items}
            others={menu.others}
            after={menu.after}
            {...(placeMenu ? { place: placeMenu } : {})}
            onClose={() => {
              setMenuOpen(false)
              menuButton.current?.focus()
            }}
            locale={locale}
          />
        )}
      </header>
      <div className="iv-guidecard__body">
        <div className="iv-guidecard__where">
          <p className="iv-guidecard__step" aria-live="polite">
            {where}
          </p>
          <span className="iv-guidecard__track" aria-hidden="true">
            {steps.map((label, i) => (
              <span
                key={label}
                className={i + 1 < step ? 'is-done' : i + 1 === step ? 'is-current' : ''}
              />
            ))}
          </span>
        </div>
        <p className="iv-guidecard__do">{instruction}</p>
        {validated && !relay ? (
          <p className="iv-guidecard__status iv-guidecard__status--ok">
            <Icon name="check-circle" size="sm" />
            {status}
          </p>
        ) : (
          !relay &&
          !notice &&
          !piece && (
            <p className="iv-guidecard__status">
              <Icon name="hourglass" size="sm" />
              {tx('ui.guide.wait', locale)}
            </p>
          )
        )}
        {failed && (
          <div className="iv-banner iv-banner--error iv-guidecard__fail" role="alert">
            <Icon name="error" />
            <div className="iv-banner__body">
              <b>{tx(last ? 'ui.guide.fail.end' : 'ui.guide.fail.step', locale)}</b>
              <br />
              {tx(last ? 'ui.guide.fail.end.text' : 'ui.guide.fail.step.text', locale)}
              <div className="iv-banner__actions">
                <button
                  type="button"
                  className="iv-button iv-button--secondary iv-button--sm"
                  onClick={failed.onRetry}
                >
                  <Icon name="refresh" size="sm" />
                  {tx('ui.guide.card.retry', locale)}
                </button>
              </div>
            </div>
          </div>
        )}
        {limit && (
          <div className="iv-banner iv-demolimit" role="status">
            <Icon name="info" />
            <div className="iv-banner__body">{limit}</div>
          </div>
        )}
        {example &&
          (example.done ? (
            <div className="iv-guidecard__example" role="status">
              <p className="iv-guidecard__status iv-guidecard__status--ok">
                <Icon name="check-circle" size="sm" />
                {tx('ui.guide.example.done', locale)}
              </p>
              <p>{tx('ui.guide.example.next', locale)}</p>
            </div>
          ) : (
            <div className="iv-guidecard__example">
              <button
                type="button"
                className="iv-button iv-button--secondary iv-button--sm"
                onClick={example.onFill}
              >
                <Icon name="edit" size="sm" />
                {tx('ui.guide.example', locale)}
              </button>
              <p>{tx('ui.guide.example.text', locale)}</p>
            </div>
          ))}
        {piece && (
          <>
            <div className="iv-guidecard__piece">
              <Icon name="document" />
              <span>
                <b>{piece.name}</b>
                <span className="iv-demotag">{tx('ui.guide.piece.demo', locale)}</span>
              </span>
              <button
                type="button"
                className="iv-button iv-button--secondary iv-button--sm"
                onClick={piece.onDeposit}
              >
                <Icon name="upload" size="sm" />
                {tx('ui.guide.piece.deposit', locale)}
              </button>
            </div>
            <p className="iv-guidecard__hint">{piece.hint ?? tx('ui.guide.piece.text', locale)}</p>
          </>
        )}
        {relay && (
          <div className="iv-guidecard__relay" role="status">
            <p className="iv-guidecard__relaylab">{tx('ui.guide.relay', locale)}</p>
            <div className="iv-guidecard__who">
              <Avatar name={relay.who} decorative />
              <span>
                <b>{relay.who}</b>
                <small>{relay.what}</small>
              </span>
            </div>
            {relay.hint && <p className="iv-guidecard__hint">{relay.hint}</p>}
            <div className="iv-guidecard__relayacts">
              <button
                type="button"
                className="iv-button iv-button--primary iv-button--sm"
                onClick={relay.onGo}
              >
                {relay.action}
                <Icon name="arrow-forward" size="sm" />
              </button>
              {relay.onLater && (
                <button
                  type="button"
                  className="iv-button iv-button--tertiary iv-button--sm"
                  onClick={relay.onLater}
                >
                  {tx('ui.guide.relay.later', locale)}
                </button>
              )}
            </div>
          </div>
        )}
        {notice && (
          <div className="iv-guidecard__notice" role="status">
            <Icon name="mail" size="sm" />
            <p>
              <b>{tx('ui.guide.newmail', locale)}</b>
              {fill(tx('ui.guide.newmail.for', locale), {
                to: notice.to,
                subject: notice.subject,
              })}
            </p>
            <button
              type="button"
              className="iv-button iv-button--secondary iv-button--sm"
              onClick={onMailbox}
            >
              {tx('ui.guide.newmail.open', locale)}
            </button>
          </div>
        )}
        {hint && <p className="iv-guidecard__hint">{hint}</p>}
        {then && !last && (
          <p className="iv-guidecard__then">{fill(tx('ui.guide.then', locale), { step: then })}</p>
        )}
        <button
          type="button"
          className="iv-guidecard__all"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {tx('ui.guide.all', locale)}
          <Icon name={all ? 'chevron-up' : 'chevron-down'} size="sm" />
        </button>
        {all && (
          <ol className="iv-guidecard__steps">
            {steps.map((label, i) =>
              i + 1 < step ? (
                <li key={label} className="is-done">
                  <Icon name="check" size="sm" />
                  <span>
                    {label}
                    <span className="iv-sr">{tx('ui.guide.all.done', locale)}</span>
                  </span>
                </li>
              ) : (
                <li
                  key={label}
                  className={i + 1 === step ? 'is-current' : undefined}
                  aria-current={i + 1 === step ? 'step' : undefined}
                >
                  <span className="iv-guidecard__num">{i + 1}</span>
                  <span>{label}</span>
                </li>
              ),
            )}
          </ol>
        )}
      </div>
      <footer className="iv-guidecard__foot">
        <button type="button" className="iv-guidecard__mail" onClick={onMailbox}>
          <Icon name="mail" size="sm" />
          <span>{tx('ui.guide.mailbox', locale)}</span>
          {mails && <span className="iv-guidecard__new">{mails}</span>}
        </button>
        {failed || relay ? null : validated ? (
          <button
            type="button"
            className="iv-button iv-button--primary iv-button--sm"
            onClick={onNext}
          >
            {tx(last ? 'ui.guide.finish' : 'ui.guide.next', locale)}
            <Icon name={last ? 'check' : 'arrow-forward'} size="sm" />
          </button>
        ) : (
          <>
            <button
              type="button"
              className="iv-button iv-button--secondary iv-button--sm"
              aria-disabled="true"
              aria-describedby={`${id}-why`}
            >
              {tx(last ? 'ui.guide.finish' : 'ui.guide.next', locale)}
              <Icon name={last ? 'check' : 'arrow-forward'} size="sm" />
            </button>
            <span className="iv-sr" id={`${id}-why`}>
              {tx('ui.guide.next.why', locale)}
            </span>
          </>
        )}
      </footer>
      {cardDrag.drag && <GuideDrop near={cardDrag.drag.near} />}
    </section>
  )
}

/** Guide hidden: the pill « Afficher le guide » brings card, bubble and frame back. */
export function GuideShowPill({ onShow, locale }: { onShow: () => void } & WithLocale) {
  return (
    <button type="button" className="iv-guidepill iv-guidepill--hidden" onClick={onShow}>
      <GuideTag inverse locale={locale} />
      <span>{tx('ui.guide.pill.show', locale)}</span>
    </button>
  )
}

/**
 * GuideDock: where the card (DL-05) or the pill sits on a page, at the bottom right by default,
 * in the corner the visitor chose otherwise (D0 v137, `data-corner`); the bottom sheet at phone
 * width, or the top bar (`top`). The pill is above a modal's scrim, the card under it. A move is
 * announced once, politely (`announce`).
 */
export function GuideDock({
  pill,
  corner,
  sheet,
  announce,
  children,
}: {
  pill?: boolean
  corner?: GuideCorner
  sheet?: boolean
  announce?: string
  children: ReactNode
}) {
  const at =
    !corner || corner === 'bottom-right'
      ? undefined
      : sheet
        ? isTop(corner)
          ? 'top'
          : undefined
        : corner
  return (
    <div className={cx('iv-guidedock', pill && 'iv-guidedock--pill')} data-corner={at}>
      {children}
      <span className="iv-sr" aria-live="polite">
        {announce}
      </span>
    </div>
  )
}

/** JourneyFrame (DL-04): the 6 px demo-blue frame with its 2 px bronze line, decoration only. */
export function JourneyFrame() {
  return <div className="iv-journeyframe iv-journeyframe--page" aria-hidden="true" />
}

// ---------- GuideBubble (DL-07) ----------

type Placement = 'right' | 'above-end' | 'below-end' | 'below' | 'above'

function placementFor(
  rect: DOMRect,
  width: number,
  height: number,
  avoid?: DOMRect | null,
): Placement {
  const room = (side: number, need: number) => side >= need + 24
  const fits: Record<Placement, boolean> = {
    right: width >= 600 && room(width - rect.right, 300),
    'above-end': room(rect.top, 120) && rect.right >= 300,
    above: room(rect.top, 120),
    'below-end': room(height - rect.bottom, 120) && rect.right >= 300,
    below: room(height - rect.bottom, 120),
  }
  const order: Placement[] = ['right', 'above-end', 'above', 'below-end', 'below']
  const first = order.find((at) => fits[at]) ?? 'above-end'
  if (!avoid) return first
  // The guide's card is never under the bubble (the owner on 16 December 2026): the next side
  // that fits and leaves the card free, else the first.
  return order.find((at) => fits[at] && !overlaps(bubbleBox(rect, at), avoid)) ?? first
}

/** The bubble's box were it at `at` of `rect`, at its widest (280 px) and a usual height. */
function bubbleBox(rect: DOMRect, at: Placement) {
  const w = 280
  const h = 110
  const left = at === 'right' ? rect.right + 20 : at.endsWith('-end') ? rect.right - w : rect.left
  const top =
    at === 'right' ? rect.top : at.startsWith('above') ? rect.top - 16 - h : rect.bottom + 16
  return { left, top, right: left + w, bottom: top + h }
}

const overlaps = (
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** The guide's card on the page (its dock), when one is shown. */
const cardBox = () =>
  document.querySelector<HTMLElement>('.iv-guidedock')?.getBoundingClientRect() ?? null

/**
 * GuideBubble (DL-07, D0 v120): one bubble and one halo per step, on the key gesture only; on a
 * form, one bubble for the whole form. Drawn over the page at the element's place, never moving
 * it; the element is described by the bubble (`aria-describedby`); the halo pulses twice (still
 * under reduced motion) and is never the only sign. Near an edge the bubble goes to the other
 * side, its point on the element.
 */
export function GuideBubble({
  target,
  text,
  shape,
  locale,
}: {
  target: HTMLElement
  text: string
  /** The halo's corners: a pill-shaped button, a round icon button. */
  shape?: 'pill' | 'round'
} & WithLocale) {
  const id = useId()
  const [box, setBox] = useState<{
    top: number
    left: number
    width: number
    height: number
    at: Placement
  } | null>(null)
  const [layer, setLayer] = useState<HTMLElement | null>(null)
  // A click in the page, out of the bubble and of the guide, puts the bubble away; the halo stays
  // and says where the gesture is (the owner on 16 December 2026). A new target or text shows it.
  const [away, setAway] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: shown again for each target and text
  useEffect(() => {
    setAway(false)
    const down = (event: PointerEvent) => {
      const at = event.target as Element | null
      if (at?.closest?.(`#${CSS.escape(id)}, .iv-guidedock, .iv-guidepill`)) return
      setAway(true)
    }
    document.addEventListener('pointerdown', down, true)
    return () => document.removeEventListener('pointerdown', down, true)
  }, [target, text, id])
  useLayoutEffect(() => {
    setLayer(target.closest<HTMLElement>('.iv-app') ?? document.body)
    const measure = () => {
      const rect = target.getBoundingClientRect()
      setBox({
        top: rect.top + window.scrollY,
        left: rect.left + window.scrollX,
        width: rect.width,
        height: rect.height,
        at: placementFor(rect, window.innerWidth, window.innerHeight, cardBox()),
      })
    }
    measure()
    // The card changes corner (moved, or out of a target's way): the bubble is placed again.
    const dock = document.querySelector('.iv-guidedock')
    const moves = typeof MutationObserver === 'undefined' ? null : new MutationObserver(measure)
    if (dock) moves?.observe(dock, { attributes: true, attributeFilter: ['data-corner', 'style'] })
    const before = target.getAttribute('aria-describedby')
    target.setAttribute('aria-describedby', before ? `${before} ${id}` : id)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(target)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      observer?.disconnect()
      moves?.disconnect()
      if (before) target.setAttribute('aria-describedby', before)
      else target.removeAttribute('aria-describedby')
    }
  }, [target, id])
  if (!box || !layer) return null
  return createPortal(
    <div
      className="iv-guidetarget iv-guidetarget--over"
      style={{ top: box.top, left: box.left, width: box.width, height: box.height }}
    >
      <span className={cx('iv-guidehalo', shape && `iv-guidehalo--${shape}`)} aria-hidden="true" />
      <div
        className={cx('iv-guidebubble', `iv-guidebubble--${box.at}`)}
        id={id}
        role="tooltip"
        // Put away, it still describes the target (`aria-describedby`), unseen.
        style={away ? { display: 'none' } : undefined}
      >
        <GuideTag inverse locale={locale} />
        <p>{text}</p>
        <span className="iv-guidebubble__arrow" aria-hidden="true" />
      </div>
    </div>,
    layer,
  )
}

/** DL-08's mark on a form the example filled: « Guide · rempli avec l'exemple ». */
export function GuideFilled({ locale }: WithLocale) {
  return (
    <span className="iv-guidefilled" aria-hidden="true">
      <span className="iv-guidefilled__tag">{tx('ui.guide.example.filled', locale)}</span>
    </span>
  )
}

// ---------- GuideRelay (DL-09) and the ecosystem diagram ----------

/**
 * Ecosystem (D0 v122, renamed in v125): « Écosystème applicatif 1vest », the shared core in the
 * centre and three applications around it, the investor space with its two channels (web, iOS and
 * Android), the partner space and the back office on the web only. Always marked as a
 * demonstration, in the picture itself. `from`, `to` and `file` draw a file's way between two
 * spaces; `path` is the still version.
 */
export function Ecosystem({
  from,
  to,
  file,
  path,
  travel,
  more,
  locale,
}: {
  from?: GuideSpace
  to?: GuideSpace
  /**
   * D0 v165: the file slides along the links, from the space it leaves through the core to the
   * one it reaches, once (2.3 s); with `path`, the reduced version: the whole way lit, the file
   * arrived. `file` is then not read.
   */
  travel?: boolean
  /** The project's window: a discreet sign that other applications may plug into the core. */
  more?: boolean
  /** Where the file is: leaving, in the core, arrived. */
  file?: 'from' | 'core' | 'to'
  path?: boolean
} & WithLocale) {
  const at: Record<GuideSpace, [number, number]> = {
    investor: [144, 186],
    partner: [496, 186],
    backoffice: [320, 352],
  }
  const way = travel && from && to ? routeOf(at[from], at[to]) : null
  // The still version draws the file arrived, on the space it goes to (D0 v125).
  const place = way
    ? null
    : file === 'core'
      ? [390, 222]
      : (file === 'to' || path) && to
        ? at[to]
        : from
          ? at[from]
          : null
  const node = (space: GuideSpace) =>
    way
      ? cx('iv-ecosys__node', space === from && 'is-from', space === to && 'is-to')
      : cx('iv-ecosys__node', space === from && 'is-src', space === to && 'is-dst')
  const link = (space: GuideSpace) =>
    cx(
      'iv-ecosys__link',
      !way && ((file && file !== 'from') || path) && (space === from || space === to) && 'is-on',
    )
  const fileShape = (
    <g className="iv-ecosys__file">
      <rect x="-17" y="-21" width="34" height="42" rx="4" />
      <path d="M-9 -9h18M-9 -1h18M-9 7h12" />
    </g>
  )
  return (
    <svg
      className={cx(
        'iv-ecosys',
        path && 'iv-ecosys--path',
        way && 'iv-ecosys--travel',
        way && (path ? 'iv-ecosys--reduced' : 'iv-ecosys--play'),
      )}
      viewBox="0 0 640 468"
      role="img"
      aria-label={tx('ui.guide.ecosystem.label', locale)}
    >
      <g className="iv-ecosys__title">
        <rect className="iv-ecosys__tag" x="260" y="6" width="120" height="22" rx="4" />
        <text className="iv-ecosys__tagtext" x="320" y="21.5">
          {tx('ui.guide.ecosystem.tag', locale)}
        </text>
        <text className="iv-ecosys__heading" x="320" y="58">
          {tx('ui.guide.ecosystem', locale)}
        </text>
      </g>
      {more && (
        <g className="iv-ecosys__more">
          <line x1="258" y1="272" x2="120" y2="272" />
          <line x1="382" y1="272" x2="520" y2="272" />
          <circle cx="102" cy="272" r="18" />
          <circle cx="538" cy="272" r="18" />
          <path d="M95 272h14M102 265v14M531 272h14M538 265v14" />
          <text x="102" y="312">
            {tx('ui.guide.ecosystem.more', locale)}
          </text>
          <text x="538" y="312">
            {tx('ui.guide.ecosystem.more', locale)}
          </text>
        </g>
      )}
      <line className={link('investor')} x1="144" y1="186" x2="320" y2="272" />
      <line className={link('partner')} x1="496" y1="186" x2="320" y2="272" />
      <line className={link('backoffice')} x1="320" y1="352" x2="320" y2="272" />
      {way && (
        <path
          className={cx('iv-ecosys__route', path && 'iv-ecosys__route--done')}
          d={way.d}
          pathLength={1}
          style={{
            ['--iv-route-core' as string]: String(Math.round((1 - way.core) * 1000) / 1000),
          }}
        />
      )}
      <g className={node('investor')}>
        <rect x="16" y="86" width="256" height="100" rx="10" />
        <text x="144" y="114" className="iv-ecosys__name">
          {tx('ui.guide.ecosystem.investor', locale)}
        </text>
        <text x="144" y="134" className="iv-ecosys__host">
          {HOST.investor}
        </text>
        <g className="iv-ecosys__chan">
          <rect x="32" y="148" width="64" height="26" rx="13" />
          <text x="64" y="165">
            {tx('ui.guide.ecosystem.web', locale)}
          </text>
        </g>
        <g className="iv-ecosys__chan">
          <rect x="140" y="148" width="116" height="26" rx="13" />
          <text x="198" y="165">
            {tx('ui.guide.ecosystem.mobile', locale)}
          </text>
        </g>
      </g>
      <g className={node('partner')}>
        <rect x="368" y="86" width="256" height="100" rx="10" />
        <text x="496" y="114" className="iv-ecosys__name">
          {tx('ui.guide.ecosystem.partner', locale)}
        </text>
        <text x="496" y="134" className="iv-ecosys__host">
          {HOST.partner}
        </text>
        <g className="iv-ecosys__chan">
          <rect x="384" y="148" width="64" height="26" rx="13" />
          <text x="416" y="165">
            {tx('ui.guide.ecosystem.web', locale)}
          </text>
        </g>
      </g>
      <g className={node('backoffice')}>
        <rect x="192" y="352" width="256" height="100" rx="10" />
        <text x="320" y="380" className="iv-ecosys__name">
          {tx('ui.guide.ecosystem.backoffice', locale)}
        </text>
        <text x="320" y="400" className="iv-ecosys__host">
          {HOST.backoffice}
        </text>
        <g className="iv-ecosys__chan">
          <rect x="208" y="414" width="64" height="26" rx="13" />
          <text x="240" y="431">
            {tx('ui.guide.ecosystem.web', locale)}
          </text>
        </g>
      </g>
      {way && to && (
        // After the spaces and before the core: the file goes under the core and out of it.
        <g
          className="iv-ecosys__mover"
          transform={path ? `translate(${at[to][0]} ${at[to][1]})` : undefined}
        >
          {fileShape}
          {!path && (
            <animateMotion
              dur={`${RELAY_TRAVEL_MS}ms`}
              path={way.d}
              keyPoints={`0;0;${way.core};${way.core};1;1`}
              keyTimes={RELAY_TRAVEL_TIMES}
              calcMode="spline"
              keySplines={RELAY_TRAVEL_SPLINES}
              fill="freeze"
            />
          )}
        </g>
      )}
      <g className={cx('iv-ecosys__core', !way && (file === 'core' || path) && 'is-on')}>
        <circle cx="320" cy="272" r="62" />
        <text x="320" y="270" className="iv-ecosys__name iv-ecosys__name--core">
          {tx('ui.guide.ecosystem.core', locale)}
        </text>
        <text x="320" y="290" className="iv-ecosys__host iv-ecosys__host--core">
          {HOST.core}
        </text>
      </g>
      {place && (
        <g className="iv-ecosys__file" transform={`translate(${place[0]} ${place[1]}) scale(1)`}>
          <rect x="-17" y="-21" width="34" height="42" rx="4" />
          <path d="M-9 -9h18M-9 -1h18M-9 7h12" />
        </g>
      )}
    </svg>
  )
}

/** The core's centre, where every way crosses (D0 v165). */
const CORE: [number, number] = [320, 272]

/**
 * A file's way (D0 v165): from the space it leaves to the core's centre, then to the space it
 * reaches; `core` is the share of the way at the core, where the file waits.
 */
function routeOf(a: [number, number], b: [number, number]) {
  const one = Math.hypot(CORE[0] - a[0], CORE[1] - a[1])
  const two = Math.hypot(b[0] - CORE[0], b[1] - CORE[1])
  return {
    d: `M${a[0]} ${a[1]}L${CORE[0]} ${CORE[1]}L${b[0]} ${b[1]}`,
    core: Math.round((one / (one + two)) * 1000) / 1000,
  }
}

/**
 * The file's travel (D0 v165), 2.3 s: the start lit to 300 ms, to the core by 1 100 ms, in the
 * core to 1 500 ms, to the arrival by 2 000 ms, the arrival lit to 2 300 ms; each leg on
 * `cubic-bezier(.45,0,.2,1)`. The diagram stays until the relay's 3.4 s.
 */
const RELAY_TRAVEL_MS = 2300
const RELAY_TRAVEL_TIMES = '0;0.13;0.478;0.652;0.87;1'
const RELAY_TRAVEL_SPLINES = Array(5).fill('.45 0 .2 1').join(';')

/** The hosts the diagram names, as D0 draws them. */
const HOST = {
  investor: 'investor.1vest.app',
  partner: 'partner.1vest.app',
  backoffice: 'bo.1vest.app',
  core: 'api.1vest.app',
} as const

const RELAY_FRAMES = ['back', 'from', 'core', 'to', 'front'] as const
/**
 * How long each frame of the relay stays, in ms (PRD 50, 4.2, the owner on 8 December 2026: at
 * about 1.3 s on screen the diagram could be neither watched nor read). About a second for each
 * caption of the file's way, the arrival longest since it names where the file goes: the
 * diagram stays about 3.4 s, the whole relay about 4.2 s, « Passer » at any time.
 */
const RELAY_PACE: Record<(typeof RELAY_FRAMES)[number], number> = {
  back: 400,
  from: 1000,
  core: 1000,
  to: 1400,
  front: 400,
}

/**
 * A relay's end, called once whatever ends it: its last timer, « Passer », a second click, or a
 * click after the timer (each call is a form posted to the other application). Re-armed if the
 * page is still here after `RELAY_REARM` ms (the post was cancelled or failed) or comes back
 * from the browser's cache, so « Passer » never stays dead, as the sign-in code does.
 */
const RELAY_REARM = 8000
function useRelayEnd(onDone: () => void): () => void {
  const latest = useRef(onDone)
  latest.current = onDone
  const ended = useRef(false)
  const rearm = useRef<number | undefined>(undefined)
  useEffect(() => {
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) ended.current = false
    }
    window.addEventListener('pageshow', back)
    return () => {
      window.removeEventListener('pageshow', back)
      window.clearTimeout(rearm.current)
    }
  }, [])
  return useCallback(() => {
    if (ended.current) return
    ended.current = true
    rearm.current = window.setTimeout(() => {
      ended.current = false
    }, RELAY_REARM)
    latest.current()
  }, [])
}

/** Whether the system asks for reduced motion (the relay's still version then). */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!query) return
    setReduced(query.matches)
    const change = () => setReduced(query.matches)
    query.addEventListener?.('change', change)
    return () => query.removeEventListener?.('change', change)
  }, [])
  return reduced
}

/**
 * AppRelay (DL-09, D0 v120 and v125; its pace, PRD 50, 4.2): a change of application. The screen steps back and blurs,
 * the ecosystem appears, the file leaves one space, crosses the core and reaches the other, the
 * new screen comes forward: about four seconds (`RELAY_PACE`, D0 v139); « Passer », a click or
 * Escape at any time. Under reduced motion, the
 * still version and « Continuer ». `onDone` then opens the other application.
 */
export function AppRelay({
  from,
  to,
  who,
  onDone,
  still,
  locale,
}: {
  from: GuideSpace
  to: GuideSpace
  /** « Sarah Benali, middle office ». */
  who: string
  onDone: () => void
  /** Forces the still version (the gallery); otherwise it follows the system's preference. */
  still?: boolean
} & WithLocale) {
  const reduced = useReducedMotion()
  const fixed = still ?? reduced
  const [frame, setFrame] = useState(0)
  // « Passer » ends the relay: no frame runs after it, and `onDone` is called once.
  const [skipped, setSkipped] = useState(false)
  const finish = useRelayEnd(onDone)
  const skip = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    skip.current?.focus()
  }, [])
  const end = useCallback(() => {
    setSkipped(true)
    finish()
  }, [finish])
  // « Passer », a click anywhere or Escape jumps to the end (D0 v139).
  useEffect(() => {
    const key = (event: KeyboardEvent) => event.key === 'Escape' && end()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [end])
  useEffect(() => {
    if (fixed || skipped) return
    const pace = RELAY_PACE[RELAY_FRAMES[frame] ?? 'front']
    if (frame >= RELAY_FRAMES.length - 1) {
      const end = window.setTimeout(finish, pace)
      return () => window.clearTimeout(end)
    }
    const next = window.setTimeout(() => setFrame(frame + 1), pace)
    return () => window.clearTimeout(next)
  }, [frame, fixed, skipped, finish])
  const stage = RELAY_FRAMES[frame] ?? 'back'
  const fromName = tx(`ui.guide.relay.from.${from}`, locale)
  const cap = fixed
    ? fill(tx('ui.guide.relay.still', locale), {
        from: tx(`ui.guide.relay.fromto.${from}`, locale),
        to: tx(`ui.guide.relay.to.${to}`, locale),
        who,
      })
    : stage === 'back'
      ? fill(tx('ui.guide.relay.leaves', locale), { from: fromName })
      : stage === 'from'
        ? fill(tx('ui.guide.relay.leaves', locale), { from: fromName })
        : stage === 'core'
          ? tx('ui.guide.relay.core', locale)
          : stage === 'to'
            ? fill(tx('ui.guide.relay.arrives', locale), {
                to: tx(`ui.guide.relay.to.${to}`, locale),
              })
            : fill(tx('ui.guide.relay.front', locale), { who })
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape is listened to on the window, and « Passer » is a button
    <div
      className={cx(
        'iv-guiderelay',
        'iv-guiderelay--app',
        'iv-guiderelay--screen',
        fixed && 'iv-guiderelay--still',
      )}
      role="status"
      onClick={end}
    >
      {/* The still version keeps the page stepped back under the diagram (D0 v125). */}
      <div
        className={cx('iv-guiderelay__page', !fixed && stage === 'front' ? 'is-front' : 'is-back')}
        aria-hidden="true"
      />
      {(fixed || (stage !== 'back' && stage !== 'front')) && (
        <div className="iv-guiderelay__over">
          {/* One element through the frames: the file's travel runs on, unbroken (D0 v165). */}
          <Ecosystem from={from} to={to} travel path={fixed} locale={locale} />
        </div>
      )}
      <button
        ref={skip}
        type="button"
        className="iv-guiderelay__skip"
        onClick={(event) => {
          event.stopPropagation()
          end()
        }}
      >
        {tx(fixed ? 'ui.guide.relay.continue' : 'ui.guide.relay.skip', locale)}
      </button>
      <p className="iv-guiderelay__cap">
        <GuideTag inverse locale={locale} /> {cap}
      </p>
    </div>
  )
}

export type RoleFace = { name: string; role: string; app: string }

function RoleCard({ face, past }: { face: RoleFace; past?: boolean }) {
  return (
    <div className={cx('iv-rolecard', past && 'is-past')}>
      <Avatar name={face.name} decorative />
      <span className="iv-rolecard__text">
        <b>{face.name}</b>
        <small>{face.role}</small>
      </span>
      <span className="iv-rolecard__app">{face.app}</span>
    </div>
  )
}

/**
 * RoleRelay (DL-09): a change of role inside one application. Only the role card turns over
 * (0.8 s), over the page that stays; the still version shows both faces. `onDone` then opens the
 * other profile.
 */
export function RoleRelay({
  from,
  to,
  onDone,
  still,
  locale,
}: { from: RoleFace; to: RoleFace; onDone: () => void; still?: boolean } & WithLocale) {
  const reduced = useReducedMotion()
  const fixed = still ?? reduced
  const [turned, setTurned] = useState(false)
  const finish = useRelayEnd(onDone)
  useEffect(() => {
    if (fixed) return
    const turn = window.setTimeout(() => setTurned(true), 400)
    const end = window.setTimeout(finish, 1600)
    return () => {
      window.clearTimeout(turn)
      window.clearTimeout(end)
    }
  }, [fixed, finish])
  const who = `${to.name}, ${to.role.toLocaleLowerCase()}`
  return (
    <div className="iv-guiderelay--role iv-guiderelay--screen" role="status">
      <div className={cx('iv-guiderole', fixed && 'iv-guiderole--still')}>
        <div className="iv-guiderole__stage">
          {fixed ? (
            <>
              <RoleCard face={from} past />
              <Icon name="arrow-forward" />
              <RoleCard face={to} />
            </>
          ) : (
            <RoleCard face={turned ? to : from} />
          )}
        </div>
        <p className="iv-guiderole__cap">
          <GuideTag locale={locale} /> {fill(tx('ui.guide.relay.role', locale), { who })}
        </p>
        <button
          type="button"
          className="iv-button iv-button--primary iv-button--sm"
          onClick={finish}
        >
          {tx(fixed ? 'ui.guide.relay.continue' : 'ui.guide.relay.skip', locale)}
        </button>
      </div>
    </div>
  )
}

// ---------- DemoMailbox (DL-10) ----------

export type MailboxItem = {
  id: string
  /** The recipient as the list names it (« Camille Vasseur », « Client du dossier »). */
  to: string
  subject: string
  /** The message's first line. */
  preview?: string
  /** As shown: « 11:05 ». */
  time: string
  dateTime?: string
  unread?: boolean
}

/**
 * DemoMailButton (D0 v164): the demonstration mailbox at hand in the top bar of the three
 * portals, just before the bell. `count` is the e-mails of the box this visitor has not opened
 * yet (the GuideCard's and the « Parcours guidés » menu's count), « 9+ » from 10; the name holds
 * it (WCAG 2.5.3). Its name shows below it on hover and keyboard focus, never on a touch screen.
 */
export function DemoMailButton({
  count,
  expanded,
  controls,
  onOpen,
  locale,
}: {
  count: number
  /** The window it opens is open. */
  expanded?: boolean
  /** The window's id, while it is open. */
  controls?: string
  onOpen: (button: HTMLButtonElement) => void
} & WithLocale) {
  const n = Math.max(0, Math.floor(count))
  // The name holds what the badge shows, « plus de 9 » for « 9+ » (WCAG 2.5.3, as IconButton).
  const label =
    n === 0
      ? tx('ui.guide.mailbtn', locale)
      : n > 9
        ? tx('ui.guide.mailbtn.more', locale)
        : fill(tx(n === 1 ? 'ui.guide.mailbtn.one' : 'ui.guide.mailbtn.many', locale), { count: n })
  return (
    <span className="iv-mailbtn">
      <button
        type="button"
        className="iv-iconbtn iv-mailbtn__btn"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={expanded === true}
        aria-controls={expanded ? controls : undefined}
        onClick={(event) => onOpen(event.currentTarget)}
      >
        <Icon name="mail" />
        {n > 0 && (
          <span className="iv-iconbtn__badge iv-iconbtn__badge--neutral" aria-hidden="true">
            {n > 9 ? '9+' : n}
          </span>
        )}
      </button>
      <span className="iv-mailbtn__tip" aria-hidden="true">
        {tx('ui.guide.mailbox', locale)}
      </span>
    </span>
  )
}

/**
 * DemoMailbox (DL-10, D0 v120 and v121): the e-mails of the visitor's runs (or, in a free visit,
 * of what the visitor's own requests wrote), as they would be received, never sent. A list by
 * recipient, the message with its links and its code. `message` is the open one, drawn by the
 * consumer (a MailView); at phone width the list and the message take turns. `list` is the
 * list's read (D0 v127): `loading` while it is read, `failed` with « Réessayer » when it could not
 * be, never shown as an empty mailbox.
 */
export function DemoMailbox({
  open,
  onClose,
  free,
  items,
  current,
  onOpenItem,
  message,
  how,
  phone,
  list,
  onRetry,
  id: dialogId,
  locale,
}: {
  open: boolean
  onClose: () => void
  /** The window's id: the top bar's DemoMailButton controls it (D0 v164). */
  id?: string
  /** A free visit: its own sentences. */
  free?: boolean
  items: readonly MailboxItem[]
  current?: string
  onOpenItem: (id: string | undefined) => void
  message?: ReactNode
  /** The line above the message: what its link or its code does. */
  how?: { icon: IconName; text: string }
  phone?: boolean
  list?: 'loading' | 'failed'
  onRetry?: () => void
} & WithLocale) {
  const id = useId()
  const layer = useModalLayer(open)
  const ref = useModal(layer.ready, onClose, layer.scrim)
  const [recipient, setRecipient] = useState<string | undefined>()
  if (!open) return layer.place(null)
  const recipients = [...new Set(items.map((m) => m.to))]
  const shown = recipient ? items.filter((m) => m.to === recipient) : items
  const reading = phone && current !== undefined
  return layer.place(
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the scrim closes, beside Escape and the close button
    <div
      ref={layer.scrim}
      className={cx('iv-scrim', 'iv-scrim--modal', phone && 'iv-scrim--sheet')}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={ref}
        className={cx(
          'iv-demomail',
          phone && 'iv-demomail--phone',
          reading && 'iv-demomail--reading',
        )}
        id={dialogId}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        tabIndex={-1}
      >
        <div className="iv-demomail__head">
          <GuideTag demo locale={locale} />
          <h2 id={`${id}-t`}>{tx('ui.guide.mailbox', locale)}</h2>
          <IconButton icon="close" label={tx('ui.close', locale)} onClick={onClose} />
        </div>
        <p className="iv-demomail__lead">
          {tx(free ? 'ui.guide.mail.lead.free' : 'ui.guide.mail.lead.run', locale)}
        </p>
        {list ? (
          <div className="iv-demomail__body">
            <div className="iv-demomail__side">
              {list === 'failed' ? (
                <div className="iv-demomail__none iv-demomail__none--failed" role="alert">
                  <Icon name="error" />
                  <p>
                    <b>{tx('ui.guide.mail.list.failed', locale)}</b>
                  </p>
                  <p>{tx('ui.guide.mail.list.failed.text', locale)}</p>
                  {onRetry && (
                    <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
                      {tx('ui.guide.mail.list.retry', locale)}
                    </Button>
                  )}
                </div>
              ) : (
                <div className="iv-demomail__none" role="status">
                  <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
                  <p>{tx('ui.guide.mail.list.loading', locale)}</p>
                </div>
              )}
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="iv-demomail__none">
            <p>
              <b>{tx('ui.guide.mail.none', locale)}</b>
            </p>
            <p>{tx(free ? 'ui.guide.mail.none.free' : 'ui.guide.mail.none.run', locale)}</p>
          </div>
        ) : (
          <div className="iv-demomail__body">
            {!reading && (
              <div className="iv-demomail__side">
                <ul
                  className="iv-demomail__recips"
                  aria-label={tx('ui.guide.mail.recipients', locale)}
                >
                  <li>
                    <button
                      type="button"
                      aria-pressed={!recipient}
                      onClick={() => setRecipient(undefined)}
                    >
                      {tx('ui.guide.mail.all', locale)} <span>{items.length}</span>
                    </button>
                  </li>
                  {recipients.map((to) => (
                    <li key={to}>
                      <button
                        type="button"
                        aria-pressed={recipient === to}
                        onClick={() => setRecipient(to)}
                      >
                        {to} <span>{items.filter((m) => m.to === to).length}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <ul className="iv-demomail__list" aria-label={tx('ui.guide.mail.list', locale)}>
                  {shown.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        className={cx('iv-demomail__item', m.unread && 'is-new')}
                        aria-current={m.id === current || undefined}
                        onClick={() => onOpenItem(m.id)}
                      >
                        <span className="iv-demomail__itext">
                          <span className="iv-demomail__ito">{m.to}</span>
                          <b>{m.subject}</b>
                          {m.preview && <small>{m.preview}</small>}
                        </span>
                        <time dateTime={m.dateTime}>{m.time}</time>
                        {m.unread && (
                          <span className="iv-sr">{`, ${tx('ui.guide.mail.new', locale)}`}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(!phone || reading) && (
              <div className="iv-demomail__view">
                {reading && (
                  <button
                    type="button"
                    className="iv-link iv-demomail__back"
                    onClick={() => onOpenItem(undefined)}
                  >
                    <Icon name="arrow-back" size="sm" />
                    {tx('ui.guide.mail.back', locale)}
                  </button>
                )}
                {how && (
                  <p className="iv-demomail__how">
                    <Icon name={how.icon} size="sm" />
                    <span>{how.text}</span>
                  </p>
                )}
                {message}
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
  )
}

// ---------- JourneyEnd (DL-11) ----------

export type JourneyFollowUp = {
  /** « Le même dossier, un autre métier », « Un défi », « Un métier pas encore joué ». */
  kind: string
  title: string
  /** « J1 · Entrée « Conformité » · 8 min ». */
  meta: string
  /** D0 v129: it could not start; « Réessayer » takes the place of « Commencer ». */
  failed?: boolean
  onStart: () => void
}

/** The eight rays of JourneyEnd's burst (D0 v165), around the badge's centre. */
const BURST = [
  'M32 6L32 1',
  'M50.4 13.6L53.9 10.1',
  'M58 32L63 32',
  'M50.4 50.4L53.9 53.9',
  'M32 58L32 63',
  'M13.6 50.4L10.1 53.9',
  'M6 32L1 32',
  'M13.6 13.6L10.1 10.1',
]

/**
 * JourneyEnd (DL-11, D0 v120; v165): what was just shown, three follow-ups, « À essayer
 * librement », « Envoyer ce parcours à un collègue »; a collection just completed shows its
 * stamp. D0 v165: a success badge draws itself once as the window opens (ring, tick, a small
 * burst; whole and still under reduced motion), on one spacing grid; a phone shows a full sheet.
 */
export function JourneyEnd({
  open,
  onClose,
  kind,
  title,
  seen,
  next,
  free,
  stamp,
  onShare,
  onHome,
  locale,
}: {
  open: boolean
  onClose: () => void
  kind: JourneyKind
  title: string
  seen: readonly string[]
  next: readonly JourneyFollowUp[]
  free: readonly string[]
  stamp?: JourneyCollection
  /** Shares the link, or copies it: `true` once copied (D0 v129 « Lien copié »). */
  onShare: () => unknown
  onHome: () => void
} & WithLocale) {
  const id = useId()
  const layer = useModalLayer(open)
  const ref = useModal(layer.ready, onClose, layer.scrim)
  const sheet = useMedia(dialogSheetMedia)
  const [copied, setCopied] = useState(false)
  const [flash, setFlash] = useState(false)
  useEffect(() => {
    if (!open) {
      setCopied(false)
      setFlash(false)
    }
  }, [open])
  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(false), 3000)
    return () => window.clearTimeout(timer)
  }, [flash])
  const share = async () => {
    if ((await onShare()) === true) {
      setCopied(true)
      setFlash(true)
    }
  }
  if (!open) return layer.place(null)
  const shown = Math.min(next.length, 3)
  return layer.place(
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the scrim closes, beside Escape and the close button
    <div
      ref={layer.scrim}
      className={cx('iv-scrim', sheet && 'iv-scrim--sheet', 'iv-scrim--modal')}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={ref}
        className={cx(
          sheet ? 'iv-sheet iv-sheet--full' : 'iv-dialog iv-dialog--wide',
          'iv-journeyend',
          'iv-journeyend--v165',
          sheet && 'iv-journeyend--sheet',
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        tabIndex={-1}
      >
        <div className="iv-journeyend__top">
          <GuideTag locale={locale} />
          <IconButton icon="close" label={tx('ui.close', locale)} onClick={onClose} />
        </div>
        <div className="iv-journeyend__hero">
          <span className="iv-journeyend__badge" aria-hidden="true">
            <svg viewBox="0 0 64 64" aria-hidden="true">
              <g className="iv-journeyend__burst">
                {BURST.map((d) => (
                  <path key={d} d={d} />
                ))}
              </g>
              <circle className="iv-journeyend__ring" cx="32" cy="32" r="21" />
              <path className="iv-journeyend__tick" d="M22.5 32.5l6.5 6.5 12.5-14" />
            </svg>
          </span>
          <div className="iv-journeyend__titles">
            <p className="iv-journeyend__kicker">
              {tx(kind === 'play' ? 'ui.guide.end.played' : 'ui.guide.end.explored', locale)}
            </p>
            <h2 className="iv-journeyend__title" id={`${id}-t`}>
              {title}
            </h2>
          </div>
        </div>
        {stamp && (
          <div className="iv-journeyend__coll" role="status">
            <ul className="iv-progressbook__stamps">
              <Stamp collection={stamp} locale={locale} />
            </ul>
            <p>{tx('ui.guide.end.stamp', locale)}</p>
          </div>
        )}
        <section className="iv-journeyend__sec">
          <h3 className="iv-journeyend__h">{tx('ui.guide.end.seen', locale)}</h3>
          <ul className="iv-journeyend__seen">
            {seen.map((line) => (
              <li key={line}>
                <Icon name="check" size="sm" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>
        {next.length > 0 && (
          <section className="iv-journeyend__sec">
            <h3 className="iv-journeyend__h">{tx('ui.guide.end.next', locale)}</h3>
            <ul
              className={cx(
                'iv-journeyend__next',
                shown >= 3
                  ? 'iv-journeyend__next--n3'
                  : shown === 2
                    ? 'iv-journeyend__next--n2'
                    : 'iv-journeyend__next--n1',
                next.length === 1 && 'iv-journeyend__next--one',
              )}
            >
              {next.map((f) => (
                <li key={f.title} className={cx('iv-followup', f.failed && 'iv-followup--failed')}>
                  <p className="iv-followup__kind">{f.kind}</p>
                  <p className="iv-followup__title">{f.title}</p>
                  <p className="iv-followup__meta">{f.meta}</p>
                  {f.failed && (
                    <p className="iv-followup__fail" role="alert">
                      <Icon name="error" size="sm" />
                      <span>{tx('ui.guide.end.next.failed', locale)}</span>
                    </p>
                  )}
                  <button
                    type="button"
                    className="iv-button iv-button--secondary iv-button--sm"
                    onClick={f.onStart}
                  >
                    {f.failed ? (
                      <>
                        <Icon name="refresh" size="sm" />
                        {tx('ui.guide.card.retry', locale)}
                      </>
                    ) : (
                      <>
                        {tx('ui.guide.card.start', locale)}
                        <Icon name="arrow-forward" size="sm" />
                      </>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {free.length > 0 && (
          <section className="iv-journeyend__sec iv-journeyend__free">
            <h3 className="iv-journeyend__h">{tx('ui.guide.end.free', locale)}</h3>
            <ul>
              {free.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        )}
        <div className="iv-journeyend__acts">
          <button
            type="button"
            className="iv-button iv-button--secondary"
            onClick={() => void share()}
          >
            <Icon name={flash ? 'check' : 'share'} size="sm" />
            {tx(flash ? 'ui.guide.end.copied.button' : 'ui.guide.end.share', locale)}
          </button>
          <button type="button" className="iv-button iv-button--tertiary" onClick={onHome}>
            {tx('ui.guide.end.home', locale)}
          </button>
        </div>
        {copied && (
          <p className="iv-journeyend__copied" role="status">
            <Icon name="check-circle" size="sm" />
            <span>{tx('ui.guide.end.copied', locale)}</span>
          </p>
        )}
      </div>
    </div>,
  )
}

// ---------- DL-14 and « Quitter le parcours » ----------

/**
 * « Jouer ce dossier à plusieurs » (DL-14): the run's link, which lets another browser join it,
 * and its QR code (`qr`, drawn by the consumer from `href`). Whoever has it sees the file and its
 * mailbox, and the window says so.
 */
export function GuideShare({
  open,
  onClose,
  href,
  qr,
  locale,
}: { open: boolean; onClose: () => void; href: string; qr: ReactNode } & WithLocale) {
  const id = useId()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!open) setCopied(false)
  }, [open])
  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      className="iv-dialog--share"
      title={
        <>
          {tx('ui.guide.menu.share', locale)} <GuideTag locale={locale} />
        </>
      }
      actions={null}
      locale={locale}
    >
      <p>{tx('ui.guide.share.text', locale)}</p>
      <p className="iv-guideshare__warn">
        <Icon name="info" size="sm" />
        <span>
          <b>{tx('ui.guide.share.warn', locale)}</b>
        </span>
      </p>
      <div className="iv-guideshare">
        <div className="iv-guideshare__link">
          <div className="iv-field">
            <label className="iv-field__label" htmlFor={`${id}-l`}>
              {tx('ui.guide.share.link', locale)}
            </label>
            <div className="iv-input">
              <input id={`${id}-l`} type="text" readOnly value={href} />
            </div>
          </div>
          <button
            type="button"
            className={cx('iv-button', copied ? 'iv-button--secondary' : 'iv-button--primary')}
            onClick={() => {
              void navigator.clipboard?.writeText(href).then(
                () => setCopied(true),
                () => undefined,
              )
            }}
          >
            <Icon name={copied ? 'check' : 'copy'} size="sm" />
            {tx(copied ? 'ui.guide.share.copied' : 'ui.guide.share.copy', locale)}
          </button>
          {copied && (
            <span className="iv-sr" role="status">
              {tx('ui.guide.share.copied.sr', locale)}
            </span>
          )}
        </div>
        <div className="iv-guideshare__qr">
          {qr}
          <p>{tx('ui.guide.share.scan', locale)}</p>
        </div>
      </div>
    </Dialog>
  )
}

/** « Quitter le parcours ? »: the file stays, the journey is resumed from the home. */
export function GuideLeave({
  open,
  step,
  onCancel,
  onLeave,
  locale,
}: { open: boolean; step: number; onCancel: () => void; onLeave: () => void } & WithLocale) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={tx('ui.guide.leave.title', locale)}
      actions={
        <>
          <Button key="cancel" variant="tertiary" onClick={onCancel}>
            {tx('ui.cancel', locale)}
          </Button>
          <Button key="leave" onClick={onLeave}>
            {tx('ui.guide.menu.leave', locale)}
          </Button>
        </>
      }
      locale={locale}
    >
      <p>{fill(tx('ui.guide.leave.text', locale), { step })}</p>
    </Dialog>
  )
}

// ---------- Moving the guide (D0 v137) ----------

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)

/**
 * The drag of the card by its head or of the pill (D0 v137): the element follows the pointer
 * (vertically only at phone width), lifted (`is-dragging`); the corners show while it moves
 * (`GuideDrop`), the nearest marked; on release it settles there in 160 ms, without motion under
 * reduced motion; Escape puts it back. The pill moves only past `threshold` px, so that a plain
 * click still opens it (`clicked` says whether a click is a click).
 */
function useGuideDrag(place: GuidePlace | undefined, sheet: boolean, threshold = 0) {
  const [drag, setDrag] = useState<{ dx: number; dy: number; near: GuideCorner } | null>(null)
  const from = useRef<{
    x: number
    y: number
    box: DOMRect
    el: HTMLElement
    moved: boolean
    pointer: number
  } | null>(null)
  const settle = useRef<{ el: HTMLElement; left: number; top: number } | null>(null)
  const dragged = useRef(false)

  // On release, from where it was let go to its corner (a FLIP of 160 ms).
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured after each new corner
  useLayoutEffect(() => {
    const was = settle.current
    settle.current = null
    if (!was || reducedMotion() || typeof was.el.animate !== 'function') return
    const now = was.el.getBoundingClientRect()
    const dx = was.left - now.left
    const dy = was.top - now.top
    if (dx === 0 && dy === 0) return
    // The dock scrolls a tall card: it lets the card out while it settles, as while it moved.
    was.el.classList.add('is-settling')
    const move = was.el.animate(
      [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
      { duration: 160, easing: 'ease-out' },
    )
    const done = () => was.el.classList.remove('is-settling')
    move.onfinish = done
    move.oncancel = done
  }, [place?.corner])

  // Escape or a lost pointer: back where it was, and the click that may follow opens nothing.
  const cancel = useCallback(() => {
    if (from.current?.moved) dragged.current = true
    from.current = null
    setDrag(null)
  }, [])
  useEffect(() => {
    if (!drag) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      cancel()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [drag, cancel])

  const near = (s: { box: DOMRect }, dx: number, dy: number) =>
    nearestCorner(
      s.box.left + s.box.width / 2 + dx,
      s.box.top + s.box.height / 2 + dy,
      window.innerWidth,
      window.innerHeight,
    )

  const handlers = {
    /** `el`: what moves, when it is not what was pressed (the card by its head). */
    onPointerDown: (
      event: ReactPointerEvent<HTMLElement>,
      el: HTMLElement = event.currentTarget,
    ) => {
      if (!place || event.button !== 0) return
      from.current = {
        x: event.clientX,
        y: event.clientY,
        box: el.getBoundingClientRect(),
        el,
        moved: false,
        pointer: event.pointerId,
      }
      dragged.current = false
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const s = from.current
      if (!s || event.pointerId !== s.pointer) return
      // Released where it was not followed (off the element, before it was captured): over.
      if (event.buttons === 0) return cancel()
      const dx = sheet ? 0 : event.clientX - s.x
      const dy = event.clientY - s.y
      if (!s.moved) {
        if (Math.hypot(event.clientX - s.x, event.clientY - s.y) <= threshold) return
        s.moved = true
        try {
          s.el.setPointerCapture?.(event.pointerId)
        } catch {
          // A pointer the browser no longer tracks: the element follows the moves it still gets.
        }
      }
      setDrag({ dx, dy, near: near(s, dx, dy) })
    },
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
      const s = from.current
      if (!s || event.pointerId !== s.pointer) return
      from.current = null
      if (!s.moved || !place) return setDrag(null)
      dragged.current = true
      const dx = sheet ? 0 : event.clientX - s.x
      const dy = event.clientY - s.y
      const to = near(s, dx, dy)
      const at = sheet
        ? (`${isTop(to) ? 'top' : 'bottom'}-${place.corner.split('-')[1]}` as GuideCorner)
        : to
      settle.current = { el: s.el, left: s.box.left + dx, top: s.box.top + dy }
      setDrag(null)
      if (at !== place.corner) place.onMove(at)
      else settle.current = null
    },
    onPointerCancel: () => cancel(),
  }

  /** The grip's arrows: the guide to the next corner that way. */
  const onKey = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (!place) return
    const to = cornerBy(place.corner, event.key, sheet)
    if (!event.key.startsWith('Arrow')) return
    event.preventDefault()
    if (to) place.onMove(to)
  }

  return {
    drag,
    cancel,
    handlers,
    onKey,
    /** Whether the click that follows a press was a click, not the end of a drag. */
    clicked: () => {
      const was = dragged.current
      dragged.current = false
      return !was
    },
    style: drag ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined,
  }
}

/**
 * The four corners shown while the card or the pill is dragged (D0 v137), the nearest marked; the
 * pill's above a modal's scrim, as the pill is (`pill`).
 */
function GuideDrop({ near, pill }: { near: GuideCorner; pill?: boolean }) {
  if (typeof document === 'undefined') return null
  return createPortal(
    <div className={cx('iv-guidedrop', pill && 'iv-guidedrop--pill')} aria-hidden="true">
      {GUIDE_CORNERS.map((c) => (
        <span
          key={c}
          className={cx('iv-guidedrop__zone', c === near && 'is-near')}
          data-corner={c}
        />
      ))}
    </div>,
    document.body,
  )
}
