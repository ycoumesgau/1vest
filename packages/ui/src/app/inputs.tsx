'use client'

import {
  type ClipboardEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import { otpTyped } from '../helpers'
import type { IconName } from '../icons'
import { Button, IconButton } from './actions'
import { type Choice, useChoice } from './choice'
import { useFloatingList } from './float'

type FieldFrame = {
  label: ReactNode
  /**
   * Shown as « (facultatif) » after the label, never an asterisk; `'feminine'` for a label whose
   * noun is (« Note (facultative) », D3 v108 BO-26).
   */
  optional?: boolean | 'feminine'
  help?: ReactNode
  error?: ReactNode
  /** The id of an error written outside the field, which it shares (a period, under both dates). */
  errorRef?: string
  disabled?: boolean
  readOnly?: boolean
  /** Visually hidden label (search fields): the label stays for assistive technologies. */
  hideLabel?: boolean
  className?: string
}

function Field({
  id,
  label,
  optional,
  help,
  error,
  errorRef,
  disabled,
  readOnly,
  hideLabel,
  className,
  locale,
  labelId,
  children,
}: FieldFrame &
  WithLocale & {
    id: string
    children: ReactNode
    /**
     * A field that is no form control names itself by the label's id (Select's combobox): the
     * label is then a `span` (D0 v98), a `label` being for form controls only.
     */
    labelId?: string
  }) {
  const Label = labelId ? 'span' : 'label'
  return (
    <div
      className={cx(
        'iv-field',
        error || errorRef ? 'iv-field--error' : undefined,
        disabled && 'iv-field--disabled',
        readOnly && 'iv-field--readonly',
        className,
      )}
    >
      <Label
        className={hideLabel ? 'iv-sr' : 'iv-field__label'}
        htmlFor={labelId ? undefined : id}
        id={labelId}
      >
        {label}
        {optional && (
          <>
            {' '}
            <small>
              {tx(optional === 'feminine' ? 'ui.field.optional.f' : 'ui.field.optional', locale)}
            </small>
          </>
        )}
      </Label>
      {children}
      {help && !error && !errorRef && (
        <p className="iv-field__help" id={`${id}-help`}>
          {help}
        </p>
      )}
      {error && (
        <p className="iv-field__error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  )
}

const describedBy = (id: string, help: unknown, error: unknown) =>
  error ? `${id}-error` : help ? `${id}-help` : undefined

/**
 * TextField: a visible label, help and error tied to the field (`aria-describedby`). One line
 * only: a text of several lines is a TextArea, with its dictation (D0 v81).
 */
export function TextField({
  label,
  optional,
  help,
  error,
  errorRef,
  hideLabel,
  className,
  prefix,
  suffix,
  icon,
  locale,
  id: givenId,
  disabled,
  readOnly,
  ...input
}: FieldFrame &
  WithLocale & {
    prefix?: ReactNode
    /** A unit or a currency after the value (« € »). */
    suffix?: ReactNode
    icon?: IconName
    /** An action placed inside the field, after the value (show the password, clear). */
    trailing?: ReactNode
  } & Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'>) {
  const autoId = useId()
  const id = givenId ?? autoId
  const { trailing, ...rest } = input as typeof input & { trailing?: ReactNode }
  const common = {
    id,
    disabled,
    readOnly,
    'aria-invalid': error || errorRef ? true : undefined,
    'aria-describedby': errorRef ?? describedBy(id, help, error),
  }
  return (
    <Field
      {...{ id, label, optional, help, error, errorRef, hideLabel, className, locale }}
      {...{ disabled, readOnly }}
    >
      <div className="iv-input">
        {icon && <Icon name={icon} size="sm" />}
        {prefix && <span className="iv-input__affix">{prefix}</span>}
        <input {...common} {...rest} />
        {suffix && <span className="iv-input__affix">{suffix}</span>}
        {trailing}
      </div>
    </Field>
  )
}

/** A password field with its « show » button (`aria-pressed`), as SignIn draws it. */
export function PasswordField(
  props: Omit<Parameters<typeof TextField>[0], 'type' | 'trailing'> & WithLocale,
) {
  const [shown, setShown] = useState(false)
  return (
    <TextField
      {...props}
      type={shown ? 'text' : 'password'}
      autoComplete={props.autoComplete ?? 'current-password'}
      trailing={
        <IconButton
          icon={shown ? 'visibility-off' : 'visibility'}
          label={tx(shown ? 'ui.password.hide' : 'ui.password.show', props.locale)}
          aria-pressed={shown}
          size="sm"
          className="iv-input__end"
          onClick={() => setShown((value) => !value)}
        />
      }
    />
  )
}

/** An option of Select: a language names itself in its own language (`lang`, D0 v98). */
export type SelectOption = Choice & {
  lang?: string
  /** Why an unavailable option cannot be chosen, in a few words (« Aucun fonds ouvert »). */
  reason?: string
  /**
   * A second line under the label, what the option holds (« 1 consultation »; D1 (suite) v57
   * `MAssembleesVotes` 1 b), in the kit's rich option.
   */
  meta?: string
  /**
   * The field's text at phone width, where the field is half the width and the label would be
   * cut (D1 v221: « Toutes » for « Toutes les années »). The list keeps the whole label.
   */
  short?: string
  /**
   * An option that does something rather than a value (D2 v211 PAR-31-revue 1: « Créer un nouveau
   * client »): last of the list, under a rule, with this icon, in the link's colour. It is a real
   * option, the arrows and Enter reach it; the screen acts on its value in `onChange`.
   */
  action?: IconName
}

/**
 * Select (D0 v98): a short list (up to about fifteen entries) opened in the design system's own
 * list, the Combobox's, never the browser's. The ARIA « select-only combobox » pattern
 * (`useChoice`): the field is a `combobox` that keeps the focus. `fit` is the narrow field of the
 * top bar's language selector: it takes its value's width, its list at least the field's, up to
 * 320 px, on the field's end edge. A hidden `<select>` holds the value: the form posts it under
 * `name`, `required` and a form's reset work as they did, and `onChange` receives its `change`
 * event (`event.target.value`).
 */
export function Select({
  label,
  optional,
  help,
  error,
  hideLabel,
  className,
  icon,
  options,
  fit,
  placeholder,
  locale,
  id: givenId,
  disabled,
  ...select
}: FieldFrame &
  WithLocale & {
    icon?: IconName
    options: readonly SelectOption[]
    /** The narrow field with its leading icon (the top bar's language selector, D0 v98). */
    fit?: boolean
    /**
     * The text of the field without a value (« Choisir », in `text-muted`, D0 v98). It is no
     * option of the list; the form posts '' until a choice, and `required` refuses it.
     */
    placeholder?: string
  } & SelectHTMLAttributes<HTMLSelectElement>) {
  const autoId = useId()
  const id = givenId ?? autoId
  const ids = { label: `${id}-label`, list: `${id}-list` }
  const native = useRef<HTMLSelectElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const controlled = select.value !== undefined
  const [own, setOwn] = useState(() =>
    select.defaultValue !== undefined
      ? String(select.defaultValue)
      : placeholder !== undefined
        ? ''
        : (options[0]?.value ?? ''),
  )
  const current = controlled ? String(select.value) : own
  // A value that no option holds shows the placeholder, or else the first option, as a browser's
  // select does.
  const shown =
    options.find((option) => option.value === current) ??
    (placeholder !== undefined ? undefined : options[0])

  // The form was refused while the list had no value: the kit's own error, until a choice or a
  // reset.
  const [refused, setRefused] = useState(false)
  const fault = error ?? (refused ? tx('ui.combo.error', locale) : undefined)

  // The value the browser holds after hydration (a page restored from history), and after a
  // form's reset, which fires no `change`.
  useEffect(() => {
    const element = native.current
    if (!element) return
    if (!controlled) setOwn(element.value)
    const form = element.form
    if (!form) return
    const reset = () =>
      setTimeout(() => {
        setOwn(element.value)
        setRefused(false)
      })
    form.addEventListener('reset', reset)
    return () => form.removeEventListener('reset', reset)
  }, [controlled])

  const choice = useChoice({
    options,
    current: shown?.value,
    disabled,
    listId: ids.list,
    anchor,
    row: 44,
    pad: 12,
    max: { wide: 288, narrow: 232 },
    choose: (value) => {
      const element = native.current
      if (element && element.value !== value) {
        // The value's own setter, then the events a browser fires: React gives `onChange` the
        // select itself, as before.
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(
          element,
          value,
        )
        element.dispatchEvent(new Event('input', { bubbles: true }))
        element.dispatchEvent(new Event('change', { bubbles: true }))
      }
      if (!controlled) setOwn(value)
      setRefused(false)
    },
  })
  // Over the page, never cut by a card or a panel (owner, 15 December 2026).
  useFloatingList(choice.open, anchor, list, { up: choice.up, fit })

  return (
    <Field
      {...{ id, label, optional, help, hideLabel, locale, disabled }}
      error={fault}
      className={cx(
        'iv-selectbox',
        choice.open && 'iv-selectbox--open',
        choice.up && 'iv-selectbox--up',
        fit && 'iv-selectbox--fit',
        className,
      )}
      labelId={ids.label}
    >
      <div ref={anchor} className="iv-combo__anchor">
        <div className="iv-input iv-input--select">
          {icon && <Icon name={icon} size="sm" />}
          <div
            ref={box}
            id={id}
            className="iv-selectbox__value"
            role="combobox"
            tabIndex={disabled ? -1 : 0}
            aria-labelledby={ids.label}
            aria-haspopup="listbox"
            aria-expanded={choice.open}
            aria-controls={ids.list}
            aria-activedescendant={choice.activeId}
            aria-invalid={fault ? true : undefined}
            aria-required={select.required ? true : undefined}
            aria-disabled={disabled ? true : undefined}
            aria-describedby={describedBy(id, help, fault)}
            onKeyDown={choice.onKeyDown}
            onClick={() => !disabled && choice.toggle()}
            onBlur={choice.close}
          >
            <span className={cx('iv-selectbox__text', !shown && 'is-empty')} lang={shown?.lang}>
              {shown?.short ? (
                <>
                  <span className="iv-selectbox__long">{shown.label}</span>
                  <span className="iv-selectbox__short">{shown.short}</span>
                </>
              ) : shown ? (
                shown.label
              ) : (
                placeholder
              )}
            </span>
          </div>
          <select
            ref={native}
            className="iv-selectbox__native"
            tabIndex={-1}
            aria-hidden="true"
            disabled={disabled}
            {...select}
            // A form refused for an empty required list: the field says it (« Choisissez une
            // entrée de la liste. ») and takes the focus when it is the form's first refusal,
            // never this hidden select.
            onInvalid={(event) => {
              event.preventDefault()
              setRefused(true)
              const first = Array.from(event.currentTarget.form?.elements ?? []).find(
                (control) =>
                  'validity' in control && !(control as HTMLSelectElement).validity.valid,
              )
              if (!first || first === event.currentTarget) box.current?.focus()
            }}
            onFocus={() => box.current?.focus()}
            // A value set on the select itself (the guide's example, DL-08) shows as a choice.
            onChange={(event) => {
              if (!controlled) setOwn(event.currentTarget.value)
              setRefused(false)
              select.onChange?.(event)
            }}
          >
            {placeholder !== undefined && <option value="">{placeholder}</option>}
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <ul
          ref={list}
          className="iv-combo__list"
          id={ids.list}
          // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the listbox of the ARIA select-only combobox pattern (D0 v98)
          role="listbox"
          aria-labelledby={ids.label}
          tabIndex={-1}
          hidden={!choice.open}
          // A press on the list keeps the focus in the field.
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((option, index) => {
            const selected = option.value === shown?.value
            return (
              // biome-ignore lint/a11y/useFocusableInteractive: the focus stays in the field, `aria-activedescendant` names the option
              // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are the field's, the pattern's
              <li
                key={option.value}
                id={choice.optionId(index)}
                className={cx(
                  'iv-combo__option',
                  option.meta && 'iv-combo__option--rich',
                  option.action && 'iv-combo__option--action',
                  index === choice.active && 'is-active',
                )}
                // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: an option of the ARIA select-only combobox pattern (D0 v98)
                role="option"
                aria-selected={selected}
                aria-disabled={option.disabled ? true : undefined}
                lang={option.lang}
                onClick={() => choice.pick(index)}
              >
                <span className="iv-combo__text">
                  {option.action && <Icon name={option.action} size="sm" />}
                  {option.label}
                  {option.meta && <small>{option.meta}</small>}
                </span>
                {option.reason && (
                  <>
                    {' '}
                    <span className="iv-combo__meta">{option.reason}</span>
                  </>
                )}
                {selected && <Icon name="check" className="iv-combo__check" />}
              </li>
            )
          })}
        </ul>
      </div>
    </Field>
  )
}

/** Checkbox or radio of SelectionControls, with an optional second line. */
export function Check({
  type = 'checkbox',
  label,
  description,
  className,
  indeterminate,
  child,
  ...input
}: {
  type?: 'checkbox' | 'radio'
  label: ReactNode
  description?: ReactNode
  /** « Tout sélectionner » when only some rows are: neither ticked nor empty. */
  indeterminate?: boolean
  /** A row under an indeterminate parent, indented (D0 v14). */
  child?: boolean
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <label className={cx('iv-check', child && 'iv-check--child', className)}>
      <input
        type={type}
        ref={(element) => {
          if (element) element.indeterminate = Boolean(indeterminate)
        }}
        {...input}
      />
      <span>
        {label}
        {description && <small>{description}</small>}
      </span>
    </label>
  )
}

/** A group of checks or radios, named by a visible legend. */
export function ChoiceGroup({
  legend,
  children,
  className,
}: {
  legend: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <fieldset className={cx('iv-fieldset', className)}>
      <legend className="iv-field__label">{legend}</legend>
      {children}
    </fieldset>
  )
}

/** Switch of SelectionControls: a checkbox with the role `switch`. */
export function Switch({
  label,
  className,
  ...input
}: { label: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'>) {
  return (
    <label className={cx('iv-switch', className)}>
      <span>{label}</span>
      <input type="checkbox" role="switch" aria-checked={input.checked} {...input} />
    </label>
  )
}

/**
 * RadioCards (D0 v14, asked by D2 for PAR-22): a single choice among two to four cards, each with
 * a sentence. The question is the group's legend; `row` sets two or three cards side by side from
 * 600 px; `error` writes the message under the group and ties it to it.
 */
export function RadioCards({
  legend,
  row,
  error,
  more,
  className,
  children,
}: {
  legend: ReactNode
  row?: boolean
  /** A screen's own layout of the cards (D3 v129 `bo-cards2`: two columns). */
  className?: string
  error?: ReactNode
  /**
   * D0 v25 (INV-60): what opens under the cards while « Une autre société » is chosen, the search
   * in the register. It stays in the group, and its first field takes the focus when it opens.
   */
  more?: ReactNode
  children: ReactNode
}) {
  const id = useId()
  const moreRef = useRef<HTMLDivElement>(null)
  const open = more != null && more !== false
  // The field takes the focus when the card that opens it is chosen, not when a page is restored
  // with it already open.
  const wasOpen = useRef(open)
  useEffect(() => {
    if (open && !wasOpen.current)
      moreRef.current?.querySelector<HTMLElement>('input, select, textarea')?.focus()
    wasOpen.current = open
  }, [open])
  return (
    <fieldset
      className={cx(
        'iv-radiocards',
        row && 'iv-radiocards--row',
        className,
        error ? 'iv-radiocards--error' : undefined,
      )}
      aria-describedby={error ? `${id}-e` : undefined}
    >
      <legend>{legend}</legend>
      {children}
      {open && (
        <div className="iv-radiocards__more" ref={moreRef}>
          {more}
        </div>
      )}
      {error && (
        <p className="iv-field__error" id={`${id}-e`}>
          {error}
        </p>
      )}
    </fieldset>
  )
}

/**
 * RadioCard: one card of RadioCards, the native radio inside. A disabled card says why in its
 * `description`. `meta` (D0 v23, the entity card of INV-60) is a line under the description: the
 * Badge of the entity's file and its validity. `multiple` gives the card a checkbox, for a
 * question with several answers in a Questionnaire, or a choice of several people (D2 v167, a
 * household's members).
 */
export function RadioCard({
  label,
  description,
  meta,
  icon,
  multiple,
  className,
  ...input
}: {
  label: ReactNode
  /** One line, or several: each its own line of description. */
  description?: ReactNode | ReactNode[]
  meta?: ReactNode
  icon?: IconName
  multiple?: boolean
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const lines = (Array.isArray(description) ? description : [description]).filter(Boolean)
  return (
    <label className={cx('iv-radiocard', className)}>
      <input type={multiple ? 'checkbox' : 'radio'} {...input} />
      {icon && (
        <span className="iv-radiocard__icon">
          <Icon name={icon} />
        </span>
      )}
      <span className="iv-radiocard__text">
        <span className="iv-radiocard__title">{label}</span>
        {lines.map((line, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the lines are fixed in order
          <span key={i} className="iv-radiocard__desc">
            {line}
          </span>
        ))}
        {meta && <span className="iv-radiocard__meta">{meta}</span>}
      </span>
    </label>
  )
}

/** DateField: typed date, format JJ/MM/AAAA (the browser's picker on a phone is native). */
export function DateField(props: Omit<Parameters<typeof TextField>[0], 'icon'> & WithLocale) {
  return (
    <TextField
      icon="calendar"
      inputMode="numeric"
      placeholder={tx('ui.date.placeholder', props.locale)}
      help={props.help ?? tx('ui.date.help', props.locale)}
      {...props}
    />
  )
}

type DatePart = Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> & { error?: ReactNode }

/**
 * The errors of a pair of dates, written once under both, in place of the help (D0 v14). Each
 * date that has an error is marked and tied to its own message; two messages are both written.
 */
function PairFoot({
  id,
  errors,
  help,
}: {
  id: string
  errors: [ReactNode, ReactNode]
  help: ReactNode
}) {
  const shown = errors.filter(Boolean)
  if (shown.length === 0) return <p className="iv-field__help">{help}</p>
  return (
    <>
      {errors.map((error, i) =>
        error ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the first date, then the second
          <p key={i} className="iv-field__error" id={`${id}-error-${i}`}>
            {error}
          </p>
        ) : null,
      )}
    </>
  )
}

const pairRef = (id: string, error: ReactNode, i: number) =>
  error ? `${id}-error-${i}` : undefined

/**
 * DateRangeField, the « période » variant of DateField: a legend and two dates, « Du » and « Au ».
 * An error says the bound (« La date de fin suit le 01/01/2026 »): it is written under both
 * dates, in place of the help, and the date it concerns is marked (D0 v14).
 */
export function DateRangeField({
  legend,
  from,
  to,
  help,
  optional,
  locale,
}: {
  legend: ReactNode
  from: DatePart
  to: DatePart
  /** One help for both dates, under them (the format by default). */
  help?: ReactNode
  optional?: boolean
} & WithLocale) {
  const id = useId()
  return (
    <ChoiceGroup legend={legend} className="iv-daterange">
      <div className="iv-daterange__row">
        <DateField
          label={tx('ui.date.from', locale)}
          optional={optional}
          locale={locale}
          {...from}
          error={undefined}
          errorRef={pairRef(id, from.error, 0)}
          help={undefined}
        />
        <DateField
          label={tx('ui.date.to', locale)}
          optional={optional}
          locale={locale}
          {...to}
          error={undefined}
          errorRef={pairRef(id, to.error, 1)}
          help={undefined}
        />
      </div>
      <PairFoot id={id} errors={[from.error, to.error]} help={help ?? tx('ui.date.help', locale)} />
    </ChoiceGroup>
  )
}

/**
 * DateTimeField, the rare « date et heure » variant (D0 v14): the date, then the time as a
 * 24-hour text field (« HH:MM », a keyboard with the colon), with one help under both (Paris time
 * by default); an error takes the help's place, as in DateRangeField.
 */
export function DateTimeField({
  legend,
  date,
  time,
  help,
  locale,
}: { legend: ReactNode; date: DatePart; time: DatePart; help?: ReactNode } & WithLocale) {
  const id = useId()
  return (
    <ChoiceGroup legend={legend} className="iv-daterange iv-daterange--time">
      <div className="iv-daterange__row">
        <DateField
          label={tx('ui.date.label', locale)}
          locale={locale}
          {...date}
          error={undefined}
          errorRef={pairRef(id, date.error, 0)}
          help={undefined}
        />
        <TextField
          label={tx('ui.date.time', locale)}
          icon="clock"
          placeholder={tx('ui.date.time.placeholder', locale)}
          locale={locale}
          {...time}
          error={undefined}
          errorRef={pairRef(id, time.error, 1)}
        />
      </div>
      <PairFoot
        id={id}
        errors={[date.error, time.error]}
        help={help ?? tx('ui.date.time.help', locale)}
      />
    </ChoiceGroup>
  )
}

/** SearchField: role `search`, a hidden label, a clear button when there is a value. */
export function SearchField({
  label,
  value,
  onChange,
  onClear,
  results,
  className,
  busy,
  showLabel = false,
  locale,
  ...input
}: {
  label: string
  value: string
  onChange: (value: string) => void
  onClear?: () => void
  /** The label shown over the field (`.iv-field__label`, D2 PAR-40 at desktop width); hidden by default. */
  showLabel?: boolean
  /** A search is running: an indicator in place of the clear button. */
  busy?: boolean
  /** The count of results, announced politely. */
  results?: ReactNode
  className?: string
} & WithLocale &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'results'>) {
  const id = useId()
  return (
    <div className={cx('iv-searchfield', className)}>
      <search className="iv-field">
        <label className={showLabel ? 'iv-field__label' : 'iv-sr'} htmlFor={id}>
          {label}
        </label>
        <div className="iv-input iv-input--search">
          <Icon name="search" size="sm" />
          <input
            id={id}
            type="search"
            placeholder={label}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            {...input}
          />
          {busy ? (
            <output
              className="iv-spinner iv-searchfield__busy"
              aria-label={tx('ui.search.busy', locale)}
            />
          ) : (
            value && (
              <IconButton
                icon="close"
                size="sm"
                label={tx('ui.search.clear', locale)}
                onClick={() => (onClear ? onClear() : onChange(''))}
              />
            )
          )}
        </div>
      </search>
      {results !== undefined && (
        <p className="iv-t-footnote iv-muted" role="status">
          {results}
        </p>
      )}
    </div>
  )
}

/**
 * OtpField: one logical entry. Pasting the whole code fills every box; typing moves forward;
 * Backspace on an empty box goes back. `onComplete` fires when every box holds a digit.
 */
export function OtpField({
  label,
  length = 6,
  value,
  onChange,
  onComplete,
  help,
  error,
  name,
  expired,
  onResend,
  locale,
}: {
  label: ReactNode
  length?: number
  value: string
  onChange: (value: string) => void
  onComplete?: (code: string) => void
  /** The field's name in its form: the code is posted under it (the boxes have none). */
  name?: string
  help?: ReactNode
  error?: ReactNode
  /** The code is past its time: the boxes are disabled and a new code is offered. */
  expired?: boolean
  onResend?: () => void
} & WithLocale) {
  const id = useId()
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const digits = Array.from({ length }, (_, i) => value[i] ?? '')
  const set = (next: string) => {
    const clean = next.replace(/\D/g, '').slice(0, length)
    onChange(clean)
    // Once per code: the same full code typed or pasted again is not sent a second time.
    if (clean.length === length && clean !== value) onComplete?.(clean)
    return clean
  }
  const onInput = (index: number, typed: string) => {
    const next = otpTyped(value, index, typed, length)
    set(next.value)
    boxes.current[next.focus]?.focus()
  }
  const onKey = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      // On an empty box: clear the one before it and move there.
      boxes.current[index - 1]?.focus()
      set(value.slice(0, index - 1))
      event.preventDefault()
    } else if (event.key === 'Backspace' && digits[index]) {
      // On a filled box: clear it and every digit after it, so no digit shifts box.
      set(value.slice(0, index))
      event.preventDefault()
    } else if (event.key === 'ArrowLeft' && index > 0) boxes.current[index - 1]?.focus()
    else if (event.key === 'ArrowRight' && index < length - 1) boxes.current[index + 1]?.focus()
  }
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault()
    const clean = set(event.clipboardData.getData('text'))
    boxes.current[Math.min(clean.length, length - 1)]?.focus()
  }
  return (
    <div className={cx('iv-field', error ? 'iv-field--error' : undefined)}>
      <span className="iv-field__label" id={`${id}-label`}>
        {label}
      </span>
      {/* biome-ignore lint/a11y/useSemanticElements: the boxes sit in the design system's row, not a fieldset */}
      <div
        className="iv-otp"
        role="group"
        aria-labelledby={`${id}-label`}
        aria-describedby={
          expired ? `${id}-expired` : error ? `${id}-error` : help ? `${id}-help` : undefined
        }
      >
        {digits.map((digit, index) => (
          <input
            // biome-ignore lint/suspicious/noArrayIndexKey: the boxes are positions, fixed in number
            key={index}
            ref={(element) => {
              boxes.current[index] = element
            }}
            inputMode="numeric"
            // Room for a whole code: autofill and keyboard suggestions put it in one box.
            maxLength={length}
            onFocus={(event) => event.target.select()}
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            aria-label={fill(tx('ui.otp.digit', locale), { n: index + 1, total: length })}
            aria-invalid={error ? true : undefined}
            disabled={expired}
            value={digit}
            onChange={(event) => onInput(index, event.target.value)}
            onKeyDown={(event) => onKey(index, event)}
            onPaste={onPaste}
          />
        ))}
      </div>
      {name && <input type="hidden" name={name} value={value} />}
      {help && !error && !expired && (
        <p className="iv-field__help" id={`${id}-help`}>
          {help}
        </p>
      )}
      {error && !expired && (
        <p className="iv-field__error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
      {expired && (
        <p className="iv-otp__expired" id={`${id}-expired`} role="alert">
          <Icon name="clock" />
          {tx('ui.otp.expired', locale)}
        </p>
      )}
      {expired && onResend && (
        <Button variant="secondary" size="sm" className="iv-otp__again" onClick={onResend}>
          {tx('ui.otp.resend', locale)}
        </Button>
      )}
    </div>
  )
}

/**
 * SegmentedControl: a setting of the current view (period, unit, list or chart). A radio group:
 * one tab stop, arrows move and select.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
  disabled,
  tabbable = true,
  wrap = true,
}: {
  label: string
  /** `count`: a number after the label, as a tab's (D3 v176 `BO-51-souscriptions`, « En cours 4 »). */
  options: { value: T; label: string; disabled?: boolean; count?: number }[]
  /** Left out: no option is chosen yet (a vote, D0 v47); the first one takes the tab stop. */
  value?: T
  onChange: (value: T) => void
  className?: string
  /** The whole control unavailable (`aria-disabled`); an option alone takes `disabled`. */
  disabled?: boolean
  /** False in a toolbar whose tab stop is another tool (the toolbar moves it with ← and →). */
  tabbable?: boolean
  /**
   * False in a toolbar: at either end the arrow is left to the toolbar, which goes on to the
   * next tool (D0 v64), instead of coming back round to the first option.
   */
  wrap?: boolean
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  )
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step || disabled) return
    // The next option that is available, skipping the disabled ones.
    for (let n = 1; n < options.length; n++) {
      const to = index + step * n
      if (!wrap && (to < 0 || to >= options.length)) return
      const next = (to + options.length * n) % options.length
      const option = options[next]
      if (!option || option.disabled) continue
      event.preventDefault()
      onChange(option.value)
      refs.current[next]?.focus()
      return
    }
    event.preventDefault()
  }
  return (
    <div
      className={cx('iv-segmented', className)}
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      onKeyDown={move}
      tabIndex={-1}
    >
      {options.map((option, i) => (
        // biome-ignore lint/a11y/useSemanticElements: radio role on a button, as drawn
        <button
          key={option.value}
          ref={(element) => {
            refs.current[i] = element
          }}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          aria-disabled={disabled || option.disabled || undefined}
          tabIndex={i === index && tabbable ? 0 : -1}
          onClick={disabled || option.disabled ? undefined : () => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined && (
            <>
              {' '}
              <span className="iv-apptab__count">{option.count}</span>
            </>
          )}
        </button>
      ))}
    </div>
  )
}

/** FormSummary: the errors at the top after sending, each a link to its field. */
export function FormSummary({
  errors,
  locale,
}: { errors: { field: string; message: ReactNode }[] } & WithLocale) {
  if (errors.length === 0) return null
  return (
    <div className="iv-formsummary" role="alert" tabIndex={-1}>
      <h2>
        <Icon name="error" />
        {fill(tx(errors.length === 1 ? 'ui.form.errors.one' : 'ui.form.errors.many', locale), {
          count: errors.length,
        })}
      </h2>
      <ul>
        {errors.map((error) => (
          <li key={error.field}>
            <a href={`#${error.field}`}>{error.message}</a>
          </li>
        ))}
      </ul>
    </div>
  )
}
