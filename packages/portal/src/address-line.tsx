'use client'

import { useFloatingList } from '@1vest/ui/float'
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import type { FoundAddress } from './address'

/** « 1 proposition. », « {{count}} propositions. », said as the list changes. */
export type AddressLineTexts = { countOne: string; countMany: string }

/** How long typing rests before the national address base is asked. */
export const SEARCH_DELAY = 250

/**
 * « Adresse » (INV-42, rule 1): a free field that proposes the addresses of the national address
 * base that start with what is typed, in France; a choice fills the postal code and the city too.
 * The ARIA combobox pattern of the kit's Combobox (D0 v77), its list coming from the server.
 */
export function AddressLine({
  id,
  label,
  value,
  onType,
  onPick,
  search,
  texts,
  name,
  help,
  error,
  className,
}: {
  id: string
  label: string
  value: string
  onType: (text: string) => void
  onPick: (found: FoundAddress) => void
  search: ((text: string) => Promise<FoundAddress[]>) | null
  texts: AddressLineTexts
  /** The field's `name`, for a form that posts it (PAR-24). */
  name?: string
  /** Under the field: a help, a reading's mark (PAR-24). */
  help?: ReactNode
  error?: string
  className?: string
}) {
  const [found, setFound] = useState<FoundAddress[]>([])
  const [active, setActive] = useState(-1)
  const [heard, setHeard] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const asked = useRef(0)
  const anchorBox = useRef<HTMLDivElement>(null)
  const listBox = useRef<HTMLUListElement>(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const open = found.length > 0
  const close = () => {
    setFound([])
    setActive(-1)
  }
  const ask = (text: string) => {
    clearTimeout(timer.current)
    if (!search || text.trim().length < 3) return close()
    const turn = ++asked.current
    timer.current = setTimeout(() => {
      void search(text).then((list) => {
        // An answer to an older text is dropped: the list follows what the field shows.
        if (turn !== asked.current) return
        setFound(list)
        setActive(-1)
        setHeard(
          list.length === 0
            ? ''
            : list.length === 1
              ? texts.countOne
              : texts.countMany.replace('{{count}}', String(list.length)),
        )
      })
    }, SEARCH_DELAY)
  }
  const pick = (address: FoundAddress) => {
    asked.current += 1
    close()
    onPick(address)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive(Math.min(active + 1, found.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive(Math.max(active - 1, 0))
    } else if (event.key === 'Enter') {
      const address = found[active]
      if (!address) return
      event.preventDefault()
      pick(address)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }
  const list = `${id}-list`
  // Over the page, never cut by a card (owner, 15 December 2026), as the kit's lists.
  useFloatingList(open, anchorBox, listBox, { up: 'auto', watch: found.length })
  return (
    <div
      className={`iv-field iv-combo${open ? ' iv-combo--open' : ''}${error ? ' iv-field--error' : ''}${className ? ` ${className}` : ''}`}
    >
      <label className="iv-field__label" id={`${id}-label`} htmlFor={id}>
        {label}
      </label>
      <div ref={anchorBox} className="iv-combo__anchor">
        <div className="iv-input">
          <input
            id={id}
            name={name}
            type="text"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : help ? `${id}-help` : undefined}
            role="combobox"
            aria-autocomplete="list"
            autoComplete="address-line1"
            spellCheck={false}
            maxLength={200}
            aria-expanded={open}
            aria-controls={list}
            aria-activedescendant={open && active >= 0 ? `${list}-${active}` : undefined}
            value={value}
            onChange={(event) => {
              onType(event.target.value)
              ask(event.target.value)
            }}
            onKeyDown={onKeyDown}
            onBlur={() => {
              asked.current += 1
              close()
            }}
          />
        </div>
        <ul
          ref={listBox}
          className="iv-combo__list"
          id={list}
          // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the ARIA combobox pattern's listbox (D0 v77)
          role="listbox"
          aria-labelledby={`${id}-label`}
          hidden={!open}
          onMouseDown={(event) => event.preventDefault()}
        >
          {found.map((address, index) => (
            // biome-ignore lint/a11y/useFocusableInteractive: the focus stays in the field, `aria-activedescendant` names the option
            <li
              key={address.label}
              id={`${list}-${index}`}
              className={`iv-combo__option${index === active ? ' is-active' : ''}`}
              // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: an option of the ARIA combobox pattern (D0 v77)
              role="option"
              aria-selected={false}
              onMouseDown={(event) => {
                event.preventDefault()
                pick(address)
              }}
            >
              <span className="iv-combo__text">{address.label}</span>
            </li>
          ))}
        </ul>
      </div>
      {help && !error && (
        <p className="iv-field__help" id={`${id}-help`}>
          {help}
        </p>
      )}
      {error && (
        <p className="iv-field__error" id={`${id}-error`}>
          {error}
        </p>
      )}
      <p className="iv-sr" aria-live="polite">
        {heard}
      </p>
    </div>
  )
}
