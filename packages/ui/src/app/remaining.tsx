'use client'

import { type ElementType, type MouseEvent, useCallback, useEffect, useState } from 'react'
import { fill, Icon, tx, type WithLocale } from '../core'

/**
 * RemainingWork (D0 v71, BO-41 and BO-42): on a long work screen that leads to a decision, the
 * line under the title that says what is left, `p.iv-todo`. « Avant la décision : 6 actions. »
 * in bold, then where they are, each tab a link (« 1 dans Pièces, 5 dans Contrôles »). Nothing
 * left: « Tout est fait. Vous pouvez prendre la décision. » (`--done`). Each tab shows its share
 * (`todo` on AppTabs' and TabNav's tabs, or its control points, which also count the information)
 * and each block a Badge; `JumpMark` points to
 * the next one further down. It counts what is left, never a total: on a back-office page, the
 * blocking points and those to look at of every tab, never the information, which a tab's count
 * shows but which is no action (D0 v80, v82). The block's number and its
 * Badge (« 1 à valider », then « Fait ») are the screen's: they belong to its blocks.
 */
export function RemainingWork({
  count: total,
  tabs,
  linkAs: As = 'a',
  locale,
}: {
  /**
   * The actions left before the decision, as the screen counts them (D0: « le nombre d'actions
   * restantes »); the sum of the tabs' by default. An action outside any tab counts here only.
   */
  count?: number
  /** Where they are, in the tabs' order: « Pièces », its address, 1. A tab at 0 is left out. */
  tabs: { label: string; href: string; count: number }[]
  /** A router's link component, `a` by default. */
  linkAs?: ElementType
} & WithLocale) {
  const left = tabs.filter((tab) => tab.count > 0)
  const count = total ?? left.reduce((sum, tab) => sum + tab.count, 0)
  if (count === 0) {
    return (
      <p className="iv-todo iv-todo--done">
        <Icon name="check-circle" className="iv-todo__icon" />
        <span>{tx('ui.todo.done', locale)}</span>
      </p>
    )
  }
  return (
    <p className="iv-todo">
      <Icon name="flag" className="iv-todo__icon" />
      <span>
        <b>{fill(tx(count === 1 ? 'ui.todo.left.one' : 'ui.todo.left.many', locale), { count })}</b>{' '}
        {left.map((tab, index) => (
          <span key={`${tab.label} ${tab.href}`}>
            {index > 0 && tx('ui.todo.sep', locale)}
            {fill(tx('ui.todo.in', locale), { count: tab.count })}{' '}
            <As className="iv-link" href={tab.href}>
              {tab.label}
            </As>
          </span>
        ))}
      </span>
    </p>
  )
}

/**
 * What is left in a block further down: its anchor (the block's id), its name, and how many
 * actions it still holds (1 by default), so the mark counts as the line and the tabs do.
 */
export type JumpTarget = { id: string; label: string; count?: number }

/** The nearest box that scrolls around a node, if any: the page's own scroll otherwise. */
function scroller(node: HTMLElement | null) {
  for (let at = node?.parentElement; at; at = at.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight)
      return at
  }
  return null
}

/**
 * Of the blocks still to do, in the page's order, those whose top is under the bottom edge of
 * the area that scrolls them (the window, or a scrolling box), less the mark's height and its
 * 16 px: out of view further down, or hidden by the mark.
 */
function below(targets: JumpTarget[], mark: HTMLElement | null) {
  const blocks = targets.map((target) => document.getElementById(target.id))
  const area = scroller(blocks.find((block) => block !== null) ?? null)
  const bottom = Math.min(window.innerHeight, area?.getBoundingClientRect().bottom ?? Infinity)
  // Not shown yet, the mark keeps its least height (52 px, D0) so that it never hides a block.
  const edge = bottom - (mark?.offsetHeight ?? 52) - 16
  return targets.filter((_, index) => {
    const block = blocks[index]
    return Boolean(block && block.getBoundingClientRect().top >= edge)
  })
}

/**
 * JumpMark (D0 v71, RemainingWork): stuck at the bottom of the scrolling area (16 px), centred,
 * dark like a Toast but lasting: « Encore 4 à faire plus bas. Le suivant : Origine des fonds. »
 * and « Y aller », a plain link to the next block's anchor. It is there only while something is
 * left further down than the screen shows, and goes once the last one is in view. After « Y
 * aller », the focus goes to the block's title (its `tabindex="-1"` heading). No live region: its
 * text changes while scrolling and must not speak at each step.
 */
export function JumpMark({
  targets,
  locale,
}: {
  /** The blocks still to do, in the page's order. */
  targets: JumpTarget[]
} & WithLocale) {
  const [mark, setMark] = useState<HTMLDivElement | null>(null)
  const [down, setDown] = useState<JumpTarget[]>([])
  const measure = useCallback(() => setDown(below(targets, mark)), [targets, mark])
  useEffect(() => {
    measure()
    // Any scroll, of the page or of a scrolling area (captured), and a new size.
    document.addEventListener('scroll', measure, { capture: true, passive: true })
    window.addEventListener('resize', measure)
    return () => {
      document.removeEventListener('scroll', measure, { capture: true })
      window.removeEventListener('resize', measure)
    }
  }, [measure])
  const next = down[0]
  if (!next) return null
  const count = down.reduce((sum, target) => sum + (target.count ?? 1), 0)
  const go = (event: MouseEvent<HTMLAnchorElement>) => {
    const block = document.getElementById(next.id)
    if (!block) return
    event.preventDefault()
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    block.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' })
    // Its title: the heading that takes the focus (`tabindex="-1"`), else the block itself,
    // made focusable for that.
    const title =
      block.querySelector<HTMLElement>(':is(h2, h3, h4, h5, h6)[tabindex="-1"]') ??
      block.querySelector<HTMLElement>('[tabindex="-1"]')
    if (!title && !block.hasAttribute('tabindex')) block.setAttribute('tabindex', '-1')
    ;(title ?? block).focus({ preventScroll: true })
  }
  return (
    <div ref={setMark} className="iv-jump">
      <p className="iv-jump__text">
        <b>{fill(tx(count === 1 ? 'ui.jump.left.one' : 'ui.jump.left.many', locale), { count })}</b>{' '}
        {fill(tx('ui.jump.next', locale), { label: next.label })}
      </p>
      <a className="iv-jump__go" href={`#${next.id}`} onClick={go}>
        {tx('ui.jump.go', locale)}
        <Icon name="arrow-downward" />
      </a>
    </div>
  )
}
