'use client'

import {
  type ChangeEvent,
  Children,
  createContext,
  type DragEvent,
  type ElementType,
  Fragment,
  type InputHTMLAttributes,
  isValidElement,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { Button, TextButton } from '../app/actions'
import { Combobox } from '../app/combobox'
import { Check, Select, type SelectOption } from '../app/inputs'
import type { ComboEntry } from '../combo'
import { cx, fill, Icon, tx, vars, type WithLocale } from '../core'
import { convertHeic, isHeicFile, withHeic } from '../heic'
import { droppedFiles, focusableSelector } from '../helpers'
import type { IconName } from '../icons'
import { ActionCue } from './cue'
import { cueOf, playCue, pointToCue } from './cue-play'

// ---------- ActionBar ----------

/**
 * What an ActionBar counts, in the page's own unit (D0 v35); `points` when the natures mix.
 * `saves`, groups an adviser fills for the client and saves (D2 PAR-33-remplir: « Encore 1
 * groupe à enregistrer », then « Tout est prêt »). `cards`, the people's cards of an entity
 * (D1 v269 `Personnes`: « Encore 1 fiche à compléter »).
 */
export type ActionNature =
  | 'blocks'
  | 'documents'
  | 'fields'
  | 'groups'
  | 'saves'
  | 'points'
  | 'cards'

/**
 * What remains to do on a page (D0 v35), for an ActionBar or a JourneyShell's foot: `left`, the
 * count of points the page waits for, in its unit; `next`, the first of them: its name
 * (« Adresse et résidence fiscale »; among mixed points, its nature too: « Situation financière,
 * à compléter ») and its anchor on the page. `onNext` moves to it; by default the page scrolls to
 * the anchor's element and its first control takes the focus, not only the scroll. `hint`, once
 * all is done, in place of the link: « Vous pouvez envoyer votre mise à jour. ».
 */
export type ActionLeft = {
  left: number
  nature: ActionNature
  /** Required while a point is left: the link and the locked button lead to it. */
  next?: { name: string; href: string }
  onNext?: () => void
  hint?: ReactNode
  /**
   * While locked, this sentence in place of the count and its link, for a step that waits on
   * one thing outside its points (D2 v116, PAR-32 state 5: « Répondez d'abord à la demande de
   * Léonie Barthès »). The locked button still leads to `next.href`.
   */
  say?: ReactNode
  /**
   * With `say`, the « Suivant : … » link to `next` kept after it, for a sentence that is no count
   * but leads somewhere (D1 (suite) v50 `FiscaliteEnvoiEtats` 2: « Le formulaire est à envoyer
   * pour signature », « Suivant : le formulaire à signer »).
   */
  sayNext?: boolean
  /**
   * Once nothing is left, this sentence after the tick in place of the kit's (« Tout est
   * traité »), for a step that names its own done state (D1 v248 `EngagementEtats`,
   * « Engagement complet »).
   */
  doneSay?: ReactNode
  /**
   * `doneSay` alone, without the tick: a status that is no done state (D1 (suite) v61 4 a, « 1
   * changement : IBAN, lu sur le nouveau RIB » beside « Enregistrer »).
   */
  plain?: boolean
}

/**
 * The first point left: scrolled to the top of the view, its first control focused. The anchor
 * names the point or its title (a ConfirmCard's `id` is its title's): then the first control of
 * the section it heads.
 */
function goTo(href: string | undefined): boolean {
  if (!href?.startsWith('#')) return false
  let name = href.slice(1)
  try {
    name = decodeURIComponent(name)
  } catch {
    // A malformed escape is looked up as written.
  }
  const target = document.getElementById(name)
  if (!target) return false
  const scope = target.querySelector(focusableSelector)
    ? target
    : (target.closest<HTMLElement>('section') ?? target)
  const stop = target.matches(focusableSelector)
    ? target
    : scope.querySelector<HTMLElement>(focusableSelector)
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView?.({ block: 'start', behavior: still ? 'auto' : 'smooth' })
  stop?.focus({ preventScroll: true })
  return true
}

/**
 * The status of what remains (`.iv-actionbar__status`) and the lock it puts on the final action,
 * shared by ActionBar and JourneyShell: the count is a `status`, announced once per change, its
 * number redrawn (`.is-changing`) at each change; the final button, while a point is left, is
 * `.is-locked`, `aria-disabled`, described by the count, and a click on it leads to the next
 * point, as the link does; freed, it carries `.is-unlocked` (a halo that fades).
 */
function useLeft(left: ActionLeft | undefined, locale: WithLocale['locale']) {
  const id = useId()
  const count = Math.max(0, left?.left ?? 0)
  const [seen, setSeen] = useState({ count, changes: 0, locked: count > 0 })
  let now = seen
  if (!left) {
    // A step with nothing to count forgets the last one: the next starts afresh.
    if (seen.locked || seen.changes || seen.count) setSeen({ count: 0, changes: 0, locked: false })
    return undefined
  }
  if (seen.count !== count) {
    now = { count, changes: seen.changes + 1, locked: seen.locked || count > 0 }
    setSeen(now)
  }
  const locked = count > 0
  const go = () => (left.onNext ? left.onNext() : goTo(left.next?.href))
  const [before, after] = tx(
    `ui.actionbar.left.${left.nature}.${count === 1 ? 'one' : 'other'}`,
    locale,
  ).split('{{n}}')
  const status = (
    <div className="iv-actionbar__status">
      <p className="iv-actionbar__count" role="status" id={`${id}-c`}>
        {locked && left.say ? (
          left.say
        ) : locked ? (
          <>
            {before}
            <span
              key={now.changes}
              className={cx('iv-actionbar__num', now.changes > 0 && 'is-changing')}
            >
              {count}
            </span>
            {after}
          </>
        ) : (
          <>
            {!(left.plain && left.doneSay) && <Icon name="check-circle" />}
            {left.doneSay ?? tx(`ui.actionbar.done.${left.nature}`, locale)}
          </>
        )}
      </p>
      {locked && (!left.say || left.sayNext) && left.next && (
        <a
          className="iv-link iv-actionbar__next"
          href={left.next.href}
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return
            // A link the page cannot resolve (another page's anchor) is followed as a link.
            if (left.onNext) {
              event.preventDefault()
              left.onNext()
            } else if (goTo(left.next?.href)) event.preventDefault()
          }}
        >
          {tx('ui.actionbar.next', locale)}
          <span className="iv-actionbar__nextname">
            {fill(tx('ui.actionbar.nextname', locale), { name: left.next.name })}
          </span>
          <Icon name="arrow-downward" />
        </a>
      )}
      {!locked && left.hint && <p className="iv-actionbar__hint">{left.hint}</p>}
    </div>
  )
  return {
    status,
    /** The final button's props: its class, its state, its icon, what a click does. */
    button: <T extends { onClick?: () => void; type?: 'button' | 'submit' }>(
      action: T,
      className?: string,
    ) =>
      locked
        ? {
            className: cx(className, 'is-locked'),
            icon: 'lock' as IconName,
            // A locked button submits nothing, by a click or by Enter in a field (the implicit
            // submission clicks it): it leads to the next point. It stays the form's default
            // button, so Enter is caught here rather than submitting a form left without one.
            type: action.type,
            onClick: (event?: { preventDefault(): void }) => {
              event?.preventDefault()
              go()
            },
            'aria-disabled': true as const,
            'aria-describedby': `${id}-c`,
          }
        : {
            className: cx(className, now.locked && 'is-unlocked'),
            icon: undefined,
            type: action.type,
            onClick: action.onClick,
          },
  }
}

/**
 * ActionBar (D0 v35): a thin bar fixed at the bottom of a long page, which says what remains to
 * do and carries the page's final action. A region named « Ce qui reste à faire », after the
 * content in the reading order, and the last child of the container that scrolls (sticky at its
 * bottom): that container takes `scroll-padding-bottom` of the bar's height plus 24 px (88 px on a
 * desk, 128 px on a phone), so that the bar never hides the focus. The line on its top edge fills
 * to the part done (`total` points, `left` of them left); the count goes down with each gesture on
 * the page, and up when a block is opened again. While a point is left the final button is
 * locked: readable, focusable, described by the count, and a click leads to the next point (never
 * `disabled`: a test tool that holds `aria-disabled` for inactive forces its click). When all is
 * done: a tick, « Tout est confirmé », `hint`, and the ordinary primary button. `busy` while
 * sending; a failure is a StatusBanner at the top of the page, the bar back to all done. `width`
 * is the page column's width, which the bar's content follows. Not on a short step, which keeps
 * its « Continuer », nor on a page where nothing is due (ConfirmPage's « Tout est exact »).
 */
export function ActionBar({
  total,
  action,
  later,
  width,
  gutter,
  locale,
  ...left
}: ActionLeft & {
  /** The points the page asked for: the line shows the part done. */
  total: number
  /** The page's final action: « Envoyer la mise à jour », « Valider mon dossier ». */
  action: { label: string; onClick?: () => void; busy?: boolean; type?: 'button' | 'submit' }
  /**
   * The way out at the bar's start, where the screen draws one (D1 (suite) v64 `SocieteDossier`:
   * « Reprendre plus tard », a tertiary button; 5 b « Plus tard », a link).
   */
  later?: { label: string; onClick?: () => void; href?: string }
  /** The page column's width, in px (`--iv-actionbar-width`). */
  width?: number
  /** The side padding of the bar's content, in px, set on the page's own (D0 v36
   * `--iv-actionbar-gutter`, 24 px by default). */
  gutter?: number
} & WithLocale) {
  const state = useLeft(left, locale)
  const done =
    total > 0 ? Math.round((100 * (total - Math.min(total, Math.max(0, left.left)))) / total) : 100
  if (!state) return null
  const button = state.button(action)
  return (
    // A section named is a region, as D0's `role="region"`.
    <section
      className="iv-actionbar"
      aria-label={tx('ui.actionbar.label', locale)}
      style={
        width || gutter !== undefined
          ? vars({
              ...(width ? { '--iv-actionbar-width': `${width}px` } : {}),
              ...(gutter !== undefined ? { '--iv-actionbar-gutter': `${gutter}px` } : {}),
            })
          : undefined
      }
    >
      <span className="iv-actionbar__track" aria-hidden="true">
        <span style={vars({ '--done': `${done}%` })} />
      </span>
      <div className="iv-actionbar__inner">
        {later &&
          (later.href ? (
            <a className="iv-button iv-button--tertiary" href={later.href}>
              {later.label}
            </a>
          ) : (
            <Button variant="tertiary" onClick={later.onClick}>
              {later.label}
            </Button>
          ))}
        {state.status}
        <Button {...button} className={button.className || undefined} busy={action.busy}>
          {action.label}
        </Button>
      </div>
    </section>
  )
}

// ---------- JourneyShell ----------

type Heading = 'h1' | 'h2'

export type JourneyAction = { label: string; onClick?: () => void }

export type JourneyStep = {
  label: string
  state: 'done' | 'current' | 'todo' | 'na'
  /**
   * A done step is a link back to it; a step to do is one too where the journey lets the person
   * move freely (D2 v119, PAR-24's rail).
   */
  href?: string
  /** « Non concerné » for a step that does not apply. */
  meta?: string
}

/** SaveState: the autosave line of a journey (saving, saved at a time, failed with retry). */
export function SaveState({
  state,
  time,
  onRetry,
  locale,
}: {
  state: 'saving' | 'saved' | 'error'
  /** « 10:47 », when saved. */
  time?: string
  onRetry?: () => void
} & WithLocale) {
  return (
    <p
      className={cx(
        'iv-save',
        state === 'saved' && 'iv-save--done',
        state === 'error' && 'iv-save--error',
      )}
      role="status"
    >
      {state === 'saving' && <span className="iv-spinner" aria-hidden="true" />}
      {state === 'saved' && <Icon name="check" />}
      {state === 'error' && <Icon name="error" />}
      {state === 'saving' && tx('ui.save.saving', locale)}
      {state === 'saved' && fill(tx('ui.save.saved', locale), { time: time ?? '' })}
      {state === 'error' && tx('ui.save.error', locale)}
      {state === 'error' && onRetry && (
        <>
          {' '}
          <button type="button" className="iv-save__retry" onClick={onRetry}>
            {tx('ui.retry', locale)}
          </button>
        </>
      )}
    </p>
  )
}

function StepRail({
  steps,
  linkAs: As = 'a',
  locale,
}: {
  steps: JourneyStep[]
  linkAs?: ElementType
} & WithLocale) {
  return (
    <ol className="iv-steps">
      {steps.map((step, i) => {
        const dot = (
          <span className="iv-step__dot">
            {step.state === 'done' ? (
              <Icon name="check" />
            ) : step.state === 'na' ? (
              <Icon name="remove" />
            ) : (
              i + 1
            )}
          </span>
        )
        const label = (
          <span>
            {step.label}
            {step.meta && <span className="iv-step__meta">{step.meta}</span>}
            {step.state === 'done' && (
              <span className="iv-sr">{tx('ui.journey.done', locale)}</span>
            )}
            {step.state === 'todo' && (
              <span className="iv-sr">{tx('ui.journey.todo', locale)}</span>
            )}
          </span>
        )
        const className = cx(
          'iv-step',
          step.state === 'done' && 'iv-step--done',
          step.state === 'na' && 'iv-step--na',
        )
        return (
          <li key={step.label}>
            {(step.state === 'done' || step.state === 'todo') && step.href ? (
              <As className={className} href={step.href}>
                {dot}
                {label}
              </As>
            ) : (
              <span
                className={className}
                aria-current={step.state === 'current' ? 'step' : undefined}
                data-page-title={step.state === 'current' ? step.label : undefined}
              >
                {dot}
                {label}
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * JourneyShell: a long journey in steps (the subscription, the file). At desktop width, the
 * rail of steps on the side; under 600 px, the step bar with its count, and the rail opens
 * below it. The foot holds « Reprendre plus tard », « Continuer sur mobile » and the one main
 * action. `left` (D0 v35), on a step that asks for several gestures (documents to drop, blocks to
 * confirm), puts the ActionBar's status before « Continuer », which stays locked while a point is
 * left (a click leads to it); in a journey the foot carries the line, never a second fixed bar.
 * The foot then stays at the bottom of the screen while the step scrolls (D0 v36, sticky);
 * `fixedFoot` asks for it on another long step. The page sets `scroll-padding-bottom` (88 px on
 * a desk, 160 px on a phone) so that the focus does not pass under the foot.
 *
 * Without rail (D0 v36, `.iv-journey--phases`, the institutional journey INV-60 to INV-68):
 * `phases` takes the place of the rail and the step bar, and opens the main column, before the
 * step's title: a PhaseBar, then a WhoActs band. One column; the free order lives in the
 * entity's file, whose sections are FoldCards in the content, not menu entries.
 */
export function JourneyShell({
  railTitle,
  railLabel,
  steps,
  phases,
  title,
  back,
  save,
  children,
  later,
  mobile,
  also,
  next,
  left,
  fixedFoot,
  linkAs,
  heading: Heading = 'h2',
  stepName,
  fields,
  locale,
}: (
  | {
      /** « Votre dossier ». */
      railTitle: string
      /** « Étapes du dossier », the name of the navigation. */
      railLabel: string
      steps: JourneyStep[]
      phases?: undefined
    }
  | {
      /** The PhaseBar and the WhoActs band, in place of the rail (D0 v36). */
      phases: ReactNode
      railTitle?: undefined
      railLabel?: undefined
      steps?: undefined
    }
) & {
  /** Left out, the step draws its own head in its body (D1 INV-51, an IlluHead). */
  title?: ReactNode
  /**
   * The back link above the title, a `Link back` (D0 v34 `.iv-journey__head > .iv-link--back`; D1
   * v269 `IdentiteEntite`: « Dossier de l'entité », a section's way back to its file).
   */
  back?: ReactNode
  /** A SaveState. */
  save?: ReactNode
  /**
   * A step to fill (D0 v156, RGAA 11.10): its head says which fields are required, under the
   * title. `required`: « Tous les champs sont obligatoires, sauf mention « facultatif » »;
   * `optional`: « Tous les champs sont facultatifs ». Every step with a field has one; none on a
   * step without (a summary, a signature, a sending).
   */
  fields?: 'required' | 'optional'
  children: ReactNode
  /** « Reprendre plus tard ». */
  later?: JourneyAction
  /** « Continuer sur mobile » (hidden under 600 px, where the person already is on a phone). */
  mobile?: JourneyAction
  /** A secondary action before the main one (D2 PAR-23 « Page suivante »). */
  also?: JourneyAction
  /**
   * The main action, « Continuer ». Left out on a step whose gesture is in its body (D1 INV-54,
   * the signature block): the foot keeps « Reprendre plus tard » and « Continuer sur mobile ».
   */
  next?: JourneyAction & {
    type?: 'button' | 'submit'
    busy?: boolean
    disabled?: boolean
    /** An icon before the label (« Envoyer au client », D2 PAR-24 · États, state 2). */
    icon?: IconName
    /** Locked, the id of what it waits for (`aria-describedby`, D1 v177's concentration box). */
    describedBy?: string
    /** « Revenir à l'accueil » on a journey that stops (D1 v209 `TestBloque`): secondary. */
    variant?: 'primary' | 'secondary'
    /**
     * Locked by a gesture elsewhere on the page (D0 v150 ActionCue): the `ActionCue` it points
     * at, by its name, and the reason written beside it.
     */
    cue?: { name: string; reason: string }
  }
  /** What the step still waits for, said before « Continuer ». */
  left?: ActionLeft
  /** The foot stays at the bottom of the screen on a long step (as it does with `left`). */
  fixedFoot?: boolean
  linkAs?: ElementType
  /** The step's title level: `h1` where the journey is the page (D1, no shell title above). */
  heading?: Heading
  /** The phone's bar names this in place of the step's label (D1 v215: « Dossier envoyé »). */
  stepName?: string
} & WithLocale) {
  const [open, setOpen] = useState(false)
  const remains = useLeft(left, locale)
  const nextButton = next && remains?.button(next, 'iv-journey__next')
  // The step the phone's bar names: the current one; with none (the confirmation, every step
  // done; a journey whose last steps are not offered, D1 v215), the last done, never the first.
  const at = (steps ?? []).findIndex((step) => step.state === 'current')
  const current =
    at >= 0 ? at : Math.max(0, (steps ?? []).map((step) => step.state).lastIndexOf('done'))
  const railId = useId()
  return (
    <div className={cx('iv-journey', phases !== undefined && 'iv-journey--phases')}>
      {steps && (
        <nav
          className={cx('iv-journey__rail', open && 'is-open')}
          aria-label={railLabel}
          id={railId}
        >
          <p className="iv-journey__railtitle">{railTitle}</p>
          <StepRail steps={steps} linkAs={linkAs} locale={locale} />
        </nav>
      )}
      <div className="iv-journey__main">
        {phases}
        {steps && (
          <div className="iv-stepbar">
            <div className="iv-stepbar__row">
              <span className="iv-stepbar__count">
                {fill(tx('ui.journey.count', locale), { n: current + 1, total: steps.length })}
              </span>
              {save}
            </div>
            <div className="iv-stepbar__track" aria-hidden="true">
              {steps.map((step) => (
                <span
                  key={step.label}
                  className={cx(
                    step.state === 'done' && 'is-done',
                    step.state === 'current' && 'is-current',
                    step.state === 'na' && 'is-na',
                  )}
                />
              ))}
            </div>
            <div className="iv-stepbar__row">
              <span className="iv-stepbar__name">{stepName ?? steps[current]?.label}</span>
              <button
                type="button"
                className="iv-iconbtn"
                aria-label={tx('ui.journey.all', locale)}
                aria-expanded={open}
                aria-controls={railId}
                onClick={() => setOpen((value) => !value)}
              >
                <Icon name={open ? 'chevron-up' : 'chevron-down'} />
              </button>
            </div>
          </div>
        )}
        {title !== undefined && (
          <div className="iv-journey__head">
            {back}
            <Heading className="iv-journey__title">{title}</Heading>
            {save}
            {fields && (
              <p className="iv-journey__required">
                {tx(fields === 'optional' ? 'ui.fields.optional' : 'ui.fields.required', locale)}
              </p>
            )}
          </div>
        )}
        <div className="iv-journey__body">{children}</div>
        <div className={cx('iv-journey__foot', fixedFoot && 'iv-journey__foot--fixed')}>
          {later && (
            <Button variant="tertiary" onClick={later.onClick}>
              {later.label}
            </Button>
          )}
          {mobile && (
            <Button
              variant="tertiary"
              icon="smartphone"
              className="iv-journey__mobile"
              onClick={mobile.onClick}
            >
              {mobile.label}
            </Button>
          )}
          {remains?.status}
          {also && (
            // Beside the main action, at the end of the foot (D2 v153 `PAR-23` « Page suivante »).
            <Button variant="secondary" className="iv-journey__also" onClick={also.onClick}>
              {also.label}
            </Button>
          )}
          {!next ? null : nextButton ? (
            // Locked, it stays a button that answers: `disabled` would take its click away.
            <Button
              {...nextButton}
              // « Mettre à jour » beside « Dossier validé » (D1 (suite) v61 2): secondary, at the end.
              variant={next.variant}
              icon={nextButton.icon ?? next.icon}
              busy={next.busy}
              disabled={'aria-disabled' in nextButton ? undefined : next.disabled}
              // Freed by the count but held by a box, it names that box, as without a count.
              {...('aria-disabled' in nextButton
                ? {}
                : { 'aria-describedby': next.disabled ? next.describedBy : undefined })}
            >
              {next.label}
            </Button>
          ) : next.cue && next.variant !== 'secondary' ? (
            <CuedNext next={next} cue={next.cue} />
          ) : (
            <Button
              // A secondary way out where the journey stops sits at the start of the foot (D1
              // v209 `TestBloque`); the main action, at its end.
              className={next.variant === 'secondary' ? undefined : 'iv-journey__next'}
              variant={next.variant}
              type={next.type}
              icon={next.icon}
              busy={next.busy}
              disabled={next.disabled}
              aria-describedby={next.disabled ? next.describedBy : undefined}
              onClick={next.onClick}
            >
              {next.label}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * DemoQr: a QR-like pattern, drawn from a seed, named « Code QR de démonstration, non
 * fonctionnel ». The demo never encodes a working link in a picture.
 */
export function DemoQr({
  seed = 'demo',
  large,
  locale,
}: { seed?: string; large?: boolean } & WithLocale) {
  const size = 25
  let state = [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
  const finder = (x: number, y: number) =>
    [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ].some(([fx = 0, fy = 0]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7)
  const finderOn = (x: number, y: number) => {
    const fx = x < 7 ? x : x - (size - 7)
    const fy = y < 7 ? y : y - (size - 7)
    const ring = Math.max(Math.abs(fx - 3), Math.abs(fy - 3))
    return ring !== 2
  }
  let d = ''
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const on = finder(x, y) ? finderOn(x, y) : rand() < 0.48
      if (on) d += `M${x} ${y}h1v1h-1z`
    }
  }
  return (
    <span
      className={cx('iv-qr', large && 'iv-qr--lg')}
      role="img"
      aria-label={tx('ui.qr.demo', locale)}
    >
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <path d={d} />
      </svg>
    </span>
  )
}

/** Handover: the code to continue on the phone, with a waiting or connected state. */
export function Handover({
  title,
  children,
  state,
  qr,
}: {
  title: ReactNode
  children: ReactNode
  /** « En attente de votre téléphone… », or connected. */
  state?: { kind: 'waiting' | 'connected'; text: ReactNode }
  /** A DemoQr. */
  qr: ReactNode
}) {
  return (
    <div className="iv-handover">
      {qr}
      <div className="iv-handover__text">
        <p className="iv-handover__title">{title}</p>
        <p>{children}</p>
        {state && (
          <p className="iv-handover__state" role="status">
            {state.kind === 'waiting' ? (
              <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
            ) : (
              <Icon name="check-circle" />
            )}
            {state.text}
          </p>
        )}
      </div>
    </div>
  )
}

// ---------- ConfirmCard ----------

export type Provenance = {
  icon: IconName
  text: ReactNode
  /** In the error's colour: a piece refused (D1 suite v11 `DossierDemande`, « Refusée le … »). */
  tone?: 'error'
}

/** The origin of a value: « Saisi par vous », « Lu sur un document », « Saisi par votre conseiller ». */
export function Mark({ icon, text, tone }: Provenance) {
  return (
    <span
      className="iv-mark"
      style={tone === 'error' ? { color: 'var(--status-error)' } : undefined}
    >
      <Icon name={icon} />
      {text}
    </span>
  )
}

/** Note: a short muted aside with its icon (« Ce document sert uniquement à préremplir… »). */
export function Note({
  icon = 'info',
  id,
  children,
}: {
  icon?: IconName
  /** For a field that `aria-describedby` the note (D1 suite v63 `MontantFiscaliteDiscuter`). */
  id?: string
  children: ReactNode
}) {
  return (
    <p className="iv-note" id={id}>
      <Icon name={icon} />
      <span>{children}</span>
    </p>
  )
}

/** Set by ConfirmPage: its cards carry their own small « Confirmer » (D0 v34). */
const InConfirmPage = createContext(false)

/**
 * ConfirmCard: a block of known information to confirm or correct. `status` is the badge;
 * `by` says who entered it for the client. `onConfirm` draws « Tout est exact » on a card alone
 * in its screen. In a ConfirmPage (D0 v34, PRD 1.2) a card « À confirmer » carries « Confirmer »
 * (secondary, small, a check) then « Modifier » (tertiary): the state calls for a gesture, and the
 * gesture is on the card; « Compléter » for a block « À compléter » (the `info` tone); the page
 * holds the one main action. Confirmed, the card says « À jour » (its `status`) and who confirmed
 * and when: `confirmedOn`, or `confirmedNow` (« Confirmé par vous à l'instant », `role="status"`), and
 * keeps « Modifier » as a discreet button. Its pairs stack by the card's own width, alone or in a page, and the
 * sheet does it (D0 v28: the card in reading is a container, `@container iv-confirm`): under
 * 520 px, labels above values; from 520 px, two columns. Nothing is measured here, and no
 * `iv-kv--stacked` is set. A card in a parent that sizes to its content needs a width.
 */
export function ConfirmCard({
  id,
  title,
  status,
  by,
  byIcon = 'person',
  lead,
  items,
  keepFrom = false,
  confirmedOn,
  confirmedNow,
  onConfirm,
  confirmable,
  wide,
  body,
  onEdit,
  editLabel,
  editVariant,
  editBusy,
  editing,
  form,
  editBody,
  editActions,
  doneText,
  doneIcon = 'check-circle',
  footAction,
  aboveFoot,
  onSave,
  onCancel,
  level = 3,
  locale,
}: {
  id: string
  title: ReactNode
  /** The title's level: 2 where the card is a section of the page itself (RGAA 9.1). */
  level?: 2 | 3
  status: { tone: 'success' | 'warning' | 'info' | 'error'; label: string }
  by?: ReactNode
  /** The by-line's icon: a person by default, the pencil where the design draws « Saisi par vous » (D2 PAR-33, state 9). */
  byIcon?: IconName
  /**
   * What the card says above its values (D1 (suite) v64 2 d, 5 b: « Avant » and « après », the
   * kit's Compare, over the block's other values).
   */
  lead?: ReactNode
  items: { label: ReactNode; value: ReactNode; from?: Provenance }[]
  /**
   * Each value keeps its origin once confirmed, where the screen draws it (D1 v208
   * `RecapDossierSaisi`: « Saisi par vous » under a card « À jour »); left out, it goes.
   */
  keepFrom?: boolean
  /** « 25/11/2026 », once confirmed. */
  confirmedOn?: string
  /** Just confirmed on this screen: « Confirmé par vous à l'instant », with `role="status"` as D0
   * draws it (whether every screen reader reads a status mounted with its text is not shown). */
  confirmedNow?: boolean
  onConfirm?: () => void
  /**
   * « Confirmer » kept on an info-toned card in a page (D1 (suite) v64 2 d: « Corrigé, à
   * confirmer »), where the tone would otherwise mean « À compléter ».
   */
  confirmable?: boolean
  /** Across both columns of a page in pairs (D1 (suite) v64 `SocieteDossier`: Détention). */
  wide?: boolean
  /**
   * The values laid out the card's own way, in place of `items`' list (D1 (suite) v64
   * `SocieteDossier`: the ownership graph beside its rows and the register's note).
   */
  body?: ReactNode
  onEdit?: () => void
  /** The edit button's words where a screen names it (D1 `InfosAJour`: « Modifier une information »). */
  editLabel?: string
  /**
   * The edit button's weight where the screen sets it apart (D1 v219 `Dossier`: « Remplacer la
   * pièce » secondary on an identity card whose piece expires, the other cards' « Modifier »
   * tertiary); left out, the card chooses as below.
   */
  editVariant?: 'primary' | 'secondary' | 'tertiary'
  /** « Modifier » in progress (the kit's busy button): its click waits on a call. */
  editBusy?: boolean
  editing?: boolean
  /** The fields while editing (`iv-confirm__form`; a field with `iv-confirm__wide` spans both columns). */
  form?: ReactNode
  /**
   * The open card's whole body where it is more than fields (D1 `DossierCompte`: a warning above
   * the fields, a note under them; `DossierCompteCode`: the values and a code): it replaces
   * `form` and its wrapper.
   */
  editBody?: ReactNode
  /** The open card's own actions (« Recevoir le code par e-mail », « Annuler »): they replace
   * « Enregistrer » and « Annuler ». */
  editActions?: ReactNode
  /**
   * The sentence of a confirmed card where it is not « Confirmé par vous le … » (D1 `Dossier`:
   * « Auto-certification signée par vous le 12/03/2026 », « Attestée le 24/11/2026 »).
   */
  doneText?: ReactNode
  /**
   * The done sentence's icon where it is no confirmation (D1 suite v12: an hourglass, « en revue »;
   * v11 `DossierDemande`: « mail » for an item asked on the block, « info » for a piece to replace).
   */
  doneIcon?: IconName
  /**
   * The one link of a done card that offers no « Modifier » (D1 suite v12 `DossierRevueAppels`:
   * « Écrire à 1vest » beside « en revue »).
   */
  footAction?: ReactNode
  /**
   * What the card says above its foot (D1 v233 `InfosAJourCompteSaisi`: the banner of an account
   * that awaits its own code, apart from « Tout est exact »).
   */
  aboveFoot?: ReactNode
  onSave?: () => void
  onCancel?: () => void
} & WithLocale) {
  const inPage = useContext(InConfirmPage)
  const Title = level === 2 ? 'h2' : 'h3'
  const done = confirmedNow || Boolean(confirmedOn)
  const toComplete = status.tone === 'info' && !confirmable
  // After « Confirmer », the focus stays in the card, on « Modifier » (D0 v35): it does not jump
  // to the next block on its own.
  const foot = useRef<HTMLDivElement>(null)
  const confirming = useRef(false)
  useEffect(() => {
    if (!done || !confirming.current) return
    confirming.current = false
    const active = document.activeElement
    if (active && active !== document.body && active.isConnected) return
    foot.current?.querySelector<HTMLElement>('button')?.focus()
  }, [done])
  return (
    <section
      className={cx('iv-box', 'iv-confirm', editing && 'iv-confirm--open')}
      aria-labelledby={id}
      style={wide ? { gridColumn: '1 / -1' } : undefined}
    >
      <div className="iv-box__head">
        <Title className="iv-box__title" id={id}>
          {title}
        </Title>
        {/* No label, no badge (D1 suite v11 `DossierEnRevue`: a file not approved). */}
        {!editing && status.label && (
          <span className={`iv-badge iv-badge--${status.tone}`}>{status.label}</span>
        )}
      </div>
      {editing ? (
        <>
          {editBody ?? <div className="iv-confirm__form">{form}</div>}
          <div className="iv-box__foot">
            {editActions ?? (
              <>
                <Button onClick={onSave}>{tx('ui.save', locale)}</Button>
                <Button variant="secondary" onClick={onCancel}>
                  {tx('ui.cancel', locale)}
                </Button>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          {by && (
            <p className="iv-confirm__by">
              <Icon name={byIcon} />
              <span>{by}</span>
            </p>
          )}
          {lead}
          {body ?? (
            <dl className="iv-kv">
              {items.map((item, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: label nodes carry no key
                <Fragment key={i}>
                  <dt>{item.label}</dt>
                  <dd>
                    {item.value}
                    {(!done || keepFrom) && item.from && <Mark {...item.from} />}
                  </dd>
                </Fragment>
              ))}
            </dl>
          )}
          {aboveFoot}
          {(onConfirm || onEdit || done || footAction) && (
            <div className="iv-box__foot" ref={foot}>
              {done ? (
                <p
                  className="iv-confirm__done"
                  role={confirmedNow ? 'status' : undefined}
                  style={onEdit || footAction ? { flex: 1 } : undefined}
                >
                  <Icon name={doneIcon} />
                  {doneText ??
                    (confirmedNow
                      ? tx('ui.confirm.now', locale)
                      : fill(tx('ui.confirm.done', locale), { date: confirmedOn ?? '' }))}
                </p>
              ) : (
                onConfirm &&
                !(inPage && toComplete) && (
                  <Button
                    icon="check"
                    variant={inPage ? 'secondary' : 'primary'}
                    size={inPage ? 'sm' : undefined}
                    onClick={() => {
                      confirming.current = true
                      onConfirm()
                    }}
                  >
                    {tx(inPage ? 'ui.confirm.confirm' : 'ui.confirm.exact', locale)}
                  </Button>
                )
              )}
              {onEdit && (
                <Button
                  // In a page, « Modifier » is tertiary beside « Confirmer », and « Compléter »
                  // the card's only gesture (D0 v34); alone, it stays beside « Tout est exact ».
                  variant={
                    editVariant ??
                    (inPage
                      ? toComplete && !done
                        ? 'secondary'
                        : 'tertiary'
                      : done
                        ? 'tertiary'
                        : 'secondary')
                  }
                  // Small in a page, and on a card without « Tout est exact » of its own (D0 v23).
                  size={inPage || (!onConfirm && !done) ? 'sm' : undefined}
                  busy={editBusy}
                  onClick={onEdit}
                >
                  {toComplete && !done
                    ? tx('ui.confirm.complete', locale)
                    : (editLabel ?? tx('ui.edit', locale))}
                </Button>
              )}
              {footAction}
            </div>
          )}
        </>
      )}
    </section>
  )
}

/**
 * ConfirmPage (D0 v23: INV-48, INV-50, INV-101, INV-106): several ConfirmCards, each with its
 * « Confirmer » (D0 v34). When nothing is due, one bar at the end of the list: a sentence that
 * says it (« Rien n'a changé ? ») and « Tout est exact », which confirms every card at today's date
 * in one gesture. `pairs` (D0 v25) sets the cards on two columns while each keeps 320 px, the same
 * height, their action at the bottom; a card's width still decides whether its pairs stack (D0
 * v28). `banner` opens the page across its width. One main action per page: when the banner
 * already carries it (a document that expires, to replace), set `bannerAction` and « Tout est
 * exact » becomes a secondary button, whether that banner is the page's own or one above it (D1
 * `Dossier`: the banner of the identity card sits over the section, the page's own banner is
 * another, « Votre nouveau compte est en cours de contrôle »).
 *
 * When something is due (D0 v35, `due`): no bar at the end of the list. The page carries an
 * ActionBar, the last child of its scrolling container, which counts the cards « À confirmer »
 * and « À compléter », leads to the next one and holds the page's final action: one confirms card
 * by card, and that is what brings the count down. This departs from PRD investor 1.2 as written
 * (« Tout est exact », decided): D0 draws it as a trial, and the owner decides (issue #61).
 */
export function ConfirmPage({
  children,
  pairs,
  banner,
  locale,
  ...end
}: {
  children: ReactNode
  pairs?: boolean
  /** A StatusBanner above the cards. */
  banner?: ReactNode
} & (
  | {
      /** Nothing is due: « Rien n'a changé ? » and what the button does. */
      summary: { title: ReactNode; text: ReactNode }
      onConfirm: () => void
      /** A banner, this page's or one above it, holds the screen's main action. */
      bannerAction?: boolean
      /** « Tout est exact » is on its way: the button says so and takes no second click. */
      busy?: boolean
      /** Just confirmed: the button stays, held, so that the same statement is not made twice. */
      done?: boolean
      due?: false
    }
  | {
      /** Something is due: the page's ActionBar replaces the bar at the end of the list. */
      due: true
    }
) &
  WithLocale) {
  return (
    <div className={cx('iv-confirmpage', pairs && 'iv-confirmpage--pairs')}>
      {banner}
      <InConfirmPage value={true}>{children}</InConfirmPage>
      {!end.due && (
        <div className="iv-confirmbar">
          <p>
            <b>{end.summary.title}</b>
            {end.summary.text}
          </p>
          <Button
            icon="check"
            variant={end.bannerAction ? 'secondary' : 'primary'}
            busy={end.busy}
            disabled={end.done}
            onClick={end.onConfirm}
          >
            {tx('ui.confirm.exact', locale)}
          </Button>
        </div>
      )}
    </div>
  )
}

// ---------- Questionnaire ----------

/** What a Questionnaire tells its questions: grouped, and whether one has replaced another. */
const Quiz = createContext<{
  grouped: boolean
  entering: boolean
  n: number
  count: string
  multiple: boolean
  last: boolean
  /** Goes to the next question after the chosen card was seen; absent where nothing advances. */
  advance?: () => void
}>({ grouped: false, entering: false, n: 0, count: '', multiple: false, last: false })

/** How long the chosen card stays before the next question enters (`duration-300`, D0 v30). */
export const QUIZ_ADVANCE_MS = 300

/**
 * Questionnaire (D0 v23, INV-46): closed questions asked one by one, with the progress. The head
 * holds the ring (decorative), the part, « Question 2 sur 12 » and the SaveState line; the content
 * is QuizQuestion (keyed by question, so that each new one slides in), with QuizRecall before it
 * when a part recalls a declared figure; the foot has « Précédent » (left out on the first
 * question) and « Suivant », « Voir le résultat » on the last, « Continuer » for a group. When the
 * question changes, the focus goes to its legend. `fill` (D0 v25) takes the width of a journey's
 * step; `grouped` (desk only) sets a part's questions together, `position.to` giving the range.
 * No answer is marked right or wrong, none is ticked before the holder, no score is shown.
 *
 * One question per screen at every width (D0 v30). On a single-answer question that is not the
 * last, choosing advances: a pointer, Space on an answer or Enter; never an arrow key, which only
 * moves through the answers (and fires a `click` of its own, so the code never advances on
 * `change` nor on that click). The chosen card stays `QUIZ_ADVANCE_MS`, the foot taking no action
 * meanwhile, then `onNext` runs. « Suivant » stays in the foot as a secondary button; it is the
 * primary one on a multi-answer question, and « Voir le résultat » is never automatic.
 */
export function Questionnaire({
  label,
  part,
  position,
  save,
  fill: wide,
  grouped,
  multiple = false,
  children,
  onPrevious,
  onNext,
  next = 'next',
  locale,
}: {
  /** The section's name: « Test du caractère approprié ». */
  label: string
  part: ReactNode
  /**
   * The question shown, of how many; `to` ends the range of a group; `continued`, its second
   * screen (« Question 13 sur 13, suite », D1 (suite) v35).
   */
  position: { n: number; total: number; to?: number; continued?: boolean }
  save?: ReactNode
  fill?: boolean
  grouped?: boolean
  /** The question shown takes several answers: no automatic step, « Suivant » is primary. A
   * `QuizQuestion multiple` among the children says the same. */
  multiple?: boolean
  children: ReactNode
  onPrevious?: () => void
  onNext: () => void
  next?: 'next' | 'result' | 'continue'
} & WithLocale) {
  const { n, total, to, continued } = position
  const ref = useRef<HTMLElement>(null)
  const shown = useRef(n)
  const [entering, setEntering] = useState(false)
  const [moving, setMoving] = useState(false)
  // The latest `onNext`, so that the step after the pause reads the answer just chosen.
  const latest = useRef(onNext)
  latest.current = onNext
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  // One answer or several, from the Questionnaire or from its question (`QuizQuestion multiple`):
  // the foot, the hint and the step all read the same.
  const many =
    multiple ||
    Children.toArray(children).some(
      (child) =>
        isValidElement<{ multiple?: boolean }>(child) &&
        child.type === QuizQuestion &&
        Boolean(child.props.multiple),
    )
  const auto = !grouped && !many && next === 'next'
  const advance = auto
    ? () => {
        if (timer.current !== undefined) return
        setMoving(true)
        timer.current = setTimeout(() => {
          timer.current = undefined
          setMoving(false)
          latest.current()
        }, QUIZ_ADVANCE_MS)
      }
    : undefined
  const count =
    to === undefined
      ? fill(tx(continued ? 'ui.quiz.count.continued' : 'ui.quiz.count', locale), { n, total })
      : fill(tx('ui.quiz.range', locale), { from: n, to, total })
  // A question's second screen (`continued`) is a new question too: its legend takes the focus.
  const at = continued ? n + 0.5 : n
  useEffect(() => {
    if (shown.current === at) return
    shown.current = at
    setEntering(true)
    ref.current?.querySelector<HTMLElement>('.iv-quiz__q > legend')?.focus()
  }, [at])
  return (
    <section
      className={cx('iv-quiz', wide && 'iv-quiz--fill', grouped && 'iv-quiz--grouped')}
      aria-label={label}
      ref={ref}
    >
      <div className="iv-quiz__head">
        <span
          className="iv-ring"
          style={vars({ '--p': ((n / total) * 100).toFixed(1) })}
          aria-hidden="true"
        >
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <circle className="iv-ring__track" cx="24" cy="24" r="21" pathLength={100} />
            <circle className="iv-ring__value" cx="24" cy="24" r="21" pathLength={100} />
          </svg>
          <span className="iv-ring__n">{`${n}/${total}`}</span>
        </span>
        <div className="iv-quiz__where">
          <span className="iv-quiz__part">{part}</span>
          <span className="iv-quiz__count">{count}</span>
        </div>
        {save}
      </div>
      <Quiz.Provider
        value={{
          grouped: Boolean(grouped),
          entering,
          n,
          count,
          multiple: many,
          last: next === 'result',
          advance,
        }}
      >
        {children}
      </Quiz.Provider>
      {/* While the question changes, the foot takes no action: a second click skips nothing. */}
      <div className="iv-quiz__foot" inert={moving || undefined}>
        {onPrevious && (
          <Button variant="tertiary" icon="arrow-back" onClick={onPrevious}>
            {tx('ui.quiz.previous', locale)}
          </Button>
        )}
        <Button variant={auto ? 'secondary' : 'primary'} onClick={onNext}>
          {tx(`ui.quiz.${next}`, locale)}
        </Button>
      </div>
    </section>
  )
}

/**
 * QuizQuestion: one question, a fieldset whose legend is the question. Its answers are RadioCards
 * (`multiple`: their checkbox), « Je ne sais pas » last; in a grouped Questionnaire, plain Check
 * radios and the question's `number`. `unanswered` says, under the group, to choose an answer:
 * « Suivant » stays active and the question says why it does not go on.
 */
export function QuizQuestion({
  legend,
  help,
  number,
  multiple,
  unanswered,
  children,
  locale,
}: {
  legend: ReactNode
  /** A question's own help under its legend (D1 v209 `TestReponsesSuite`), in place of the hint. */
  help?: string
  number?: number
  multiple?: boolean
  unanswered?: boolean
  children: ReactNode
} & WithLocale) {
  const quiz = useContext(Quiz)
  const { grouped, entering, n, count, advance } = quiz
  const many = multiple ?? quiz.multiple
  const id = useId()
  // The answer a pointer went down on, just before its click: a click without one comes from the
  // keyboard (an arrow key, which also clicks the answer it reaches), and never advances.
  const pointed = useRef<{ at: number; answer: Element | null }>({ at: 0, answer: null })
  const answerOf = (target: EventTarget) =>
    target instanceof Element ? target.closest('label') : null
  const onAnswer = (target: EventTarget) =>
    target instanceof HTMLInputElement && target.type === 'radio' && !target.disabled
  const steps = advance && !many
  // The legend that takes the focus is read with the position (D0 v25): the question's own, or,
  // grouped, the first of the group's.
  const placed = count !== '' && (!grouped || number === n)
  return (
    <fieldset
      className={cx('iv-quiz__q', entering && 'is-entering')}
      aria-describedby={unanswered ? `${id}-e` : undefined}
      onPointerDown={
        steps
          ? (event) => {
              pointed.current = { at: Date.now(), answer: answerOf(event.target) }
            }
          : undefined
      }
      onClick={
        steps
          ? (event) => {
              const { at, answer } = pointed.current
              if (!onAnswer(event.target) || Date.now() - at >= 1000) return
              if (answer && answer === answerOf(event.target)) advance()
            }
          : undefined
      }
      onKeyUp={
        steps
          ? (event) => {
              if (event.key === ' ' && onAnswer(event.target)) advance()
            }
          : undefined
      }
      onKeyDown={
        steps
          ? (event) => {
              if (event.key !== 'Enter' || !onAnswer(event.target)) return
              event.preventDefault()
              advance()
            }
          : undefined
      }
    >
      <legend tabIndex={-1}>
        {placed && <span className="iv-sr">{`${count}. `}</span>}
        {number !== undefined && <span className="iv-quiz__n">{`${number}.`}</span>}
        {legend}
      </legend>
      {help ? (
        <p className="iv-field__help">{help}</p>
      ) : (
        !grouped && (
          <p className="iv-quiz__hint">
            {tx(
              many ? 'ui.quiz.many' : quiz.last || !advance ? 'ui.quiz.one' : 'ui.quiz.auto',
              locale,
            )}
          </p>
        )
      )}
      {grouped ? <div>{children}</div> : children}
      {unanswered && (
        <p className="iv-field__error" id={`${id}-e`}>
          {tx('ui.quiz.choose', locale)}
        </p>
      )}
    </fieldset>
  )
}

/** QuizRecall: a figure already declared, recalled before a question, with « Modifier ». */
export function QuizRecall({
  title,
  children,
  onEdit,
  locale,
}: {
  title: ReactNode
  children: ReactNode
  onEdit?: () => void
} & WithLocale) {
  return (
    <div className="iv-quiz__recall">
      <span>
        <b>{title}</b>
        {children}
      </span>
      {onEdit && (
        <Button variant="tertiary" size="sm" onClick={onEdit}>
          {tx('ui.edit', locale)}
        </Button>
      )}
    </div>
  )
}

/** QuizIntro: the screen before the questions: why, what it is not, how long, « Commencer ». */
export function QuizIntro({
  title,
  points,
  note,
  onStart,
  locale,
}: {
  title: ReactNode
  points: ReactNode[]
  /** « Douze questions, environ cinq minutes. » */
  note?: ReactNode
  onStart: () => void
} & WithLocale) {
  const id = useId()
  return (
    <section className="iv-quiz" aria-labelledby={id}>
      <h3 className="iv-quiz__title" id={id}>
        {title}
      </h3>
      <ul className="iv-quiz__points">
        {points.map((point, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the points are fixed texts in their order
          <li key={i}>{point}</li>
        ))}
      </ul>
      {note && <Note icon="clock">{note}</Note>}
      <div className="iv-quiz__foot">
        <Button onClick={onStart}>{tx('ui.quiz.start', locale)}</Button>
      </div>
    </section>
  )
}

/**
 * QuizReview: the points to review after a first attempt that falls short: the question, the
 * answer given, the explanation. Never « the right answer was B ».
 */
export function QuizReview({
  title,
  items,
  note,
  onLater,
  onRetry,
  locale,
}: {
  title: ReactNode
  items: { question: ReactNode; answer: string; explanation: ReactNode }[]
  /** « Il vous reste un essai. » */
  note?: ReactNode
  onLater?: () => void
  onRetry?: () => void
} & WithLocale) {
  const id = useId()
  return (
    <section className="iv-quiz" aria-labelledby={id}>
      <h3 className="iv-quiz__title" id={id}>
        {title}
      </h3>
      <ul className="iv-quiz__review">
        {items.map((item, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the items are the questions in their order
          <li key={i}>
            <b>{item.question}</b>
            <span>{fill(tx('ui.quiz.answer', locale), { answer: item.answer })}</span>
            <p>{item.explanation}</p>
          </li>
        ))}
      </ul>
      {note && <Note icon="info">{note}</Note>}
      {(onLater || onRetry) && (
        <div className="iv-quiz__foot">
          {onLater && (
            <Button variant="tertiary" onClick={onLater}>
              {tx('ui.quiz.later', locale)}
            </Button>
          )}
          {onRetry && <Button onClick={onRetry}>{tx('ui.quiz.retry', locale)}</Button>}
        </div>
      )}
    </section>
  )
}

// ---------- CheckPoints ----------

/** A comparison of two sources, the differing words marked (`<mark>`). */
export function Compare({
  sides,
}: {
  sides: { icon: IconName; source: ReactNode; value: ReactNode }[]
}) {
  return (
    <div className="iv-compare">
      {sides.map((side, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two fixed sides
        <div key={i}>
          <span className="iv-compare__src">
            <Icon name={side.icon} />
            {side.source}
          </span>
          <span className="iv-compare__val">{side.value}</span>
        </div>
      ))}
    </div>
  )
}

export type CheckPoint = {
  id: string
  title: ReactNode
  /** Open: the comparison, an answer, the actions. */
  compare?: ReactNode
  answer?: { title: ReactNode; text: ReactNode; by: ReactNode }
  actions?: ReactNode
  /** Resolved: one line and an undo. */
  resolved?: { text: ReactNode; onUndo?: () => void }
}

/**
 * CheckPoints: the points to check between a declaration and a document. The investor sees
 * their actions; the control view shows the client's answer and closes the point.
 */
export function CheckPoints({
  title,
  summary,
  points,
  level = 3,
  locale,
}: {
  title: ReactNode
  /** The title's level, the points' one under it: 2 where the list is the page's own section (RGAA 9.1). */
  level?: 2 | 3
  /** « 1 point sur 2 reste à traiter »; with none left, the line after « Aucun point à vérifier. ». */
  summary: ReactNode
  points: CheckPoint[]
} & WithLocale) {
  const Title = level === 2 ? 'h2' : 'h3'
  const Point = level === 2 ? 'h3' : 'h4'
  return (
    <div>
      <div className="iv-pointshead">
        <Title>{title}</Title>
        {points.length > 0 && <span>{summary}</span>}
      </div>
      {points.length === 0 && (
        <p className="iv-points__none" role="status">
          <Icon name="check-circle" />
          <span>
            <b>{tx('ui.points.none', locale)}</b> {summary}
          </span>
        </p>
      )}
      <ul className="iv-points" hidden={points.length === 0}>
        {points.map((point) =>
          point.resolved ? (
            <li key={point.id} className="iv-point iv-point--resolved">
              <p className="iv-point__title">
                <Icon name="check-circle" />
                <span>{point.resolved.text}</span>
              </p>
              {point.resolved.onUndo && (
                <Button variant="tertiary" size="sm" onClick={point.resolved.onUndo}>
                  {tx('ui.cancel', locale)}
                </Button>
              )}
            </li>
          ) : (
            <li key={point.id} className="iv-point">
              <Point className="iv-point__title">{point.title}</Point>
              {point.compare}
              {point.answer && (
                <div className="iv-point__answer">
                  <b>{point.answer.title}</b>
                  {point.answer.text}
                  <small>{point.answer.by}</small>
                </div>
              )}
              {point.actions && <div className="iv-point__actions">{point.actions}</div>}
            </li>
          ),
        )}
      </ul>
    </div>
  )
}

// ---------- FileDrop ----------

/**
 * FileDrop: drop a document or choose it; a second action hands the photo to the phone. The
 * real input stays a button (« Choisir un fichier »), so the keyboard needs no drag.
 */
export function FileDrop({
  title,
  overTitle,
  hint,
  accept,
  onFiles,
  phone,
  multiple,
  maxBytes,
  chooseLabel,
  plain,
  describedBy,
  cue,
  locale,
}: {
  /** « Déposez votre pièce d'identité ici ». */
  title: ReactNode
  /** « Déposez le document pour l'envoyer », while a file is over. */
  overTitle: ReactNode
  /** « PDF, JPEG, PNG ou HEIC, 20 Mo au plus ». */
  hint: ReactNode
  accept?: string
  onFiles: (files: File[]) => void
  /** « Prendre la photo avec mon téléphone ». */
  phone?: ReactNode
  multiple?: boolean
  /** The largest file accepted, in bytes (core's limit is 20 MB): a larger one is refused here. */
  maxBytes?: number
  /**
   * The button's label, « Choisir un fichier » by default; after a refused file, « Choisir un
   * autre fichier » (`ui.file.choose_another`; D1 v280 `AideContactEtats`, D3 v187). A key's text.
   */
  chooseLabel?: string
  /** No upload icon, the zone as D1's INV-105 frames draw it: title, hint, button (#721 point 13). */
  plain?: boolean
  /**
   * The id of the error the page shows under the zone, set as the button's `aria-describedby`
   * (D1 v281 `AideContactEtats`, `MAideContact`; #721 point 14).
   */
  describedBy?: string
  /**
   * While « Continuer » waits for this file (D0 v150 ActionCue): the name its cue points at, set
   * on « Choisir un fichier ».
   */
  cue?: string
} & WithLocale) {
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const [refused, setRefused] = useState(0)
  // A zone that takes JPEG takes an iPhone's HEIC photo too, converted to JPEG before it goes
  // (#887): `core` stores PDF, JPEG and PNG only.
  // The latest drop or choice wins: one converted late never replaces one handed on since.
  const turn = useRef(0)
  // A drop skips what the picker applies (`accept`, `multiple`): the same filter is applied here,
  // with the size the picker cannot check. `core` checks the type and the bytes again.
  const hand = async (files: File[]) => {
    const mine = ++turn.current
    const { kept, refused: left } = droppedFiles(files, withHeic(accept), multiple, maxBytes)
    setRefused(left)
    if (kept.length === 0) return
    const converted = kept.some(isHeicFile) ? await convertHeic(kept, maxBytes) : null
    if (mine !== turn.current) return
    if (converted) setRefused(left + converted.refused)
    const sent = converted ? converted.files : kept
    if (sent.length > 0) onFiles(sent)
  }
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setOver(false)
    void hand(Array.from(event.dataTransfer.files))
  }
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    void hand(Array.from(event.target.files ?? []))
    event.target.value = ''
  }
  const chooser = (
    <Button
      variant="secondary"
      size="sm"
      aria-describedby={describedBy}
      onClick={() => {
        if (!input.current) return
        input.current.accept = withHeic(accept) ?? ''
        input.current.click()
      }}
    >
      {chooseLabel ?? tx('ui.file.choose', locale)}
    </Button>
  )
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the drop is a shortcut; the button chooses a file
    <div
      className={cx('iv-drop', over && 'iv-drop--over', plain && 'iv-drop--plain')}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      {!plain && (
        <span className="iv-drop__icon">
          <Icon name="upload" />
        </span>
      )}
      <p className="iv-drop__title">{over ? overTitle : title}</p>
      <p className="iv-drop__hint">{hint}</p>
      <p className="iv-drop__refused" role="status">
        {refused > 0 &&
          (refused === 1
            ? tx('ui.file.refused.one', locale)
            : fill(tx('ui.file.refused.many', locale), { count: refused }))}
      </p>
      <div className="iv-drop__actions">
        {cue ? <ActionCue name={cue}>{chooser}</ActionCue> : chooser}
        {phone}
      </div>
      <input
        ref={input}
        type="file"
        className="iv-sr"
        tabIndex={-1}
        aria-hidden="true"
        accept={accept}
        multiple={multiple}
        onChange={choose}
      />
    </div>
  )
}

/**
 * FileRow: a sent document: sending with its progress, being read, refused with its reason,
 * or read.
 */
export function FileRow({
  name,
  state,
  progress,
  message,
  onCancel,
  onReplace,
  onRemove,
  removeLabel,
  replaceLabel,
  icon = 'document',
  view,
  locale,
}: {
  name: string
  /**
   * `filed`: the document is kept, with no reading to show (D3 v127 `BO-21-saisir-echec`,
   * `-indispo`, « Déposé par vous »): its row has no tick, and the same actions as `ok`.
   */
  state: 'sending' | 'reading' | 'error' | 'ok' | 'filed'
  progress?: number
  /**
   * The reason of a refusal, or « 4 informations lues »; reading, the row's own words, with an
   * indeterminate bar (D2 PAR-33-papier state 3).
   */
  message?: ReactNode
  onCancel?: () => void
  onReplace?: () => void
  onRemove?: () => void
  /** The remove button's name, when the row's own (« Retirer le document ») is not enough. */
  removeLabel?: string
  /**
   * The replace button's name on a document kept (D1 (suite) v29 point 11 c, « Remplacer le
   * document cni-recto.jpg »): an icon before « Retirer », given with `onReplace`.
   */
  replaceLabel?: string
  /** The thumbnail's icon: `id-card` for an identity piece (D2 v184 `PAR-26-aide`). */
  icon?: IconName
  /** « Voir », the document opened in full (D3 v114 `BO-21-saisir-envoye`), once it is there. */
  view?: { href: string; label: string }
} & WithLocale) {
  return (
    <div
      className={cx(
        'iv-file',
        state === 'error' && 'iv-file--error',
        state === 'ok' && 'iv-file--ok',
      )}
      role={state === 'error' ? 'alert' : state === 'reading' ? 'status' : undefined}
    >
      <span className={cx('iv-file__thumb', state === 'reading' && 'iv-file__thumb--reading')}>
        <Icon name={icon} />
      </span>
      <span className="iv-file__text">
        <span className="iv-file__name">{name}</span>
        <span className="iv-file__meta">
          {state === 'error' && <Icon name="error" />}
          {state === 'ok' && <Icon name="check-circle" />}
          {state === 'sending' &&
            fill(tx('ui.file.sending', locale), { pct: Math.round(progress ?? 0) })}
          {/* Reading, the row's own words when given (« Lecture du bulletin… · 2,1 Mo »). */}
          {state === 'reading' && (message ?? tx('ui.file.reading', locale))}
          {(state === 'error' || state === 'ok' || state === 'filed') && message}
        </span>
        {state === 'reading' && message !== undefined && (
          <span
            className="iv-progress iv-progress--indeterminate"
            role="progressbar"
            aria-label={tx('ui.file.reading', locale)}
          >
            <span />
          </span>
        )}
        {state === 'sending' && (
          <span
            className="iv-progress"
            role="progressbar"
            aria-label={tx('ui.file.progress', locale)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress ?? 0)}
          >
            <span style={{ width: `${progress ?? 0}%` }} />
          </span>
        )}
      </span>
      {state === 'sending' && onCancel && (
        <button
          type="button"
          className="iv-iconbtn"
          aria-label={tx('ui.file.cancel', locale)}
          onClick={onCancel}
        >
          <Icon name="close" />
        </button>
      )}
      {state === 'error' && onReplace && (
        <Button variant="secondary" size="sm" onClick={onReplace}>
          {tx('ui.file.replace', locale)}
        </Button>
      )}
      {(state === 'ok' || state === 'filed') && view && (
        // The space's viewer opens it (D3 BO-41-visionneuse): never a tab of the browser.
        <a
          className="iv-button iv-button--tertiary iv-button--sm"
          href={view.href}
          data-title={name}
          aria-label={`${view.label} ${name}`}
        >
          {view.label}
        </a>
      )}
      {(state === 'ok' || state === 'filed') && onReplace && replaceLabel && (
        <button
          type="button"
          className="iv-iconbtn"
          aria-label={replaceLabel}
          title={tx('ui.file.replace', locale)}
          onClick={onReplace}
        >
          <Icon name="upload" />
        </button>
      )}
      {(state === 'ok' || state === 'filed' || state === 'reading') && onRemove && (
        <button
          type="button"
          className="iv-iconbtn"
          aria-label={removeLabel ?? tx('ui.file.remove', locale)}
          onClick={onRemove}
        >
          <Icon name="delete" />
        </button>
      )}
    </div>
  )
}

// ---------- UploadList ----------

export type Upload = {
  key: string
  /** The file's name, cut by an ellipsis and whole in its `title`. */
  name: string
  /** `done`: « Envoyé »; `sending`: « En cours, 64 % » and its bar; `waiting`: « En attente ». */
  state: 'done' | 'sending' | 'waiting'
  /** From 0 to 100, while sending. */
  progress?: number
}

/**
 * UploadList (D0 v58): several files dropped at once (BO-71), under the FileDrop, a list named by
 * what is sent (« Fichiers déposés, 2 sur 4 envoyés »): each file with its icon, its name and its
 * state, sent, sending with its share and its bar, or waiting. A refused file is a FileRow in its
 * `error` state, with its reason.
 */
export function UploadList({ files, locale }: { files: Upload[] } & WithLocale) {
  if (files.length === 0) return null
  const done = files.filter((file) => file.state === 'done').length
  return (
    <ul
      className="iv-uploads"
      aria-label={fill(tx('ui.uploads.label', locale), { done, total: files.length })}
    >
      {files.map((file) => {
        const pct = Math.max(0, Math.min(100, Math.round(file.progress ?? 0)))
        return (
          <li
            key={file.key}
            className={cx(
              'iv-upload',
              file.state === 'done' && 'iv-upload--done',
              file.state === 'waiting' && 'iv-upload--waiting',
            )}
          >
            <Icon name="document" />
            <span className="iv-upload__name" title={file.name}>
              {file.name}
            </span>
            <span className="iv-upload__state">
              {file.state === 'done' && <Icon name="check-circle" />}
              {file.state === 'done'
                ? tx('ui.uploads.done', locale)
                : file.state === 'sending'
                  ? fill(tx('ui.uploads.sending', locale), { pct })
                  : tx('ui.uploads.waiting', locale)}
            </span>
            {file.state === 'sending' && (
              <span
                className="iv-upload__bar"
                role="progressbar"
                aria-label={fill(tx('ui.uploads.bar', locale), { name: file.name })}
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span style={{ width: `${pct}%` }} />
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

// ---------- ProposedField ----------

/**
 * ProposedField: a value read on a document, proposed and never written alone. Proposed (clear
 * or uncertain reading) with « Accepter »; accepted with « Annuler »; corrected with what was
 * read. Two states with no value (D0 v14): `unread`, nothing was read on the document; `empty`,
 * the person left it empty and it stays in the list « À compléter ». Both keep a solid border.
 */
export function ProposedField({
  label,
  state,
  confidence = 'high',
  source,
  read,
  onAccept,
  onUndo,
  combo,
  select,
  choices,
  locale,
  id: givenId,
  ...input
}: {
  label: ReactNode
  state: 'proposed' | 'accepted' | 'corrected' | 'unread' | 'empty'
  confidence?: 'high' | 'low'
  /** « Lu sur votre document ». */
  source: string
  /** What the document said, for a corrected value. */
  read?: string
  onAccept?: () => void
  onUndo?: () => void
  /**
   * A value chosen from a long list (D0 v78): the field is a Combobox, its anchor in the row in
   * place of the text input; of the other input attributes, only `name` and `disabled` are used.
   */
  combo?: {
    entries: readonly ComboEntry[]
    value: string | null
    onChange: (value: string | null) => void
    first?: readonly string[]
  }
  /**
   * A value chosen among a few (a bracket, D2 v208 `PAR-23-situation`): the kit's Select in the
   * row; of the other input attributes, only `name` and `disabled` are used.
   */
  select?: {
    options: readonly SelectOption[]
    value: string
    onChange: (value: string) => void
    placeholder?: string
  }
  /**
   * Several answers among a few (« Origine des fonds », D2 v208): checkboxes under the label and
   * `hint`, the action under them.
   */
  choices?: {
    options: readonly { value: string; label: string }[]
    values: readonly string[]
    onChange: (values: string[]) => void
    hint?: ReactNode
  }
} & WithLocale &
  InputHTMLAttributes<HTMLInputElement>) {
  const autoId = useId()
  const id = givenId ?? autoId
  const low = state === 'proposed' && confidence === 'low'
  const className = cx(
    'iv-proposed',
    low && 'iv-proposed--low',
    state === 'accepted' && 'iv-proposed--accepted',
    state === 'corrected' && 'iv-proposed--corrected',
    state === 'unread' && 'iv-proposed--unread',
    state === 'empty' && 'iv-proposed--empty',
  )
  const action = state === 'proposed' && onAccept && (
    <Button variant="secondary" size="sm" icon="check" onClick={onAccept}>
      {tx('ui.proposed.accept', locale)}
    </Button>
  )
  const tag = (
    <p className="iv-proposed__tag" id={`${id}-d`}>
      {state === 'proposed' && (
        <>
          <span>
            <Icon name={low ? 'warning' : 'document'} />
            {source}
          </span>
          <span className="iv-conf">
            <span className="iv-conf__bars" aria-hidden="true">
              <i className="is-on" />
              <i className={low ? undefined : 'is-on'} />
              <i className={low ? undefined : 'is-on'} />
            </span>
            {tx(low ? 'ui.proposed.low' : 'ui.proposed.high', locale)}
          </span>
        </>
      )}
      {state === 'accepted' && (
        <>
          <span>
            <Icon name="check-circle" />
            {fill(tx('ui.proposed.accepted', locale), {
              source: `${source.charAt(0).toLowerCase()}${source.slice(1)}`,
            })}
          </span>
          {onUndo && <TextButton onClick={onUndo}>{tx('ui.cancel', locale)}</TextButton>}
        </>
      )}
      {state === 'corrected' &&
        (select || choices ? (
          // A bracket or answers chosen in place of those read (D2 v208 `PAR-23-situation` 1 c):
          // « Corrigé, lu page 3 : 420 000 € », and « Annuler » gives back what was read.
          <>
            <span>
              <Icon name="edit" />
              {fill(tx('ui.proposed.corrected.source', locale), {
                source: `${source.charAt(0).toLowerCase()}${source.slice(1)}`,
              })}
            </span>
            {onUndo && <TextButton onClick={onUndo}>{tx('ui.cancel', locale)}</TextButton>}
          </>
        ) : (
          <span>
            <Icon name="edit" />
            {fill(tx('ui.proposed.corrected', locale), { read: read ?? '' })}
          </span>
        ))}
      {state === 'unread' && (
        <span>
          <Icon name="document" />
          {tx('ui.proposed.unread', locale)}
        </span>
      )}
      {state === 'empty' && (
        <span>
          <Icon name="remove" />
          {tx('ui.proposed.empty', locale)}
        </span>
      )}
    </p>
  )
  if (select)
    return (
      <div className={cx('iv-field', 'iv-selectbox', className)}>
        <div className="iv-proposed__row">
          <Select
            id={id}
            label={label}
            options={select.options}
            value={select.value}
            placeholder={select.placeholder}
            onChange={(event) => select.onChange(event.currentTarget.value)}
            name={input.name}
            disabled={input.disabled}
            aria-describedby={`${id}-d`}
            locale={locale}
          />
          {action}
        </div>
        {tag}
      </div>
    )
  if (choices)
    return (
      <fieldset className={cx('iv-fieldset', className)} aria-describedby={`${id}-d`}>
        <legend className="iv-field__label">{label}</legend>
        {choices.hint && <p className="iv-field__help">{choices.hint}</p>}
        <div className="iv-vstack">
          {choices.options.map((option) => (
            <Check
              key={option.value}
              label={option.label}
              name={input.name}
              value={option.value}
              disabled={input.disabled}
              checked={choices.values.includes(option.value)}
              onChange={(event) =>
                choices.onChange(
                  event.currentTarget.checked
                    ? [...choices.values, option.value]
                    : choices.values.filter((v) => v !== option.value),
                )
              }
            />
          ))}
        </div>
        {action && <div className="iv-proposed__row">{action}</div>}
        {tag}
      </fieldset>
    )
  if (combo)
    return (
      <Combobox
        id={id}
        label={label}
        locale={locale}
        name={input.name}
        disabled={input.disabled}
        {...combo}
        proposed={{ className, action, tag, tagId: `${id}-d` }}
      />
    )
  return (
    <div className={cx('iv-field', className)}>
      <label className="iv-field__label" htmlFor={id}>
        {label}
      </label>
      <div className="iv-proposed__row">
        <div className="iv-input">
          <input id={id} type="text" aria-describedby={`${id}-d`} {...input} />
        </div>
        {action}
      </div>
      {tag}
    </div>
  )
}

/**
 * « Continuer » locked by a gesture elsewhere (D0 v150 ActionCue, after v46's `.is-locked`): a
 * button that answers, with its lock and its reason written beside it. A click scrolls to the
 * target, moves the focus there and plays its ripple; the step's first display in the session
 * plays it once, a second after. Freed, « Continuer » ripples once.
 */
function CuedNext({
  next,
  cue,
}: {
  next: {
    label: ReactNode
    busy?: boolean
    disabled?: boolean
    onClick?: () => void
    type?: 'button' | 'submit'
    icon?: IconName
  }
  cue: { name: string; reason: string }
}) {
  const id = useId()
  const locked = Boolean(next.disabled)
  const was = useRef(locked)
  useEffect(() => {
    if (!locked) return
    const key = `iv-cue:${window.location.pathname}:${cue.name}`
    try {
      if (window.sessionStorage.getItem(key)) return
    } catch {
      // Without storage, the step plays it at each display.
    }
    // Marked when it plays: a display left within the second (or run twice in development) has
    // not shown it.
    const timer = window.setTimeout(() => {
      if (!playCue(cueOf(cue.name))) return
      try {
        window.sessionStorage.setItem(key, '1')
      } catch {
        // Played again at the next display.
      }
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [locked, cue.name])
  useEffect(() => {
    if (was.current && !locked) playCue(cueOf(`${id}-next`))
    was.current = locked
  }, [locked, id])
  return (
    <>
      {locked && (
        <p className="iv-cue-reason" id={id}>
          <Icon name="lock" />
          {cue.reason}
        </p>
      )}
      <ActionCue once name={`${id}-next`}>
        <Button
          className={cx('iv-journey__next', locked && 'is-locked')}
          type={locked ? 'button' : next.type}
          icon={locked ? 'lock' : next.icon}
          busy={next.busy}
          aria-disabled={locked || undefined}
          aria-describedby={locked ? id : undefined}
          onClick={locked ? () => void pointToCue(cue.name) : next.onClick}
        >
          {next.label}
        </Button>
      </ActionCue>
    </>
  )
}

/**
 * A form outside a journey says which fields are required (D0 v156, RGAA 11.10), above its first
 * field: « Tous les champs sont obligatoires, sauf mention « facultatif ». », or, when none is,
 * « Tous les champs sont facultatifs. ».
 */
export function FieldsNote({
  fields = 'required',
  locale,
}: { fields?: 'required' | 'optional' } & WithLocale) {
  return (
    <p className="iv-form__required">
      {tx(fields === 'optional' ? 'ui.fields.optional' : 'ui.fields.required', locale)}
    </p>
  )
}
