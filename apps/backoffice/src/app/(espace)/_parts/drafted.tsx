'use client'

import type { Locale } from '@1vest/i18n'
import { DraftDone } from '@1vest/portal/assistant'
import { Button, Icon, Proposal, TextArea } from '@1vest/ui'
import { useEffect, useRef, useState } from 'react'
import { dismissDraft, takeDraft } from '../copilot-actions'
import './copilot-draft.css'

/** The copilot's draft as BO-24 shows it: its message and where it was written from. */
export type DraftShown = { id: string; message: string; source: string }

/** BO-24's words for the copilot's draft. */
export type DraftWords = {
  title: string
  take: string
  dismiss: string
  failed: string
  /** The line « Écarter » leaves under the message (D3 v149, 4). */
  dismissed: string
  /** The field's help after « Reprendre ce brouillon » (D3 v149, 5; v150, 3). */
  taken: string
  /** The banner of a request opened from a draft no longer offered (D3 v149, 7). */
  stale: { title: string; text: string }
}

/**
 * BO-24's message, with the copilot's draft under it when the request was opened from one (D3
 * v145 `BO-24-demande`, « Brouillon proposé par le copilote »; v149 and v150 for what follows a
 * choice). « Reprendre ce brouillon » puts its message in the field, to reread and edit, with a
 * help under it until the request goes, gone only if the message is emptied; « Écarter » leaves
 * the field as it is and a line in the box's place. Both are the person's, and `core` logs them;
 * the box goes once either is recorded, and stays with both buttons, saying so, when `core`
 * refused it. A draft already decided, found so at the opening or at a choice, leaves the
 * request empty under a banner. Nothing is sent:
 * the form's own « Envoyer la demande » does that, as for any request; sent while the draft is
 * still offered, the request dismisses it (`settleDraft` in `actions.ts`).
 */
export function DraftedMessage({
  name,
  label,
  placeholder,
  rows,
  draft,
  words,
  locale,
}: {
  name: string
  label: string
  placeholder: string
  rows: number
  /** The draft to offer; `stale` when the address named one no longer offered. */
  draft: DraftShown | 'stale' | null
  words: DraftWords
  locale: Locale
}) {
  const offered = draft && draft !== 'stale' ? draft : null
  const [value, setValue] = useState('')
  const [state, setState] = useState<'offered' | 'taken' | 'dismissed' | 'stale'>(
    draft === 'stale' ? 'stale' : 'offered',
  )
  const [helped, setHelped] = useState(false)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState<'take' | 'dismiss' | null>(null)
  const [taken, setTaken] = useState(0)
  const running = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  // A text set by code fires no `input`: the form's send button is told, as if typed.
  useEffect(() => {
    if (taken === 0) return
    box.current?.closest('form')?.dispatchEvent(new Event('input', { bubbles: true }))
  }, [taken])
  const change = (next: string) => {
    setValue(next)
    // The help stays through edits, and goes only with the whole message (D3 v150, 3).
    if (next === '') setHelped(false)
  }
  const decide = async (decision: 'take' | 'dismiss') => {
    // One call at a time: a second click never turns a recorded choice into a refusal.
    if (!offered || running.current) return
    running.current = true
    setBusy(decision)
    setFailed(false)
    const outcome = await (decision === 'take'
      ? takeDraft(offered.id)
      : dismissDraft(offered.id)
    ).catch(() => 'failed' as const)
    running.current = false
    setBusy(null)
    // Decided elsewhere meanwhile, or the file no longer awaits a request: state 7 (D3 v149, 6).
    if (outcome === 'decided') {
      setState('stale')
      return
    }
    if (outcome !== 'done') {
      setFailed(true)
      return
    }
    if (decision === 'take') {
      setValue(offered.message)
      setHelped(true)
      setTaken((n) => n + 1)
    }
    setState(decision === 'take' ? 'taken' : 'dismissed')
  }
  const shown = offered && state === 'offered'
  return (
    <div className="bo-stack" ref={box}>
      {state === 'stale' && (
        <div className="iv-banner iv-wide" role="status">
          <Icon name="info" />
          <div className="iv-banner__body">
            <b>{words.stale.title}</b>
            {words.stale.text}
          </div>
        </div>
      )}
      <TextArea
        name={name}
        label={label}
        placeholder={placeholder}
        required
        rows={rows}
        className="bo-fill"
        value={value}
        onChange={change}
        {...(helped ? { help: words.taken } : {})}
        locale={locale}
      />
      {/* Still offered when the request goes: the action settles it (dismissed, logged). */}
      {shown && <input type="hidden" name="draft" value={offered.id} />}
      {shown && (
        <Proposal
          title={words.title}
          error={failed ? words.failed : null}
          source={offered.source}
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                busy={busy === 'take'}
                onClick={() => void decide('take')}
              >
                {words.take}
              </Button>
              <Button
                variant="tertiary"
                size="sm"
                busy={busy === 'dismiss'}
                onClick={() => void decide('dismiss')}
              >
                {words.dismiss}
              </Button>
            </>
          }
          locale={locale}
        >
          {offered.message}
        </Proposal>
      )}
      {offered && state === 'dismissed' && <DraftDone focus>{words.dismissed}</DraftDone>}
    </div>
  )
}
