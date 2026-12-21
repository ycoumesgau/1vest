import { type KeyboardEvent, useEffect, useRef, useState } from 'react'

/** An entry of a list one chooses from: Select's, and the site's « Trier » (D0 v98). */
export type Choice = {
  value: string
  label: string
  /** Shown but not chosen (D0 v98): the arrows and the letters skip it, a press does nothing. */
  disabled?: boolean
}

const typedKey = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * The ARIA « select-only combobox » pattern, as D0 v98 writes it for Select and the site's
 * « Trier »: the field keeps the focus, `aria-activedescendant` names the active option.
 * Closed, Enter, Space, ↓ and ↑ open the list on the chosen option, Home and End on the first and
 * the last, a letter on the first option that starts with it. Open, ↓ and ↑ move without
 * looping, Home and End go to the ends, Page down and Page up jump by 10, letters typed less than
 * half a second apart find (the same letter again goes to the next option that starts with it),
 * Enter, Space and Alt+↑ choose and close, Escape closes without choosing, Tab chooses and moves
 * on. An unavailable option is skipped. The list opens above its field when the room under it is
 * short and there is more above.
 */
export function useChoice({
  options,
  current,
  choose,
  disabled,
  listId,
  anchor,
  row,
  pad,
  max,
}: {
  options: readonly Choice[]
  current: string | undefined
  choose: (value: string) => void
  disabled?: boolean
  listId: string
  anchor: { current: HTMLElement | null }
  /** An option's height, the list's padding (both edges) and its most, in px, under 600 px too. */
  row: number
  pad: number
  max: { wide: number; narrow: number }
}) {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const [active, setActive] = useState(-1)
  const typed = useRef({ text: '', at: 0 })
  const count = options.length
  const usable = (i: number) => i >= 0 && i < count && !options[i]?.disabled
  // The first usable option from `from`, going by `step`; -1 when there is none.
  const seek = (from: number, step: 1 | -1) => {
    for (let i = from; i >= 0 && i < count; i += step) if (usable(i)) return i
    return -1
  }
  const chosen = options.findIndex((option) => option.value === current)
  const start = usable(chosen) ? chosen : seek(0, 1)

  useEffect(() => {
    if (!open || active < 0) return
    document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active, listId])

  const show = (index: number) => {
    if (disabled) return
    const field = anchor.current?.getBoundingClientRect()
    if (field) {
      const narrow = window.matchMedia?.('(max-width: 599.98px)').matches
      const height = Math.min(narrow ? max.narrow : max.wide, count * row + pad) + 4
      const below = window.innerHeight - field.bottom
      setUp(below < height && field.top > below)
    }
    setActive(index)
    setOpen(true)
  }
  const close = () => {
    setOpen(false)
    setActive(-1)
  }
  const pick = (index: number) => {
    if (!usable(index)) return
    close()
    const option = options[index]
    if (option && option.value !== current) choose(option.value)
  }
  const find = (key: string) => {
    const now = Date.now()
    const again = now - typed.current.at < 500
    typed.current = { text: (again ? typed.current.text : '') + typedKey(key), at: now }
    const all = typed.current.text
    const same = [...all].every((letter) => letter === all[0])
    const text = same ? all.slice(0, 1) : all
    const from = open && active >= 0 ? active : chosen
    // Nothing chosen nor active: the search starts at the first option, itself included.
    const step = same && from >= 0 ? 1 : 0
    for (let n = 0; n < count; n++) {
      const i = (Math.max(from, 0) + step + n) % count
      if (usable(i) && typedKey(options[i]?.label ?? '').startsWith(text)) return i
    }
    return -1
  }
  const letter = (event: KeyboardEvent) =>
    event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (disabled) return
    const { key, altKey } = event
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') {
        event.preventDefault()
        show(start)
      } else if (key === 'Home' || key === 'End') {
        event.preventDefault()
        show(key === 'Home' ? seek(0, 1) : seek(count - 1, -1))
      } else if (letter(event)) {
        event.preventDefault()
        const found = find(key)
        show(found >= 0 ? found : start)
      }
      return
    }
    const to = (index: number) => {
      if (index >= 0) setActive(index)
    }
    if (key === 'ArrowDown') {
      event.preventDefault()
      to(seek(active + 1, 1))
    } else if (key === 'ArrowUp') {
      event.preventDefault()
      if (altKey) pick(active)
      else to(seek(active - 1, -1))
    } else if (key === 'Home' || key === 'End') {
      event.preventDefault()
      to(key === 'Home' ? seek(0, 1) : seek(count - 1, -1))
    } else if (key === 'PageDown') {
      event.preventDefault()
      const i = seek(Math.min(active + 10, count - 1), -1)
      to(i > active ? i : -1)
    } else if (key === 'PageUp') {
      event.preventDefault()
      const i = seek(Math.max(active - 10, 0), 1)
      to(i >= 0 && i < active ? i : -1)
    } else if (key === 'Enter' || key === 'Tab') {
      if (key === 'Enter') event.preventDefault()
      if (usable(active)) pick(active)
      else close()
    } else if (key === 'Escape') {
      event.preventDefault()
      close()
    } else if (key === ' ') {
      event.preventDefault()
      // A space inside a word being typed finds, as a letter does.
      if (Date.now() - typed.current.at < 500) to(find(key))
      else pick(active)
    } else if (letter(event)) {
      event.preventDefault()
      to(find(key))
    }
  }

  return {
    open,
    up,
    active,
    onKeyDown,
    toggle: () => (open ? close() : show(start)),
    close,
    pick,
    optionId: (index: number) => `${listId}-${index}`,
    activeId: open && active >= 0 ? `${listId}-${active}` : undefined,
  }
}
