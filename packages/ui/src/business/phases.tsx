'use client'

import {
  type ElementType,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { Button, ButtonLink } from '../app/actions'
import { Avatar, Badge, type BadgeTone } from '../app/feedback'
import { cx, fill, formatDate, Icon, tx, type WithLocale } from '../core'
import { dialogSheetMedia } from '../helpers'
import type { IconName } from '../icons'
import { useMedia } from '../layer'

// The pieces of an institutional subscription (D0 v36, PRD investor 10.1): the bar of its five
// phases, the line that says who acts, the cards folded on one line, and the card of a
// subscription in progress.

/**
 * Where a subscription stands in a phase. `done` (« Terminée »), `current` (« En cours »), `open`
 * (« Ouverte »: one may go there, nothing is started or not all is finished), `locked` (« Pas
 * encore ouverte ») and `waiting` (« En attente de 1vest »: the review of the file, the
 * acceptance).
 */
export type PhaseState = 'done' | 'current' | 'open' | 'locked' | 'waiting'

/** A phase: a phase not yet open says what will open it (`why`); any other is a link. */
export type Phase =
  | { name: string; state: 'locked'; why: string }
  | {
      name: string
      state: Exclude<PhaseState, 'locked'>
      href: string
      onSelect?: (event: MouseEvent<HTMLElement>) => void
    }

/** The five phases of an institutional subscription, in their order. */
export type Phases = readonly [Phase, Phase, Phase, Phase, Phase]

/** The five 4 px segments (`.iv-phasetrack`), decorative: the phase is written beside it. */
function PhaseTrack({ phases }: { phases: Phases }) {
  return (
    <span className="iv-phasetrack" aria-hidden="true">
      {phases.map((phase) => (
        <span
          key={phase.name}
          className={phase.state === 'open' ? undefined : `is-${phase.state}`}
        />
      ))}
    </span>
  )
}

const dotIcon: Partial<Record<PhaseState, IconName>> = {
  done: 'check',
  locked: 'lock',
  waiting: 'hourglass',
}

/**
 * PhaseBar (D0 v36, INV-60 to INV-68): the five phases of an institutional subscription, above
 * the content of `.iv-journey--phases`, each with its state written under its name. The state
 * says where the subscription stands; the line says where the reader is: the phase on screen
 * (`at`) carries `aria-current="step"`, whatever its state. An open phase is a link, both ways.
 * A phase not yet open is a button that answers: its reason (`why`) describes it, read with the
 * focus, and a click shows it; a click elsewhere or Escape closes it, and Escape gives the focus
 * back. Under 600 px the bar is « Étape 2 sur 5 » and the phase's name: a press opens the list
 * of the five phases over the content. There a closed phase is text (`.iv-phase--text`), not a
 * button: its name, its state and its reason always written, nothing to open (D0 v39). The list
 * closes on a phase chosen, on a press outside the bar (the focus stays where it is), and on
 * Escape, which gives the focus back to the bar's button when the focus was in the bar or on
 * nothing; from a field elsewhere it stays there (#62, D0 on #69). The phone's form follows the window
 * under 600 px, or a bar inside `.iv-compact`. Between 600 and 1023 px the dot sits above the
 * name (the sheet does it).
 */
export function PhaseBar({
  phases,
  at,
  linkAs: As = 'a',
  locale,
}: {
  phases: Phases
  /** The phase on screen, from 0. */
  at: number
  linkAs?: ElementType
} & WithLocale) {
  const id = useId()
  const [list, setList] = useState(false)
  const [why, setWhy] = useState<number | undefined>()
  const nav = useRef<HTMLElement>(null)
  // The phone's form: the window under 600 px, or the bar in a compact column.
  const narrow = useMedia(dialogSheetMedia)
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const read = () => setCompact(Boolean(nav.current?.closest('.iv-compact')))
    read()
    // A column turns compact (or back) while the bar is shown: follow the classes above it.
    const observer =
      typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(read)
    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
      subtree: true,
    })
    return () => observer?.disconnect()
  }, [])
  const phone = narrow || compact
  // A reason outlives nothing: once its phase opens (or goes), or the phone writes every reason,
  // it is closed.
  if (why !== undefined && (phone || phases[why]?.state !== 'locked')) setWhy(undefined)
  const toggle = useRef<HTMLButtonElement>(null)
  const items = useRef<(HTMLLIElement | null)[]>([])
  useEffect(() => {
    if (!list && why === undefined) return
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Used: a panel that hears Escape on the page (FormPanel) leaves it (`freeKey`).
      event.preventDefault()
      // From a field elsewhere, Escape closes what is open and leaves the focus where it is.
      const at = document.activeElement
      if (at && at !== document.body && !nav.current?.contains(at)) {
        setWhy(undefined)
        setList(false)
        return
      }
      if (why !== undefined) {
        setWhy(undefined)
        items.current[why]?.querySelector<HTMLElement>('.iv-phase')?.focus()
      } else {
        setList(false)
        toggle.current?.focus()
      }
    }
    const click = (event: globalThis.MouseEvent) => {
      if (why === undefined) return
      // Its own reason, or another closed phase's button, which answers on its own.
      const target = event.target as Element
      if (items.current[why]?.contains(target)) return
      if (
        nav.current?.contains(target) &&
        target.closest?.('.iv-phases__item.is-locked > .iv-phase')
      )
        return
      setWhy(undefined)
    }
    // The focus landing anywhere else, even when it was never in the bar: a reason closes
    // outside its phase, the list outside the bar, so neither stays drawn over what the focus
    // reaches (WCAG 2.4.11). The focus going to nothing (a click on text) closes nothing.
    const focus = (event: globalThis.FocusEvent) => {
      const target = event.target as Node
      if (why !== undefined && !items.current[why]?.contains(target)) setWhy(undefined)
      if (list && !nav.current?.contains(target)) setList(false)
    }
    // A press outside the open list closes it, as a menu does; the focus does not move.
    const press = (event: PointerEvent) => {
      if (list && !nav.current?.contains(event.target as Node)) setList(false)
    }
    document.addEventListener('keydown', key)
    document.addEventListener('click', click)
    document.addEventListener('focusin', focus)
    document.addEventListener('pointerdown', press)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('click', click)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('pointerdown', press)
    }
  }, [list, why])
  return (
    <nav
      ref={nav}
      className={cx('iv-phases', list && 'is-open')}
      aria-label={tx('ui.phases.label', locale)}
    >
      <button
        ref={toggle}
        type="button"
        className="iv-phases__toggle"
        aria-expanded={list}
        aria-controls={`${id}-l`}
        onClick={() => setList((open) => !open)}
      >
        <span className="iv-phases__count">
          {fill(tx('ui.journey.count', locale), { n: at + 1, total: phases.length })}
        </span>
        <span className="iv-phases__now">{phases[at]?.name}</span>
        <Icon name="chevron-down" />
        <PhaseTrack phases={phases} />
        <span className="iv-sr">{tx('ui.phases.all', locale)}</span>
      </button>
      <ol className="iv-phases__list" id={`${id}-l`}>
        {phases.map((phase, i) => {
          const icon = dotIcon[phase.state]
          const inner = (
            <>
              <span className="iv-phase__dot" aria-hidden="true">
                {icon ? <Icon name={icon} /> : i + 1}
              </span>
              <span className="iv-phase__text">
                <span className="iv-phase__name">{phase.name}</span>
                <span className="iv-phase__state">{tx(`ui.phase.${phase.state}`, locale)}</span>
              </span>
            </>
          )
          const whyId = `${id}-w${i}`
          return (
            <li
              key={phase.name}
              ref={(node) => {
                items.current[i] = node
              }}
              className={cx('iv-phases__item', `is-${phase.state}`)}
            >
              {phase.state === 'locked' && phone ? (
                <>
                  <div
                    className="iv-phase iv-phase--text"
                    aria-current={i === at ? 'step' : undefined}
                  >
                    {inner}
                  </div>
                  <p className="iv-phase__why">{phase.why}</p>
                </>
              ) : phase.state === 'locked' ? (
                <>
                  <button
                    type="button"
                    className="iv-phase"
                    aria-expanded={why === i}
                    aria-current={i === at ? 'step' : undefined}
                    aria-controls={whyId}
                    aria-describedby={whyId}
                    onClick={() => setWhy((open) => (open === i ? undefined : i))}
                  >
                    {inner}
                  </button>
                  <p
                    className={cx('iv-phase__why', why === i && 'is-entering')}
                    id={whyId}
                    hidden={why !== i}
                  >
                    {phase.why}
                  </p>
                </>
              ) : (
                <As
                  className="iv-phase"
                  href={phase.href}
                  aria-current={i === at ? 'step' : undefined}
                  onClick={(event: MouseEvent<HTMLElement>) => {
                    setList(false)
                    setWhy(undefined)
                    phase.onSelect?.(event)
                  }}
                >
                  {inner}
                </As>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/**
 * Who must act: the reader, a colleague (by name, with a photo or initials), or 1vest; or
 * nobody, the sentence saying so (« Personne n'a d'action à faire… », D1 suite v23
 * `SignaturesEntiteRefuse`, kit addition for #1009).
 */
export type Actor = 'me' | 'onevest' | 'none' | { name: string; src?: string }

/**
 * « 24/11/2026 » / "24/11/2026": the day in Paris, in figures, as D1 writes every date (D1 (suite)
 * v11, `SignaturesEntiteEtats`). Nothing for a date that is not one, so a bad value drops the
 * words, not the screen.
 */
function sinceDay(date: Date | string, locale: WithLocale['locale']) {
  const value = typeof date === 'string' ? new Date(date) : date
  if (Number.isNaN(value.getTime())) return undefined
  return formatDate(value, locale)
}

export type WhoActsProps = {
  who: Actor
  /** What is awaited, with its count (« 3 pièces à fournir »); for 1vest, the whole sentence
   * (« En revue par la conformité de 1vest »). */
  children: ReactNode
  /** Since when one waits: « depuis le 24/11/2026 ». */
  since?: Date | string
  /** The first thing awaited, when there is one to reach (« Voir les pièces »). */
  link?: { label: string; href: string; onClick?: (event: MouseEvent<HTMLElement>) => void }
  /** The band under PhaseBar, across the width; without it, the line alone, in a card. */
  band?: boolean
  /** A named person gets the `person` icon in place of the avatar (D1 v270 `AccueilInstitCarteEtats`,
   * v271 `VehiculeLecture`); without it, the avatar of D0. */
  plain?: boolean
  linkAs?: ElementType
} & WithLocale

/**
 * WhoActs (D0 v36): one line that says what is awaited from the reader, with its count; or else
 * who must act, a colleague by name or 1vest, and since when. Under PhaseBar on every screen of
 * the institutional journey (`band`), and in the card of a subscription in progress. A plain
 * paragraph, right after the bar in the reading order: the one who acts is written, the icon is
 * decorative, and the band's colour is never the only sign. One line per screen: when several
 * things wait for the reader, count them by nature and give the first. Never name a person of
 * 1vest: write « 1vest » or « la conformité de 1vest ».
 */
export function WhoActs({
  who,
  children,
  since,
  link,
  band,
  linkAs: As = 'a',
  plain,
  locale,
}: WhoActsProps) {
  const me = who === 'me'
  const named = typeof who === 'object' ? who.name : undefined
  const day = since === undefined ? undefined : sinceDay(since, locale)
  return (
    <p className={cx('iv-whoacts', me && 'iv-whoacts--me', band && 'iv-whoacts--band')}>
      {typeof who === 'object' ? (
        plain ? (
          <Icon name="person" />
        ) : (
          <Avatar name={who.name} src={who.src} size="sm" decorative />
        )
      ) : (
        <Icon name={me || who === 'none' ? 'person' : 'hourglass'} />
      )}
      <span className="iv-whoacts__text">
        {who !== 'onevest' && who !== 'none' && (
          <>
            <b>
              {named === undefined
                ? tx('ui.whoacts.me', locale)
                : fill(tx('ui.whoacts.to', locale), { name: named })}
            </b>{' '}
          </>
        )}
        {children}
        {day && (
          <>
            {' '}
            <span className="iv-whoacts__since">
              {fill(tx('ui.whoacts.since', locale), { date: day })}
            </span>
          </>
        )}
        {link && (
          <>
            {' '}
            <As className="iv-link" href={link.href} onClick={link.onClick}>
              {link.label}
            </As>
          </>
        )}
      </span>
    </p>
  )
}

/** A list of FoldCards, named (« Personnes de l'entité », « Sections du dossier »). */
export function FoldCards({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul className="iv-foldcards" aria-label={label}>
      {children}
    </ul>
  )
}

/**
 * FoldCard (D0 v36, INV-61 and INV-64): a card on one line when it is complete, open when there
 * is something to do; a child of FoldCards. Native `details` and `summary`: the whole line is
 * the button, Enter and Space open it, its state is announced; the name read is the title, the
 * detail, then the state. No button in the line: the actions (« Fournir », « Modifier »,
 * « Ouvrir la section ») go in the content (`foot`). `due`: it waits for a gesture from the
 * reader, so it starts open, and comes first in its list (the consumer's order: what waits for
 * the reader, then what is with someone else, then what is complete); a card that becomes due opens,
 * one that is no longer due folds, and the reader's own gestures stay in between. `flush`: the content runs
 * edge to edge (the RequirementItem rows of a section, then the foot).
 */
export function FoldCard({
  id,
  title,
  meta,
  lead,
  state,
  due,
  flush,
  children,
  foot,
  footNote,
  locale,
}: {
  /** The card's anchor on the page (« Suivant : Bastien Montclar »). */
  id?: string
  /** The person's name, the section's name. */
  title: string
  /** One line of detail: the function and roles; the count of the documents. */
  meta?: ReactNode
  /** An Avatar for a person, or an icon in a disc for a section. */
  lead: { person: string; src?: string } | { icon: IconName }
  /**
   * `done`: a check and « Complète »; `none`: « Rien à fournir », a section that asks nothing
   * (INV-61, D1 (suite) v20 state 5); or a Badge that says what is left (« 1 pièce à fournir »).
   */
  state: 'done' | 'none' | { tone: BadgeTone; label: string }
  due?: boolean
  flush?: boolean
  /** Nothing inside (a section that asks nothing): the line does not unfold. */
  children?: ReactNode
  foot?: ReactNode
  /**
   * A caption under the foot (D1 (suite) v31 point 13 a: « Fiche ajoutée par vous le … », or why a
   * card is not removed here).
   */
  footNote?: ReactNode
} & WithLocale) {
  // `open` follows `due` when it changes (a card that becomes due opens, one done folds); in
  // between, the reader's own opening and folding stay.
  return (
    <li id={id}>
      <details className="iv-foldcard" open={Boolean(due)}>
        <summary>
          {'person' in lead ? (
            <Avatar name={lead.person} src={lead.src} size="sm" decorative />
          ) : (
            <span className="iv-foldcard__lead">
              <Icon name={lead.icon} />
            </span>
          )}
          <span className="iv-foldcard__id">
            <span className="iv-foldcard__title">{title}</span>
            {meta && <span className="iv-foldcard__meta">{meta}</span>}
          </span>
          {state === 'done' || state === 'none' ? (
            <span className="iv-foldcard__state iv-foldcard__state--done">
              {state === 'done' && <Icon name="check-circle" />}
              <span className="iv-foldcard__statetext">
                {tx(state === 'done' ? 'ui.fold.done' : 'ui.fold.none', locale)}
              </span>
            </span>
          ) : (
            <span className="iv-foldcard__state">
              <Badge tone={state.tone}>{state.label}</Badge>
            </span>
          )}
          {children != null && <Icon name="chevron-down" className="iv-foldcard__chev" />}
        </summary>
        {children != null && (
          <div className={cx('iv-foldcard__body', flush && 'iv-foldcard__body--flush')}>
            {children}
            {foot && <div className="iv-foldcard__foot">{foot}</div>}
            {footNote && <p className="iv-t-caption iv-muted">{footNote}</p>}
          </div>
        )}
      </details>
    </li>
  )
}

/** The list « Souscriptions en cours » of SubscriptionCards. */
export function SubscriptionCards({ children, locale }: { children: ReactNode } & WithLocale) {
  return (
    <ul className="iv-subcards" aria-label={tx('ui.subcards.label', locale)}>
      {children}
    </ul>
  )
}

/**
 * SubscriptionCard (D0 v36, INV-10): a subscription in progress, on the institutional home; a
 * child of SubscriptionCards. The fund (its name names the card), the entity that subscribes,
 * « Reprendre », which opens the journey at the phase in progress, the phase (« Étape 2 sur 5 »
 * and its name, the five segments), and who must act. « Reprendre » is the main button when it
 * is the reader's turn, a secondary one otherwise: one may always open the journey, but nothing
 * there waits for the reader. No amount and no performance on this card: it says where the file
 * stands. Show it only to a person whose right covers this subscription.
 *
 * D1 v270 `AccueilInstitCarteEtats` (#723, #721 point 15) adds three states beside it: `group`
 * names the client group before an entity is chosen, with the group's icon; `open` reads
 * « Ouvrir », a secondary button, for a reader who has nothing to do there; without `resume`,
 * no button (the sales contact has not sent the file: nothing to open yet).
 */
export function SubscriptionCard({
  fund,
  entity,
  phases,
  at,
  who,
  resume,
  group = false,
  open = false,
  stopped,
  linkAs,
  locale,
}: {
  fund: string
  entity: string
  phases: Phases
  /** The phase in progress, from 0. */
  at: number
  /** The line « qui doit agir », its locale taken from the card. */
  who: Omit<WhoActsProps, 'band' | 'locale' | 'link' | 'linkAs'>
  /** « Reprendre »: a link to the journey, or an action. Absent: the card has no button. */
  resume?: { href: string; onClick?: never } | { href?: never; onClick: () => void }
  /** The line of the entity names the client group, no entity being chosen yet: the group's icon. */
  group?: boolean
  /** « Ouvrir », a secondary button, in place of « Reprendre »: the reader only reads. */
  open?: boolean
  /**
   * Nobody can act any more (D1 (suite) v19 `SignaturesEntiteRefuse`, « Ailleurs »; #1009): the
   * line « qui doit agir » gives way to an error badge and its reason, in caption.
   */
  stopped?: { label: string; reason: string }
  /** The link of « Reprendre » (Next's `Link`); `<a>` by default. The line has no link: the card's one action is « Reprendre » (D0 v36). */
  linkAs?: ElementType
} & WithLocale) {
  const id = useId()
  const variant = who.who === 'me' && !open ? 'primary' : 'secondary'
  const label = fill(tx(open ? 'ui.subcard.open.name' : 'ui.subcard.resume.name', locale), { fund })
  const text = tx(open ? 'ui.subcard.open' : 'ui.subcard.resume', locale)
  return (
    <li>
      <article className="iv-subcard" aria-labelledby={id}>
        <div className="iv-subcard__id">
          <h3 className="iv-subcard__fund" id={id}>
            {fund}
          </h3>
          <p className="iv-subcard__entity">
            <Icon name={group ? 'graph' : 'entity'} />
            {entity}
          </p>
        </div>
        {!resume ? null : resume.href ? (
          <ButtonLink as={linkAs} variant={variant} href={resume.href} aria-label={label}>
            {text}
          </ButtonLink>
        ) : (
          <Button variant={variant} onClick={resume.onClick} aria-label={label}>
            {text}
          </Button>
        )}
        <div className="iv-subcard__phase">
          <p className="iv-subcard__step">
            <span>{fill(tx('ui.journey.count', locale), { n: at + 1, total: phases.length })}</span>
            <b>{phases[at]?.name}</b>
          </p>
          <PhaseTrack phases={phases} />
        </div>
        {stopped ? (
          <p className="iv-t-caption">
            <Badge tone="error">{stopped.label}</Badge> {stopped.reason}
          </p>
        ) : (
          <WhoActs {...who} locale={locale} />
        )}
      </article>
    </li>
  )
}
