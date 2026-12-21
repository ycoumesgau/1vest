'use client'

import type { Locale } from '@1vest/i18n'
import { type Commune, loadCommunes } from '@1vest/places'
import {
  BirthPlace,
  type BirthPlaceValue,
  Check,
  Combobox,
  type ComboEntry,
  TextField,
} from '@1vest/ui'
import { useEffect, useState } from 'react'
import {
  type BankTyped,
  CIVILITIES,
  ID_TYPES,
  type IdentityTyped,
  PERSON_FIELDS,
} from '../../../lib/enter-identity'

/** « Identité et pièce d'identité »'s words (D3 v132, v133 `BO-21-saisir-identite`). */
export type IdentityWords = {
  type: string
  types: Record<(typeof ID_TYPES)[number], string>
  number: string
  issuingCountry: string
  issuedOn: string
  expiresOn: string
  dayPlaceholder: string
  civility: string
  civilities: Record<(typeof CIVILITIES)[number], string>
  lastName: string
  birthName: string
  firstNames: string
  firstNamesHelp: string
  birthDate: string
  nationality: string
  /** « A-t-elle une autre nationalité ? ». */
  other: string
  yes: string
  no: string
  nationality2: string
}

/** « Coordonnées bancaires »'s words (D3 v132, v133 `BO-21-saisir-banque`). */
export type BankWords = { iban: string; bic: string; accountHolder: string; joint: string }

/** The communes, loaded once the entry is shown (about a megabyte, `@1vest/places`). */
function useCommunes() {
  const [list, setList] = useState<readonly Commune[]>([])
  useEffect(() => {
    let live = true
    void loadCommunes().then((communes) => {
      if (live) setList(communes)
    })
    return () => {
      live = false
    }
  }, [])
  return list
}

/**
 * The new piece, then the person as the file holds her (D3 `-identite`): « Civilité » says the
 * file's identity is unchanged while it is, or what the file holds once a field differs. A third
 * nationality the file keeps is said, never added (D3 v132).
 */
export function IdentityFields({
  value,
  start,
  set,
  legend,
  today,
  person,
  third,
  pending,
  countries,
  nationalities,
  w,
  locale,
}: {
  value: IdentityTyped
  start: IdentityTyped
  set: (change: Partial<IdentityTyped>) => void
  legend: string
  /** « Pièce du dossier aujourd'hui : … ». */
  today: string
  /** Under « Civilité »: unchanged, or what the file holds. */
  person: { same: string; other: string }
  /** « Le dossier garde aussi : … », when the file holds a third nationality. */
  third?: string
  /** The piece's fields on the side not received yet, and what to say under them (D3 v137). */
  pending?: { fields: readonly string[]; help: string | Record<string, string> }
  countries: readonly ComboEntry[]
  nationalities: readonly ComboEntry[]
  w: IdentityWords
  locale: Locale
}) {
  const communes = useCommunes()
  const changed = PERSON_FIELDS.some((k) => value[k] !== start[k])
  const birth: BirthPlaceValue = {
    country: value.birthCountry || null,
    commune: value.birthCommune || null,
    department: null,
    city: value.birthCountry === 'FR' ? '' : value.birthPlace,
  }
  // « Au verso, pas encore reçu. » under a field of the side not received, while it is empty.
  const waiting = (name: keyof IdentityTyped) =>
    pending?.fields.includes(name) && !value[name]
      ? typeof pending.help === 'string'
        ? pending.help
        : pending.help[name]
      : undefined
  const day = (name: 'issuedOn' | 'expiresOn' | 'birthDate', label: string) => (
    <TextField
      name={`id.${name}`}
      label={label}
      inputMode="numeric"
      placeholder={w.dayPlaceholder}
      value={value[name]}
      onChange={(event) => set({ [name]: event.currentTarget.value })}
      help={waiting(name)}
      locale={locale}
    />
  )
  return (
    <>
      <fieldset className="bo-fs">
        <legend className="iv-field__label">{legend}</legend>
        <p className="iv-field__help bo-fs__lede">{today}</p>
        <div className="bo-grid2">
          <Combobox
            name="id.type"
            label={w.type}
            entries={ID_TYPES.map((t) => ({ value: t, label: w.types[t] }))}
            value={value.type || null}
            onChange={(type) => set({ type: type ?? '' })}
            locale={locale}
          />
          <TextField
            name="id.number"
            label={w.number}
            maxLength={40}
            autoComplete="off"
            value={value.number}
            onChange={(event) => set({ number: event.currentTarget.value })}
            help={waiting('number')}
            locale={locale}
          />
          <Combobox
            name="id.issuingCountry"
            label={w.issuingCountry}
            entries={countries}
            first={['FR']}
            value={value.issuingCountry || null}
            onChange={(issuingCountry) => set({ issuingCountry: issuingCountry ?? '' })}
            locale={locale}
          />
          {day('issuedOn', w.issuedOn)}
          {day('expiresOn', w.expiresOn)}
        </div>
      </fieldset>
      <fieldset className="bo-fs">
        <legend className="iv-field__label">{w.civility}</legend>
        <p className="iv-field__help bo-fs__lede">{changed ? person.other : person.same}</p>
        <div className="bo-radiorow">
          {CIVILITIES.map((civility) => (
            <Check
              key={civility}
              type="radio"
              name="id.civility"
              value={civility}
              label={w.civilities[civility]}
              checked={value.civility === civility}
              onChange={() => set({ civility })}
            />
          ))}
        </div>
      </fieldset>
      <div className="bo-grid2">
        <TextField
          name="id.lastName"
          label={w.lastName}
          maxLength={100}
          autoComplete="off"
          value={value.lastName}
          onChange={(event) => set({ lastName: event.currentTarget.value })}
          locale={locale}
        />
        <TextField
          name="id.birthName"
          label={w.birthName}
          maxLength={100}
          autoComplete="off"
          value={value.birthName}
          onChange={(event) => set({ birthName: event.currentTarget.value })}
          locale={locale}
        />
        <TextField
          name="id.firstNames"
          label={w.firstNames}
          help={w.firstNamesHelp}
          maxLength={200}
          autoComplete="off"
          value={value.firstNames}
          onChange={(event) => set({ firstNames: event.currentTarget.value })}
          locale={locale}
        />
        {day('birthDate', w.birthDate)}
        <BirthPlace
          idPrefix="bo21-birth"
          countries={countries}
          communes={communes}
          value={birth}
          onChange={(next) => {
            const commune = next.commune ? communes.find((c) => c.code === next.commune) : null
            set({
              birthCountry: next.country ?? '',
              birthCommune: next.country === 'FR' ? (next.commune ?? '') : '',
              birthPlace: next.country === 'FR' ? (commune?.name ?? '') : next.city,
            })
          }}
          locale={locale}
        />
        <input type="hidden" name="id.birthCountry" value={value.birthCountry} />
        <input type="hidden" name="id.birthCommune" value={value.birthCommune} />
        <input type="hidden" name="id.birthPlace" value={value.birthPlace} />
        <Combobox
          name="id.nationality"
          label={w.nationality}
          entries={nationalities}
          first={['FR']}
          value={value.nationality || null}
          onChange={(nationality) => set({ nationality: nationality ?? '' })}
          locale={locale}
        />
        {/* Beside « Nationalité », as D3 draws it; the second opens under them. */}
        <fieldset className="bo-fs">
          <legend className="iv-field__label">{w.other}</legend>
          <div className="bo-radiorow">
            {(['yes', 'no'] as const).map((answer) => (
              <Check
                key={answer}
                type="radio"
                name="id.other"
                value={answer}
                label={w[answer]}
                checked={value.other === answer}
                onChange={() => set({ other: answer })}
              />
            ))}
          </div>
        </fieldset>
        {value.other === 'yes' && (
          <>
            {/* D3 v135: the left column empty, « Autre nationalité » under the question, the
                third the file keeps as its help. */}
            <span className="bo-skip" aria-hidden="true" />
            <Combobox
              name="id.nationality2"
              label={w.nationality2}
              help={third}
              entries={nationalities}
              value={value.nationality2 || null}
              onChange={(nationality2) => set({ nationality2: nationality2 ?? '' })}
              locale={locale}
            />
          </>
        )}
      </div>
    </>
  )
}

/** The account read on the RIB received, checked by the person (D3 `-banque`). */
export function BankFields({
  value,
  set,
  legend,
  today,
  w,
  locale,
}: {
  value: BankTyped
  set: (change: Partial<BankTyped>) => void
  legend: string
  /** « Dans le dossier aujourd'hui : FR76 ···· 0233, au nom de … ». */
  today: string
  w: BankWords
  locale: Locale
}) {
  return (
    <fieldset className="bo-fs">
      <legend className="iv-field__label">{legend}</legend>
      <p className="iv-field__help bo-fs__lede">{today}</p>
      <div className="bo-stack">
        <TextField
          name="bank.iban"
          label={w.iban}
          maxLength={50}
          autoComplete="off"
          spellCheck={false}
          value={value.iban}
          onChange={(event) => set({ iban: event.currentTarget.value })}
          locale={locale}
        />
        <div className="bo-grid2">
          <TextField
            name="bank.bic"
            label={w.bic}
            maxLength={20}
            autoComplete="off"
            spellCheck={false}
            value={value.bic}
            onChange={(event) => set({ bic: event.currentTarget.value })}
            locale={locale}
          />
          <TextField
            name="bank.accountHolder"
            label={w.accountHolder}
            maxLength={200}
            autoComplete="off"
            value={value.accountHolder}
            onChange={(event) => set({ accountHolder: event.currentTarget.value })}
            locale={locale}
          />
        </div>
        <Check
          name="bank.joint"
          label={w.joint}
          checked={value.joint === 'on'}
          onChange={(event) => set({ joint: event.currentTarget.checked ? 'on' : '' })}
        />
      </div>
    </fieldset>
  )
}
