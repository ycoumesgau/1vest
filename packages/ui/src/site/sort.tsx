'use client'

import { useId, useRef, useState } from 'react'
import { type Choice, useChoice } from '../app/choice'
import { cx, Icon } from '../core'

/**
 * The site's « Trier » (Filter, D0 v98): Select's behaviour (`useChoice`) in the site's style.
 * Closed, the field reads « Trier » until a choice, then the choice, and widens to its text; open,
 * `ul.iv-sitelist` lies 4 px under it, on its start edge. `name` names the field, hidden
 * (« Trier les actualités »); without it, the label does.
 */
export function SiteSort({
  label,
  name,
  options,
  value,
  onChange,
}: {
  /** « Trier »: the field's text until a choice. */
  label: string
  /** The field's name, read and hidden (« Trier les actualités »). */
  name?: string
  options: readonly Choice[]
  value?: string
  onChange?: (value: string) => void
}) {
  const id = useId()
  const ids = { label: `${id}-l`, list: `${id}-list` }
  const anchor = useRef<HTMLDivElement>(null)
  const [own, setOwn] = useState(value || undefined)
  // Given a handler, the screen holds the value; otherwise the field does.
  const current = onChange ? value || undefined : own
  const shown = options.find((option) => option.value === current)
  const choice = useChoice({
    options,
    current: shown?.value,
    listId: ids.list,
    anchor,
    row: 32,
    pad: 8,
    max: { wide: 288, narrow: 288 },
    choose: (next) => {
      setOwn(next)
      onChange?.(next)
    },
  })
  return (
    <div ref={anchor} className="iv-sitesort">
      <span className="iv-sr" id={ids.label}>
        {name ?? label}
      </span>
      <div
        className="iv-select"
        role="combobox"
        tabIndex={0}
        aria-haspopup="listbox"
        aria-labelledby={ids.label}
        aria-expanded={choice.open}
        aria-controls={ids.list}
        aria-activedescendant={choice.activeId}
        onKeyDown={choice.onKeyDown}
        onClick={choice.toggle}
        onBlur={choice.close}
      >
        {shown?.label ?? label}
      </div>
      <ul
        className="iv-sitelist"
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
              className={cx('iv-sitelist__option', index === choice.active && 'is-active')}
              // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: an option of the ARIA select-only combobox pattern (D0 v98)
              role="option"
              aria-selected={selected}
              aria-disabled={option.disabled ? true : undefined}
              onClick={() => choice.pick(index)}
            >
              <span>{option.label}</span>
              {selected && <Icon name="check" className="iv-sitelist__check" />}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
