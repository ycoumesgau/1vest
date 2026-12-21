'use client'

import { RadioCard, RadioCards } from '@1vest/ui'
import type { RefObject } from 'react'

/** One answer of « Quel type de fonds ? »: its value, its title and its line. */
export type FundOption = { value: string; label: string; description: string }

/**
 * « Quel type de fonds ? » (D1 v278 `VehiculeEtats`, #790 point 5): asked under « Nature de
 * l'entité » for « Fonds d'investissement » only. The minimum of some classes depends on it;
 * 1vest checks it at the file's review. Unanswered, « Continuer » brings the reader back here.
 */
export function FundType({
  name,
  value,
  onChange,
  options,
  legend,
  help,
  disabled = false,
  focus,
}: {
  name: string
  value: string | null
  onChange: (value: string) => void
  options: FundOption[]
  legend: string
  help: string
  disabled?: boolean
  focus?: RefObject<HTMLDivElement | null>
}) {
  return (
    <div ref={focus}>
      <RadioCards
        legend={
          <>
            {legend}
            <small>{help}</small>
          </>
        }
      >
        {options.map((o) => (
          <RadioCard
            key={o.value}
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            disabled={disabled}
            label={o.label}
            description={o.description}
          />
        ))}
      </RadioCards>
    </div>
  )
}
