'use client'

import { SegmentedControl, TextArea } from '@1vest/ui'
import { useEffect, useRef, useState } from 'react'

type Level = 'simplified' | 'standard' | 'enhanced'
const LEVELS: readonly Level[] = ['simplified', 'standard', 'enhanced']
type Choice = 'approve' | 'request' | 'reject' | 'escalate'

export type DecisionTexts = {
  levelTitle: string
  levelLabel: string
  levels: Record<Level, string>
  reason: string
  reasonHelp: string
  reasonMissing: string
  fileTitle: string
  choices: { value: Choice; label: string; note: string | Record<Level, string> }[]
}

/**
 * BO-41 « Décision » (back-office PRD, BO-41 « Risk and decision »; D3 v150, v181, v185): the
 * level of due diligence kept, proposed by the grid at first; its reason, required when it
 * differs; the decision, whose « Valider » says the review date the level kept sets. Inside the
 * page's form: « Valider » sends the level and the reason (`fileDecision`).
 */
export function DecisionFields({
  texts,
  proposed,
  escalated,
  disabled,
  held,
  chosen,
}: {
  texts: DecisionTexts
  /** The grid's level, or the file's when `core` gives no grid (an entity's). */
  proposed: Level | null
  /** Escalated in this review: « Escalader » is not offered again, and nothing is chosen. */
  escalated: boolean
  disabled: boolean
  /**
   * The second look: the level the first approver kept, shown and not changed (`core` reads no
   * level from it), so « Valider » says its review date.
   */
  held?: Level
  /**
   * The level chosen before `core` refused the approval for the screening (D3 v187 state 4:
   * « votre choix est gardé »): kept, with « Valider », once the page comes back.
   */
  chosen?: Level
}) {
  const [level, setLevel] = useState<Level | undefined>(held ?? chosen ?? proposed ?? undefined)
  const [reason, setReason] = useState('')
  const [choice, setChoice] = useState<Choice | null>(escalated ? null : 'approve')
  const [missing, setMissing] = useState(false)
  const box = useRef<HTMLFieldSetElement>(null)
  const differs = !held && proposed !== null && level !== undefined && level !== proposed
  // The reason is asked before the page is left: `core` refuses an approval without it too.
  useEffect(() => {
    const form = box.current?.closest('form')
    if (!form) return
    const check = (event: SubmitEvent) => {
      if (choice === 'approve' && differs && !reason.trim()) {
        event.preventDefault()
        setMissing(true)
        form.querySelector<HTMLTextAreaElement>('textarea[name="reason"]')?.focus()
      }
    }
    form.addEventListener('submit', check)
    return () => form.removeEventListener('submit', check)
  }, [choice, differs, reason])
  return (
    <fieldset
      ref={box}
      className={`bo-cols bo-cols--2${disabled ? ' bo-locked' : ''}`}
      disabled={disabled}
    >
      <div className="bo-stack bo-subcard">
        <h3 className="bo-subcard__title">{texts.levelTitle}</h3>
        <SegmentedControl
          label={texts.levelLabel}
          options={LEVELS.map((l) => ({ value: l, label: texts.levels[l] }))}
          value={level}
          onChange={(l) => {
            setLevel(l)
            setMissing(false)
          }}
          disabled={disabled || !!held}
        />
        {level && <input type="hidden" name="level" value={level} />}
        <TextArea
          label={texts.reason}
          name="reason"
          rows={2}
          className="bo-fill"
          value={reason}
          onChange={(v) => {
            setReason(v)
            if (v.trim()) setMissing(false)
          }}
          help={texts.reasonHelp}
          error={missing ? texts.reasonMissing : undefined}
          disabled={disabled || !!held}
        />
      </div>
      <div className="bo-stack bo-subcard">
        <h3 className="bo-subcard__title" id="bo41-dec">
          {texts.fileTitle}
        </h3>
        <div role="radiogroup" aria-labelledby="bo41-dec" className="bo-stack bo-stack--tight">
          {texts.choices
            .filter((c) => !(escalated && c.value === 'escalate'))
            .map((c) => {
              const note = typeof c.note === 'string' ? c.note : c.note[level ?? 'standard']
              return (
                <label key={c.value} className="iv-check">
                  <input
                    type="radio"
                    name="decision"
                    value={c.value}
                    required
                    checked={choice === c.value}
                    onChange={() => setChoice(c.value)}
                  />
                  <span>
                    {c.label}
                    {note && <small>{note}</small>}
                  </span>
                </label>
              )
            })}
        </div>
      </div>
    </fieldset>
  )
}
