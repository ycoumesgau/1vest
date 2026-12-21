'use client'

import { type ReactNode, useId, useLayoutEffect, useRef } from 'react'
import { tx, type WithLocale } from '../core'
import { Button } from './actions'

/** A form's main action in a panel's foot: « Refuser la pièce », « Enregistrer ». */
export type FormSubmit = {
  label: string
  onClick: () => void
  busy?: boolean
  /** An action that cannot be taken back, drawn red (« Refuser la pièce », D3 v123). */
  danger?: boolean
  /**
   * Not yet possible (« Retirer du cabinet » until every household has a referent, D2 PAR-60
   * state 1): aria-disabled, it keeps its focus and does nothing.
   */
  disabled?: boolean
  /**
   * « Annuler » only closes, restoring nothing (a search, a choice not yet sent, D0 v117): it is
   * tertiary, left of the main action, both at the foot's end. Secondary by default, when it
   * restores an entry.
   */
  cancel?: 'tertiary'
  /**
   * Why a held action waits, read by screen readers only (`aria-describedby`; D3 v225
   * `BO-42-signalement-personne-suite` 3: « Aucune pièce sur laquelle corriger. »).
   */
  reason?: string
  /**
   * A secondary action between « Annuler » and the main one (D3 v225 3: « Demander une pièce »
   * while « Corriger » is held).
   */
  between?: ReactNode
}

const stacked = 'iv-formpanel__actions--stacked'

/**
 * The foot of a form in a panel (D0 v71, SidePanel README): « Annuler » (secondary) then the
 * main action, on the right. When the two do not fit on one line (a long label, a large text
 * size, the narrow panel), they stack, each the whole width, the main action on top; under 600 px
 * they are always stacked. CSS cannot tell that a row has wrapped, so the row is measured: laid
 * out on one line, then stacked if the buttons do not share a top. It is measured again when
 * the foot or the buttons change size.
 */
export function FormActions({
  onCancel,
  submit,
  locale,
}: { onCancel: () => void; submit: FormSubmit } & WithLocale) {
  const row = useRef<HTMLDivElement>(null)
  const why = useId()
  useLayoutEffect(() => {
    const node = row.current
    if (!node) return
    // The class is the kit's, never React's (its `className` does not change), so React leaves it.
    const measure = () => {
      node.classList.remove(stacked)
      const tops = new Set(Array.from(node.children, (child) => (child as HTMLElement).offsetTop))
      node.classList.toggle(stacked, tops.size > 1)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    // The foot's width, and the buttons' own size (a larger text): not the row's, which the
    // measure itself changes. Measured at the next frame, so that a size the measure changes
    // is never delivered in the frame that changed it (the browser's « loop » error).
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    })
    if (node.parentElement) observer.observe(node.parentElement)
    for (const child of Array.from(node.children)) observer.observe(child)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  })
  // The reason sits outside the row, so the measure of the row never counts it.
  return (
    <>
      <div ref={row} className="iv-formpanel__actions">
        <Button variant={submit.cancel ?? 'secondary'} onClick={onCancel}>
          {tx('ui.cancel', locale)}
        </Button>
        {submit.between}
        <Button
          variant={submit.danger ? 'danger' : 'primary'}
          busy={submit.busy}
          disabled={submit.disabled}
          onClick={submit.onClick}
          aria-describedby={submit.reason ? why : undefined}
        >
          {submit.label}
        </Button>
      </div>
      {submit.reason && (
        <span className="iv-sr" id={why}>
          {submit.reason}
        </span>
      )}
    </>
  )
}
