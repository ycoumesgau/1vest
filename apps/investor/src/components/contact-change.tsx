'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  Combobox,
  type ComboEntry,
  Dialog,
  FieldsNote,
  Note,
  PhoneField,
  type PhoneValue,
  phoneMessage,
  phoneNumberOf,
  phoneProblem,
  phoneValueOf,
  RadioCard,
  RadioCards,
  StatusBanner,
  Toast,
  Toasts,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import type { Declared } from '@/app/(espace)/profil/dossier/mise-a-jour/actions'

/**
 * INV-100 « Modifier vos coordonnées » (D1 v228 `ProfilCoordonnees`, `MProfilCoordonnees`; S-E,
 * step 1): what changes, among three cards. A new address in France or a move to another country
 * is declared to `core`, which opens the update, and « Continuer » leads to INV-106; the phone
 * alone is changed here (the kit's PhoneField, D0 v114), with no proof, the file keeping its
 * approval, and a toast says so.
 */

export type ContactChangeTexts = {
  edit: string
  title: string
  legend: string
  address: string
  addressDesc: string
  country: string
  countryDesc: string
  where: string
  whereHelp: string
  whereSame: string
  wherePick: string
  phone: string
  phoneDesc: string
  phoneField: string
  phoneInvalid: string
  note: string
  cancel: string
  next: string
  failed: string
  /** « Votre numéro de téléphone est modifié. », once saved. */
  phoneDone: string
}

type Choice = 'address' | 'country' | 'phone'

export function ContactChange({
  current,
  phone: currentPhone,
  countries,
  declare,
  savePhone,
  update,
  openOnArrival = false,
  texts,
  locale,
}: {
  /** The country of her home address, which a move leaves. */
  current: string | null
  phone: string
  countries: readonly ComboEntry[]
  declare: (declared: Declared) => Promise<{ ok: true } | { ok: false; field?: string }>
  savePhone: (phone: string) => Promise<{ ok: boolean; fields?: Record<string, string> }>
  /** INV-106, where a declared change leads. */
  update: string
  /** Reached from INV-101's « Modifier » (`?coordonnees=1`, #920 lot 5): open at once. */
  openOnArrival?: boolean
  texts: ContactChangeTexts
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState(openOnArrival)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [country, setCountry] = useState<string | null>(null)
  const [phone, setPhone] = useState<PhoneValue>(() =>
    phoneValueOf(currentPhone, undefined, locale),
  )
  const [error, setError] = useState<{ country?: string; phone?: string } | null>(null)
  const [failed, setFailed] = useState(false)
  const [saved, setSaved] = useState(false)
  const [pending, start] = useTransition()

  const close = () => {
    setOpen(false)
    setChoice(null)
    setCountry(null)
    setPhone(phoneValueOf(currentPhone, undefined, locale))
    setError(null)
    setFailed(false)
  }
  const go = () => {
    setFailed(false)
    if (choice === 'country') {
      if (!country) return setError({ country: texts.wherePick })
      if (country === current) return setError({ country: texts.whereSame })
    }
    // The kit's check: a mobile of the chosen country (the field says the same on leaving it).
    const problem = choice === 'phone' ? phoneProblem(phone) : null
    if (problem) return setError({ phone: phoneMessage(problem, phone.country, locale) })
    setError(null)
    start(async () => {
      if (choice === 'phone') {
        const answer = await savePhone(phoneNumberOf(phone))
        if (answer.ok) {
          close()
          setSaved(true)
          router.refresh()
        } else if (answer.fields?.phone) setError({ phone: texts.phoneInvalid })
        else setFailed(true)
        return
      }
      const declared: Declared =
        choice === 'country'
          ? { change: 'country', residenceCountry: country as string }
          : { change: 'address' }
      const result = await declare(declared)
      if (result.ok) router.push(update)
      else if (result.field === 'unchanged') setError({ country: texts.whereSame })
      else if (result.field === 'unknown_country') setError({ country: texts.wherePick })
      else setFailed(true)
    })
  }

  const card = (value: Choice, label: string, description: string) => (
    <RadioCard
      name="inv-change"
      label={label}
      description={description}
      checked={choice === value}
      onChange={() => {
        setChoice(value)
        setError(null)
      }}
    />
  )

  return (
    <>
      {saved && (
        <Toasts>
          <Toast icon="check-circle" onClose={() => setSaved(false)} locale={locale}>
            {texts.phoneDone}
          </Toast>
        </Toasts>
      )}
      <Button
        variant="tertiary"
        size="sm"
        onClick={() => {
          setSaved(false)
          setOpen(true)
        }}
      >
        {texts.edit}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={texts.title}
        // D1 v228 `ProfilCoordonnees`: the 440 px window with its head; `MProfilCoordonnees`: a
        // sheet from the bottom, to its content.
        phoneSheet
        actions={
          <>
            {/* « Annuler » is secondary in the window, tertiary in the phone's sheet (D1 v228
                `ProfilCoordonnees`, `MProfilCoordonnees`). */}
            <Button variant="secondary" className="inv-wide-only" onClick={close}>
              {texts.cancel}
            </Button>
            <Button variant="tertiary" className="inv-phone-only" onClick={close}>
              {texts.cancel}
            </Button>
            <Button onClick={go} busy={pending} disabled={choice === null}>
              {texts.next}
            </Button>
          </>
        }
        locale={locale}
      >
        <FieldsNote locale={locale} />
        <RadioCards legend={texts.legend}>
          {card('address', texts.address, texts.addressDesc)}
          {card('country', texts.country, texts.countryDesc)}
          {/* The field opens under its own card (D1 v228 `ProfilCoordonnees`). */}
          {choice === 'country' && (
            <div className="iv-radiocards__more">
              <Combobox
                id="inv-change-country"
                label={texts.where}
                help={texts.whereHelp}
                entries={countries.filter((c) => c.value !== current)}
                value={country}
                onChange={(value) => {
                  setCountry(value)
                  setError(null)
                }}
                error={error?.country}
                locale={locale}
              />
            </div>
          )}
          {card('phone', texts.phone, texts.phoneDesc)}
          {choice === 'phone' && (
            <div className="iv-radiocards__more">
              <PhoneField
                id="inv-change-phone"
                label={texts.phoneField}
                value={phone}
                onChange={(value) => {
                  setPhone(value)
                  setError(null)
                }}
                error={error?.phone}
                locale={locale}
              />
            </div>
          )}
        </RadioCards>
        <Note>{texts.note}</Note>
        {failed && (
          <StatusBanner tone="error" wide locale={locale}>
            {texts.failed}
          </StatusBanner>
        )}
      </Dialog>
    </>
  )
}
