'use client'

import type { ReactNode } from 'react'
import { cx } from '../core'

/**
 * ActionCue (D0 v150): two rings that leave the button of the expected gesture, like ripples on
 * water, when « Continuer » is locked because a gesture is missing elsewhere. The wrapper holds
 * the target and its two rings (`aria-hidden`); `playCue` starts the ripple and takes it off after
 * 2.4 s (1.2 s for `--once`, the unlocked « Continuer »). Never on hover, never in a loop.
 */
export function ActionCue({
  name,
  once,
  children,
}: {
  /** What « Continuer » names to point at it (`data-cue`). */
  name?: string
  /** One ring, once: the unlocked « Continuer ». */
  once?: boolean
  children: ReactNode
}) {
  return (
    <span className={cx('iv-cue', once && 'iv-cue--once')} data-cue={name}>
      {children}
      <span className="iv-cue__ring" aria-hidden="true" />
      <span className="iv-cue__ring" aria-hidden="true" />
    </span>
  )
}
