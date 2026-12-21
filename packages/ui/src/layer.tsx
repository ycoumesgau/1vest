'use client'

// The layer of the kit's modals (D0 v29): where a modal is drawn, what it holds of the page (the
// focus, `inert`, the scroll), and how it closes. Shared by the modals of
// `feedback` (Dialog, BottomSheet, HelpPanel, SidePanel, TermHelp's sheet) and `viewer` (the
// full-screen DocumentViewer); not part of the kit's public API.

import {
  createContext,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { createPortal } from 'react-dom'
import { claimInert, focusableSelector, tabLoop } from './helpers'

/**
 * Tab inside a modal: it loops from the last stop to the first and back. When the focus is on
 * what Tab does not reach (a heading given the focus, `tabIndex={-1}`, or a control outside the
 * modal), the next stop is the modal's one that follows it in the page's order, looping round.
 */
export function trapTab(event: KeyboardEvent, node: HTMLElement | null) {
  // A modal inside another: the inner one, whose listener comes first, has already moved it.
  if (event.defaultPrevented) return
  const list = Array.from(node?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])
  const first = list[0]
  const last = list[list.length - 1]
  if (!node || !first || !last) return
  const active = document.activeElement ?? document.body
  const index = list.indexOf(active as HTMLElement)
  let next: HTMLElement | undefined
  if (index >= 0) {
    const to = tabLoop(index, list.length, event.shiftKey)
    next = to === undefined ? undefined : list[to]
  } else {
    const after = list.findIndex(
      (item) => active.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING,
    )
    next = event.shiftKey
      ? (list[(after < 0 ? list.length : after) - 1] ?? last)
      : (list[after] ?? first)
  }
  if (!next) return
  event.preventDefault()
  next.focus()
}

/** A modal that holds the page: its layer, its scrim, and what held the focus as it opened. */
type Hold = {
  layer: HTMLElement
  scrim: { current: HTMLElement | null }
  /** The scrim as it was held: a closing modal's ref is already cleared when it lets go. */
  held: HTMLElement | null
  opener: { current: HTMLElement | null }
}

/** The modals open, in the order they opened (the last is on top), and what they made inert. */
const holds: Hold[] = []
const claimed = new Map<Element, () => void>()
let watcher: MutationObserver | undefined
/**
 * Brings the page to what the open modals ask (D0 v29): `<html>` carries `iv-scroll-lock`; every
 * child of a modal's root but its layer is `inert`, and so is every modal under the top one. The
 * count of `inert` is shared with the drawer (`claimInert`), and an element the page had made
 * inert itself is left as it is. The toasts' layer (`[data-iv-toasts]`) stays out of it: a toast
 * raised under a modal is still read. While a modal is open, an element
 * added to the root later (a region mounted after) is made inert too. The demonstration banner
 * is part of the page: it scrolls away with it, and a modal covers it like the rest (the owner's
 * choice, 27/11/2026; the sheet no longer pins it since D0 v46).
 */
function settle() {
  const top = holds[holds.length - 1]
  const want = new Set<Element>()
  for (const hold of holds) {
    for (const node of Array.from(hold.layer.parentElement?.children ?? []))
      if (node !== hold.layer && !node.hasAttribute('data-iv-toasts')) want.add(node)
    if (hold !== top && hold.scrim.current) want.add(hold.scrim.current)
  }
  for (const [node, release] of Array.from(claimed))
    if (!want.has(node)) {
      claimed.delete(node)
      release()
    }
  for (const node of want) if (!claimed.has(node)) claimed.set(node, claimInert(node))
  document.documentElement.classList.toggle('iv-scroll-lock', holds.length > 0)
  watcher?.disconnect()
  watcher = undefined
  if (holds.length === 0 || typeof MutationObserver === 'undefined') return
  watcher = new MutationObserver(settle)
  for (const root of new Set(holds.map((hold) => hold.layer.parentElement)))
    if (root) watcher.observe(root, { childList: true })
}

/** Whether this scrim is the top modal's: only that one answers Escape and Tab. */
export function onTop(scrim: HTMLElement | null) {
  const top = holds[holds.length - 1]
  return Boolean(scrim && top && top.scrim.current === scrim)
}

/**
 * Holds the page for a modal, and returns what lets it go. Letting go comes in React's commit,
 * before a modal that opens in the same commit takes its own opener: with `restore`, the focus
 * then goes back to this modal's opener if it was lost (in the modal, or on the body, where a
 * removed element leaves it), so the next modal finds it there. A modal opened from inside this
 * one and still open takes this one's opener, since its own goes away.
 */
function holdPage(hold: Hold, restore: boolean): () => void {
  holds.push(hold)
  settle()
  return () => {
    const at = holds.indexOf(hold)
    if (at >= 0) holds.splice(at, 1)
    for (const other of holds)
      if (other.opener.current && hold.held?.contains(other.opener.current))
        other.opener.current = hold.opener.current
    settle()
    if (!restore) return
    const opener = hold.opener.current
    const active = document.activeElement
    const lost = !active || active === document.body || Boolean(hold.held?.contains(active))
    if (lost && opener?.isConnected) opener.focus()
  }
}

/**
 * Where a modal of the kit is drawn (D0 v29): its scrim (`iv-scrim--modal`) covers the window, so
 * it is mounted in a layer at the end of the nearest `.iv-app` (whose theme it takes), out of any
 * parent with a `transform`, a `filter` or `contain` (a ConfirmCard in reading is a container),
 * which would hold it. Before the layer is found, on the server and for the first opening, only
 * an empty anchor is drawn in place. `opener` is what held the focus as the modal opened, taken
 * before the page turns inert; `scrim` goes on the modal's scrim. With `restore`, closing gives
 * the focus back to `opener` (a Dialog, a BottomSheet; the help gives it back to its own link).
 */
export function useModalLayer(open: boolean, restore = true) {
  const anchor = useRef<HTMLSpanElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const scrim = useRef<HTMLDivElement>(null)
  const [layer, setLayer] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!open || layer) return
    const root = anchor.current?.closest<HTMLElement>('.iv-app') ?? document.body
    let found = root.querySelector<HTMLElement>(':scope > [data-iv-modals]')
    if (!found) {
      found = document.createElement('div')
      found.setAttribute('data-iv-modals', '')
      root.append(found)
    }
    setLayer(found)
  }, [open, layer])
  useLayoutEffect(() => {
    if (!open || !layer) return
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    return holdPage({ layer, scrim, held: scrim.current, opener }, restore)
  }, [open, layer, restore])
  return {
    ready: open && layer !== null,
    scrim,
    place: (node: ReactNode) => (layer ? createPortal(node, layer) : <span hidden ref={anchor} />),
  }
}

/**
 * The modal behaviour shared by Dialog and BottomSheet: the focus moves in, stays in (Tab
 * cycles), Escape closes; only the top modal answers its keys. The layer gives the focus back to
 * the control that opened it.
 */
export function useModal(
  open: boolean,
  onClose: () => void,
  scrim: { current: HTMLElement | null },
  /**
   * What takes the focus as the modal opens, inside it: a selector, or a function of the modal;
   * by default its first focusable control.
   */
  first?: string | ((modal: HTMLElement) => HTMLElement | null),
) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  // Read as it opens only: a new `first` (an inline function) never pulls the focus back.
  const wanted = useRef(first)
  wanted.current = first
  useEffect(() => {
    if (!open) return
    const node = ref.current
    const pick = wanted.current
    const start = !node
      ? undefined
      : typeof pick === 'function'
        ? pick(node)
        : pick
          ? node.querySelector<HTMLElement>(pick)
          : undefined
    ;(start ?? node?.querySelector<HTMLElement>(focusableSelector) ?? node)?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (!onTop(scrim.current)) return
      if (event.key === 'Escape') {
        // Already taken by a help sheet open inside this modal: Escape closes that one only.
        if (event.defaultPrevented) return
        event.stopPropagation()
        close.current()
      } else if (event.key === 'Tab') trapTab(event, ref.current)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, scrim])
  return ref
}

/**
 * Whether a media query matches: read at once in the browser, so a modal opens in its form, and
 * false on the server (the server snapshot), so hydration matches what the server drew.
 */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (change) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', change)
      return () => media.removeEventListener('change', change)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/**
 * The browser's « Retour » closes a reading modal (D0 v33 SidePanel, D0 v34 full-screen viewer)
 * instead of leaving the page: opening adds an entry to the history, « Retour » takes it off and
 * closes the modal on top only; a modal closed otherwise (Escape, « Fermer », the scrim) takes its
 * entry off itself, so the history is as it was. The page stays mounted behind, with what was
 * typed.
 *
 * One record for every modal of the page, in the order they opened, each with the address and
 * the length of the history once its entry was added. A `popstate` that lands on a modal's entry
 * closes those above it; one that lands before them all closes them all, unless the history grew
 * and the address changed: that is a link to an anchor followed forward, not « Retour », and it
 * closes nothing. A modal closed otherwise goes back only if its entry is still the current one (its
 * mark, or the history as long as it left it at the same address, when a framework rewrote the
 * state): after a link followed from inside it, pushed or replaced, it leaves the history alone. While its own « Retour » is on the way
 * (asynchronous in a browser), a modal opened next waits for it before adding its entry.
 */
type Entry = { key: number; len: number; href: string; close: () => void }
const opened: Entry[] = []
const waiting: Array<() => void> = []
let ownBacks = 0
let fallback: ReturnType<typeof setTimeout> | undefined
let listening = false

function flush() {
  ownBacks = 0
  clearTimeout(fallback)
  for (const add of waiting.splice(0)) add()
}

function onPop() {
  if (ownBacks > 0) {
    ownBacks--
    if (ownBacks === 0) flush()
    return
  }
  const top = opened[opened.length - 1]
  if (!top) return
  const here = (window.history.state as { ivModal?: number } | null)?.ivModal
  const at = opened.findIndex((entry) => entry.key === here)
  // Not on a modal's entry: forward to an anchor (the history longer, another address) closes
  // nothing; back before them all, even to another address, closes them all.
  if (at === -1 && window.history.length > top.len && window.location.href !== top.href) return
  for (const entry of opened.splice(at + 1).reverse()) entry.close()
}

// Unique across a reload too, while the history still holds the entries of the page before.
let nextKey = Date.now()
/**
 * `again`: a new value adds the modal's entry again (a « Retour » that asks a question first,
 * and whose answer may keep the modal open: D0 v74).
 */
export function useBackCloses(open: boolean, onClose: () => void, again = 0) {
  const close = useRef(onClose)
  close.current = onClose
  // biome-ignore lint/correctness/useExhaustiveDependencies: `again` adds the entry once more
  useEffect(() => {
    if (!open || typeof window === 'undefined') return
    const entry: Entry = { key: nextKey++, len: 0, href: '', close: () => close.current() }
    let added = false
    let gone = false
    const add = () => {
      if (gone) return
      window.history.pushState({ ...(window.history.state ?? {}), ivModal: entry.key }, '')
      entry.len = window.history.length
      entry.href = window.location.href
      if (!listening) window.addEventListener('popstate', onPop)
      listening = true
      opened.push(entry)
      added = true
    }
    if (ownBacks > 0) waiting.push(add)
    else add()
    return () => {
      gone = true
      if (!added) return
      const index = opened.indexOf(entry)
      if (index === -1) return // « Retour » closed it: its entry is already off.
      const top = index === opened.length - 1
      opened.splice(index, 1)
      const here = (window.history.state as { ivModal?: number } | null)?.ivModal
      const current =
        here === entry.key ||
        (window.history.length === entry.len &&
          window.location.href === entry.href &&
          !opened.some((other) => other.key === here))
      if (!top || !current) return
      // Its own « Retour »: the popstate it brings closes nothing, and a modal opened meanwhile
      // waits for it. Should it never come, the wait ends after a second.
      ownBacks++
      clearTimeout(fallback)
      fallback = setTimeout(flush, 1000)
      window.history.back()
    }
  }, [open, again])
}

/**
 * Inside a Dialog (D0 v35): a DocumentViewer there never opens a second modal over it (never two
 * modals one over the other); its « Plein écran » grows the Dialog instead (`.iv-dialog--full`),
 * when the Dialog can grow: a wide one, above 600 px (`setFull`; left out otherwise). `full` says
 * whether it is grown. Null out of a Dialog.
 */
export const InDialog = createContext<{
  full: boolean
  setFull?: (full: boolean) => void
} | null>(null)

/**
 * A modal that leaves with an animation (D0 v35: `.is-leaving` on the SidePanel and its scrim,
 * the full-screen viewer, the grown Dialog, a term's definition): when `open` turns false while
 * `animate`, it stays drawn, `leaving`, until the animation of `node` ends (`animationend` on it,
 * not on a child), then goes. The modal lets go of the page at once (focus, `inert`, keys): the
 * consumer makes the leaving element `inert`, so that a click goes through it to the page. When
 * the sheet gives it no animation (none, or no style sheet, as in a test), it goes at once; should
 * the event never come, it goes after 400 ms. Opened again while it leaves, it stays and comes
 * back.
 */
export function useLeaving(
  open: boolean,
  node: { current: HTMLElement | null },
  animate = true,
): { shown: boolean; leaving: boolean } {
  const [state, setState] = useState({ open, leaving: false })
  // Adjusted as it renders, so that this render already knows it leaves.
  let now = state
  if (state.open !== open) {
    now = { open, leaving: !open && animate }
    setState(now)
  }
  const leaving = !open && now.leaving
  useLayoutEffect(() => {
    if (!leaving) return
    const done = () => setState((was) => (was.leaving ? { ...was, leaving: false } : was))
    const element = node.current
    const name = element ? getComputedStyle(element).animationName : ''
    if (!element || !name || name === 'none') return done()
    const end = (event: Event) => event.target === element && done()
    // Cancelled (its class taken away, the element hidden), an animation never ends: it goes too.
    element.addEventListener('animationend', end)
    element.addEventListener('animationcancel', end)
    const timer = setTimeout(done, 400)
    return () => {
      element.removeEventListener('animationend', end)
      element.removeEventListener('animationcancel', end)
      clearTimeout(timer)
    }
  }, [leaving, node])
  return { shown: open || leaving, leaving }
}

/**
 * Whether an AssistantCompanion region is shown (D0 v52): while one is, the toasts' region takes
 * `.iv-toasts--beside`, so that a toast never covers the assistant's field. A shared count, read
 * by `Toasts` and moved by `AssistantCompanion`.
 */
let companions = 0
const companionWatchers = new Set<() => void>()
export const companionShown = {
  subscribe(watch: () => void) {
    companionWatchers.add(watch)
    return () => {
      companionWatchers.delete(watch)
    }
  },
  get: () => companions > 0,
  /** One more region shown; the function returned takes it away. */
  add() {
    companions += 1
    for (const watch of companionWatchers) watch()
    return () => {
      companions -= 1
      for (const watch of companionWatchers) watch()
    }
  },
}
