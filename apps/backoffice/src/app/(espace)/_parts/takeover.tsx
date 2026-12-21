'use client'

import type { Locale } from '@1vest/i18n'
import { Check, ChoiceGroup, Icon, Select, TextArea } from '@1vest/ui'
import { useState } from 'react'

type Mode = 'back' | 'person' | 'force'

/** One party the order may wait on, as the page words it. */
export type PersonChoice = {
  value: string
  label: string
  detail?: string
  /** The note under the choice: who is told, and how (D3 v111 `BO-21-reprise-personne`). */
  told: string
  /** The party the order waits on now: not a change, so not offered. */
  current: boolean
}

/**
 * The form of « Reprendre la main » (D3 v111 `BO-21-reprise`, `BO-21-reprise-personne`): what the
 * person does, then the step or the party it calls for, and the reason. The mode changes the
 * fields under it; the note says what cannot be forced, or who is told.
 */
export function TakeOverForm({
  id,
  action,
  hidden,
  modes,
  mode: first,
  steps,
  step,
  people,
  person: chosen,
  reason,
  words,
  max,
  locale,
}: {
  id: string
  action: (form: FormData) => Promise<void>
  hidden: Record<string, string>
  modes: { value: Mode; label: string }[]
  mode: Mode
  /** The steps for each mode that names one. */
  steps: Record<'back' | 'force', { value: string; label: string }[]>
  step: string
  /** `null` when they could not be read. */
  people: PersonChoice[] | null
  person: string
  reason: string
  words: {
    mode: string
    step: string
    noStep: string
    person: string
    noPerson: string
    unread: string
    reason: string
    help: string
    locks: string
  }
  /** The longest reason `core` keeps. */
  max: number
  locale: Locale
}) {
  const [mode, setMode] = useState<Mode>(first)
  const [person, setPerson] = useState(chosen)
  const told = people?.find((p) => p.value === person)?.told
  const list = mode === 'person' ? [] : steps[mode]
  return (
    <form id={id} action={action} className="bo-stack">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <ChoiceGroup legend={words.mode}>
        {modes.map((m) => (
          <Check
            key={m.value}
            type="radio"
            name="mode"
            value={m.value}
            label={m.label}
            checked={mode === m.value}
            onChange={() => setMode(m.value)}
          />
        ))}
      </ChoiceGroup>
      {mode !== 'person' &&
        (list.length > 0 ? (
          <Select
            // A new list for each mode: the step chosen for one is not the other's.
            key={mode}
            name="step"
            label={words.step}
            required
            // The step typed before a refusal, or the first, as D3 draws it.
            defaultValue={list.some((s) => s.value === step) ? step : (list[0]?.value ?? '')}
            options={list}
            locale={locale}
          />
        ) : (
          <p className="iv-note">
            <span>{words.noStep}</span>
          </p>
        ))}
      {mode === 'person' &&
        (people === null ? (
          <p className="iv-note">
            <span>{words.unread}</span>
          </p>
        ) : people.length === 0 ? (
          <p className="iv-note">
            <span>{words.noPerson}</span>
          </p>
        ) : (
          <ChoiceGroup legend={words.person}>
            {people.map((p) => (
              <Check
                key={p.value}
                type="radio"
                name="person"
                value={p.value}
                label={p.label}
                description={p.detail}
                disabled={p.current}
                required
                checked={person === p.value}
                onChange={() => setPerson(p.value)}
              />
            ))}
          </ChoiceGroup>
        ))}
      <TextArea
        name="reason"
        label={words.reason}
        help={words.help}
        required
        // Two lines when a party is chosen, three otherwise (D3 v111, v114).
        rows={mode === 'person' ? 2 : 3}
        maxLength={max}
        defaultValue={reason}
        locale={locale}
      />
      {mode === 'person' ? (
        told && (
          <p className="iv-note">
            <Icon name="info" />
            <span>{told}</span>
          </p>
        )
      ) : (
        <p className="iv-note">
          <Icon name="lock" />
          <span>{words.locks}</span>
        </p>
      )}
    </form>
  )
}
