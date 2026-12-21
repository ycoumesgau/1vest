'use client'

import type { Locale } from '@1vest/i18n'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { Button } from './app/actions'
import { Dialog } from './app/feedback'
import { tx } from './core'

/** An entry not saved: `onSave` (false, or a promise of false, keeps it) or `onDiscard`. */
export type Unsaved = {
  onSave: () => unknown
  onDiscard: () => void
  /**
   * The question in the screen's own words (D2 v184 `PAR-26-aide` 18 f): what changed
   * (« Vous avez déposé une nouvelle pièce pour … »), « Ne pas enregistrer » for « Abandonner »,
   * and a third button, « Annuler », that keeps the entry as Escape does. An `alertdialog`.
   */
  words?: { text: ReactNode; discard: string; cancel: string }
}

/**
 * The question about an entry not saved (D0 v62, v72, v74: in every container of a form, before
 * any closing but « Annuler », with the same text): « Enregistrer vos modifications ? »,
 * « Vos modifications ne sont pas enregistrées. »,
 * « Abandonner » or « Enregistrer ». `ask(go)` goes at once with no entry, after the answer
 * otherwise; saved (now or once the promise settles) or dropped, it goes on; refused or failed,
 * the entry stays. A save under way takes no second answer (busy, disabled), and a save that ends
 * after the question was closed (Escape) only saves: the panel stays as it was. The entry saved
 * meanwhile, either answer goes on; the form closed by the screen, the question goes too.
 */
export function useUnsavedQuestion(unsaved: Unsaved | undefined, open: boolean, locale?: Locale) {
  const [asking, setAsking] = useState<(() => void) | null>(null)
  const [saving, setSaving] = useState(false)
  const waiting = useRef<object | null>(null)
  const now = useRef(unsaved)
  now.current = unsaved
  const dismiss = useCallback(() => {
    waiting.current = null
    setSaving(false)
    setAsking(null)
  }, [])
  // The screen closed the form itself while it was asked: the question goes with it.
  useEffect(() => {
    if (!open) dismiss()
  }, [open, dismiss])
  const ask = useCallback((go: () => void) => {
    if (now.current) setAsking(() => go)
    else go()
  }, [])
  const answer = (save: boolean) => {
    const go = asking
    if (!go) return dismiss()
    // Saved meanwhile (an autosave): nothing is left to drop or to save, so it goes on.
    if (!unsaved) {
      dismiss()
      return go()
    }
    const end = (kept: boolean) => {
      dismiss()
      if (!kept) go()
    }
    if (!save) {
      unsaved.onDiscard()
      return end(false)
    }
    const saved = unsaved.onSave()
    if (!(saved instanceof Promise)) return end(saved === false)
    const token = {}
    waiting.current = token
    setSaving(true)
    const settle = (kept: boolean) => waiting.current === token && end(kept)
    saved.then(
      (ok) => settle(ok === false),
      () => settle(true),
    )
  }
  // The words asked with: those of the entry when it was asked, kept while the answer is awaited.
  const words = unsaved?.words
  // Drawn only while it can be asked: a Dialog holds this question too, and its own question
  // (with no entry) draws nothing.
  const question = (unsaved || asking !== null) && (
    <Dialog
      open={asking !== null}
      onClose={dismiss}
      title={tx('ui.rowpanel.unsaved', locale)}
      {...(words ? { role: 'alertdialog' as const } : {})}
      locale={locale}
      actions={
        <>
          <Button
            variant={words ? 'tertiary' : 'secondary'}
            disabled={saving}
            onClick={() => answer(false)}
          >
            {words ? words.discard : tx('ui.rowpanel.discard', locale)}
          </Button>
          {words && (
            <Button variant="secondary" disabled={saving} onClick={dismiss}>
              {words.cancel}
            </Button>
          )}
          <Button busy={saving} onClick={() => answer(true)}>
            {tx('ui.save', locale)}
          </Button>
        </>
      }
    >
      {words ? words.text : tx('ui.formpanel.unsaved.text', locale)}
    </Dialog>
  )
  return { ask, asking: asking !== null, question }
}
