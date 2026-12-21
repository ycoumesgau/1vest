'use client'

import type { Locale } from '@1vest/i18n'
import {
  AppRelay,
  DemoBanner,
  dialogSheetMedia,
  FILL_BLOCK_EVENT,
  FILL_EVENT,
  fill,
  GuideBubble,
  GuideCard,
  type GuideCorner,
  GuideDock,
  GuideFilled,
  GuideLeave,
  type GuideMenuItem,
  GuideShowPill,
  isTop,
  type JourneyCollection,
  JourneyEnd,
  JourneyFrame,
  type RoleFace,
  RoleRelay,
  SalesforceFeed,
  tx,
} from '@1vest/ui'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Audience } from '../core'
import { useMedia } from '../shell'
import { RUN_CLIENT, type StepExample } from './api'
import { type GuideLinks, MailboxWindow, useMailbox, useMailboxOpener, VIDEO_HASH } from './client'
import { DEFAULT_CORNER, keepCorner, PHONE_CORNER } from './corner'
import { postTo, startJourney } from './go'
import { PROPOSED } from './marks'

/**
 * The guide of a journey in a page (PRD 50, DL-04 to DL-07, DL-09, DL-11; D0 v120 to v125; step
 * G3): the banner's journey row, the frame, the card at the bottom right with its menu, the bubble
 * on the step's gesture, the relays to another application or another role, the end and « Quitter
 * le parcours ». An exploration's step is validated when the visitor has reached a page it shows
 * (PRD 4.1, rule 3): the guide reads the address, never writes. « Étape suivante » opens once the
 * step is validated and never makes the gesture in the visitor's place.
 */

export type GuideStep = {
  app: Audience
  profile: string
  /** The page the step opens when played from its start. */
  at: string
  /** The pathnames that validate it, one regular expression's source. */
  reach: string
  /** Done on the state of its page (`core`'s steps): what must be shown, or clicked (selectors). */
  shows?: string
  clicks?: string
  /** Where the bubble points on the step's page; `clicks` by default. */
  points?: string
  /** A journey to play's step, done on the state of its file as `core` reads it. */
  file?: string
  /** « Remplir avec un exemple » (DL-08): by page, the fields filled and the sample piece. */
  examples?: StepExample[]
  label: string
  instruction: string
  /** « Étape validée : … » for this step; the guide's own sentence when empty. */
  done?: string
  /** The bubble's words on a link to another page of the step; the label when empty. */
  bubble?: string
  /** The step's profile, as the relays show it. */
  face: RoleFace
  /** DL-09 on the card when the step before was another application or another role. */
  relay?: { who: string; what: string; action: string; hint?: string }
  /** What 1vest does in Salesforce at this step (D0 v133), for a journey that declares it. */
  crm?: string[]
}

/** DL-11's follow-up, its kind and its line said already (« Un défi », « J2 · 15 min »). */
export type GuideFollowUp = {
  id: string
  entry: string
  kind: string
  title: string
  meta: string
}

export type GuidePlay = {
  run: string
  journey: string
  kind: 'explore' | 'play'
  title: string
  /** From 1. */
  step: number
  steps: GuideStep[]
  /** « Lire le parcours » of a group's journey (PRD 6.6): its steps read, nothing done. */
  reading?: boolean
  /** Whether the step the run is on is done on its file (`core`), for a step that waits on it. */
  validated?: boolean
  /** The furthest step the guide moves to on its own: the visitor went on in the page. */
  ahead?: number
  /** « Julien Abadie, conseiller »: the role played, in the banner. */
  who?: string
  /** DL-11's « Ce que vous venez de voir ». */
  seen: string[]
  links: GuideLinks
  video: boolean
  others: boolean
  /** DL-11's « À essayer librement »: the last step's profile's gestures. */
  free: string[]
  /** DL-11's three follow-ups: journeys of the catalogue not finished yet. */
  next: GuideFollowUp[]
  /** A collection this journey completes (DL-11's stamp). */
  stamp?: JourneyCollection
  /** The corner the visitor put the guide in during this run (D0 v137); none for the default. */
  corner?: GuideCorner
}

/** What the visitor reached of a run, kept for the tab: a step validated stays validated. */
const REACHED_KEY = 'iv_guide_reached'
const HIDDEN_KEY = 'iv_guide_hidden'

/** A modal window of the page or of the guide (a dialog over a scrim, a full-screen view). */
const MODAL = '[aria-modal="true"], dialog[open]'

/**
 * Whether a modal window is open (PRD 4.1, rule 9; D0 v120, ruling 2): the card then folds into
 * its pill, which stays above the scrim, and opens again when the window closes.
 */
export function useModalOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const read = () => setOpen(document.querySelector(MODAL) !== null)
    read()
    const watch = new MutationObserver(read)
    watch.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open', 'aria-modal'],
    })
    return () => watch.disconnect()
  }, [])
  return open
}

function reachedOf(run: string): number {
  try {
    const [id, step] = (window.sessionStorage.getItem(REACHED_KEY) ?? '').split(':')
    return id === run ? Number(step) || 0 : 0
  } catch {
    return 0
  }
}

function keepReached(run: string, step: number) {
  try {
    window.sessionStorage.setItem(REACHED_KEY, `${run}:${step}`)
  } catch {
    // A browser that keeps nothing: the step is validated again on its page.
  }
}

/** Whether a pathname validates a step. */
export function reaches(step: Pick<GuideStep, 'reach'>, pathname: string) {
  try {
    return new RegExp(step.reach).test(pathname)
  } catch {
    return false
  }
}

const GUIDE = '.iv-guidecard, .iv-guidedock, .iv-demobanner, [role="dialog"]'
/**
 * What a step's own gesture (`points`) is never looked for in: the guide, the banner, a modal
 * dialog. A side panel that leaves the page usable (`aria-modal="false"`) is part of the page: BO-21's
 * « Marquer comme vu » is in one (J1, J3, the eleventh replay's review).
 */
const OUTSIDE =
  '.iv-guidecard, .iv-guidedock, .iv-demobanner, [role="dialog"]:not([aria-modal="false"])'
const shown = (element: Element) => element.getClientRects().length > 0

/**
 * Whether a link leads nowhere from here: an anchor of the page shown (« Aller au contenu », J2),
 * or the page shown itself (its own tab, J5's « Vue d'ensemble »; the replay of 8 December).
 */
function leadsNowhere(url: URL | null) {
  if (!url) return true
  const path = window.location.pathname
  return (url.hash !== '' || url.search === window.location.search) && url.pathname === path
}

/** A link's address, or null when it has none a browser reads. */
function urlOf(a: HTMLAnchorElement) {
  try {
    return new URL(a.href, window.location.href)
  } catch {
    return null
  }
}

/** A visible link of this application, outside the guide, whose pathname `test` accepts. */
function linkTo(root: ParentNode, test: (pathname: string) => boolean) {
  const links = [...root.querySelectorAll<HTMLAnchorElement>('a[href]')].filter((a) => {
    if (a.closest(GUIDE)) return false
    try {
      const url = new URL(a.href, window.location.href)
      if (leadsNowhere(url)) return false
      return url.origin === window.location.origin && test(url.pathname)
    } catch {
      return false
    }
  })
  const visible = links.filter(shown)
  return visible.find((a) => a.closest('main')) ?? visible[0] ?? null
}

/** The longest a step read again keeps its bubble back (the refresh of a page, ~8 s at worst). */
export const REFRESH_WAIT_MS = 10_000

/** A pathname, without its query: the page a step's `at` opens. */
const pathOf = (at: string) => at.split(/[?#]/)[0] || '/'
/** The query a step's `at` opens its page with (`?onglet=fonds`), or none. */
const searchOf = (at = '') => {
  const q = at.split('#')[0]?.split('?')[1]
  return q ? `?${q}` : ''
}

/**
 * The step's key gesture on the page (DL-07): on the step's page, what it points at (a question
 * to ask, a source to open); elsewhere, a link of this application that leads to a page the step
 * shows, the page's own first, then the navigation's. A page with no such link (a visitor one
 * page aside, the step reached from another page than the one before) points the way back:
 * a link to the page the step opens (`at`), else to its section (its first segment), never to
 * the page shown. A step is never left without a gesture while a way to it is on the screen.
 */
export function gestureOf(
  step: Pick<GuideStep, 'reach' | 'points' | 'clicks' | 'examples'> & {
    at?: string
    file?: GuideStep['file']
  },
  root: ParentNode = document,
  here = false,
  way: { play?: boolean; seen?: ReadonlySet<string> } = {},
) {
  const at = step.points ?? step.clicks
  if (here && at) {
    // Alternatives by priority (` || `): the form to fill before the link that opens it. None
    // shown on a page of the step (its list), a link that leads on, as without a selector.
    for (const one of at.split(' || ')) {
      const all = [...root.querySelectorAll<HTMLElement>(one)].filter(
        (e) => !e.closest(OUTSIDE) && !(e instanceof HTMLAnchorElement && leadsNowhere(urlOf(e))),
      )
      const found = all.find(shown)
      if (found) return found
    }
    if (!step.points) return null
  }
  // A page the example fills (DL-08): the bubble invites to fill its form (PRD 4.1 rule 1), not
  // a link of the page (« Retour »), unless the step names its own gesture. A step whose gesture
  // is on one of its pages only (J2, J3: the summary's « Je certifie », the replay after #1032)
  // treats a page of blocks it does not show as a step without one.
  if (here) {
    const path = window.location.pathname
    const example = step.examples?.find((e) => {
      try {
        return new RegExp(e.page).test(path)
      } catch {
        return false
      }
    })
    if (!at || example?.blocks) {
      for (const name of Object.keys(example?.fields ?? {})) {
        const form = fieldsNamed(name)[0]?.closest('form')
        if (form && shown(form)) return form
      }
      const main = example?.blocks
        ? (root.querySelector<HTMLElement>('main form') ?? root.querySelector<HTMLElement>('main'))
        : null
      if (main && shown(main)) return main
    }
  }
  const current = window.location.pathname
  const start = step.at ? pathOf(step.at) : null
  // On the page the step opens but on another of its tabs (`at` names one, `?onglet=fonds`): what
  // the step points at, the tab that leads to it (X1's step 5 on « Mes documents »).
  if (!here && step.points && start === current && searchOf(step.at) !== window.location.search) {
    // Alternatives too (` || `): X3's event, else the calendar's tab (the replay after #1327).
    const tab = step.points
      .split(' || ')
      .flatMap((one) => [...root.querySelectorAll<HTMLElement>(one)])
      .find((e) => !e.closest(GUIDE) && shown(e))
    if (tab) return tab
  }
  // On a page of the step, one already passed during it is never pointed again: two of its pages
  // would send the visitor to and fro (« Synthèse », « Portefeuille »; « Fermer » to the home
  // page). Away from the step's pages, the way back is pointed whatever was passed; on them, the
  // page the step opens is, last, when nothing else is (`again`).
  const passed = here ? (way.seen ?? new Set<string>()) : new Set<string>()
  const seen = { has: (p: string) => p !== current && passed.has(p) }
  // On a page of the step, its rail's foot leads on before any link (INV-50 « Continuer »), also
  // after a reload or a « Reprendre » straight into the rail.
  const foot = here ? railNext(root) : null
  if (foot) return foot
  // On the page the step opens, a link up from it is never the way on (« Tableau de bord » on
  // PAR-20-relation, J4; « Synthèse » on the portfolio, J5), whatever else of the step it reaches.
  const up = (p: string) =>
    here && start === current && p !== current && (p === '/' || current.startsWith(`${p}/`))
  const direct = linkTo(
    root,
    (pathname) => reaches(step, pathname) && !seen.has(pathname) && !up(pathname),
  )
  if (direct) return direct
  // A button is guessed for a journey to play only: an exploration's step reads a page.
  const pass = () => (step.file || way.play ? passOf(root) : null)
  const section = start ? `/${start.split('/')[1] ?? ''}` : null
  const back = () =>
    (start && start !== current && !seen.has(start) ? linkTo(root, (p) => p === start) : null) ??
    (section && section !== current && section !== '/' && !seen.has(section)
      ? linkTo(root, (p) => p === section)
      : null)
  // On a page of the step that is not the one it opens (J4's home page), the way to that one;
  // then the page's one main button (J1's « Tout est exact »). A step that shows a page asks for
  // no button.
  // Passed already, the page the step opens is still the way to it when nothing else is, the
  // page's main button included: J3's client back home from the order, « Souscrire » (the
  // eleventh replay).
  const again = () => (start && start !== current ? linkTo(root, (p) => p === start) : null)
  if (here)
    return (
      (start && start !== current ? back() : null) ?? (step.file ? passOf(root) : null) ?? again()
    )
  return back() ?? pass()
}

/**
 * A page every visitor passes on the way, with no link on (INV-04 « Bienvenue », after the run's
 * client's first code), or a step's page whose way on is a button (INV-50 « Tout est exact »):
 * its one main button that can be pressed leads on (the replay of 8 December).
 */
function passOf(root: ParentNode) {
  const buttons = [...root.querySelectorAll<HTMLElement>('main button.iv-button--primary')].filter(
    free,
  )
  return railNext(root) ?? (buttons.length === 1 ? (buttons[0] ?? null) : null)
}

/** A control that can be pressed: outside the guide, shown, neither disabled nor locked. */
const free = (b: HTMLElement) =>
  !b.closest(GUIDE) &&
  shown(b) &&
  !b.matches(':disabled') &&
  !b.classList.contains('is-locked') &&
  b.getAttribute('aria-disabled') !== 'true'

/** A rail's foot, its « Continuer », a link or a button (INV-50): the one there, free. */
function railNext(root: ParentNode) {
  const next = [...root.querySelectorAll<HTMLElement>('.iv-journey__next')].filter(free)
  return next.length === 1 ? (next[0] ?? null) : null
}

/**
 * Whether the example's fields already hold its values on the page (`fillExample`), typed by the
 * visitor or filled: a choice its value, a list its value, a field anything (PRD 4.1 rule 2, « le
 * visiteur peut tout saisir lui-même »).
 */
export function answered(example: Pick<StepExample, 'fields'> | undefined) {
  const fields = Object.entries(example?.fields ?? {})
  return (
    fields.length > 0 &&
    fields.every(([name, value]) => {
      const all = fieldsNamed(name)
      if (all.length === 0) return false
      const choices = all.filter(
        (e): e is HTMLInputElement =>
          e instanceof HTMLInputElement && (e.type === 'radio' || e.type === 'checkbox'),
      )
      // A choice the page asks with none ticked is answered by any (« Oui » ticked by hand, INV-41,
      // INV-52); one the page answers ahead (J2's entry mode) only by the example's.
      if (choices[0]?.type === 'radio')
        return choices.some(
          (e) => e.checked && (e.value === String(value) || !choices.some((c) => c.defaultChecked)),
        )
      if (choices.length > 0) return choices.every((e) => e.checked === (value === true))
      return all.every((e) =>
        e instanceof HTMLSelectElement
          ? e.value === String(value)
          : (e as HTMLInputElement).value !== '',
      )
    })
  )
}

/**
 * A field of the example the page shows with no answer: a choice with none ticked (its example's
 * answer), a box to tick left empty, a field with nothing typed. Null when every one shown holds
 * something, whatever the visitor chose.
 */
export function emptyField(example: Pick<StepExample, 'fields'> | undefined) {
  for (const [name, value] of Object.entries(example?.fields ?? {})) {
    const all = fieldsNamed(name).filter(
      (e): e is HTMLElement => e instanceof HTMLElement && !e.closest(OUTSIDE) && shown(e),
    )
    if (all.length === 0) continue
    const choices = all.filter(
      (e): e is HTMLInputElement =>
        e instanceof HTMLInputElement && (e.type === 'radio' || e.type === 'checkbox'),
    )
    if (choices[0]?.type === 'radio') {
      if (!choices.some((e) => e.checked))
        return choices.find((e) => e.value === String(value)) ?? choices[0] ?? null
      continue
    }
    if (choices.length > 0) {
      const box = choices.find((e) => value === true && !e.checked)
      if (box) return box
      continue
    }
    const blank = all.find(
      (e) => (e instanceof HTMLInputElement || e instanceof HTMLSelectElement) && e.value === '',
    )
    if (blank) return blank
  }
  return null
}

/**
 * The bubble's target for the step shown: on a form its example fills, the form (to fill, then to
 * send); filled, or answered by hand, the way on the step names (`points`); else the step's
 * gesture (`gestureOf`), none when the visitor is already on the next step's page.
 */
export function stepGesture(o: {
  step: GuideStep
  next?: GuideStep
  example?: StepExample
  filledHere: boolean
  here: boolean
  audience: Audience
  play: boolean
  seen: ReadonlySet<string>
}) {
  const fillable = Boolean(o.example?.fields || o.example?.blocks || o.example?.piece)
  const filled = o.filledHere || answered(o.example)
  // A value the piece's reading proposed waits to be accepted or corrected, before anything else
  // of the page: nothing of its block is kept until it is (J3's INV-41, after #948). In a journey
  // to play only, as the guessed buttons: an exploration guesses none (PRD 6.6).
  const proposal =
    o.here && o.play
      ? [...document.querySelectorAll<HTMLElement>(PROPOSED)].find(
          (e) => !e.closest(GUIDE) && shown(e),
        )
      : undefined
  if (proposal) return { el: proposal, form: false, filled }
  // Filled, a field of the example the page shows again empty (INV-41's « autre nationalité »,
  // drawn anew once the piece is read, after the page was filled): that field, before the way on.
  const left = o.here && o.play && o.filledHere ? emptyField(o.example) : null
  if (left) return { el: left, form: false, filled }
  // A code the page asks, empty (J5's redemption confirmed by its code, its form's fields gone):
  // that code, never a link off the page (the review of 16 December 2026).
  const code = o.here && o.play ? blankCode() : null
  if (code) return { el: code, form: false, filled }
  // Filled, by the example or by hand, a side the page still asks of a piece with two (an
  // identity card's back, once its front is read): its drop zone, where « Déposer l'exemple » puts
  // the sample again, both sides on one page (J2, J3, the replay after #1030). Only such a piece:
  // a page that keeps its drop zone to add another (BO-82's notice) asks nothing more.
  const drop =
    o.here && o.play && filled && TWO_SIDES.includes(o.example?.piece?.kind ?? '')
      ? dropZone()
      : null
  if (drop) return { el: drop, form: true, filled }
  // Filled, the step's own way on only where the page shows it (INV-106's « Confirmer »); on a
  // page without it (J5's sign-in), the form's own button sends it.
  const onward = filled && o.step.points ? pointed(o.step.points) : false
  const form = fillable && !onward ? formGesture(o.example, filled) : null
  if (form) return { el: form, form: true, filled }
  // Filled, a page of the step that saves as it is typed (INV-41, no form to send) goes on by its
  // rail's « Continuer », once free, not by the page marked again to fill (J2, J3: the replay after
  // #1031). A step that names its own gesture keeps it.
  // A block the guide cannot measure (`blocks`): filled by the example only, never judged by the
  // one field it names (INV-41's « autre nationalité » answered, the card's fields left empty).
  const done = o.example?.blocks ? o.filledHere : filled
  const own = o.step.clicks || (o.step.points ? pointed(o.step.points) : false)
  const foot = o.here && fillable && done && !own ? railNext(document) : null
  if (foot) return { el: foot, form: false, filled }
  const ahead = aheadOf(o.step, o.next, window.location.pathname, o.audience)
  const found = ahead ? null : gestureOf(o.step, document, o.here, { play: o.play, seen: o.seen })
  // A step that points a whole form (BO-82's announcement, BO-84's quarter) invites to fill it;
  // filled, its button that sends it, never the form again under a bubble no click answers
  // (J8, J9: the review of 16 December 2026).
  const el = found instanceof HTMLFormElement && filled ? (submitOf(found) ?? found) : found
  // Never a button whose form still asks a field (the sign-in code, empty, under a bubble on
  // « Continuer »: the review of 16 December 2026): the code e-mailed first; another field, the
  // form, under one bubble that invites to fill it, never field by field (PRD 4.1 rule 1).
  // In a journey to play only: an exploration guesses nothing (PRD 6.6).
  const blank = el && o.play ? blankBefore(el) : null
  if (blank?.matches(CODE)) return { el: blank, form: false, filled }
  const asks = blank && el ? formOf(el) : null
  if (asks) return { el: asks as HTMLElement, form: false, filled, ask: true }
  return { el, form: false, filled }
}

/** The first box of a code the page shows, empty: the code e-mailed to the visitor. */
export function blankCode(): HTMLElement | null {
  for (const box of document.querySelectorAll<HTMLInputElement>(
    'input[autocomplete="one-time-code"]',
  )) {
    if (box.closest(GUIDE) || !shown(box) || box.disabled) continue
    return box.value === '' ? box : null
  }
  return null
}

/** A box of the code e-mailed to the visitor. */
const CODE = 'input[autocomplete="one-time-code"]'

/** A field a form asks for: a code to type, a field marked required. */
const ASKED =
  'input[autocomplete="one-time-code"], input[required]:not([type="hidden"]), select[required], textarea[required]'

/**
 * The form `button` sends: its own for a submit button; for the foot button of a side panel, which
 * submits the panel's form by script (BO-42's « Clore le point », J7: the replay of 16 December
 * 2026), the panel's. None for a link or a plain button.
 */
function formOf(button: HTMLElement): HTMLFormElement | null {
  if (!(button instanceof HTMLButtonElement)) return null
  if (button.type !== 'button') return button.form
  return button.closest('.iv-sidepanel__foot')
    ? (button.closest('.iv-sidepanel')?.querySelector('form') ?? null)
    : null
}

/**
 * The first field shown that the form of `button` still asks with nothing in it (a code, a
 * required field, a required box left unticked, a required choice with none ticked); null for a
 * link, or a form that asks nothing more. Pressed, the button would only say what is missing.
 */
export function blankBefore(button: HTMLElement): HTMLElement | null {
  const form = formOf(button)
  if (!form) return null
  for (const field of form.querySelectorAll<HTMLElement>(ASKED)) {
    if (field.closest(GUIDE) || !shown(field)) continue
    if (field instanceof HTMLInputElement && field.type === 'radio') {
      const group = form.querySelectorAll<HTMLInputElement>(
        `input[type="radio"][name="${CSS.escape(field.name)}"]`,
      )
      if (![...group].some((r) => r.checked)) return field
      continue
    }
    if (field instanceof HTMLInputElement && field.type === 'checkbox') {
      if (!field.checked) return field
      continue
    }
    if ((field as HTMLInputElement).disabled || (field as HTMLInputElement).readOnly) continue
    if ((field as HTMLInputElement).value === '') return field
  }
  return null
}

/**
 * Whether « Déposer l'exemple » is offered: until the page's piece is deposited, then once more
 * while the bubble shows a drop zone the page still asks (an identity card's back: the sample
 * holds both sides on one page). Never a third time.
 */
export function offered(
  deposited: { path: string; times: number } | null,
  pathname: string,
  bubble: Bubble | undefined,
  asked = true,
) {
  // A page with no file field left asks no piece: the sample would go nowhere (J10's update, both
  // sides filed, « Déposer l'exemple » offered again and again over its « Confirmer »).
  if (!asked) return false
  if (deposited?.path !== pathname) return true
  return bubble === 'drop' && deposited.times < 2
}

/** The sample pieces with two sides, both on one page (`core`'s `pieces.ts`): a card. */
const TWO_SIDES: readonly string[] = ['identity']

/** A drop zone's own file field: its last (a phone's camera field may come first). */
const fileOf = (zone: Element) =>
  [...zone.querySelectorAll<HTMLInputElement>('input[type="file"]')].at(-1) ?? null

/**
 * The page's first file field outside the guide that takes a file: a piece the page still asks.
 * None once every piece is filed (J10's update, both sides of the card in: the replay after #1031).
 */
export function fileAsked(): HTMLInputElement | null {
  const free = [...document.querySelectorAll<HTMLInputElement>('input[type="file"]')].filter(
    (e) => !e.closest(GUIDE) && !e.disabled,
  )
  // The field that takes the sample's PDF before a camera's, which takes photographs only (a
  // piece's « Prendre une photo » comes first in `PieceDrop`).
  const photos = (e: HTMLInputElement) => /^\s*image\//.test(e.accept) && !/pdf/.test(e.accept)
  return free.find((e) => !photos(e)) ?? free[0] ?? null
}

/**
 * Whether the page shows a file field for the sample piece: its drop zone, its label, or the
 * field itself on the screen. A drop zone of a part of the form not drawn yet asks nothing.
 */
export function pieceAsked(): boolean {
  const input = fileAsked()
  if (!input) return false
  const zone = input.closest('.iv-drop') ?? input.closest('label') ?? input.parentElement
  return Boolean(zone && shown(zone)) || shown(input)
}

/**
 * Whether the page shows a field the example fills (DL-08): one it names, or, on a page that
 * saves its blocks as they are typed, a field of its main column. A form drawn only once a piece
 * is read (INV-41), a tab without the decision (BO-41's « Pièces »): « Remplir avec un exemple »
 * waits for it (the owner on 15 December 2026, « le bouton ne doit apparaître que quand il est
 * affiché à l'écran »).
 */
export function exampleShown(example: Pick<StepExample, 'fields' | 'blocks'> | undefined) {
  if (!example) return false
  const visible = (e: Element) =>
    e instanceof HTMLElement &&
    !e.closest(GUIDE) &&
    (e instanceof HTMLInputElement && e.type === 'hidden'
      ? Boolean(e.parentElement && shown(e.parentElement))
      : shown(e))
  if (Object.keys(example.fields ?? {}).some((name) => fieldsNamed(name).some(visible))) return true
  if (!example.blocks) return false
  return [...document.querySelectorAll('main input, main select, main textarea')].some(
    (e) => !(e instanceof HTMLInputElement && ['file', 'hidden'].includes(e.type)) && visible(e),
  )
}

/** The kit's drop zone (`FileDrop`) the page shows, outside the guide: a piece it still asks. */
export function dropZone(): HTMLElement | null {
  for (const zone of document.querySelectorAll<HTMLElement>('main .iv-drop')) {
    const input = fileOf(zone)
    if (input && !input.disabled && !zone.closest(GUIDE) && shown(zone)) return zone
  }
  return null
}

/** Whether the page shows one of the elements a step points at (` || `), outside the guide. */
function pointed(points: string) {
  return points
    .split(' || ')
    .some((one) =>
      [...document.querySelectorAll<HTMLElement>(one)].some(
        (e) =>
          !e.closest(GUIDE) &&
          shown(e) &&
          !(e instanceof HTMLAnchorElement && leadsNowhere(urlOf(e))),
      ),
    )
}

/**
 * Whether the visitor is already on the next step's page while the step waits on its file, read
 * again in a moment (J2: « Commencer le dossier » opens the file's first page): then no gesture
 * leads back to the step (« Fermer », the replay of 8 December).
 */
export function aheadOf(
  current: Pick<GuideStep, 'file' | 'reach'>,
  next: Pick<GuideStep, 'reach' | 'app'> | undefined,
  pathname: string,
  audience: Audience,
) {
  // The next step's page in this application only, and never one of the step's own (a home
  // both reach: J5's investor home, the back office's next).
  return Boolean(
    current.file &&
      next &&
      next.app === audience &&
      reaches(next, pathname) &&
      !reaches(current, pathname),
  )
}

/** Whether the element keeps its place on the screen as the page scrolls (a sticky action bar). */
function stays(element: HTMLElement) {
  for (let e: HTMLElement | null = element; e; e = e.parentElement) {
    const position = window.getComputedStyle(e).position
    if (position === 'fixed' || position === 'sticky') return true
  }
  return false
}

/**
 * The guide's card lifted over a target the page keeps at the bottom of the screen, under the
 * card at the bottom right: no scroll brings it out (the submit button of a sticky action bar,
 * J1's « Attester », J2's identity page, J3's « Commencer », the replay of 8 December). The card
 * rests just above the target, as high as the screen leaves it room, and goes back down when the
 * target changes. A target that scrolls is left to the page. Gives the function that puts it back.
 */
export function liftOver(target: HTMLElement, dock: HTMLElement | null, gap = 8): () => void {
  if (!dock || !stays(target)) return () => undefined
  const rect = target.getBoundingClientRect()
  const card = dock.getBoundingClientRect()
  const across = rect.left < card.right && rect.right > card.left
  const under = rect.bottom > card.top && rect.top < card.bottom
  // Too little room above the target for the card to stay readable: left where it is.
  const room = Math.floor(rect.top - gap - 24)
  if (!(across && under) || room < 160) return () => undefined
  const was = { bottom: dock.style.bottom, maxHeight: dock.style.maxHeight }
  dock.style.bottom = `${Math.ceil(window.innerHeight - rect.top + gap)}px`
  dock.style.maxHeight = `${room}px`
  return () => {
    dock.style.bottom = was.bottom
    dock.style.maxHeight = was.maxHeight
  }
}

/**
 * `liftOver` kept while the target is the bubble's: measured as it is found, again as the window
 * changes size, and once the page has settled (`SETTLE_MS`). A side panel slides in from the
 * right (the kit's `iv-side-in`): its foot's button is not under the card yet when it is found
 * (BO-80's « Simuler un virement reçu », BO-21's « Marquer comme vu », the replay of 12 December
 * after #1040). Measured again as the page scrolls, once a frame: a bar pinned at the bottom of
 * its section leaves the screen's bottom as the section's end comes up, and rises under the card
 * (INV-48's « Confirmer avec un code », the replay of 12 December after #1047). Gives the function
 * that puts the card back and stops measuring.
 */
export function keepLifted(target: HTMLElement, dock: HTMLElement | null): () => void {
  let back = liftOver(target, dock)
  const again = () => {
    back()
    back = liftOver(target, dock)
  }
  let frame = 0
  // A scroll inside the card (its own text, clipped) moves no bar: the card is left as it is.
  const scrolled = (event: Event) => {
    if (frame || (event.target instanceof Node && dock?.contains(event.target))) return
    frame = window.requestAnimationFrame(() => {
      frame = 0
      again()
    })
  }
  window.addEventListener('resize', again)
  window.addEventListener('scroll', scrolled, { capture: true, passive: true })
  const settled = SETTLE_MS.map((ms) => window.setTimeout(again, ms))
  return () => {
    window.removeEventListener('resize', again)
    window.removeEventListener('scroll', scrolled, { capture: true })
    window.cancelAnimationFrame(frame)
    for (const t of settled) window.clearTimeout(t)
    back()
  }
}

/**
 * The guide's pill moved off the actions of a modal window it would cover (INV-55's document
 * viewer, its « Document suivant » at the bottom right, under the pill: the replay after #1032).
 * The pill stays above the scrim (D0 v120, ruling 2), never over what the window asks: just above
 * them at the bottom, just below them at the top; back where it was when they go.
 */
export function liftOverModal(dock: HTMLElement | null, top = false, gap = 8): () => void {
  if (!dock) return () => undefined
  const card = dock.getBoundingClientRect()
  // Its actions, and the line of its foot that says what they wait for (INV-55's « Lisez jusqu'à
  // la dernière page pour continuer », under the pill: the review of 16 December 2026).
  const covered = [
    ...document.querySelectorAll<HTMLElement>(
      `:is(${MODAL}) :is(button, a[href]), :is(${MODAL}) [class*="__foot"] p, :is(${MODAL}) footer p`,
    ),
  ]
    .filter(shown)
    .map((b) => b.getBoundingClientRect())
    .filter(
      (r) =>
        r.left < card.right && r.right > card.left && r.bottom > card.top && r.top < card.bottom,
    )
  if (covered.length === 0) return () => undefined
  // A shift of its own (`transform`), never the `bottom` or `top` that `liftOver` and the corners
  // set: each puts back only what it moved, in whatever order. Never off the screen.
  const shift = top
    ? Math.min(
        Math.ceil(Math.max(...covered.map((r) => r.bottom)) + gap - card.top),
        Math.floor(window.innerHeight - card.bottom),
      )
    : Math.max(-Math.ceil(card.bottom - Math.min(...covered.map((r) => r.top)) + gap), -card.top)
  const was = dock.style.transform
  dock.style.transform = `translateY(${shift}px)`
  return () => {
    dock.style.transform = was
  }
}

/** Whether the element is a link to another page than the one shown. */
export function elsewhere(element: HTMLElement) {
  if (!(element instanceof HTMLAnchorElement)) return false
  const url = urlOf(element)
  return Boolean(url && url.pathname !== window.location.pathname)
}

/** What the bubble says: the step, the way to it, a form to fill, then to send. */
type Bubble = 'step' | 'way' | 'fill' | 'drop' | 'send' | 'code' | 'field'

/** Whether the gesture found is a way to the step's page rather than the step itself. */
export function detour(step: Pick<GuideStep, 'reach'>, element: HTMLElement) {
  if (!(element instanceof HTMLAnchorElement)) return false
  try {
    return !reaches(step, new URL(element.href, window.location.href).pathname)
  } catch {
    return false
  }
}

/**
 * What the bubble says on `element`: on a form, to fill it, then to send it; away from the
 * step's page, the way to it; else the step. On its page, the step's own gesture says the step,
 * wherever its link leads (a source Claire cites opens another page).
 */
export function bubbleOf(
  step: Pick<GuideStep, 'reach'>,
  element: HTMLElement | null,
  on: { form: boolean; filledHere: boolean; here: boolean; ask?: boolean | undefined },
): Bubble {
  // A piece to drop before any field shows (INV-106's identity, read from it), or still asked once
  // the page is filled (a card's back): the drop zone.
  const drop = Boolean(
    element && element.tagName !== 'FORM' && element.querySelector('input[type="file"]'),
  )
  if (on.form && drop) return 'drop'
  if (on.form && on.filledHere) return 'send'
  if (on.form) return 'fill'
  // What the page asks before its button: the code of an e-mail; the form that still asks a field.
  if (on.ask) return 'field'
  if (element?.matches(CODE)) return 'code'
  return element && !on.here && detour(step, element) ? 'way' : 'step'
}

/**
 * The bubble on a form the step's example fills (DL-08; PRD 4.1 rule 2, « devant un formulaire,
 * une bulle invite à le remplir »): its first field, or its drop zone; once filled, the button
 * that submits it. None when the page shows neither.
 */
export function formGesture(
  example: Pick<StepExample, 'fields' | 'blocks' | 'piece'> | undefined,
  filledHere: boolean,
): HTMLElement | null {
  if (!example) return null
  const visible = (e: Element | null | undefined): e is HTMLElement =>
    e instanceof HTMLElement && !e.closest(OUTSIDE) && shown(e)
  const fields = Object.keys(example.fields ?? {}).flatMap((name) =>
    fieldsNamed(name).map((e) =>
      e instanceof HTMLInputElement && e.type === 'hidden' ? e.parentElement : e,
    ),
  )
  const first =
    fields.find(visible) ??
    (example.piece
      ? [...document.querySelectorAll('input[type="file"]')]
          .map((e) => e.closest('label') ?? e.parentElement)
          .find(visible)
      : undefined) ??
    null
  // A page of the step without the example's fields (J9's preview of the quarter) is no form
  // to fill: the step's own way on leads, not an invitation to fill nothing.
  // The page's form, never a hidden one (the shell's sign-out form sits in `main`, J6).
  const pageForm = () => [...document.querySelectorAll<HTMLElement>('main form')].find(visible)
  if (!filledHere) return first ?? (example.blocks ? (pageForm() ?? null) : null)
  const form = first?.closest('form') ?? pageForm()
  // No button sends it (INV-79's code is asked by a button of the page): the step's own way on.
  return form ? submitOf(form) : null
}

/** The button that sends a form: its last shown, outside the guide. */
export function submitOf(form: Element): HTMLElement | null {
  const submit = [
    ...form.querySelectorAll<HTMLElement>('button[type="submit"], button:not([type])'),
  ].filter((e) => !e.closest(GUIDE) && shown(e))
  return submit.at(-1) ?? null
}

type Box = Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>

/**
 * How far the page must scroll for the bubble's target to clear the guide's card (0: it does):
 * down for a card at the bottom, up for one at the top (`top`, D0 v137).
 */
export function clearance(target: Box, dock: Box, gap = 16, top = false) {
  const across = target.left < dock.right && target.right > dock.left
  if (!across) return 0
  if (top) {
    const over = target.top < dock.bottom + gap && target.bottom > dock.top
    return over ? Math.ceil(dock.bottom + gap - target.top) : 0
  }
  const under = target.bottom > dock.top - gap && target.top < dock.bottom
  return under ? Math.ceil(target.bottom - dock.top + gap) : 0
}

/** The card's box were it in the other corner of its side (left for right, right for left). */
export function mirrored(card: Box, width: number): Box {
  return { top: card.top, bottom: card.bottom, left: width - card.right, right: width - card.left }
}

/** Whether the card covers the target, or comes closer to it than `gap`. */
export function covers(target: Box, card: Box, gap = 16) {
  return (
    target.left < card.right + gap &&
    target.right > card.left - gap &&
    target.top < card.bottom + gap &&
    target.bottom > card.top - gap
  )
}

/**
 * Whether the card goes to the other corner of its side for the bubble's target (the owner on
 * 15 December 2026: the card never makes the page longer to sit under what it shows). A target
 * the card covers in the visitor's corner, and that the other corner leaves free, sends it
 * there; back in the visitor's corner when the target moves away. A target as large as a form
 * (more than half the screen's height, or most of its width) never moves it: its key gesture is
 * named by the bubble. `card` is the card where it is now (`dodged`: in the other corner).
 */
export function dodgeFor(
  target: Box,
  card: Box,
  screen: { width: number; height: number },
  dodged: boolean,
) {
  const large =
    target.bottom - target.top > screen.height / 2 ||
    target.right - target.left > screen.width * 0.6
  if (large) return false
  const own = dodged ? mirrored(card, screen.width) : card
  if (!covers(target, own)) return false
  return !covers(target, mirrored(own, screen.width))
}

/** Whether the element stays where it is as the page scrolls (a fixed bar, a sticky column). */
function pinned(element: HTMLElement) {
  for (let e: HTMLElement | null = element; e; e = e.parentElement) {
    const position = window.getComputedStyle(e).position
    if (position === 'fixed' || position === 'sticky') return true
  }
  return false
}

/**
 * The bubble's target under the guide's card in both corners of its side, once, as it becomes
 * the target: scrolled clear of the card where the page can scroll (X8's « Lever la
 * restriction »). The page is never made longer (the owner on 15 December 2026: the footer grew
 * under the card), never scrolled again as the visitor types, and a target that does not move
 * with the page is left to `liftOver`.
 */
export function scrollClear(target: HTMLElement, dock: Element | null, top = false) {
  if (!dock || pinned(target)) return
  const rect = target.getBoundingClientRect()
  const card = dock.getBoundingClientRect()
  if (rect.bottom - rect.top > window.innerHeight / 2) return
  const need = clearance(rect, card, 16, top)
  if (need === 0) return
  const root = document.scrollingElement ?? document.documentElement
  const max = Math.max(0, root.scrollHeight - window.innerHeight)
  const room = top ? window.scrollY : max - window.scrollY
  const by = Math.min(need, Math.max(0, room))
  if (by <= 0) return
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true
  window.scrollBy({ top: top ? -by : by, behavior: still ? 'auto' : 'smooth' })
}

/**
 * At phone width the card is a sheet over the page's bottom (D0 v120): the page gets the
 * sheet's height below its end, so that its last lines can be scrolled above it. Set once for
 * as long as the sheet is open, never taken back and given again as the target changes: the
 * page would jump as the visitor types (the owner on 15 December 2026). Gives the function that
 * takes the room back.
 */
export function roomUnderSheet(dock: HTMLElement | null): () => void {
  if (!dock) return () => undefined
  const body = document.body
  const was = body.style.paddingBottom
  const had = Number.parseFloat(window.getComputedStyle(body).paddingBottom) || 0
  let set = -1
  const size = () => {
    const box = dock.getBoundingClientRect()
    const room = Math.ceil(box.bottom - box.top)
    // Only ever more room while the sheet is open: less would move the page under the finger.
    if (room <= set) return
    set = room
    body.style.paddingBottom = `${had + room}px`
  }
  size()
  const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(size)
  sized?.observe(dock)
  return () => {
    sized?.disconnect()
    body.style.paddingBottom = was
  }
}

/** Whether the page shows what the step asks for (`shows`): its selector, outside the guide. */
export function showsOf(step: Pick<GuideStep, 'shows'>, root: ParentNode = document) {
  if (!step.shows) return true
  return [...root.querySelectorAll(step.shows)].some((e) => !e.closest(GUIDE))
}

/** The sample pieces the guide hands (`core`'s `pieces.ts`), by their name's key. */
const PIECE_NAMES = ['identity', 'address', 'bank', 'suitability', 'notice'] as const

/** When the guide measures its target against the card again, once a page has settled. */
const SETTLE_MS = [400, 1200] as const

/** How often the guide reads the file again while a step waits on it. */
const FILE_POLL_MS = 4000

/** How long a step shows validated before the guide follows the visitor to the next (`ahead`). */
export const FOLLOW_MS = 1200

/** How long after the last scroll event a scroll is taken as ended (`dodgeFor`). */
const SCROLL_END_MS = 200

/** The corner across from `corner` on its side: bottom right for bottom left, and back. */
export function otherSide(corner: GuideCorner): GuideCorner {
  const [v, h] = corner.split('-')
  return `${v}-${h === 'left' ? 'right' : 'left'}` as GuideCorner
}

/**
 * The page's fields the example names, outside the guide and every dialog: `name`. A field of a
 * side panel that leaves the page usable (`aria-modal="false"`) is named with its form,
 * `#form name` (BO-42's « Clore le point », `#bo42-close reason`, the replay after #1304): BO-42's
 * other panels hold a `reason` and a `value` the example must not fill.
 */
const fieldsNamed = (key: string) => {
  const [, form, name] = /^#([\w-]+) (.+)$/.exec(key) ?? []
  if (form && name)
    return [
      ...document.querySelectorAll<HTMLElement>(
        `#${CSS.escape(form)} [name="${CSS.escape(name)}"]`,
      ),
    ].filter((e) => !e.closest(OUTSIDE))
  return [...document.querySelectorAll<HTMLElement>(`[name="${CSS.escape(key)}"]`)].filter(
    (e) => !e.closest(GUIDE),
  )
}

/**
 * « Remplir avec un exemple » (DL-08, PRD 4.1 rule 2): the fields of the page shown, as the
 * visitor would type or tick them, so that the page's own state follows; it never submits, never
 * moves on. Answers the form it filled, for the mark « Guide · rempli avec l'exemple ».
 */
export async function fillExample(
  fields: Record<string, string | boolean>,
): Promise<HTMLElement | null> {
  // A choice first (« Saisir les informations »): the fields it opens are drawn, and their own
  // listeners set, only after it (J2, the replay of 8 December). Then every field, choices again
  // left as they are.
  const choices = fillFields(fields, true)
  if (choices.clicked) await drawn()
  const rest = fillFields(fields, false)
  // Then each field typed is left, as the visitor leaves it once typed: a page that saves a field
  // on leaving it saves (J3's amount, INV-50: « Continuer » waited for it, the replay after #1033).
  // React's `onBlur` listens to `focusout`; a controlled field has its typed value by then (an
  // `input` is a discrete event, its update drawn at once).
  for (const element of rest.typed)
    element.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  const form = rest.form ?? choices.form
  if (form) return form
  // Fields found outside any form (INV-79's choice already made): the page's main column.
  return choices.found || rest.found ? document.querySelector<HTMLElement>('main') : null
}

/** Where the pages passed during a run's step are kept for the tab (`gestureOf`). */
const PASSED_KEY = 'iv_guide_passed'

function passedOf(key: string): string[] {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(PASSED_KEY) ?? 'null') as {
      key?: string
      paths?: unknown
    } | null
    return kept?.key === key && Array.isArray(kept.paths)
      ? kept.paths.filter((p): p is string => typeof p === 'string')
      : []
  } catch {
    return []
  }
}

function keepPassed(key: string, paths: ReadonlySet<string>) {
  try {
    window.sessionStorage.setItem(PASSED_KEY, JSON.stringify({ key, paths: [...paths] }))
  } catch {
    // A tab that keeps nothing (private mode, full): the pages passed live until the next load.
  }
}

/** Two frames and a moment: what a click drew is on the page, its effects run. */
const drawn = () =>
  new Promise<void>((resolve) =>
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => window.setTimeout(resolve, 50)),
    ),
  )

function fillFields(fields: Record<string, string | boolean>, choices: boolean) {
  let form: HTMLElement | null = null
  let found = false
  let clicked = false
  const typed: HTMLElement[] = []
  for (const [name, value] of Object.entries(fields)) {
    for (const element of fieldsNamed(name)) {
      const choice =
        element instanceof HTMLInputElement &&
        (element.type === 'checkbox' || element.type === 'radio')
      if (choice !== choices) continue
      found = true
      if (element instanceof HTMLInputElement && choice) {
        const wanted = element.type === 'radio' ? element.value === value : value === true
        if (wanted !== element.checked && (element.type === 'checkbox' || wanted)) {
          element.click()
          clicked = true
        }
      } else if (element instanceof HTMLInputElement && element.type === 'hidden') {
        // A field that keeps its value in its own state (a list with a search, a phone): it
        // takes the value as a choice of its own, or not at all.
        element.dispatchEvent(new CustomEvent(FILL_EVENT, { detail: String(value) }))
      } else if (
        (element instanceof HTMLInputElement && element.type !== 'file') ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement
      ) {
        const proto = Object.getPrototypeOf(element) as object
        Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(element, String(value))
        element.dispatchEvent(new Event('input', { bubbles: true }))
        element.dispatchEvent(new Event('change', { bubbles: true }))
        typed.push(element)
      } else continue
      form ??= element.closest('form')
    }
  }
  return { form, found, clicked, typed }
}

/**
 * « Remplir avec un exemple » on a page that saves its blocks as they are typed (INV-41 to
 * INV-45): each block's values, given to the page's own state, which saves them as typing would.
 * Answers the page's main column, for the mark.
 */
export function fillBlocks(blocks: readonly { kind: string; data: Record<string, unknown> }[]) {
  for (const block of blocks)
    window.dispatchEvent(new CustomEvent(FILL_BLOCK_EVENT, { detail: block }))
  return document.querySelector<HTMLElement>('main')
}

/**
 * « Déposer l'exemple » (D0 v120): the sample piece put in the page's file field, as the visitor
 * would choose it; the page's own upload files it.
 */
export async function depositPiece(kind: string, name: string): Promise<boolean> {
  // A card's: the zone the bubble shows (its back, once the front is filed); else the page's
  // first file field.
  const zone = TWO_SIDES.includes(kind) ? dropZone() : null
  const input = (zone && fileOf(zone)) ?? fileAsked()
  if (!input) return false
  try {
    const response = await fetch('/parcours/piece', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind }),
    })
    if (!response.ok) return false
    const file = new File([await response.blob()], `${name}.pdf`, { type: 'application/pdf' })
    const chosen = new DataTransfer()
    chosen.items.add(file)
    input.files = chosen.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  } catch {
    return false
  }
}

async function move(body: object): Promise<{
  step?: number
  href?: string | null
  validated?: boolean | null
  ahead?: number
} | null> {
  try {
    const response = await fetch('/parcours/etape', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    return response.ok ? ((await response.json()) as { step?: number; href?: string | null }) : null
  } catch {
    return null
  }
}

/** The banner's journey row (DL-05) and the guide's layer of the page. */
export function JourneyGuide({
  play,
  audience,
  locale,
}: {
  play: GuidePlay
  audience: Audience
  locale: Locale
}) {
  const pathname = usePathname()
  const router = useRouter()
  const sheet = useMedia(dialogSheetMedia)
  const [step, setStep] = useState(play.step)
  const [reached, setReached] = useState(0)
  const [folded, setFolded] = useState(false)
  const [hidden, setHidden] = useState(false)
  // SalesforceFeed (D0 v133): open beside the card on a desktop, a strip on the phone's sheet.
  const [crmFold, setCrmFold] = useState<boolean | null>(null)
  const [offer, setOffer] = useState(false)
  const [relay, setRelay] = useState<{ kind: 'app' | 'role'; href: string } | null>(null)
  const [ended, setEnded] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [mail, setMail] = useState(false)
  // D0 v137: the guide's corner, kept for the run; a move said once, politely.
  // Not chosen yet, the card starts at the top right of a desk (`DEFAULT_CORNER`) and the phone's
  // sheet at the bottom (the owner on 16 December 2026).
  const [kept, setCorner] = useState<GuideCorner | undefined>(play.corner)
  const corner: GuideCorner = kept ?? (sheet ? PHONE_CORNER : DEFAULT_CORNER)
  const [moved, setMoved] = useState('')
  const modal = useModalOpen()
  const [busy, setBusy] = useState(false)
  // D0 v129: the move or the end not recorded; « Réessayer » sends it again.
  const [failed, setFailed] = useState(false)
  const [startFailed, setStartFailed] = useState<string[]>([])
  const [target, setTarget] = useState<{ el: HTMLElement; text: Bubble } | null>(null)
  const [others, setOthers] = useState(play.others)
  // A step done on its file (PRD 4.1, rule 3): as `core` read it, then read again while it waits.
  const [fileDone, setFileDone] = useState(play.validated === true)
  // The step the file already reached without a relay (`core`'s `ahead`), or the next step's page
  // reached on the screen: the guide follows the visitor there on its own (the owner on
  // 15 December 2026, « le widget du guide se met à jour en live »).
  const [ahead, setAhead] = useState(play.ahead ?? 0)
  // The card in the other corner of its side, for a target it would cover (`dodgeFor`).
  const [dodge, setDodge] = useState(false)
  // The corner the card is in as the target changes: its measured box is the mirrored one.
  const dodgeNow = useRef(false)
  // Whether the page shows the fields the example fills, and a piece it asks: « Remplir avec un
  // exemple » and « Déposer l'exemple » are offered only then (the owner on 15 December 2026).
  const [fillShown, setFillShown] = useState(false)
  // The page « Remplir avec un exemple » filled, and the form it marked; the page whose piece
  // was deposited, and how many times (a card's back takes the sample again).
  const [filled, setFilled] = useState<{ path: string; form: HTMLElement | null } | null>(null)
  const [deposited, setDeposited] = useState<{ path: string; times: number } | null>(null)
  // Whether the page still has a file field for the sample (`fileAsked`), measured with the bubble.
  const [asked, setAsked] = useState(true)
  const box = useMailbox(mail, locale)
  // The top bar's DemoMailButton opens this window in a journey (D0 v164).
  const mailId = useId()
  useMailboxOpener(mail, () => setMail(true), mailId)
  const current = play.steps[step - 1]
  const next = play.steps[step]
  const offering = offer && Boolean(next?.relay)
  const last = step === play.steps.length
  // The next step played by the same profile in the same application: no relay to offer.
  const sameSeat = Boolean(
    current && next && next.app === current.app && next.profile === current.profile,
  )

  useEffect(() => {
    setReached(reachedOf(play.run))
    setCorner(play.corner)
    try {
      setHidden(window.sessionStorage.getItem(HIDDEN_KEY) === play.run)
    } catch {
      setHidden(false)
    }
  }, [play.run, play.corner])

  const reach = useCallback(() => {
    keepReached(play.run, step)
    setReached(step)
  }, [play.run, step])

  // Validated on the state of the screen: the step's page is open (with what it must show, or
  // after the click it asks for), or was during this step.
  const here = current ? reaches(current, pathname) : false
  // The pages passed during the run's step (`gestureOf`), kept for the tab across a reload: none
  // of them is pointed again from a page of the step.
  const passed = useRef<{ key: string; paths: Set<string> }>({ key: '', paths: new Set() })
  useEffect(() => {
    const key = `${play.run}:${step}`
    if (passed.current.key !== key) passed.current = { key, paths: new Set(passedOf(key)) }
    passed.current.paths.add(pathname)
    keepPassed(key, passed.current.paths)
  }, [play.run, step, pathname])
  const done = reached === step
  useEffect(() => {
    if (!current || !here || done) return
    if (current.clicks) {
      const selector = current.clicks
      const onClick = (event: MouseEvent) => {
        const hit = event.target instanceof Element ? event.target.closest(selector) : null
        if (hit && !hit.closest(GUIDE)) reach()
      }
      document.addEventListener('click', onClick, true)
      return () => document.removeEventListener('click', onClick, true)
    }
    if (showsOf(current)) {
      reach()
      return
    }
    const watch = new MutationObserver(() => {
      if (showsOf(current)) reach()
    })
    watch.observe(document.body, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [current, here, done, reach])
  const validated = current?.file ? fileDone : done

  // The file read again while its step waits, from its page or any other, every few seconds
  // while the page is shown: the guide moves on when the order is signed, whatever path led there.
  // Done, it is read on while the next step is played in the same seat: the visitor goes on in
  // the page, and the guide follows (`ahead`). Read again at once as the page changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page is read at once
  useEffect(() => {
    if (!current?.file || (fileDone && !sameSeat)) return
    let stop = false
    const read = async () => {
      if (document.visibilityState === 'hidden') return
      const read = await move({ check: true })
      if (stop || read?.step !== step) return
      if (read.validated === true) setFileDone(true)
      if (typeof read.ahead === 'number' && read.ahead > step) setAhead(read.ahead)
    }
    void read()
    const timer = window.setInterval(read, FILE_POLL_MS)
    return () => {
      stop = true
      window.clearInterval(timer)
    }
  }, [current, fileDone, sameSeat, step, pathname])

  // A step whose pages still name an id its file had not when the page loaded (`/:order`): read
  // again as the address changes, so its example and its gesture find the page.
  // `core` gives such a step no page to reach (`^$`) and drops its examples (`stepsFor`).
  const unresolved = Boolean(
    current &&
      (current.reach === '^$' ||
        [current.reach, ...(current.examples ?? []).map((e) => e.page)].some((p) =>
          /\/:[a-z]+/.test(p),
        )),
  )
  // While it is read again, the step points nothing: its page and its example come with the
  // answer, the gesture of the step before them would lead astray (J2's identity page, its
  // « Continuer » pointed for the seconds the refresh took, before « Remplir avec un exemple »;
  // the replay after #1033). New steps, or the time up, end the wait.
  const [refreshing, setRefreshing] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new step object is the answer
  useEffect(() => {
    setRefreshing(false)
  }, [current])
  useEffect(() => {
    if (!unresolved || !pathname) return
    setRefreshing(true)
    router.refresh()
    const up = window.setTimeout(() => setRefreshing(false), REFRESH_WAIT_MS)
    return () => window.clearTimeout(up)
  }, [unresolved, pathname, router])

  // The example of the page shown, when the step has one (DL-08).
  const example = current?.examples?.find((e) => {
    try {
      return new RegExp(e.page).test(pathname)
    } catch {
      return false
    }
  })
  const fillPage = async () => {
    if (!example?.fields && !example?.blocks) return
    // A page that saves its blocks as typed may hold a field no block names (INV-41's « autre
    // nationalité »): the blocks, then the fields.
    const blocks = example.blocks ? fillBlocks(example.blocks) : null
    const form = (example.fields ? await fillExample(example.fields) : null) ?? blocks
    // A page of the step without the example's fields (PAR-62's other pages, under one pathname):
    // nothing is filled, and the button stays for the page that has them.
    if (!form) return
    if (getComputedStyle(form).position === 'static') form.style.position = 'relative'
    setFilled({ path: pathname, form })
    // A form may drop a piece its filled fields no longer match (BO-82's notice, on another fund):
    // the sample is offered again, whichever button came first.
    setDeposited(null)
  }
  const pieceKind = example?.piece?.kind
  const pieceName =
    pieceKind && (PIECE_NAMES as readonly string[]).includes(pieceKind)
      ? tx(`ui.guide.piece.${pieceKind as (typeof PIECE_NAMES)[number]}`, locale)
      : ''
  const deposit = async () => {
    if (!example?.piece || !pieceName) return
    if (await depositPiece(example.piece.kind, pieceName))
      setDeposited((was) => ({
        path: pathname,
        times: was?.path === pathname ? was.times + 1 : 1,
      }))
  }
  // DL-10's notice: an e-mail arrived for the file's client, the way into their account.
  const unread = (box.lines ?? []).filter(box.isNew)
  // PRD 6.4: the run's client is entered by the mailbox. Arrived signed out on their step, the
  // guide opens it once, on the e-mail that brings the code; closed, it stays closed. With every
  // e-mail opened already (the e-mail's link brought the visitor here, in a new tab), it stays
  // closed: opened again on the same e-mail, it sent the visitor round (the review of 16 December
  // 2026).
  const clientStep = current?.profile === RUN_CLIENT && pathname === '/connexion' ? step : 0
  const [opened, setOpened] = useState(0)
  const [mailFirst, setMailFirst] = useState(false)
  const anyNew = unread.length > 0
  useEffect(() => {
    if (!clientStep || validated || opened === clientStep || !anyNew) return
    setOpened(clientStep)
    setMailFirst(true)
    setMail(true)
  }, [clientStep, validated, opened, anyNew])
  const notice =
    current?.profile === RUN_CLIENT && !validated && unread[0]
      ? { to: unread[0].to, subject: unread[0].subject }
      : undefined

  // The bubble on the step's gesture, while the step waits for it; found again as the page
  // changes (an answer that brings its sources). On a form the step's example fills, it invites
  // to fill the page, then, once filled, to submit it (PRD 4.1 rule 2: one bubble, never one per
  // field).
  const filledHere = filled?.path === pathname
  useEffect(() => {
    setTarget(null)
    setFillShown(false)
    if (!current || validated || hidden || folded || modal || refreshing) return
    let frame = 0
    const find = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => {
          const { el, form, filled, ask } = stepGesture({
            step: current,
            ...(next ? { next } : {}),
            ...(example ? { example } : {}),
            filledHere,
            here,
            audience,
            // A reading of a group's journey writes nothing: it guesses no button (PRD 6.6).
            play: play.kind === 'play' && !play.reading,
            seen: passed.current.paths,
          })
          const text = bubbleOf(current, el, { form, filledHere: filled, here, ask })
          setTarget((was) => (was?.el === el && was.text === text ? was : el ? { el, text } : null))
          setAsked(pieceAsked())
          setFillShown(exampleShown(example))
        })
      })
    }
    find()
    const watch = new MutationObserver(find)
    // A button set free in place moves it on too (INV-49's « Continuer » once the key
    // information document is opened, the replay after #1023): no node is added for it.
    watch.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ['disabled', 'aria-disabled'],
    })
    // A field answered by hand moves the bubble on (INV-106's radio): no node is added for it.
    document.addEventListener('change', find, true)
    return () => {
      watch.disconnect()
      document.removeEventListener('change', find, true)
      window.cancelAnimationFrame(frame)
    }
  }, [
    current,
    next,
    audience,
    validated,
    hidden,
    folded,
    modal,
    here,
    play.kind,
    play.reading,
    example,
    filledHere,
    refreshing,
  ])

  // The pill never over what a modal window asks (`liftOverModal`), measured again as the window
  // changes (a document read brings « Document suivant ») or the screen changes size.
  useEffect(() => {
    if (!modal) return
    const dock = document.querySelector<HTMLElement>('.iv-guidedock')
    const top = isTop(corner)
    let back = liftOverModal(dock, top)
    let frame = 0
    const again = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        back()
        back = liftOverModal(dock, top)
      })
    }
    const watch = new MutationObserver(again)
    watch.observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ['disabled', 'aria-disabled', 'hidden'],
    })
    window.addEventListener('resize', again)
    return () => {
      watch.disconnect()
      window.removeEventListener('resize', again)
      window.cancelAnimationFrame(frame)
      back()
    }
  }, [modal, corner])

  // The card never over a target the page pins at the bottom of the screen: a click there would
  // reach the card. Measured again as the window changes size, as the page scrolls, once the
  // page has settled, and
  // as the card changes corner. A card in a top corner is never lifted: its `bottom` would
  // stretch it down to the target.
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again once the card moved
  useEffect(() => {
    if (!target || isTop(corner)) return
    return keepLifted(target.el, document.querySelector<HTMLElement>('.iv-guidedock'))
  }, [target, corner, dodge])

  // The target never under the card: a click on it would reach the card. The card goes to the
  // other corner of its side when that one leaves the target free (`dodgeFor`), measured as the
  // target is found, once the page has settled, as the window changes size and once a scroll
  // ends (never during it: the card would hop as the page goes by). Never by making the page
  // longer (the owner on 15 December 2026). At phone width, the sheet's room is the page's.
  useEffect(() => {
    if (!target || sheet) {
      dodgeNow.current = false
      setDodge(false)
      return
    }
    const dock = document.querySelector<HTMLElement>('.iv-guidedock')
    if (!dock) return
    let dodged = dodgeNow.current
    const measure = () => {
      const turn = dodgeFor(
        target.el.getBoundingClientRect(),
        dock.getBoundingClientRect(),
        { width: document.documentElement.clientWidth, height: window.innerHeight },
        dodged,
      )
      dodged = turn
      dodgeNow.current = turn
      setDodge(turn)
    }
    measure()
    let first = true
    const settled = SETTLE_MS.map((ms) =>
      window.setTimeout(() => {
        measure()
        // Covered in both corners: scrolled clear once, where the page can scroll.
        if (first && !dodged) scrollClear(target.el, dock, isTop(corner))
        first = false
      }, ms),
    )
    let quiet = 0
    const scrolled = (event: Event) => {
      if (event.target instanceof Node && dock.contains(event.target)) return
      window.clearTimeout(quiet)
      quiet = window.setTimeout(measure, SCROLL_END_MS)
    }
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', scrolled, { capture: true, passive: true })
    return () => {
      for (const t of settled) window.clearTimeout(t)
      window.clearTimeout(quiet)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', scrolled, { capture: true })
    }
  }, [target, corner, sheet])

  // The sheet's room under the page, for as long as it is open (`roomUnderSheet`).
  useEffect(() => {
    if (!sheet || hidden || folded || modal) return
    return roomUnderSheet(document.querySelector<HTMLElement>('.iv-guidedock'))
  }, [sheet, hidden, folded, modal])
  // At phone width, a target under the sheet as it becomes the target: scrolled clear once.
  useEffect(() => {
    if (!target || !sheet) return
    const timer = window.setTimeout(
      () => scrollClear(target.el, document.querySelector('.iv-guidedock'), isTop(corner)),
      SETTLE_MS[0],
    )
    return () => window.clearTimeout(timer)
  }, [target, sheet, corner])

  const moveGuide = (to: GuideCorner) => {
    setCorner(to)
    keepCorner(play.run, to)
    const at = sheet ? (isTop(to) ? 'top' : 'bottom') : to
    setMoved(
      fill(tx('ui.guide.place.moved', locale), { where: tx(`ui.guide.place.at.${at}`, locale) }),
    )
  }

  const hide = (on: boolean) => {
    setHidden(on)
    try {
      if (on) window.sessionStorage.setItem(HIDDEN_KEY, play.run)
      else window.sessionStorage.removeItem(HIDDEN_KEY)
    } catch {
      // Shown again on the next page.
    }
  }

  const forward = useCallback(async () => {
    if (busy || !next) return
    setBusy(true)
    const moved = await move({ step: step + 1 })
    setBusy(false)
    if (!moved?.step) {
      setOffer(false)
      setFailed(true)
      return
    }
    setFailed(false)
    if (next.app !== audience) setRelay({ kind: 'app', href: moved.href ?? '' })
    else if (current && next.profile !== current.profile)
      setRelay({ kind: 'role', href: moved.href ?? '' })
    else {
      setOffer(false)
      setFileDone(false)
      setStep(moved.step)
      // The next step's pages name the run's ids (`:order`) as the server knew them when this
      // page loaded: the order the step before created is read again (J1, step 2).
      router.refresh()
    }
  }, [busy, next, step, audience, current, router])

  // The guide moves on its own to where the visitor already is (`ahead`), after a moment that
  // shows the step validated; never through a relay, which stays offered (PRD 4.2).
  const jump = useCallback(
    async (to: number) => {
      setBusy(true)
      const moved = await move({ step: to })
      setBusy(false)
      setAhead(0)
      if (!moved?.step) return
      setFailed(false)
      setOffer(false)
      setFileDone(false)
      setStep(moved.step)
      router.refresh()
    },
    [router],
  )
  useEffect(() => {
    if (ahead <= step || busy || offering || ended) return
    const timer = window.setTimeout(() => void jump(ahead), FOLLOW_MS)
    return () => window.clearTimeout(timer)
  }, [ahead, step, busy, offering, ended, jump])
  // A step done on the screen, the next one's page reached in the same seat: the guide follows
  // (an exploration's « Ouvrir un relevé » opened before « Étape suivante »). A step that waits
  // on its file is followed on the file only (`core` refuses the move until it is done).
  useEffect(() => {
    if (!current || current.file || !next || !sameSeat || play.reading) return
    if (next.app !== audience || !reaches(next, pathname) || reaches(current, pathname)) return
    setAhead((was) => Math.max(was, step + 1))
  }, [current, next, sameSeat, play.reading, audience, pathname, step])

  const finish = async () => {
    setBusy(true)
    const result = await move({ end: true })
    setBusy(false)
    setFailed(!result)
    if (result) setEnded(true)
  }

  const onNext = () => {
    if (!validated || busy) return
    if (last) return void finish()
    // A relay is offered, never forced (PRD 4.2): another application or another role.
    if (next?.relay) setOffer(true)
    else void forward()
  }

  const leave = async () => {
    await move({ leave: true })
    window.location.assign(play.links.home)
  }

  const toggleOthers = (on: boolean) => {
    setOthers(on)
    void fetch('/parcours/autres', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ on }),
    })
      .then((response) => {
        if (!response.ok) throw new Error('refused')
        router.refresh()
      })
      .catch(() => setOthers(!on))
  }

  const items: GuideMenuItem[] = [
    { icon: 'visibility-off', label: tx('ui.guide.menu.hide', locale), onSelect: () => hide(true) },
    {
      icon: 'flag',
      label: tx('ui.guide.menu.progress', locale),
      onSelect: () => window.location.assign(play.links.seen),
    },
    ...(play.video
      ? [
          {
            icon: 'play' as const,
            label: tx('ui.guide.menu.video', locale),
            onSelect: () => window.location.assign(`${play.links.home}${VIDEO_HASH}`),
          },
        ]
      : []),
  ]

  // « Envoyer ce parcours à un collègue » (PRD 4.4): the catalogue on this journey's card.
  const share = async () => {
    const href = `${play.links.home}#parcours-${play.journey}`
    if (typeof navigator.share === 'function') {
      await navigator.share({ title: play.title, url: href }).catch(() => undefined)
      return false
    }
    try {
      await navigator.clipboard.writeText(href)
      return true
    } catch {
      return false
    }
  }

  const follow = async (f: GuideFollowUp) => {
    setStartFailed((was) => was.filter((id) => id !== f.id))
    if (!(await startJourney(f.id, f.entry))) setStartFailed((was) => [...was, f.id])
  }

  if (!current) return null
  const crm = play.steps.some((s) => s.crm?.length) ? play.steps.map((s) => s.crm ?? []) : null
  return (
    <>
      <DemoBanner
        journey={{
          name: play.title,
          // The card's count: a relay offered is drawn on the step it hands over to (the banner
          // said « Étape 3 sur 8 » over a card at 4: the review of 16 December 2026).
          step: offering && next ? step + 1 : step,
          steps: play.steps.length,
          who: play.who,
          onLeave: () => setLeaving(true),
        }}
        locale={locale}
      />
      {!hidden && <JourneyFrame />}
      {!hidden && target && (
        <GuideBubble
          key={`${step}-${pathname}`}
          target={target.el}
          text={
            target.text === 'step'
              ? current.bubble && elsewhere(target.el)
                ? current.bubble
                : current.label
              : fill(tx(`ui.guide.bubble.${target.text}`, locale), { step: current.label })
          }
          locale={locale}
        />
      )}
      <GuideDock
        pill={hidden || folded || modal}
        corner={dodge ? otherSide(corner) : corner}
        sheet={sheet}
        announce={moved}
      >
        {!hidden && crm && !(sheet && (folded || modal)) && (
          <SalesforceFeed
            step={step}
            updates={crm}
            folded={sheet ? (crmFold ?? true) : folded || modal || Boolean(crmFold)}
            sheet={sheet}
            onFold={setCrmFold}
            locale={locale}
          />
        )}
        {hidden ? (
          <GuideShowPill onShow={() => hide(false)} locale={locale} />
        ) : (
          <GuideCard
            journey={play.title}
            // A relay offered is drawn on the step it hands over to (D0 v120, « Relais proposé »):
            // its count, its instruction, the step after it; nothing moves until the visitor goes.
            step={offering && next ? step + 1 : step}
            steps={play.steps.map((s) => s.label)}
            instruction={offering && next ? next.instruction : current.instruction}
            validated={validated}
            status={current.done || tx('ui.guide.validated', locale)}
            relay={
              offering && next?.relay
                ? {
                    ...next.relay,
                    onGo: () => void forward(),
                    onLater: () => setOffer(false),
                  }
                : undefined
            }
            newMail={box.unread}
            {...(notice ? { notice } : {})}
            {...((example?.fields || example?.blocks) && (fillShown || filled?.path === pathname)
              ? { example: { done: filled?.path === pathname, onFill: fillPage } }
              : {})}
            {...(example?.piece && pieceName && offered(deposited, pathname, target?.text, asked)
              ? {
                  piece: {
                    name: pieceName,
                    onDeposit: () => void deposit(),
                    ...(pieceKind === 'notice'
                      ? { hint: tx('ui.guide.piece.notice.text', locale) }
                      : {}),
                  },
                }
              : {})}
            last={last}
            failed={failed ? { onRetry: () => void (last ? finish() : forward()) } : undefined}
            folded={folded || modal}
            sheet={sheet}
            place={{ corner, onMove: moveGuide }}
            menu={{
              items,
              others: { on: others, onToggle: toggleOthers },
              after: [
                {
                  icon: 'logout',
                  label: tx('ui.guide.menu.leave', locale),
                  onSelect: () => setLeaving(true),
                },
              ],
            }}
            onFold={setFolded}
            onNext={onNext}
            onMailbox={() => setMail(true)}
            locale={locale}
          />
        )}
      </GuideDock>
      {filled?.path === pathname &&
        filled.form?.isConnected &&
        createPortal(<GuideFilled locale={locale} />, filled.form)}
      {relay?.kind === 'app' && next && (
        <AppRelay
          from={audience}
          to={next.app}
          who={next.relay?.who ?? next.face.name}
          onDone={() => postTo(relay.href, { corner })}
          locale={locale}
        />
      )}
      {relay?.kind === 'role' && next && (
        <RoleRelay
          from={current.face}
          to={next.face}
          onDone={() => postTo(relay.href, { corner })}
          locale={locale}
        />
      )}
      <MailboxWindow
        open={mail}
        first={mailFirst}
        free={false}
        onClose={() => {
          setMail(false)
          setMailFirst(false)
        }}
        lines={box.lines}
        isNew={box.isNew}
        onOpened={box.markOpened}
        id={mailId}
        list={box.list}
        onRetry={box.retry}
        locale={locale}
      />
      <GuideLeave
        open={leaving}
        step={step}
        onCancel={() => setLeaving(false)}
        onLeave={() => void leave()}
        locale={locale}
      />
      <JourneyEnd
        open={ended}
        onClose={() => {
          setEnded(false)
          router.refresh()
        }}
        kind={play.kind}
        title={play.title}
        seen={play.seen}
        next={play.next.map((f) => ({
          kind: f.kind,
          title: f.title,
          meta: f.meta,
          failed: startFailed.includes(f.id),
          onStart: () => void follow(f),
        }))}
        free={play.free}
        stamp={play.stamp}
        onShare={share}
        onHome={() => window.location.assign(play.links.home)}
        locale={locale}
      />
    </>
  )
}
