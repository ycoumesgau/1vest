'use client'

import { type ElementType, type ReactNode, useEffect, useState } from 'react'
import { cx, vars } from '../core'

// The layout of a screen in two columns, and the grid of a form's short fields (D0 v39).

/** A length the sheet holds as CSS (a variable, a calc), resolved in px where `node` is. */
function lengthAt(node: HTMLElement, value: string) {
  const probe = document.createElement('span')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText = `position:absolute;visibility:hidden;inset-inline-start:0;top:0;width:0;height:${value}`
  node.appendChild(probe)
  const px = probe.getBoundingClientRect().height
  probe.remove()
  return Number.isFinite(px) ? px : 0
}

/** A section of a page with a list of sections: its own address, its name, whether it is open. */
export type PageSection = { key: string; href: string; label: string; current?: boolean }

/** The page has a side column, or a list of sections in its place (D0 v51): one of the two. */
type PageSide =
  | { side: ReactNode; sections?: undefined }
  | {
      side?: undefined
      /** The list of sections at the start of the page, in place of `side` (D0 v49). */
      sections: { label: string; links: PageSection[]; linkAs?: ElementType }
    }

/**
 * PageColumns (D0 v39): a main column and a side column (`aside`, named by `sideLabel` when it
 * completes the page): a fund's sheet and « Souscrire à ce fonds » (INV-31), a summary beside an
 * entry, a file and its landmarks in the back office. The block's width decides, not the
 * window's: under `breakAt` (800 px) the side column goes under the content, full width. The
 * reading order is the code's: the main column, then the side.
 *
 * `stay`: at the desk the side column stays in view while the main column scrolls, 24 px under
 * what stays at the top of the window (`--iv-sticky-top`, a shell's top bar, 0 by default: never
 * the banner, which scrolls away with the page, D0 v46). Only when it fits whole: its height and
 * 24 px above and below at most the window's height less what stays at the top and at the bottom
 * (`--iv-sticky-bottom`, a fixed foot or ActionBar: the screen that has one declares it).
 * Otherwise it scrolls with the page, so its bottom is always reached. The class is set by code,
 * on display and on each change of the column's or the window's size. When the side column holds the screen's main action, the screen gives it again at the bottom
 * on a phone (ActionBar or the journey's foot): the layout moves no block above the content.
 *
 * `halves` (D0 v41, `.iv-pagecols--halves`): two equal columns, a pair of cards or of lists to
 * compare. The second column is then a `div`, not an `aside`, and twin KeyValues keep the same
 * label column (the side column's 2/5 rule does not apply).
 *
 * `sections` (D0 v49, `.iv-pagecols--nav`): past seven views of one object, tabs no longer hold
 * and the page takes a list of sections. The side column comes first, 240 px wide, and is
 * `nav.iv-sectionnav`: one 44 px link per section, each with its own address; the open one has
 * `aria-current="page"`. Under the break the list goes above the content. It is not the app's
 * menu: it never leaves the page. Such a page has no side column at the end (D0 v51).
 */
export function PageColumns({
  main,
  side,
  sections,
  sideLabel,
  sideWidth,
  breakAt,
  stay,
  halves,
  className,
}: {
  main: ReactNode
  /** The side column's name, when it completes the page (« Souscrire à ce fonds »). */
  sideLabel?: string
  /** The side column's width (`--pagecols-side`): 360 px by default; 300 px in the investor
   * space, 380 or 420 px in the back office, `40%` for a wide summary (D0 v42). In a side column
   * under 340 px, or with a long label, a KeyValue is `stacked`. */
  sideWidth?: string
  /** Below this width of the block, one column (`--pagecols-break`, 800 px). */
  breakAt?: string
  /** The side column stays in view while it fits whole in the window. */
  stay?: boolean
  /** Two equal columns, twins (D0 v41): the second is no `aside`; `sideWidth` does not apply. */
  halves?: boolean
  className?: string
} & PageSide) {
  // The side column as state, not a ref: `halves` swaps an `aside` for a `div`, and the new
  // element must be measured and observed in turn.
  const [node, setNode] = useState<HTMLElement | null>(null)
  const [fits, setFits] = useState(false)
  useEffect(() => {
    if (!stay || !node) {
      setFits(false)
      return
    }
    const fit = () => {
      const top = lengthAt(node, 'var(--iv-sticky-top, 0px)')
      const bottom = lengthAt(node, 'var(--iv-sticky-bottom, 0px)')
      setFits(node.offsetHeight + 48 <= window.innerHeight - top - bottom)
    }
    fit()
    window.addEventListener('resize', fit)
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit)
    observer?.observe(node)
    return () => {
      window.removeEventListener('resize', fit)
      observer?.disconnect()
    }
  }, [stay, node])
  const width = halves || sections ? undefined : sideWidth
  const style =
    width || breakAt ? vars({ '--pagecols-side': width, '--pagecols-break': breakAt }) : undefined
  const sideClass = cx('iv-pagecols__side', stay && fits && 'iv-pagecols__side--stay')
  if (sections) {
    const As = sections.linkAs ?? 'a'
    return (
      <div className={cx('iv-pagecols', 'iv-pagecols--nav', className)} style={style}>
        <nav ref={setNode} className={cx(sideClass, 'iv-sectionnav')} aria-label={sections.label}>
          <ul>
            {sections.links.map((link) => (
              <li key={link.key}>
                <As href={link.href} aria-current={link.current ? 'page' : undefined}>
                  {link.label}
                </As>
              </li>
            ))}
          </ul>
        </nav>
        <div className="iv-pagecols__main">{main}</div>
      </div>
    )
  }
  return (
    <div className={cx('iv-pagecols', halves && 'iv-pagecols--halves', className)} style={style}>
      <div className="iv-pagecols__main">{main}</div>
      {halves ? (
        <div ref={setNode} className={sideClass}>
          {side}
        </div>
      ) : (
        <aside ref={setNode} className={sideClass} aria-label={sideLabel}>
          {side}
        </aside>
      )}
    </div>
  )
}

/**
 * FieldGrid (D0 v39): a form's short fields on two columns when the grid is 496 px wide or more,
 * on one below (the grid's width decides: the same grid serves a page, a wide Dialog and a
 * panel). Its children are the fields themselves, in the order of entry, each taking its cell;
 * fields that go together stay neighbours (first and last name, postcode and town). A field
 * across both columns (an address, a note, a multi-line field, a help line for both) takes
 * `className={fieldGridWide}`. Never three columns; a long field (an address, an IBAN, an
 * e-mail) goes across. The error summary goes above the grid.
 */
export function FieldGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('iv-fieldgrid', className)}>{children}</div>
}
