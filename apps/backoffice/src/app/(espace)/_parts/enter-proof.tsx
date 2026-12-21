'use client'

import type { Locale } from '@1vest/i18n'
import { Icon, Select, TextField } from '@1vest/ui'
import {
  monthsOf,
  type ProofMonths,
  type ProofNote,
  type ProofRead,
  type ProofWords,
  proofAddress,
  proofNoun,
} from '../../../lib/enter-proof'

/** The proof of address's words (D3 v137 `BO-21-saisir-justificatif`, v138 `-etats`). */
export type ProofFieldWords = {
  legend: string
  type: string
  /** The kinds of proof, as BO-94 lists them (`file-choices`), named as in her space. */
  types: { value: string; label: string }[]
  /** The field's text before a kind is chosen, when the reading gave none. */
  typeChoose: string
  typeHelp: string
  date: string
  datePlaceholder: string
  /** Under « Date du justificatif »: valid, older than BO-94's months (`{{date}}`), a notice. */
  ages: { fresh: string; old: string; any: string }
  /** « Ce justificatif ne prouve plus l'adresse… ». */
  old: string
  /** The notes of the checks, with `{{of}}`, `{{on}}`, and the value read where they quote it. */
  notes: Record<ProofNote['key'], string> & { nameRead: string; addressRead: string }
  /** « de la facture », « sur la facture »… by `proofNoun`. */
  of: Record<'bill' | 'notice' | 'certificate', string>
  on: Record<'bill' | 'notice' | 'certificate', string>
  /** « Justificatif de domicile : … » in « Lu dans … ». */
  read: ProofWords
  /** BO-94's longest ages of a proof, in months; today in Paris, `YYYY-MM-DD`. */
  months: ProofMonths
  today: string
}

const ICONS = { ok: 'check-circle', warning: 'warning', info: 'info' } as const

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (all, key: string) => values[key] ?? all)

/**
 * « Justificatif de domicile » under « Nouvelle adresse de résidence », with a piece received
 * (D3 v137 `-justificatif`): its kind and its date, as read or typed; what its age makes of it;
 * and what the reading's checks of the name and the address say.
 */
export function ProofFields({
  value,
  set,
  proof,
  age,
  notes,
  lede,
  error,
  w,
  locale,
}: {
  value: { proofType: string; proofDate: string }
  set: (field: 'proofType' | 'proofDate', value: string) => void
  /** The proof the reading found in the piece, if it found one. */
  proof: ProofRead | null
  /** Its age at « Reçu le », by the kind chosen (`proofAge`). */
  age: 'fresh' | 'old' | 'any' | null
  /** What the reading's checks say (`proofNotes`), under the fields. */
  notes: ProofNote[]
  /** « Justificatif du dossier aujourd'hui : … », or none on the file. */
  lede: string
  /** A refusal of the save, under the field it names (D3 v139: « Date du justificatif »'s). */
  error: { field: 'proofType' | 'proofDate'; message: string } | null
  w: ProofFieldWords
  locale: Locale
}) {
  const noun = proofNoun(value.proofType || proof?.type || '')
  const months = String(monthsOf(value.proofType, w.months))
  const where = proof ? proofAddress(proof) : ''
  const say = (key: ProofNote['key']) =>
    key === 'name.false' && proof?.name
      ? fill(w.notes.nameRead, { on: w.on[noun], name: proof.name })
      : key === 'address.false' && where
        ? fill(w.notes.addressRead, { on: w.on[noun], address: where })
        : fill(w.notes[key], { of: w.of[noun], on: w.on[noun] })
  return (
    <>
      <fieldset className="bo-fs">
        <legend className="iv-field__label">{w.legend}</legend>
        <p className="iv-field__help bo-fs__lede">{lede}</p>
        <div className="bo-grid2">
          <Select
            className="bo-span"
            name="proofType"
            label={w.type}
            options={w.types}
            placeholder={w.typeChoose}
            value={value.proofType}
            onChange={(event) => set('proofType', event.target.value)}
            help={w.typeHelp}
            error={error?.field === 'proofType' ? error.message : undefined}
            locale={locale}
          />
          <TextField
            name="proofDate"
            label={w.date}
            inputMode="numeric"
            placeholder={w.datePlaceholder}
            value={value.proofDate}
            onChange={(event) => set('proofDate', event.currentTarget.value)}
            error={error?.field === 'proofDate' ? error.message : undefined}
            help={
              age === 'fresh'
                ? fill(w.ages.fresh, { months })
                : age === 'old'
                  ? fill(w.ages.old, { months, date: value.proofDate.trim() })
                  : age === 'any'
                    ? w.ages.any
                    : undefined
            }
            locale={locale}
          />
        </div>
      </fieldset>
      {age === 'old' ? (
        <p className="iv-note">
          <Icon name="warning" />
          <span>{w.old}</span>
        </p>
      ) : (
        notes.map((note) => (
          <p className="iv-note" key={note.key}>
            <Icon name={ICONS[note.tone]} />
            <span>{say(note.key)}</span>
          </p>
        ))
      )}
    </>
  )
}
