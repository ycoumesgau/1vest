'use client'

import { type KeyboardEvent, type PointerEvent, useState } from 'react'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import { clampShare, RESIZE_EVEN, RESIZE_STEP } from './share'

/**
 * ResizeHandle « Poignée de largeur » (D0 v142, D1 (suite) v24 `AssistantPoignee`, 6.190): the
 * handle between the conversation and the view, `div.iv-resize` in `.iv-split`, whose
 * `--iv-split` is `value` %. A vertical line, and a grip that stays in the middle of the window.
 * Dragged with the main button, the pointer held until it is released; Left and Right by 5 points, Home and End to the bounds, Enter or a
 * double click back to 50/50. `role="separator"`, its value told as text, never announced at
 * each step. `min` and `max` are the conversation's share at its bounds.
 */
export function ResizeHandle({
  value,
  min,
  max,
  onChange,
  controls,
  locale,
}: {
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  /** The ids of both columns. */
  controls: string
} & WithLocale) {
  const [dragging, setDragging] = useState(false)
  const set = (next: number) => onChange(clampShare(next, min, max))
  const conv = Math.round(clampShare(value, min, max))
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = {
      ArrowLeft: value - RESIZE_STEP,
      ArrowRight: value + RESIZE_STEP,
      Home: min,
      End: max,
      Enter: RESIZE_EVEN,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    set(next)
  }
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.parentElement?.getBoundingClientRect()
    if (!box || box.width <= 0) return
    set(((event.clientX - box.left) / box.width) * 100)
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable separator has no element of its own
    <div
      className={cx('iv-resize', dragging && 'is-dragging')}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={tx('ui.resize.label', locale)}
      aria-controls={controls}
      aria-valuenow={conv}
      aria-valuemin={Math.round(Math.min(min, max))}
      aria-valuemax={Math.round(Math.max(min, max))}
      aria-valuetext={fill(tx('ui.resize.value', locale), { conv, view: 100 - conv })}
      onKeyDown={onKeyDown}
      onDoubleClick={() => set(RESIZE_EVEN)}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        // Held while the pointer crosses the view or leaves the window; a pointer already gone
        // has nothing to hold.
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId)
        } catch {
          // The drag still follows the pointer over the handle.
        }
        setDragging(true)
      }}
      onPointerMove={(event) => {
        if (dragging) follow(event)
      }}
      onPointerUp={(event) => {
        if (!dragging) return
        follow(event)
        setDragging(false)
      }}
      onPointerCancel={() => setDragging(false)}
      onLostPointerCapture={() => setDragging(false)}
    >
      <span className="iv-resize__line" />
      <span className="iv-resize__grip">
        <Icon name="drag" />
      </span>
    </div>
  )
}
