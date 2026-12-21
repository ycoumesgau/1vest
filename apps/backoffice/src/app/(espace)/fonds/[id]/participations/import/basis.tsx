'use client'

import { SegmentedControl } from '@1vest/ui'
import { useEffect, useId, useState } from 'react'
import { flushSync } from 'react-dom'

type Basis = 'nav' | 'portfolio_value' | 'portfolio_cost'

/** The basis the keep form holds now, heard from its `input` events. */
function useChosen(form: string, initial: Basis | undefined) {
  const [chosen, setChosen] = useState<string | undefined>(initial)
  useEffect(() => {
    const element = document.getElementById(form) as HTMLFormElement | null
    if (!element) return
    const read = () => setChosen(String(new FormData(element).get('basis') ?? '') || undefined)
    element.addEventListener('input', read)
    return () => element.removeEventListener('input', read)
  }, [form])
  return chosen
}

/**
 * « Les poids lus sont une part de » (D3 v158 `BO-63-import-base`): above the lines read, the
 * person checks the basis as they check the lines. One read is chosen in advance, with the page
 * and the words that say it; none read, nothing is chosen. The choice is posted with « Garder »
 * (`form=`), whose form hears of it by an `input` event.
 */
export function ImportBasis({
  form,
  read,
  label,
  help,
  error,
  options,
}: {
  form: string
  /** The basis the reading gave, chosen in advance. */
  read?: Basis
  label: string
  help: string
  /** `core`'s refusal without a basis (v158, 3). */
  error?: string
  options: { value: Basis; label: string }[]
}) {
  const [basis, setBasis] = useState<Basis | undefined>(read)
  const id = useId()
  return (
    <div className="iv-box">
      <fieldset
        className="bo-fs"
        aria-invalid={(error && !basis) || undefined}
        aria-describedby={error && !basis ? `${id}-h ${id}-e` : `${id}-h`}
      >
        <legend className="iv-field__label">{label}</legend>
        <SegmentedControl
          label={label}
          options={options}
          value={basis}
          onChange={(value) => {
            flushSync(() => setBasis(value))
            document.getElementById(form)?.dispatchEvent(new Event('input'))
          }}
          className="bo-start"
        />
        <p className="iv-field__help" id={`${id}-h`}>
          {help}
        </p>
        {error && !basis && (
          <p className="iv-field__error" id={`${id}-e`}>
            {error}
          </p>
        )}
        <input type="hidden" name="basis" form={form} value={basis ?? ''} />
      </fieldset>
    </div>
  )
}

type Keep = {
  form: string
  /** Weights read with no basis: shut until one is chosen. */
  asks: boolean
  read?: Basis
  /** `core` refused: the button stays open (v158, 3). */
  open?: boolean
}

const useShut = ({ form, asks, read, open }: Keep) => {
  const chosen = useChosen(form, read)
  return asks && !open && !chosen
}

/**
 * « Garder les N lignes » (D3 v158, 2): with weights read and no basis, shut until the person
 * chooses one; after `core`'s refusal (v158, 3), open, as drawn.
 */
export function KeepButton({ label, ...keep }: Keep & { label: string }) {
  const shut = useShut(keep)
  return (
    <button type="submit" className="iv-button iv-button--primary" disabled={shut}>
      {label}
    </button>
  )
}

/** Why « Garder » is shut, on the left of the row (v158, 2). */
export function KeepAsk({ text, ...keep }: Keep & { text: string }) {
  const shut = useShut(keep)
  return shut ? (
    <p className="bo-sub" style={{ margin: '0 auto 0 0' }}>
      {text}
    </p>
  ) : null
}
