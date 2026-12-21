'use client'

import type { Locale } from '@1vest/i18n'
import { Check, Select, TextArea, TextField } from '@1vest/ui'
import { type FormEvent, type ReactNode, useRef, useState } from 'react'
import {
  type FieldError,
  LABEL_MAX,
  readMonths,
  readReasonTexts,
  readShareable,
  TEXT_MAX,
} from '../../../../../lib/refusal-params'
import { saveReasonText, saveShareable, saveValidity } from './refusal-actions'

/** The errors' texts, by key, each with its `{{n}}` and `{{max}}` left to fill. */
type Said = Record<string, string>

const say = (words: Said, e: FieldError | undefined) => {
  if (!e) return undefined
  return Object.entries(e.values ?? {}).reduce(
    (text, [k, v]) => text.replaceAll(`{{${k}}}`, String(v)),
    words[e.key] ?? '',
  )
}

/** The form keeps its fields: nothing is sent, and the panel around it stays ready (`data-refused`). */
function refuse(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  event.currentTarget.dataset.refused = ''
}

type TextName = 'label' | 'fr' | 'en'

/**
 * The field's error as it shows: the one found at « Enregistrer », read again at each change
 * from then; before it, only a text over its length, whose count shows as soon as it is over
 * (D3 v190 state 2: « le compte des caractères s'affiche dès qu'il dépasse »).
 */
function useTextErrors(
  read: (field: (name: TextName) => string) => Partial<Record<TextName, FieldError>>,
) {
  const form = useRef<HTMLFormElement>(null)
  const [tried, setTried] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<TextName, FieldError>>>({})
  const field = (name: TextName) => {
    const v = form.current ? new FormData(form.current).get(name) : null
    return typeof v === 'string' ? v : ''
  }
  const long = (name: TextName, max: number) => {
    const n = field(name).trim().length
    return n > max ? { key: 'bo.params.re.error.long', values: { max, n } } : undefined
  }
  const refresh = (all: boolean) => {
    const found = read(field)
    setErrors(
      all
        ? found
        : Object.fromEntries(
            (['label', 'fr', 'en'] as const).flatMap((name) => {
              const e = long(name, name === 'label' ? LABEL_MAX : TEXT_MAX)
              return e ? [[name, e]] : []
            }),
          ),
    )
    return found
  }
  const onInput = () => refresh(tried)
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    setTried(true)
    const found = refresh(true)
    const first = (['label', 'fr', 'en'] as const).find((n) => found[n])
    if (first) {
      refuse(event)
      form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
    }
  }
  return { form, errors, onInput, onSubmit }
}

export type TextWords = {
  fr: string
  frHelp: string
  en: string
  enHelp: string
  errors: Said
}

function Texts({
  held,
  errors,
  words,
  locale,
  id,
}: {
  held: { fr: string; en: string }
  errors: Partial<Record<TextName, FieldError>>
  words: TextWords
  locale: Locale
  id: string
}) {
  return (
    <>
      <section className="iv-sidepanel__sec">
        <TextArea
          id={`${id}-fr`}
          name="fr"
          label={words.fr}
          help={words.frHelp}
          error={say(words.errors, errors.fr)}
          defaultValue={held.fr}
          rows={3}
          className="bo-fill"
          locale={locale}
        />
      </section>
      <section className="iv-sidepanel__sec">
        <TextArea
          id={`${id}-en`}
          name="en"
          label={words.en}
          help={words.enHelp}
          error={say(words.errors, errors.en)}
          defaultValue={held.en}
          rows={3}
          lang="en"
          className="bo-fill"
          locale={locale}
        />
      </section>
    </>
  )
}

/**
 * « Modifier un motif de refus » (D3 v189 `BO-94-motif`, v190 state 2): the reason, which does
 * not change, then its two texts, each required, at most 300 characters.
 */
export function ReasonTextForm({
  id,
  reason,
  held,
  head,
  note,
  words,
  locale,
}: {
  id: string
  reason: string
  held: { fr: string; en: string }
  head: ReactNode
  note: ReactNode
  words: TextWords
  locale: Locale
}) {
  const { form, errors, onInput, onSubmit } = useTextErrors((field) => {
    const read = readReasonTexts(field)
    return 'errors' in read ? read.errors : {}
  })
  return (
    <form
      ref={form}
      id={id}
      action={saveReasonText}
      noValidate
      onInput={onInput}
      onSubmit={onSubmit}
    >
      <input type="hidden" name="reason" value={reason} />
      {head}
      <Texts held={held} errors={errors} words={words} locale={locale} id={id} />
      {note}
    </form>
  )
}

/**
 * « Ajouter un motif partageable », or « Modifier » one (D3 v189 `BO-94-partageable`, v190 state
 * 4): the warning that no reason tied to a suspicion is shared, the label (once in the list, 60
 * characters at most), the two texts.
 */
export function ShareableForm({
  id,
  was,
  held,
  others,
  head,
  note,
  words,
  label,
  locale,
}: {
  id: string
  /** The label the panel changes, or null for a reason added. */
  was: string | null
  held: { label: string; fr: string; en: string }
  /** The labels of the other reasons, which this one may not take. */
  others: string[]
  head: ReactNode
  note: ReactNode
  words: TextWords
  label: { text: string; help: string }
  locale: Locale
}) {
  const { form, errors, onInput, onSubmit } = useTextErrors((field) => {
    const read = readShareable(field, others)
    return 'errors' in read ? read.errors : {}
  })
  return (
    <form
      ref={form}
      id={id}
      action={saveShareable}
      noValidate
      onInput={onInput}
      onSubmit={onSubmit}
    >
      <input type="hidden" name="was" value={was ?? ''} />
      {head}
      <section className="iv-sidepanel__sec">
        <TextField
          id={`${id}-label`}
          name="label"
          label={label.text}
          help={label.help}
          error={say(words.errors, errors.label)}
          defaultValue={held.label}
          className="bo-fill"
          locale={locale}
        />
      </section>
      <Texts held={held} errors={errors} words={words} locale={locale} id={id} />
      {note}
    </form>
  )
}

/**
 * « Modifier la validité d'une pièce » (D3 v189 `BO-94-validite`, v190 state 3): a dated row's
 * months, from 1 to 24, beside the reason proposed past them; a row with its own rule keeps it,
 * written, and changes only its reason (and, for the identity card, the extension of decree
 * 2013-1188).
 */
export function ValidityForm({
  id,
  row,
  months,
  reason,
  extension,
  reasons,
  head,
  note,
  words,
  locale,
}: {
  id: string
  row: string
  /** The months held, for a dated row; null for a row with its own rule. */
  months: number | null
  reason: string
  /** The extension of decree 2013-1188, on the identity card's row only. */
  extension: { held: boolean; label: string; description: string } | null
  reasons: { value: string; label: string }[]
  head: ReactNode
  note: ReactNode
  words: {
    months: string
    monthsHelp: string
    unit: { one: string; many: string }
    reason: ReactNode
    reasonHelp?: string
    error: string
  }
  locale: Locale
}) {
  const [error, setError] = useState(false)
  const [typed, setTyped] = useState(String(months ?? ''))
  const form = useRef<HTMLFormElement>(null)
  const field = () => form.current?.elements.namedItem('months') as HTMLInputElement | null
  const check = (event: FormEvent<HTMLFormElement>) => {
    if (months === null) return
    if ('error' in readMonths(field()?.value ?? '')) {
      refuse(event)
      setError(true)
      field()?.focus()
    }
  }
  const reasonField = (
    <Select
      id={`${id}-motif`}
      name="motif"
      label={words.reason}
      help={words.reasonHelp}
      defaultValue={reason}
      options={reasons}
      className="bo-fill"
      locale={locale}
    />
  )
  return (
    <form
      ref={form}
      id={id}
      action={saveValidity}
      noValidate
      onSubmit={check}
      onInput={() => {
        const v = field()?.value ?? ''
        setTyped(v.trim())
        if (error) setError('error' in readMonths(v))
      }}
    >
      <input type="hidden" name="row" value={row} />
      {head}
      <section className="iv-sidepanel__sec">
        {months !== null ? (
          <div className="bo-cols bo-cols--2">
            <TextField
              id={`${id}-months`}
              name="months"
              label={words.months}
              help={words.monthsHelp}
              error={error ? words.error : undefined}
              className="bo-fill"
              type="text"
              inputMode="numeric"
              defaultValue={months}
              suffix={typed === '1' ? words.unit.one : words.unit.many}
              locale={locale}
            />
            {reasonField}
          </div>
        ) : (
          <div className="bo-stack">
            {extension && (
              <Check
                name="extension"
                defaultChecked={extension.held}
                label={extension.label}
                description={extension.description}
              />
            )}
            {reasonField}
          </div>
        )}
      </section>
      {note}
    </form>
  )
}
