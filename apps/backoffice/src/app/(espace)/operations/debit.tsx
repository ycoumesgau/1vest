'use client'

import { useEffect, useState } from 'react'

export type DebitAnswer = 'debit_collected' | 'debit_cleared' | 'debit_rejected'

/** Each answer of the bank to one debit: its label, and its line, or why it does not apply. */
export type DebitChoices = Record<
  string,
  { answer: DebitAnswer; label: string; note: string; off: boolean }[]
>

/**
 * « Réponse de la banque » of « Simuler un prélèvement » (D3 v205 `BO-80-prelevement-etats` 2
 * and 3): for the debit chosen in the form's list, an answer that does not apply is inactive,
 * with its reason in its grey line (« Pas encore prélevé », « Déjà encaissé le … »); the first
 * that applies is chosen. `core` refuses the same.
 */
export function DebitAnswers({
  form,
  legend,
  choices,
  first,
}: {
  form: string
  legend: string
  choices: DebitChoices
  /** The debit chosen when the dialog opens. */
  first: string
}) {
  const [chosen, setChosen] = useState(first)
  useEffect(() => {
    const el = document.getElementById(form) as HTMLFormElement | null
    if (!el) return
    const read = () => setChosen(String(new FormData(el).get('subscription') ?? first))
    el.addEventListener('change', read)
    return () => el.removeEventListener('change', read)
  }, [form, first])
  const answers = choices[chosen] ?? []
  const open = answers.find((a) => !a.off)?.answer
  return (
    <fieldset className="iv-fieldset bo-stack bo-stack--tight" key={chosen}>
      <legend className="iv-field__label">{legend}</legend>
      {answers.map((a) => (
        <label key={a.answer} className="iv-check">
          <input
            type="radio"
            name="scenario"
            value={a.answer}
            disabled={a.off}
            defaultChecked={a.answer === open}
          />
          <span>
            {a.label}
            <small>{a.note}</small>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
