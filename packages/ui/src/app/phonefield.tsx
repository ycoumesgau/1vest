'use client'

import {
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import { dialogSheetMedia } from '../helpers'
import { useMedia } from '../layer'
import {
  countryOfCode,
  countryOfNumber,
  PHONE_COMMON,
  PHONE_DEFAULT,
  type PhoneCountry,
  type PhoneMatch,
  type PhoneValue,
  phoneCountries,
  phoneCountry,
  phoneDisplay,
  phoneMessage,
  phoneNumberOf,
  phoneProblem,
  phoneValueOf,
  readInternational,
  searchPhoneCountries,
  typedLength,
} from '../phone-number'
import { BottomSheet } from './feedback'
import { useFill } from './fill'
import { useFloatingList } from './float'

type Option = { country: PhoneCountry; match?: PhoneMatch }

/**
 * PhoneField (D0 v114, #620): a mobile number with its country code, France by default. One
 * label, one frame (the code's button, then the number), one line under it: the help, the note of
 * a country set from a pasted number, or the error. The number is typed freely (with or without
 * the national 0, spaces and dots ignored, no mask); a number that starts with « + » or « 00 »
 * sets its own country and loses its code in the field. The code's button opens a list of every
 * country, « Les plus courants » first, searched by name or by code; under 600 px the list is a
 * full-screen sheet. The check is made on leaving the field and on the form's submit, not while
 * typing: one error for the country and the number, with the example of the country.
 *
 * The form keeps the number as `core` takes it (`+`, the country's code, the digits without the
 * national 0) in a hidden field named `name`; the typed text has no name. `value` and `onChange`
 * give the country and the text as the person sees them (`phoneNumberOf` makes the number).
 * Keyboard: Tab goes to the code's button then to the number; in the list ↓ and ↑ move, Enter
 * chooses and returns to the number, Escape closes and returns to the button, Tab closes.
 */
export function PhoneField({
  label,
  optional,
  help,
  error,
  disabled,
  readOnly,
  name,
  id: givenId,
  autoComplete = 'tel',
  value,
  defaultValue,
  country = PHONE_DEFAULT,
  countries,
  onChange,
  className,
  locale,
}: {
  /** « Numéro de mobile » by default. */
  label?: ReactNode
  /** The field may stay empty: « (facultatif) » after the label, and an empty number is no error. */
  optional?: boolean
  /** « Avec ou sans le 0 au début. » by default. */
  help?: ReactNode
  /** An error from the screen (the server's); the kit's own is the one under it. */
  error?: ReactNode
  disabled?: boolean
  /** The code becomes text, the number is written in the international way without its 0. */
  readOnly?: boolean
  /** The name a form posts: a hidden field holds the number for `core`, never the typed text. */
  name?: string
  id?: string
  /** « tel » by default; « off » where the person types someone else's number. */
  autoComplete?: string
  /** Controlled: the country and the text as typed. */
  value?: PhoneValue
  /** The number already known (« +33627500970 », the form of `core`), or a value. */
  defaultValue?: string | PhoneValue
  /** The country the field starts on when the number gives none (« FR »). */
  country?: string
  /** A shorter list, by ISO code: the countries the field accepts. */
  countries?: readonly string[]
  onChange?: (value: PhoneValue, number: string) => void
  className?: string
} & WithLocale) {
  const autoId = useId()
  const id = givenId ?? autoId
  const ids = {
    button: `${id}-c`,
    pop: `${id}-pop`,
    list: `${id}-list`,
    option: (index: number) => `${id}-o${index}`,
    help: `${id}-help`,
    error: `${id}-error`,
    empty: `${id}-none`,
    title: `${id}-group`,
  }
  const all = useMemo(() => {
    const list = phoneCountries(locale)
    return countries ? list.filter((item) => countries.includes(item.iso)) : list
  }, [locale, countries])
  const [own, setOwn] = useState<PhoneValue>(() =>
    typeof defaultValue === 'object'
      ? defaultValue
      : phoneValueOf(defaultValue ?? '', country, locale),
  )
  const current = value ?? own
  const latest = useRef(current)
  latest.current = current
  const chosen = phoneCountry(current.country, locale)

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(-1)
  // What was found wrong at the last check: a check is made on leaving the field and on submit.
  const [problem, setProblem] = useState<'empty' | 'invalid' | null>(null)
  // The line that says the country was set from a number written with its code.
  const [pasted, setPasted] = useState<PhoneCountry | null>(null)
  const [heard, setHeard] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const root = useRef<HTMLDivElement>(null)
  const number = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const anchorBox = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const phone = useMedia(dialogSheetMedia)
  // The country list floats over the page, never cut by a journey's card (owner, 15 December
  // 2026); on a phone it is a sheet.
  useFloatingList(open && !phone, anchorBox, pop, { up: 'auto' })
  // Set at once by `toggle` and `close`: the code's button loses the focus to the list opened.
  const opened = useRef(false)

  useEffect(() => () => clearTimeout(timer.current), [])

  const set = (next: PhoneValue) => {
    setOwn(next)
    onChange?.(next, phoneNumberOf(next))
  }
  // The guide's example (DL-08): a number as the form posts it, shown as people read it.
  const fillable = useFill((v) => set(phoneValueOf(v, latest.current.country, locale)))
  const say = (words: string, wait = 0) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setHeard(words), wait)
  }
  const check = () => setProblem(phoneProblem(latest.current, !optional))

  // The form's submit checks the number too; the form goes on, the server checks again.
  useEffect(() => {
    const form = number.current?.form
    if (!form) return
    form.addEventListener('submit', check)
    return () => form.removeEventListener('submit', check)
  })

  const items: Option[][] = useMemo(() => {
    const found = searchPhoneCountries(all, query)
    if (found === null) {
      const common = PHONE_COMMON.flatMap((iso) => all.filter((item) => item.iso === iso))
      return [common.map((item) => ({ country: item })), all.map((item) => ({ country: item }))]
    }
    return [found.map((match) => ({ country: match.country, match }))]
  }, [all, query])
  const flat = items.flat()
  const listed = flat.length > 0

  // The focus goes to the search when the list opens.
  useEffect(() => {
    if (!open) return
    const focus = setTimeout(() => search.current?.focus(), 0)
    return () => clearTimeout(focus)
  }, [open])
  useEffect(() => {
    if (active < 0) return
    document.getElementById(ids.option(active))?.scrollIntoView?.({ block: 'nearest' })
  }, [active, ids.option])

  const close = (to?: 'button' | 'number') => {
    opened.current = false
    setOpen(false)
    setQuery('')
    setActive(-1)
    if (to) {
      // After the sheet's own return of the focus.
      setTimeout(() => (to === 'button' ? button.current : number.current)?.focus(), 0)
    }
  }
  const toggle = () => {
    if (open) return close()
    opened.current = true
    setOpen(true)
  }
  // A click elsewhere closes the list (the sheet has its own scrim).
  useEffect(() => {
    if (!open || phone) return
    const outside = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  })

  const pick = (item: PhoneCountry) => {
    setProblem(null)
    setPasted(null)
    set({ ...latest.current, country: item.iso })
    say(fill(tx('ui.phone.changed', locale), { country: item.name, code: item.dial }))
    close('number')
  }

  const typed = (event: ChangeEvent<HTMLInputElement>) => {
    const text = event.target.value
    setProblem(null)
    setPasted(null)
    const read = readInternational(text)
    const iso = read ? countryOfNumber(read.code, read.rest) : null
    // A code that serves several countries waits for the number to tell them (or for the
    // person to leave the field), a country the field does not offer is left to the check.
    if (read && iso && all.some((item) => item.iso === iso)) {
      const item = phoneCountry(iso, locale)
      set({ country: iso, text: read.rest })
      if (iso !== latest.current.country) {
        setPasted(item)
        say(fill(tx('ui.phone.pasted', locale), { country: item.name, code: item.dial }))
      }
      return
    }
    set({ ...latest.current, text })
  }

  const left = (event: { relatedTarget: EventTarget | null }) => {
    // Going to the code's button or the list is not leaving the field.
    if (root.current?.contains(event.relatedTarget as Node | null)) return
    // The list is open (the sheet is out of the field's tree): the focus went to it.
    if (opened.current) return
    const read = readInternational(latest.current.text)
    if (read) {
      // A code of several countries the number did not tell apart: the chosen one, or the first.
      const iso = countryOfCode(read.code, latest.current.country, locale)
      const item = phoneCountry(iso, locale)
      if (all.some((entry) => entry.iso === iso)) {
        set({ country: iso, text: read.rest })
        if (iso !== latest.current.country) {
          setPasted(item)
          say(fill(tx('ui.phone.pasted', locale), { country: item.name, code: item.dial }))
        }
      }
    }
    check()
  }

  const searched = (text: string) => {
    setQuery(text)
    const found = searchPhoneCountries(all, text)
    setActive(found && found.length > 0 ? 0 : -1)
    if (found)
      say(
        found.length === 0
          ? tx('ui.combo.none', locale)
          : found.length === 1
            ? tx('ui.combo.count.one', locale)
            : fill(tx('ui.combo.count.many', locale), { count: found.length }),
        400,
      )
  }

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (listed) setActive(Math.min(active + 1, flat.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (listed) setActive(Math.max(active - 1, 0))
    } else if (event.key === 'Enter') {
      // Never submits the form behind the list.
      event.preventDefault()
      const item = flat[active]
      if (item) pick(item.country)
    } else if (event.key === 'Tab') {
      // Closes with no change; the focus goes to the stop the key leads to: the number, or back
      // to the code's button with Shift.
      event.preventDefault()
      close(event.shiftKey ? 'button' : 'number')
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close('button')
    }
  }

  const fault = error ?? (problem ? phoneMessage(problem, current.country, locale) : undefined)
  const describedBy = fault ? ids.error : ids.help

  const searchField = (
    <div className="iv-input iv-input--search iv-phonefield__search">
      <Icon name="search" />
      <input
        ref={search}
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={listed}
        aria-controls={ids.list}
        aria-activedescendant={listed && active >= 0 ? ids.option(active) : undefined}
        aria-describedby={listed ? undefined : ids.empty}
        aria-label={tx('ui.phone.search.label', locale)}
        placeholder={tx('ui.phone.search', locale)}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => searched(event.target.value)}
        onKeyDown={onSearchKey}
      />
    </div>
  )

  let index = 0
  const list = (
    <>
      <div
        className="iv-combo__list iv-phonefield__list"
        id={ids.list}
        // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the ARIA combobox pattern's listbox, as D0 v114 draws it
        role="listbox"
        aria-label={tx('ui.phone.list', locale)}
        hidden={!listed}
        // A press on the list's padding or its scrollbar keeps the focus in the search.
        onMouseDown={(event) => event.preventDefault()}
      >
        {listed &&
          items.map((group, at) => {
            const titled = !query.trim()
            const part = !titled ? 'found' : at === 0 ? 'common' : 'all'
            const rows = group.map((item) => {
              const own = index++
              const selected = item.country.iso === current.country
              const bold = item.match
              const label = item.country.name.normalize('NFC')
              return (
                // biome-ignore lint/a11y/useFocusableInteractive: the focus stays in the search, `aria-activedescendant` names the option
                <div
                  key={`${part}-${item.country.iso}`}
                  id={ids.option(own)}
                  className={cx('iv-combo__option', own === active && 'is-active')}
                  // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: an option of the ARIA combobox pattern
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(event) => {
                    event.preventDefault()
                    pick(item.country)
                  }}
                >
                  <span className="iv-combo__text">
                    {bold && bold.name >= 0 ? (
                      <>
                        {label.slice(0, bold.name)}
                        <b>{label.slice(bold.name, bold.name + typedLength(query))}</b>
                        {label.slice(bold.name + typedLength(query))}
                      </>
                    ) : (
                      label
                    )}
                  </span>
                  <span className="iv-combo__meta">
                    {bold && bold.dial > 0 ? (
                      <>
                        <b>{item.country.dial.slice(0, bold.dial)}</b>
                        {item.country.dial.slice(bold.dial)}
                      </>
                    ) : (
                      item.country.dial
                    )}
                  </span>
                  {selected && <Icon name="check" className="iv-combo__check" />}
                </div>
              )
            })
            if (!titled) return rows
            const title = `${ids.title}${at}`
            return (
              // biome-ignore lint/a11y/useSemanticElements: a titled group of options (the listbox pattern), as D0 v114 draws it
              <div key={title} role="group" aria-labelledby={title}>
                <div className="iv-phonefield__group" id={title} role="presentation">
                  {tx(at === 0 ? 'ui.phone.common' : 'ui.phone.all', locale)}
                </div>
                {rows}
              </div>
            )
          })}
      </div>
      <p className="iv-combo__empty iv-phonefield__empty" id={ids.empty} hidden={listed}>
        <b>
          {tx('ui.phone.none', locale).split('{{text}}')[0]}
          <bdi>{query.trim()}</bdi>
          {tx('ui.phone.none', locale).split('{{text}}')[1]}
        </b>
        <span>{tx('ui.phone.none.help', locale)}</span>
      </p>
    </>
  )

  const code = (
    <>
      <span className="iv-phonefield__iso">{chosen.iso}</span>
      <span className="iv-phonefield__code">{chosen.dial}</span>
    </>
  )

  return (
    <div
      ref={root}
      className={cx(
        'iv-field iv-phonefield',
        open && 'iv-phonefield--open',
        fault ? 'iv-field--error' : undefined,
        disabled && 'iv-field--disabled',
        readOnly && 'iv-field--readonly',
        className,
      )}
    >
      <label className="iv-field__label" htmlFor={id}>
        {label ?? tx('ui.phone.label', locale)}
        {optional && (
          <>
            {' '}
            <small>{tx('ui.field.optional', locale)}</small>
          </>
        )}
      </label>
      {readOnly ? (
        <div className="iv-input iv-phonefield__box">
          <span className="iv-phonefield__country iv-phonefield__country--static">
            {code}
            <span className="iv-sr">
              {fill(tx('ui.phone.current', locale), { country: chosen.name })}
            </span>
          </span>
          <input id={id} type="tel" readOnly value={phoneDisplay(current)} />
        </div>
      ) : (
        <div ref={anchorBox} className="iv-combo__anchor">
          <div className="iv-input iv-phonefield__box">
            <button
              ref={button}
              type="button"
              className="iv-phonefield__country"
              id={ids.button}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-controls={phone ? undefined : ids.pop}
              disabled={disabled}
              onClick={toggle}
              onBlur={left}
            >
              {code}
              <span className="iv-sr">
                {fill(tx('ui.phone.change', locale), { country: chosen.name })}
              </span>
            </button>
            <input
              ref={number}
              id={id}
              type="tel"
              inputMode="tel"
              autoComplete={autoComplete}
              aria-invalid={fault ? true : undefined}
              aria-describedby={describedBy}
              disabled={disabled}
              value={current.text}
              onChange={typed}
              onBlur={left}
            />
          </div>
          {phone ? (
            <BottomSheet
              open={open}
              onClose={() => close('button')}
              title={tx('ui.phone.sheet', locale)}
              size="full"
              className="iv-phonefield__sheet"
              locale={locale}
            >
              {searchField}
              {list}
            </BottomSheet>
          ) : (
            <div
              ref={pop}
              className="iv-phonefield__pop"
              id={ids.pop}
              role="dialog"
              aria-label={tx('ui.phone.sheet', locale)}
              hidden={!open}
              onBlur={left}
            >
              {open && (
                <>
                  {searchField}
                  {list}
                </>
              )}
            </div>
          )}
        </div>
      )}
      {name && (
        <input
          ref={fillable}
          type="hidden"
          name={name}
          value={phoneNumberOf(current)}
          disabled={disabled}
        />
      )}
      {fault ? (
        <p className="iv-field__error" id={ids.error}>
          {fault}
        </p>
      ) : pasted ? (
        <p className="iv-field__help iv-phonefield__note" id={ids.help} role="status">
          <Icon name="info" size="sm" />
          {fill(tx('ui.phone.pasted', locale), { country: pasted.name, code: pasted.dial })}
        </p>
      ) : (
        !readOnly && (
          <p className="iv-field__help" id={ids.help}>
            {help ?? tx('ui.phone.help', locale)}
          </p>
        )
      )}
      {!readOnly && (
        <p className="iv-sr" aria-live="polite">
          {heard}
        </p>
      )}
    </div>
  )
}
