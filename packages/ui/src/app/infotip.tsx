'use client'

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../core'

/** The bubble's margin to the screen's edges (D0 v157). */
const EDGE = 16
/** The event by which an InfoTip that opens closes the others: one open at a time. */
const OPENED = 'infotip:open'

/**
 * InfoTip (D0 v157): a small information button (i) beside a figure, whose bubble says in one or
 * two sentences what the figure counts. Never open by default; a click or a touch opens it; a
 * second click, Escape (the focus back on the button) or a click outside closes it; one open at
 * a time; never on hover. The bubble is a `status`: its text is written in on opening, so a
 * screen reader reads it then. The script shifts the bubble (`--iv-infotip-shift`) to keep it
 * 16 px from the screen's edges, the pointer staying over the button.
 */
export function InfoTip({
  label,
  text,
  end = false,
  className,
}: {
  /** The button's name: « À propos du nombre de clients ». */
  label: string
  /** The bubble's one or two sentences. */
  text: string
  /** `iv-infotip--end`: the bubble aligned on the button's end. */
  end?: boolean
  className?: string
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const bubble = useRef<HTMLSpanElement>(null)

  const close = useCallback((refocus: boolean) => {
    setOpen(false)
    root.current?.style.removeProperty('--iv-infotip-shift')
    if (refocus) button.current?.focus()
  }, [])

  useEffect(() => {
    const other = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) setOpen(false)
    }
    document.addEventListener(OPENED, other)
    return () => document.removeEventListener(OPENED, other)
  }, [id])

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close(false)
    }
    const onKey = (event: KeyboardEvent) => {
      // The focus goes back to the button only from it: a field the person moved to keeps it.
      if (event.key === 'Escape')
        close(
          !!root.current?.contains(document.activeElement) ||
            document.activeElement === document.body,
        )
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  // Keep the bubble 16 px from the edges, before it is painted.
  useLayoutEffect(() => {
    if (!open) return
    const box = bubble.current?.getBoundingClientRect()
    const width = window.innerWidth
    if (box && root.current) {
      const over = box.right - (width - EDGE)
      const under = EDGE - box.left
      const shift = over > 0 ? over : under > 0 ? -under : 0
      if (shift !== 0)
        root.current.style.setProperty('--iv-infotip-shift', `${Math.round(shift)}px`)
    }
  }, [open])

  const toggle = () => {
    if (open) {
      close(false)
      return
    }
    document.dispatchEvent(new CustomEvent(OPENED, { detail: id }))
    setOpen(true)
  }

  return (
    <span
      ref={root}
      className={['iv-infotip', end && 'iv-infotip--end', className].filter(Boolean).join(' ')}
    >
      <button
        ref={button}
        type="button"
        className="iv-infotip__btn"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={toggle}
      >
        <Icon name="info" />
      </button>
      <span ref={bubble} className="iv-infotip__bubble" id={id} role="status" hidden={!open}>
        {open ? text : null}
      </span>
    </span>
  )
}
