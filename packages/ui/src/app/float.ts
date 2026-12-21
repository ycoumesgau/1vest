import { useLayoutEffect } from 'react'

/** Room kept between an open list and the window's edge, and between the list and its field. */
const EDGE = 8
const GAP = 4

/**
 * Places an open list over the page, out of any box that clips (a journey's card, a panel that
 * scrolls), so it is never cut (owner, 15 December 2026). The list is fixed to the window, under
 * its field, or above it when `up`; its height never passes the room the window gives that side.
 * `fit` keeps the narrow field's list on the field's end edge (the top bar's language selector).
 * A box whose transform makes it the list's containing block (a sliding panel) is corrected by
 * measuring where the list landed. Returns nothing: the list's inline style is written.
 */
export function placeList(
  field: HTMLElement,
  list: HTMLElement,
  { up: given, fit }: { up: boolean | 'auto'; fit?: boolean },
) {
  const rect = field.getBoundingClientRect()
  const style = list.style
  style.position = 'fixed'
  style.zIndex = '1000'
  style.right = 'auto'
  style.bottom = 'auto'
  style.insetInline = 'auto'
  style.maxHeight = ''
  if (fit) style.minWidth = `${rect.width}px`
  else style.width = `${rect.width}px`
  // The design's own most (288 px, 232 px on a phone), unless the window is shorter.
  const most = Number.parseFloat(getComputedStyle(list).maxHeight)
  const below = window.innerHeight - rect.bottom - GAP - EDGE
  const above = rect.top - GAP - EDGE
  // 'auto' (a list that grows as one types): above only when it does not hold below and the room
  // above is larger.
  const natural = Math.min(list.scrollHeight, Number.isFinite(most) ? most : list.scrollHeight)
  const up = given === 'auto' ? natural > below && above > below : given
  const room = Math.max(
    up ? above : below,
    // At least about two options, whatever the window.
    96,
  )
  const height = Number.isFinite(most) ? Math.min(most, room) : room
  style.maxHeight = `${height}px`
  const box = list.getBoundingClientRect()
  const top = up ? rect.top - GAP - Math.min(box.height || height, height) : rect.bottom + GAP
  const left = fit ? rect.right - box.width : rect.left
  style.top = `${top}px`
  style.left = `${left}px`
  const landed = list.getBoundingClientRect()
  // jsdom and happy-dom measure nothing: no correction there.
  if (landed.width || landed.height) {
    const dy = landed.top - top
    const dx = landed.left - left
    if (Math.abs(dy) > 0.5) style.top = `${top - dy}px`
    if (Math.abs(dx) > 0.5) style.left = `${left - dx}px`
  }
}

/** Clears what `placeList` wrote, the list back in the design's own place. */
function release(list: HTMLElement) {
  for (const key of [
    'position',
    'zIndex',
    'right',
    'bottom',
    'insetInline',
    'maxHeight',
    'minWidth',
    'width',
    'top',
    'left',
  ] as const) {
    list.style[key] = ''
  }
}

/**
 * Keeps an open list placed by `placeList` while the page scrolls or the window changes size,
 * and gives it back to the design's place once closed.
 */
export function useFloatingList(
  open: boolean,
  field: { current: HTMLElement | null },
  list: { current: HTMLElement | null },
  { up, fit, watch }: { up: boolean | 'auto'; fit?: boolean; watch?: unknown },
) {
  // `watch`: what changes the list's height (a Combobox's matches), to place it again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `watch` is the trigger
  useLayoutEffect(() => {
    const anchor = field.current
    const element = list.current
    if (!open || !anchor || !element) return
    let frame = 0
    const place = () => placeList(anchor, element, { up, fit })
    const later = (event?: Event) => {
      // The list's own scrolling moves nothing.
      if (event?.target === element) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(place)
    }
    place()
    window.addEventListener('scroll', later, { capture: true, passive: true })
    window.addEventListener('resize', later)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', later, { capture: true })
      window.removeEventListener('resize', later)
      release(element)
    }
  }, [open, up, fit, field, list, watch])
}
