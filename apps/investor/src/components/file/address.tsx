'use client'

import type { Locale } from '@1vest/i18n'
import type { FoundAddress } from '@1vest/portal/address'
import { AddressLine } from '@1vest/portal/address-line'

export { SEARCH_DELAY } from '@1vest/portal/address-line'

import { Combobox, type ComboEntry, TextField } from '@1vest/ui'
import type { ReactNode } from 'react'

/** An address as the file keeps it (`core`'s `address`). */
export type Address = {
  line1?: string
  line2?: string
  postalCode?: string
  city?: string
  country?: string
}

export type AddressTexts = {
  line1: string
  line2: string
  line2Help: string
  postalCode: string
  city: string
  country: string
  /** « 1 proposition. », « {{count}} propositions. », said as the list changes. */
  countOne: string
  countMany: string
}

/**
 * An address of INV-42 (D1 v201 `CoordonneesNonLue`): « Adresse » proposed by the national
 * address base in France, « Complément d'adresse », « Code postal » and « Ville », « Pays ». The
 * fields stay free: an address the base does not know is typed whole.
 */
export function AddressFields({
  id,
  value,
  onChange,
  search,
  countries,
  texts,
  wrap = (_field, node) => node,
  onTyped,
  locale,
}: {
  id: string
  value: Address
  onChange: (next: Address) => void
  search: (text: string) => Promise<FoundAddress[]>
  countries: readonly ComboEntry[]
  texts: AddressTexts
  /** Each field in what the step puts around it: the reading's proposal (INV-42, #933). */
  wrap?: (field: keyof Address, node: ReactNode) => ReactNode
  /** The fields she typed or picked, which a reading no longer proposes. */
  onTyped?: (fields: (keyof Address)[]) => void
  locale: Locale
}) {
  const set = (field: keyof Address, text: string | null) => {
    onTyped?.([field])
    const next = { ...value }
    if (text === null || text === '') delete next[field]
    else next[field] = text
    onChange(next)
  }
  // The base knows France only (investor PRD 1.10); elsewhere the address is typed.
  const inFrance = !value.country || value.country === 'FR'
  return (
    <div className="inv-stack inv-gap20">
      {wrap(
        'line1',
        <AddressLine
          id={`${id}-line1`}
          label={texts.line1}
          value={value.line1 ?? ''}
          onType={(text) => set('line1', text)}
          onPick={(found) => {
            onTyped?.(['line1', 'postalCode', 'city', 'country'])
            onChange({
              ...value,
              line1: found.line1,
              postalCode: found.postalCode,
              city: found.city,
              country: 'FR',
            })
          }}
          search={inFrance ? search : null}
          texts={texts}
        />,
      )}
      {wrap(
        'line2',
        <TextField
          id={`${id}-line2`}
          label={texts.line2}
          help={texts.line2Help}
          autoComplete="address-line2"
          value={value.line2 ?? ''}
          maxLength={200}
          onChange={(event) => set('line2', event.currentTarget.value)}
          locale={locale}
        />,
      )}
      <div className="inv-pair">
        {wrap(
          'postalCode',
          <TextField
            id={`${id}-postal`}
            label={texts.postalCode}
            value={value.postalCode ?? ''}
            autoComplete="postal-code"
            maxLength={20}
            onChange={(event) => set('postalCode', event.currentTarget.value)}
            locale={locale}
          />,
        )}
        {wrap(
          'city',
          <TextField
            id={`${id}-city`}
            label={texts.city}
            value={value.city ?? ''}
            autoComplete="address-level2"
            maxLength={100}
            onChange={(event) => set('city', event.currentTarget.value)}
            locale={locale}
          />,
        )}
      </div>
      <div className="inv-pair">
        {wrap(
          'country',
          <Combobox
            id={`${id}-country`}
            label={texts.country}
            entries={countries}
            value={value.country ?? null}
            onChange={(country) => set('country', country)}
            first={['FR']}
            autoComplete="country-name"
            locale={locale}
          />,
        )}
      </div>
    </div>
  )
}
