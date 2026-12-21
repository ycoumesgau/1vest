'use client'

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { Button, IconButton } from '../app/actions'
import { Avatar, Dialog, SidePanel } from '../app/feedback'
import { SegmentedControl } from '../app/inputs'
import { cx, fill, Icon, Logo, tx, type WithLocale } from '../core'
import type { IconName } from '../icons'
import { BuilderCreditHere } from './credit'
import {
  Ecosystem,
  type GuideSpace,
  GuideTag,
  type JourneyKind,
  JourneyKindTag,
  type JourneyProgressState,
  type JourneysFull,
} from './guide'
import { EntryHero } from './identity'

/*
 * The demonstration's entry (D0 v138, validated by the owner on 8 December 2026): EntryHome, the
 * home at 1vest.app (« Entrer librement » and « Suivre un parcours guidé », at equal weight);
 * PeopleBySpace, the people of the three spaces in tabs that fold into one list under 600 px (the
 * sign-in pages and « Changer de profil »); JourneyRows and JourneyDetail, the guided journeys as a
 * list then a detail with a single start, at step 1. One person, one journey = one clickable row
 * (`iv-list`), never a card.
 */

const SPACE_ICON: Record<GuideSpace, IconName> = {
  investor: 'portfolio',
  partner: 'group',
  backoffice: 'fact-check',
}

// ---------- People ----------

export type EntryPerson = {
  id: string
  name: string
  /** « Investisseuse, cliente d'un conseiller ». */
  role: string
  /** What one sees with this profile (« Six fonds, dossier à jour. »). */
  story: string
  photo?: string
}

export type EntrySpace = {
  id: GuideSpace
  /** « Espace partenaires ». */
  name: string
  /** Who one finds there (« Conseillers et dirigeants de cabinet »). */
  sub: string
  /** The application's address, with its scheme. */
  href: string
  /** The address as shown (« partner.1vest.app »); none: the head shows no address. */
  host?: string
  /** The tab's short name (« Partenaires »). */
  tab: string
  people: readonly EntryPerson[]
}

/** The head of a space in a list: its icon, its name and address, both links to the application. */
function SpaceHead({
  space,
  here,
  icon = true,
  locale,
}: { space: EntrySpace; here?: boolean; icon?: boolean } & WithLocale) {
  return (
    <li className="iv-entry-list__group">
      {icon && <Icon name={SPACE_ICON[space.id]} size="sm" />}
      <a className="iv-entry-spacelink" href={space.href}>
        {here ? fill(tx('ui.entry.here', locale), { app: space.name }) : space.name}
      </a>
      {!here && (
        <span className="iv-entry-sub">
          {tx('ui.entry.sep', locale)}
          {space.sub}
        </span>
      )}
      {!here && space.host && (
        <a className="iv-entry-host" href={space.href} tabIndex={-1}>
          {space.host}
          <Icon name="arrow-forward" size="sm" />
        </a>
      )}
    </li>
  )
}

/** One person, one row: the whole row opens their space; the current one is marked, not a link. */
function PersonRow({
  person,
  space,
  current,
  onPick,
  locale,
}: {
  person: EntryPerson
  space: EntrySpace
  current?: boolean
  onPick: (person: EntryPerson, space: EntrySpace) => void
} & WithLocale) {
  const inner = (
    <>
      <Avatar name={person.name} src={person.photo} decorative />
      <span className="iv-listitem__text">
        <span className="iv-listitem__title">
          {person.name}{' '}
          <small>
            <span className="iv-entry-dot">{tx('ui.entry.dot', locale)}</span>
            {person.role}
          </small>
          {current && (
            <>
              {' '}
              <span className="iv-badge iv-badge--info">{tx('ui.persona.current', locale)}</span>
            </>
          )}
        </span>
        <span className="iv-listitem__meta">{person.story}</span>
      </span>
      <span className="iv-listitem__trail">
        {!current && <Icon name="chevron-right" size="sm" />}
      </span>
    </>
  )
  return (
    <li>
      {current ? (
        <div className="iv-listitem iv-entry-person" aria-current="true" tabIndex={-1}>
          {inner}
        </div>
      ) : (
        <a
          className="iv-listitem iv-entry-person"
          // Without script, the space's address: its sign-in lists the same people.
          href={space.href}
          onClick={(event) => {
            event.preventDefault()
            onPick(person, space)
          }}
        >
          {inner}
        </a>
      )}
    </li>
  )
}

/** The people of the given spaces in one `iv-list`, each space under its head. */
export function PeopleList({
  spaces,
  current,
  here,
  heads = 'full',
  onPick,
  locale,
}: {
  spaces: readonly EntrySpace[]
  current?: string
  /** The space of the application one is in: its head says « …, cette application ». */
  here?: GuideSpace
  /** `full` on the home (icon, sub, address); `tabs` in a tab panel (no icon). */
  heads?: 'full' | 'tabs'
  onPick: (person: EntryPerson, space: EntrySpace) => void
} & WithLocale) {
  return (
    <ul className="iv-list iv-entry-list">
      {spaces.map((space) => (
        <PeopleGroup
          key={space.id}
          space={space}
          current={current}
          here={space.id === here}
          icon={heads === 'full'}
          onPick={onPick}
          locale={locale}
        />
      ))}
    </ul>
  )
}

function PeopleGroup({
  space,
  current,
  here,
  icon,
  onPick,
  locale,
}: {
  space: EntrySpace
  current?: string
  here?: boolean
  icon?: boolean
  onPick: (person: EntryPerson, space: EntrySpace) => void
} & WithLocale) {
  return (
    <>
      <SpaceHead space={space} here={here} icon={icon} locale={locale} />
      {space.people.map((person) => (
        <PersonRow
          key={person.id}
          person={person}
          space={space}
          current={person.id === current}
          onPick={onPick}
          locale={locale}
        />
      ))}
    </>
  )
}

/**
 * PeopleBySpace (D0 v138): the sign-in pages INV-01, PAR-01, BO-01 and « Changer de profil ». One
 * tab per space, the open application's active; under 600 px of its own width the tabs fold into
 * one list, the open application's people first, then « Dans les autres espaces ». The current
 * profile is marked in its row (`aria-current`, « Profil en cours »).
 */
export function PeopleBySpace({
  spaces,
  open,
  current,
  onPick,
  locale,
}: {
  /** The three spaces, in the tabs' order. */
  spaces: readonly EntrySpace[]
  /** The application one is in. */
  open: GuideSpace
  current?: string
  onPick: (person: EntryPerson, space: EntrySpace) => void
} & WithLocale) {
  const id = useId()
  const [active, setActive] = useState<GuideSpace>(open)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  // The open application's panel first: under 600 px the panels are one list in this order.
  const panels = [...spaces.filter((s) => s.id === open), ...spaces.filter((s) => s.id !== open)]
  const onKey = (event: ReactKeyboardEvent<HTMLUListElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    const at = spaces.findIndex((s) => s.id === active)
    let next = -1
    if (step) next = (at + step + spaces.length) % spaces.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = spaces.length - 1
    const space = spaces[next]
    if (!space) return
    event.preventDefault()
    setActive(space.id)
    tabs.current[next]?.focus()
  }
  return (
    <div className="iv-entry-tabpanels">
      <ul
        className="iv-tabs iv-entry-tabs iv-entry-only-wide"
        // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: D0 v138 draws the tabs as a list, each `li` presentation
        role="tablist"
        aria-label={tx('ui.entry.tabs', locale)}
        onKeyDown={onKey}
      >
        {spaces.map((space, i) => (
          <li key={space.id} role="presentation">
            <button
              ref={(node) => {
                tabs.current[i] = node
              }}
              type="button"
              className={cx('iv-tab', space.id === active && 'is-active')}
              role="tab"
              id={`${id}-tab-${space.id}`}
              aria-selected={space.id === active}
              aria-controls={`${id}-panel-${space.id}`}
              tabIndex={space.id === active ? 0 : -1}
              onClick={() => setActive(space.id)}
            >
              {space.tab}
            </button>
          </li>
        ))}
      </ul>
      {panels.map((space, i) => (
        <div key={space.id}>
          {i === 1 && (
            <p className="iv-entry-only-narrow iv-entry-sec__lead iv-entry-others">
              {tx('ui.entry.others', locale)}
            </p>
          )}
          <div
            className="iv-entry-tabpanel"
            role="tabpanel"
            id={`${id}-panel-${space.id}`}
            aria-labelledby={`${id}-tab-${space.id}`}
            hidden={space.id !== active}
          >
            <ul className="iv-list iv-entry-list">
              <PeopleGroup
                space={space}
                current={current}
                here={space.id === open}
                onPick={onPick}
                locale={locale}
              />
            </ul>
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------- Journeys ----------

/** A step of a journey as its detail lists it. */
export type EntryStep = {
  /** « Conseiller : choisir le client et le fonds »: the part before the colon is the role. */
  text: string
  space: GuideSpace
}

/** One way a journey starts at step 1 (X2, X6: « Point de vue »; J5: « Commencer côté »). */
export type EntryView = {
  /** The entry it starts (`core`'s). */
  id: string
  /** The segment's label (« Client », « Conseiller »). */
  label: string
  /** « Avec Julien Abadie, conseiller · Espace partenaires ». */
  who: string
  steps: readonly EntryStep[]
  /** The journey's purpose when this way says it otherwise (J5 from the adviser). */
  purpose?: string
}

export type EntryJourney = {
  id: string
  kind: JourneyKind
  title: string
  minutes: number
  /** What the journey does, in one sentence. */
  purpose: string
  /** The professions met, in order (« Conseiller, client, middle office, conformité »). */
  roles: string
  /** Its ways to start at step 1, one at least; several make the segmented choice. */
  views: readonly EntryView[]
  /** `view` (« Point de vue », a journey to explore) or `start` (« Commencer côté »). */
  choice?: 'view' | 'start'
  progress: JourneyProgressState
  /** The entry its run in progress started from: the detail opens on that view's steps. */
  entry?: string
  /** DL-16: `off` when its daily test failed; J8 and J9 `busy` or `played`. */
  availability?: 'open' | 'off' | 'busy' | 'played'
  /** The day's ceiling of a function it spends: said before « Commencer ». */
  limit?: ReactNode
  /** D0 v130: the day's files to play used up. */
  full?: JourneysFull
  /** J8 and J9: one run for everyone, joined where it stands; « Recommencer » would join it too. */
  shared?: boolean
}

/** The spaces of a journey's steps, in their order of first appearance. */
const spacesOf = (steps: readonly EntryStep[]) => [...new Set(steps.map((s) => s.space))]

function countSpaces(n: number, locale: WithLocale['locale']) {
  return n === 1 ? tx('ui.entry.spaces.one', locale) : fill(tx('ui.entry.spaces', locale), { n })
}

/** The state a row says on its end: « En cours », « Fait », or why it does not start. */
function rowState(j: EntryJourney, locale: WithLocale['locale']) {
  const availability = j.availability ?? 'open'
  if (j.progress.state === 'doing') return tx('ui.entry.state.doing', locale)
  if (availability === 'off') return tx('ui.guide.state.off', locale)
  if (availability === 'busy') return tx('ui.guide.state.busy', locale)
  if (availability === 'played') return tx('ui.guide.state.played', locale)
  if (j.progress.state === 'done') return tx('ui.entry.state.done', locale)
  if (j.full) return tx(`ui.guide.state.full.${j.full.whose}`, locale)
  return null
}

function minutesRange(journeys: readonly EntryJourney[]) {
  const all = journeys.map((j) => j.minutes)
  return { min: Math.min(...all), max: Math.max(...all) }
}

/**
 * The guided journeys as rows (D0 v138), the journeys to play first (« De bout en bout »), then
 * those to explore (« Un tour d'un espace »). A row opens the journey's detail.
 */
export function JourneyRows({
  journeys,
  onOpen,
  hrefOf,
  locale,
}: {
  journeys: readonly EntryJourney[]
  onOpen: (id: string) => void
  /** Where a row leads without script. */
  hrefOf: (id: string) => string
} & WithLocale) {
  const groups = (['play', 'explore'] as const)
    .map((kind) => ({ kind, journeys: journeys.filter((j) => j.kind === kind) }))
    .filter((g) => g.journeys.length > 0)
  return (
    <ul className="iv-list iv-entry-list">
      {groups.map((group) => {
        const { min, max } = minutesRange(group.journeys)
        const span =
          min === max
            ? fill(tx('ui.entry.minutes', locale), { n: min })
            : fill(tx('ui.entry.range', locale), { min, max })
        return [
          <li key={group.kind} className="iv-entry-list__group">
            <span className="iv-entry-kind">
              <JourneyKindTag kind={group.kind} locale={locale} />
            </span>
            <b>{tx(`ui.entry.group.${group.kind}`, locale)}</b>
            <span className="iv-entry-sub">
              {tx('ui.entry.sep', locale)}
              {fill(tx(`ui.entry.group.${group.kind}.sub`, locale), { span })}
            </span>
          </li>,
          ...group.journeys.map((j) => {
            const views = j.views.length
            const steps = j.views[0]?.steps ?? []
            const meta = [
              j.roles,
              countSpaces(spacesOf(steps).length, locale),
              views > 1
                ? fill(tx(j.choice === 'start' ? 'ui.entry.starts' : 'ui.entry.views', locale), {
                    n: views,
                  })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')
            const state = rowState(j, locale)
            return (
              <li key={j.id}>
                <a
                  className="iv-listitem iv-entry-jrow"
                  href={hrefOf(j.id)}
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    event.preventDefault()
                    onOpen(j.id)
                  }}
                >
                  <span className="iv-listitem__text">
                    <span className="iv-listitem__title">{j.title}</span>
                    <span className="iv-listitem__meta">{meta}</span>
                  </span>
                  <span className="iv-listitem__trail">
                    {state && <span className="iv-entry-state">{state}</span>}
                    <span className="iv-entry-meta">
                      <Icon name="clock" size="sm" />
                      {fill(tx('ui.entry.minutes', locale), { n: j.minutes })}
                    </span>
                    <Icon name="chevron-right" size="sm" />
                  </span>
                </a>
              </li>
            )
          }),
        ]
      })}
    </ul>
  )
}

/** « Conseiller : choisir le client » as « **Conseiller** : choisir le client ». */
function StepText({ text }: { text: string }) {
  const at = text.indexOf(':')
  if (at <= 0) return <>{text}</>
  const role = text.slice(0, at).trimEnd()
  return (
    <>
      <b>{role}</b>
      {text.slice(role.length)}
    </>
  )
}

type Phase = 'idle' | 'preparing' | 'failed'

export type JourneyActions = {
  /** « Commencer », « Recommencer »: whether the file was prepared (the browser then moves on). */
  onStart: (id: string, entry?: string) => Promise<boolean>
  /** « Reprendre à l'étape N ». */
  onResume: (id: string) => void
  /** « Lire le parcours » (DL-16, J8 and J9 once played): false when the reading did not open. */
  onRead?: (id: string) => Promise<boolean>
  /**
   * « Remettre la démo à zéro et rejouer » (D0 v159), on a journey played once between two resets
   * (J7, J8, J9): the portal confirms it, counts ten seconds down, then starts the journey.
   * Absent on the demonstration's home (owner, 15 December 2026).
   */
  onReset?: (id: string, entry?: string) => void
}

/**
 * The detail of a journey and its buttons (D0 v138, JourneyDetail): what it does, its length, its
 * steps (the first says who starts, and where); the choice of « Point de vue » or « Commencer
 * côté » when it starts several ways; the single start: never done « Commencer », started
 * « Reprendre à l'étape N » and « Recommencer depuis le début », done « Recommencer ». The states
 * of DL-16 and D0 v130 (off, busy, played, the day's files used up) say why before the button.
 */
/** The view a journey's detail opens on: its run's own when one is under way, else the first. */
function viewOf(journey: EntryJourney | undefined) {
  const views = journey?.views ?? []
  return (views.find((v) => v.id === journey?.entry) ?? views[0])?.id
}

function useJourneyDetail(
  journey: EntryJourney | undefined,
  actions: JourneyActions,
  locale: WithLocale['locale'],
) {
  const [shownId, setShownId] = useState(journey?.id)
  const [viewId, setViewId] = useState(viewOf(journey))
  const [phase, setPhase] = useState<Phase>('idle')
  const [reading, setReading] = useState(false)
  const id = useId()
  // Another journey shown: its own choice, afresh.
  if (shownId !== journey?.id) {
    setShownId(journey?.id)
    setViewId(viewOf(journey))
    setPhase('idle')
    setReading(false)
  }
  if (!journey) return { body: null, buttons: null }
  const j = journey
  const view = j.views.find((v) => v.id === viewId) ?? j.views[0]
  const steps = view?.steps ?? []
  const availability = j.availability ?? 'open'
  const doing = j.progress.state === 'doing'
  const done = j.progress.state === 'done'
  const full = availability === 'open' && !doing ? j.full : undefined
  const start = async () => {
    setReading(false)
    setPhase('preparing')
    const ok = await actions.onStart(j.id, view?.id).catch(() => false)
    setPhase(ok ? 'idle' : 'failed')
  }
  const read = async () => {
    setReading(true)
    setPhase('preparing')
    const ok = await Promise.resolve(actions.onRead?.(j.id))
      .then((v) => v !== false)
      .catch(() => false)
    setPhase(ok ? 'idle' : 'failed')
  }
  const why = full
    ? tx(`ui.guide.card.full.${full.whose}`, locale)
    : availability === 'off'
      ? tx('ui.guide.card.off', locale)
      : availability === 'busy' && !doing
        ? tx('ui.guide.card.busy', locale)
        : availability === 'played' && phase !== 'failed'
          ? tx('ui.guide.card.played', locale)
          : null
  const arrow = <Icon name="arrow-forward" size="sm" />
  let buttons: ReactNode
  if (phase === 'preparing') {
    buttons = (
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
    buttons = (
      <Button icon="refresh" onClick={() => void (reading ? read() : start())}>
        {tx('ui.guide.card.retry', locale)}
      </Button>
    )
  } else if (doing) {
    buttons = (
      <>
        {!j.shared && !j.full && (
          <Button variant="secondary" onClick={() => void start()}>
            {tx('ui.entry.restart', locale)}
          </Button>
        )}
        <button
          type="button"
          className="iv-button iv-button--primary"
          onClick={() => actions.onResume(j.id)}
        >
          {fill(tx('ui.entry.resume', locale), {
            step: j.progress.state === 'doing' ? j.progress.step : 1,
          })}
          {arrow}
        </button>
      </>
    )
  } else if (availability === 'played') {
    buttons = (
      <>
        <Button variant="secondary" icon="visibility" onClick={() => void read()}>
          {tx('ui.guide.card.read', locale)}
        </Button>
        {actions.onReset && (
          <Button
            variant="tertiary"
            icon="refresh"
            onClick={() => actions.onReset?.(j.id, view?.id)}
          >
            {tx('ui.reset.card', locale)}
          </Button>
        )}
      </>
    )
  } else if (availability === 'busy') {
    buttons = (
      <button type="button" className="iv-button iv-button--primary" onClick={() => void start()}>
        {tx('ui.guide.card.join', locale)}
        {arrow}
      </button>
    )
  } else if (availability === 'off' || full) {
    buttons = (
      <button
        type="button"
        className="iv-button iv-button--secondary"
        aria-disabled="true"
        aria-describedby={`${id}-why`}
      >
        {tx(done ? 'ui.entry.replay' : 'ui.entry.start', locale)}
      </button>
    )
  } else {
    buttons = (
      <button
        type="button"
        className={cx('iv-button', done ? 'iv-button--secondary' : 'iv-button--primary')}
        onClick={() => void start()}
      >
        {tx(done ? 'ui.entry.replay' : 'ui.entry.start', locale)}
        {!done && arrow}
      </button>
    )
  }
  const current = j.progress.state === 'doing' ? j.progress.step : done ? 0 : 1
  const several = spacesOf(steps).length > 1
  const body = (
    <div className="iv-entry-detail">
      <p className="iv-entry-detail__purpose">{view?.purpose ?? j.purpose}</p>
      <div className="iv-entry-detail__meta">
        <span className="iv-entry-kind">
          <JourneyKindTag kind={j.kind} locale={locale} />
        </span>
        <span className="iv-entry-meta">
          <Icon name="clock" size="sm" />
          {[
            fill(tx('ui.entry.minutes', locale), { n: j.minutes }),
            fill(tx('ui.entry.steps', locale), { n: steps.length }),
            countSpaces(spacesOf(steps).length, locale),
          ].join(' · ')}
        </span>
        {j.progress.state === 'doing' && (
          <span className="iv-entry-state">
            {fill(tx('ui.entry.state.at', locale), {
              step: j.progress.step,
              steps: j.progress.steps,
            })}
          </span>
        )}
        {done && <span className="iv-entry-state">{tx('ui.entry.state.done', locale)}</span>}
      </div>
      {j.views.length > 1 && view && (
        <section className="iv-entry-view">
          <h3>{tx(`ui.entry.choice.${j.choice ?? 'view'}`, locale)}</h3>
          <p>{tx(`ui.entry.choice.${j.choice ?? 'view'}.lead`, locale)}</p>
          <SegmentedControl
            label={tx(`ui.entry.choice.${j.choice ?? 'view'}`, locale)}
            options={j.views.map((v) => ({ value: v.id, label: v.label }))}
            value={view.id}
            onChange={setViewId}
            disabled={phase === 'preparing'}
          />
          <p className="iv-entry-view__who">{view.who}</p>
        </section>
      )}
      <section>
        <h3>{tx('ui.entry.what', locale)}</h3>
        <p>{tx('ui.entry.what.lead', locale)}</p>
        <ol className="iv-entry-steps">
          {steps.map((s, i) => {
            const n = i + 1
            const isDone = done || n < current
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: the steps of one journey, in order
              <li key={i} className={cx(isDone && 'is-done', n === current && 'is-current')}>
                <span className="iv-entry-steps__n">
                  {isDone ? (
                    <>
                      <Icon name="check" size="sm" />
                      <span className="iv-sr">{fill(tx('ui.entry.step.done', locale), { n })}</span>
                    </>
                  ) : (
                    n
                  )}
                </span>
                <span className="iv-entry-steps__text">
                  <StepText text={s.text} />
                </span>
                {several && (
                  <span className="iv-entry-steps__app">
                    <Icon name={SPACE_ICON[s.space]} size="sm" />
                    {tx(`ui.entry.space.${s.space}`, locale)}
                  </span>
                )}
              </li>
            )
          })}
        </ol>
      </section>
      {j.progress.state === 'doing' && phase === 'idle' && (
        <p className="iv-entry-runstate">
          {fill(tx(j.kind === 'play' ? 'ui.entry.runstate' : 'ui.entry.runstate.explore', locale), {
            step: j.progress.step,
            steps: j.progress.steps,
          })}
        </p>
      )}
      {why && (
        <p className="iv-entry-runstate" id={`${id}-why`}>
          {why}
        </p>
      )}
      {!why && phase === 'preparing' && (
        <p className="iv-entry-runstate" id={`${id}-why`} role="status">
          {tx('ui.guide.card.preparing.text', locale)}
        </p>
      )}
      {phase === 'failed' && (
        <p className="iv-journeycard__why iv-journeycard__why--error" role="alert">
          <Icon name="error" size="sm" />
          <span>{tx(reading ? 'ui.guide.card.read.failed' : 'ui.guide.card.failed', locale)}</span>
        </p>
      )}
      {availability === 'open' && doing && j.full && (
        <p className="iv-entry-runstate">{tx('ui.guide.card.full.ready', locale)}</p>
      )}
      {availability === 'open' && !j.full && j.limit && (
        <div className="iv-banner iv-demolimit" role="status">
          <Icon name="info" />
          <div className="iv-banner__body">{j.limit}</div>
        </div>
      )}
    </div>
  )
  return { body, buttons }
}

/**
 * The guided journeys in a SidePanel (D0 v138): from the banner's « Choisir un parcours », the
 * list then a journey's detail with « Tous les parcours » to go back (`list`); from a row of the
 * home, the journey's detail alone, titled by it. No footer block: the banner's menu holds the
 * mailbox, the progress and the switch.
 */
export function JourneysPanel({
  open,
  onClose,
  journeys,
  journey,
  onJourney,
  list,
  progress,
  state = 'ready',
  onRetry,
  actions,
  hrefOf,
  locale,
}: {
  open: boolean
  onClose: () => void
  journeys: readonly EntryJourney[]
  /** The journey shown; none: the list. */
  journey?: string
  onJourney: (id: string | undefined) => void
  /** Opened on the list (the banner's panel): its detail has « Tous les parcours ». */
  list?: boolean
  /** The journeys done, over those offered (« 2 sur 13 »), in the list's head. */
  progress?: { done: number; total: number }
  state?: 'loading' | 'ready' | 'failed'
  onRetry?: () => void
  actions: JourneyActions
  hrefOf: (id: string) => string
} & WithLocale) {
  const shown = state === 'ready' ? journeys.find((j) => j.id === journey) : undefined
  const { body, buttons } = useJourneyDetail(shown, actions, locale)
  const back = useRef<HTMLHeadingElement>(null)
  const left = useRef<string | undefined>(undefined)
  // In the list's panel, the detail takes the focus on its title, and « Tous les parcours »
  // gives it back to the journey's row.
  useEffect(() => {
    if (!list) return
    if (shown) {
      left.current = shown.id
      back.current?.focus()
      return
    }
    const row = left.current
    left.current = undefined
    if (row)
      document
        .querySelector<HTMLElement>(`.iv-entry-panel a[href="${CSS.escape(hrefOf(row))}"]`)
        ?.focus()
  }, [list, shown, hrefOf])
  const close = (
    <Button variant="secondary" onClick={onClose}>
      {tx('ui.close', locale)}
    </Button>
  )
  const titled = (
    <>
      {tx('ui.guide.catalogue', locale)} <GuideTag locale={locale} />
    </>
  )
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={shown && !list ? shown.title : titled}
      state={state}
      onRetry={onRetry}
      className="iv-entry-panel"
      scrimClassName="iv-entry-scrim-full"
      buttons={
        shown ? (
          <>
            {shown.progress.state !== 'doing' && close}
            {buttons}
          </>
        ) : (
          close
        )
      }
      locale={locale}
    >
      {shown ? (
        <>
          {list && (
            <>
              <a
                className="iv-entry-back"
                href={hrefOf('')}
                onClick={(event: ReactMouseEvent) => {
                  event.preventDefault()
                  onJourney(undefined)
                }}
              >
                <Icon name="arrow-back" size="sm" />
                {tx('ui.entry.back', locale)}
              </a>
              <h3 className="iv-entry-panel__title" ref={back} tabIndex={-1}>
                {shown.title}
              </h3>
            </>
          )}
          {body}
        </>
      ) : (
        <>
          {progress && progress.total > 0 && (
            <div className="iv-entry-progress">
              <span>{fill(tx('ui.entry.panel.progress', locale), progress)}</span>
              <span className="iv-entry-progress__bar" aria-hidden="true">
                <i style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
              </span>
            </div>
          )}
          <p className="iv-entry-sec__lead iv-entry-panel__lead">
            {tx('ui.entry.panel.lead', locale)}
          </p>
          <JourneyRows journeys={journeys} onOpen={onJourney} hrefOf={hrefOf} locale={locale} />
        </>
      )}
    </SidePanel>
  )
}

// ---------- EntryHome ----------

/**
 * EntryHome (D0 v138): the demonstration's home at 1vest.app. Two ways in at equal weight:
 * « Entrer librement » (the people of the three spaces, each space's head naming its address) and
 * « Suivre un parcours guidé » (every journey, none put forward). Side by side from 1040 px;
 * below, two tiles at the top lead to the two sections, one under the other. A journey's row
 * opens its detail in a SidePanel.
 */
export function EntryHome({
  spaces,
  journeys,
  onPick,
  actions,
  seen,
  signIn,
  progress,
  intro,
  pitch,
  end,
  footer,
  opened,
  locale,
}: {
  spaces: readonly EntrySpace[]
  journeys: readonly EntryJourney[]
  onPick: (person: EntryPerson, space: EntrySpace) => void
  actions: JourneyActions
  /** « Ma progression »'s address. */
  seen: string
  /** « Se connecter », a created account's sign-in. */
  signIn: string
  /** The journeys done and in progress, under the list. */
  progress: { done: number; doing: number }
  /** Under the lead (a free visit's words, if any). */
  intro?: ReactNode
  /** Beside the title (D0 v140): « Présentation du projet », `ProjectPitch`. */
  pitch?: ReactNode
  end?: ReactNode
  footer?: ReactNode
  /** The journey whose detail is open at the first render (`#parcours-J1`, DL-11's link). */
  opened?: string
} & WithLocale) {
  const [journey, setJourney] = useState<string | undefined>(opened)
  // DL-11 « Envoyer ce parcours à un collègue » and the profiles' links: `#parcours-<id>`.
  useEffect(() => {
    const match = /^#parcours-(\w+)$/.exec(window.location.hash)
    if (match?.[1] && journeys.some((j) => j.id === match[1])) setJourney(match[1])
  }, [journeys])
  const people = spaces.reduce((n, s) => n + s.people.length, 0)
  const offered = journeys.length > 0
  const { min, max } = offered ? minutesRange(journeys) : { min: 0, max: 0 }
  const hrefOf = (id: string) => (id ? `#parcours-${id}` : '#parcours')
  const done =
    progress.done === 0
      ? null
      : progress.done === 1
        ? tx('ui.entry.progress.done.one', locale)
        : fill(tx('ui.entry.progress.done', locale), { n: progress.done })
  const doing =
    progress.doing === 0 ? null : fill(tx('ui.entry.progress.doing', locale), { n: progress.doing })
  const said = [done, doing].filter(Boolean).join(', ')
  return (
    <EntryHero
      className="iv-entry iv-demohome iv-demohome--page"
      head={
        <header className="iv-cobrand iv-demohome__head">
          <div className="iv-cobrand__logos">
            <Logo onDark className="iv-cobrand__ez" locale={locale} />
          </div>
          <span className="iv-cobrand__app">{tx('ui.demohome.tag', locale)}</span>
          {end && <div className="iv-cobrand__end">{end}</div>}
        </header>
      }
      hero={
        <div className="iv-entry-wrap">
          <div className="iv-entry-hero">
            <div className="iv-entry-intro">
              <span className="iv-entry-chip">{tx('ui.entry.chip', locale)}</span>
              <h1 className="iv-demohome__title">{tx('ui.entry.title', locale)}</h1>
              <p>{tx(offered ? 'ui.entry.lead' : 'ui.entry.lead.free', locale)}</p>
              {intro}
            </div>
            {pitch}
          </div>
        </div>
      }
      next="entrees"
      footer={footer}
      after={
        offered && (
          <JourneysPanel
            open={Boolean(journey)}
            onClose={() => setJourney(undefined)}
            journeys={journeys}
            journey={journey}
            onJourney={setJourney}
            actions={actions}
            hrefOf={hrefOf}
            locale={locale}
          />
        )
      }
      locale={locale}
    >
      <div className="iv-entry-wrap">
        {offered && (
          <nav
            className="iv-entry-tiles iv-entry-tiles--narrow"
            aria-label={tx('ui.entry.ways', locale)}
          >
            <a className="iv-entry-tile" href="#libre">
              <span className="iv-entry-tile__icon">
                <Icon name="person" />
              </span>
              <span className="iv-entry-tile__title">{tx('ui.entry.free', locale)}</span>
              <span className="iv-entry-tile__text">
                {fill(tx('ui.entry.free.tile', locale), { n: people, spaces: spaces.length })}
              </span>
              <span className="iv-entry-tile__go">
                <Icon name="arrow-downward" size="sm" />
              </span>
            </a>
            <a className="iv-entry-tile iv-entry-tile--guide" href="#parcours">
              <span className="iv-entry-tile__icon">
                <Icon name="flag" />
              </span>
              <span className="iv-entry-tile__title">
                {tx('ui.entry.guide', locale)} <GuideTag locale={locale} />
              </span>
              <span className="iv-entry-tile__text">
                {fill(tx('ui.entry.guide.tile', locale), { n: journeys.length, min, max })}
              </span>
              <span className="iv-entry-tile__go">
                <Icon name="arrow-downward" size="sm" />
              </span>
            </a>
          </nav>
        )}
        <div className="iv-entry-doors">
          <section className="iv-entry-door" id="libre" aria-labelledby="entree-libre">
            <div className="iv-entry-door__head">
              <span className="iv-entry-door__icon">
                <Icon name="person" />
              </span>
              <div>
                <h2 id="entree-libre">{tx('ui.entry.free', locale)}</h2>
                <p>{tx('ui.entry.free.lead', locale)}</p>
              </div>
            </div>
            <PeopleList spaces={spaces} onPick={onPick} locale={locale} />
            <div className="iv-entry-door__foot">
              {tx('ui.entry.account', locale)}{' '}
              <a className="iv-link" href={signIn}>
                {tx('ui.entry.account.link', locale)}
              </a>
            </div>
          </section>
          {offered && (
            <section
              className="iv-entry-door iv-entry-door--guide"
              id="parcours"
              aria-labelledby="entree-guide"
            >
              <div className="iv-entry-door__head">
                <span className="iv-entry-door__icon">
                  <Icon name="flag" />
                </span>
                <div>
                  <h2 id="entree-guide">
                    {tx('ui.entry.guide', locale)} <GuideTag locale={locale} />
                  </h2>
                  <p>{tx('ui.entry.guide.lead', locale)}</p>
                </div>
              </div>
              <JourneyRows
                journeys={journeys}
                onOpen={setJourney}
                hrefOf={hrefOf}
                locale={locale}
              />
              <div className="iv-entry-door__foot">
                {said && <>{fill(tx('ui.entry.progress.said', locale), { said })} </>}
                <a className="iv-link" href={seen}>
                  {tx('ui.guide.menu.progress', locale)}
                </a>
              </div>
            </section>
          )}
        </div>
      </div>
    </EntryHero>
  )
}

/**
 * The sign-in pages' line to the journeys (D0 v138): « Vous préférez être guidé ? Treize parcours
 * d'exemple. » and « Choisir un parcours », which opens the journeys' panel in place.
 */
export function GuideLine({
  count,
  onChoose,
  locale,
}: { count: number; onChoose: () => void } & WithLocale) {
  const words = tx('ui.guide.words', locale).split(',')
  const word = words[count] ?? String(count)
  return (
    <div className="iv-entry-guideline">
      <GuideTag locale={locale} />
      <span>
        {fill(tx('ui.entry.guideline', locale), {
          words: word.charAt(0).toUpperCase() + word.slice(1),
        })}
      </span>
      <button type="button" className="iv-link" onClick={onChoose}>
        {tx('ui.guide.menu.choose', locale)}
        <Icon name="arrow-forward" size="sm" />
      </button>
    </div>
  )
}

/**
 * ProjectPitch (D0 v140): the home's call « Présentation du projet » beside its title, and the
 * large window it opens: the video once its address is set (nothing in its place before; never
 * played before a click), the ecosystem diagram reused from GuideRelay, and the text in three parts, read while
 * the video plays. Its actions close it and lead to the home's two sections.
 */
export function ProjectPitch({
  video,
  offered,
  open: opened,
  onOpenChange,
  onPlay,
  onFree,
  onGuide,
  locale,
}: {
  /** The host player's address (`demo.video.url` in the CMS); none: no video, nor its place. */
  video?: string | null
  /** Journeys are offered: « Suivre un parcours guidé » among the actions. */
  offered: boolean
  /** Opened from outside (the banner's « Revoir la présentation », `#presentation`). */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** The video was asked to play (the visitor has seen the presentation). */
  onPlay?: () => void
  onFree: () => void
  onGuide: () => void
} & WithLocale) {
  const [own, setOwn] = useState(false)
  const open = opened ?? own
  const set = (value: boolean) => {
    setOwn(value)
    onOpenChange?.(value)
  }
  // With a video, the thumbnail plays it at once, large, on a dark ground (the owner, 8 December
  // 2026, option 1); the window of text and diagram stays one link away.
  const [watching, setWatching] = useState(false)
  const watch = () => {
    set(false)
    setWatching(true)
    onPlay?.()
  }
  const leave = (go: () => void) => () => {
    set(false)
    setWatching(false)
    go()
  }
  const played = (() => {
    if (!video) return ''
    try {
      const url = new URL(video)
      url.searchParams.set('autoplay', '1')
      return url.toString()
    } catch {
      return video
    }
  })()
  const entries = (
    <>
      <Button variant="secondary" onClick={leave(onFree)}>
        {tx('ui.entry.free', locale)}
      </Button>
      {offered && <Button onClick={leave(onGuide)}>{tx('ui.entry.guide', locale)}</Button>}
    </>
  )
  return (
    <>
      <button
        type="button"
        className="iv-entry-pitch"
        aria-haspopup="dialog"
        onClick={() => (video ? watch() : set(true))}
      >
        <span className="iv-entry-pitch__art">
          <span className="iv-entry-pitch__diagram" aria-hidden="true">
            <Ecosystem locale={locale} />
          </span>
          <span className="iv-entry-pitch__icon">
            <Icon name={video ? 'play' : 'search'} />
          </span>
        </span>
        <span className="iv-entry-pitch__title">{tx('ui.entry.pitch', locale)}</span>
      </button>
      {video && (
        <Dialog
          open={watching}
          onClose={() => setWatching(false)}
          title={tx('ui.entry.pitch', locale)}
          className="iv-entry-player"
          actions={null}
          locale={locale}
        >
          <span className="iv-entry-player__close">
            <IconButton
              icon="close"
              label={tx('ui.close', locale)}
              onClick={() => setWatching(false)}
            />
          </span>
          <div className="iv-entry-player__screen">
            {watching && (
              <iframe
                src={played}
                title={tx('ui.entry.pitch', locale)}
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
              />
            )}
          </div>
          <div className="iv-entry-player__foot">
            <button
              type="button"
              className="iv-entry-player__read"
              onClick={() => {
                setWatching(false)
                set(true)
              }}
            >
              {tx('ui.entry.pitch.read', locale)}
            </button>
            <span className="iv-entry-player__go">{entries}</span>
          </div>
        </Dialog>
      )}
      <Dialog
        open={open}
        onClose={() => set(false)}
        title={tx('ui.entry.pitch', locale)}
        wide
        className="iv-entry-dialog iv-entry-pitchdialog"
        actions={entries}
        locale={locale}
      >
        <div className="iv-entry-pitchdialog__body">
          <div className="iv-entry-pitchgrid">
            <div className="iv-entry-pitchgrid__media">
              <div className="iv-entry-pitchside">
                <div className="iv-ecosysframe">
                  <Ecosystem more locale={locale} />
                </div>
                <BuilderCreditHere locale={locale} />
              </div>
            </div>
            <div className="iv-entry-pitchgrid__text">
              {video && (
                <p>
                  <Button variant="secondary" icon="play" onClick={watch}>
                    {tx('ui.entry.pitch.play', locale)}
                  </Button>
                </p>
              )}
              <h3>{tx('ui.entry.pitch.h1', locale)}</h3>
              <p>{tx('ui.entry.pitch.p1', locale)}</p>
              <h3>{tx('ui.entry.pitch.h2', locale)}</h3>
              <p>{tx('ui.entry.pitch.p2', locale)}</p>
              <h3>{tx('ui.entry.pitch.h3', locale)}</h3>
              <p>{tx('ui.entry.pitch.p3', locale)}</p>
            </div>
          </div>
        </div>
      </Dialog>
    </>
  )
}
