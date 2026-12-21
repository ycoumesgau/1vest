'use client'

import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  type BirthPlaceValue,
  type ComboEntry,
  type ComboMatch,
  type Commune,
  comboKey,
  comboMatches,
  communeDepartment,
  communeEntries,
  keyOf,
} from '../combo'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import { dialogSheetMedia } from '../helpers'
import type { IconName } from '../icons'
import { useFill } from './fill'
import { useFloatingList } from './float'
import { TextField } from './inputs'

const shown = (entry: ComboEntry) => entry.display ?? entry.label

/**
 * The label in bold where the typed part is; in the « recherche » presentation (D0 v117), in a
 * `mark`, wherever it sits in the name.
 */
function Typed({ match, length, mark }: { match: ComboMatch; length: number; mark?: boolean }) {
  const label = match.entry.label.normalize('NFC')
  if (match.at < 0 || !length) return <>{label}</>
  const found = label.slice(match.at, match.at + length)
  return (
    <>
      {label.slice(0, match.at)}
      {mark ? <mark>{found}</mark> : <b>{found}</b>}
      {label.slice(match.at + length)}
    </>
  )
}

/**
 * The « recherche » presentation (D0 v117, BO-44): to find a subject among several kinds, not to
 * pick a value from a closed list.
 */
export type ComboSearch = {
  /** What to type: « Nom d'une personne ou d'une entité ». */
  placeholder: string
  /**
   * The groups, in their order: each entry names its own (`group`, an entry without one is not
   * shown), each group its icon.
   */
  groups: readonly { key: string; label: ReactNode; icon: IconName }[]
  /** What the search covers, under the list (« Personnes et entités qui ont un dossier… »). */
  foot?: ReactNode
  /**
   * No result: the title (`{{text}}`, what was typed: « Aucun titulaire pour « {{text}} ». »)
   * and the screen's own second sentence.
   */
  empty: { title: string; help: ReactNode }
  /** In a panel: the list in the flow under the field, not floating (`.iv-combo--inline`). */
  inline?: boolean
}

/** The « recherche » presentation searches from two letters (D0 v117). */
const SEARCH_MIN = 2

// The lists already sorted: a list of 35 000 communes is sorted once, not each time its field
// appears. Accents and capitals aside (`base`), French and English order the same.
const order = new Intl.Collator('fr', { sensitivity: 'base' })
const sortedMade = new WeakMap<readonly ComboEntry[], ComboEntry[]>()
const sortedOf = (entries: readonly ComboEntry[]): ComboEntry[] => {
  const made = sortedMade.get(entries)
  if (made) return made
  // Namesakes in the order of what tells them apart: « Saint-Julien (21) », then « (69) ».
  const sorted = [...entries].sort(
    (a, b) => order.compare(a.label, b.label) || order.compare(shown(a), shown(b)),
  )
  sortedMade.set(entries, sorted)
  return sorted
}

/**
 * Combobox (D0 v77): a field where one types the start of a word and which proposes the entries of
 * a long list that start so (nationality, country, commune of birth). The ARIA « combobox with a
 * list » pattern: the focus never leaves the field, `aria-activedescendant` names the active
 * proposition. ↓ opens the list then goes down, ↑ goes up, Enter chooses the active one and closes
 * (with the list open it never submits the form), Escape closes then empties, Tab leaves without
 * choosing. The search ignores accents and capitals and starts at each word; the count is said
 * 400 ms after the last key. A text left that matches no entry is an error (« Choisissez une
 * entrée de la liste. »); one that is an entry's name exactly chooses it. Under 600 px the list
 * shows five propositions at most (the sheet's 232 px) and the field goes to the top of the screen
 * on focus. The consumer gives the whole list, in any order: the kit sorts it.
 */
export function Combobox({
  label,
  entries,
  value,
  onChange,
  first,
  help,
  error,
  optional,
  disabled,
  name,
  className,
  autoComplete = 'off',
  id: givenId,
  proposed,
  short,
  limit,
  several,
  free,
  search,
  finder,
  last,
  locale,
}: {
  label: ReactNode
  entries: readonly ComboEntry[]
  /** The chosen entry's value, or null. */
  value: string | null
  onChange: (value: string | null) => void
  /** Values put on top of the whole list, when it opens empty with ↓. */
  first?: readonly string[]
  help?: ReactNode
  /** An error from the screen (the server's); the kit's own is the one above. */
  error?: ReactNode
  optional?: boolean
  disabled?: boolean
  /** The name a form posts: a hidden input holds the chosen value, never the shown text. */
  name?: string
  className?: string
  id?: string
  /**
   * In a ProposedField (D0 v78), which passes it: its classes on the root (after `iv-field`),
   * its action after the field in `.iv-proposed__row`, and its tag under the row, which
   * describes the field.
   */
  proposed?: { className: string; action?: ReactNode; tag: ReactNode; tagId: string }
  /**
   * A list too long to show whole (the communes, D0 v79): under `min` letters the list does not
   * open, and ↓ shows `title` and `help` in its place, `said` aloud.
   */
  short?: { min: number; title: ReactNode; help?: ReactNode; said: string }
  /** The most propositions shown (50 for the communes, D0 v79); the list scrolls. */
  limit?: number
  /** The error of a name several entries bear exactly (« Plusieurs communes portent ce nom… »). */
  several?: ReactNode
  /**
   * A free text the list only suggests (an occupation, ADR file-fields): a text that is no entry
   * is the value itself, never an error. The screen lists the value among the entries.
   */
  free?: boolean
  /**
   * The « recherche » presentation (D0 v117): the charter's search field with its placeholder,
   * the propositions in groups named and counted, each with its group's icon, the found part in
   * a `mark` and its secondary text under it, a foot that is not an option, its own message when
   * nothing is found; from two letters.
   */
  search?: ComboSearch
  /**
   * The charter's search field, its icon and placeholder, around the plain list (D3 v189
   * `BO-94-pays`: « Nom ou code du pays »): the field looks for, the list stays the one above.
   */
  finder?: { placeholder: string }
  /** The field's purpose for the browser's filling (RGAA 11.13: `honorific-prefix`, `country-name`). */
  autoComplete?: string
  /**
   * An option that acts, last of the open list whatever is typed, under a rule (D2 v211
   * PAR-31-revue, « Créer un nouveau client » above 15 clients): the arrows and Enter reach it,
   * choosing it calls `onChoose` and gives no value. With no entry found, `none` stands above it
   * (« Aucun client ne correspond. ») in the empty message's place. Not with `search`.
   */
  last?: {
    label: ReactNode
    meta?: ReactNode
    icon: IconName
    none: ReactNode
    onChoose: () => void
  }
} & WithLocale) {
  const autoId = useId()
  const id = givenId ?? autoId
  const ids = {
    label: `${id}-label`,
    list: `${id}-list`,
    empty: `${id}-empty`,
    help: `${id}-help`,
    error: `${id}-error`,
  }
  const sorted = useMemo(() => sortedOf(entries), [entries])
  const chosen = value === null ? undefined : sorted.find((entry) => entry.value === value)
  const [text, setText] = useState(chosen ? shown(chosen) : '')
  // The guide's example (DL-08): an entry of the list only, as a choice in it would be.
  const fillable = useFill((v) => {
    if (sorted.some((entry) => entry.value === v)) onChange(v)
  })
  // The text the list was opened on ('' for the whole list), or null when it is closed.
  const [query, setQuery] = useState<string | null>(null)
  const [active, setActive] = useState(-1)
  // Shown in the list's place: the list is too long to open under `short.min` letters.
  const [few, setFew] = useState(false)
  // The kit's own error: a text that is no entry, or a name several entries bear.
  const [wrong, setWrong] = useState<false | 'none' | 'several'>(false)
  const [heard, setHeard] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const field = useRef<HTMLDivElement>(null)
  const anchorBox = useRef<HTMLDivElement>(null)
  const listBox = useRef<HTMLUListElement>(null)
  // The last value this field gave: another one comes from the screen, and sets the text.
  const given = useRef(value)
  // The text last set from the value: while the field shows it, nothing was typed since.
  const synced = useRef(text)

  useEffect(() => {
    const entry = value === null ? undefined : sorted.find((item) => item.value === value)
    const next = entry ? shown(entry) : ''
    if (value !== given.current) {
      given.current = value
      synced.current = next
      setText(next)
      setWrong(false)
      return
    }
    // The same value, its entries come later (a long list loaded after the record): its text
    // follows, unless the person has typed since.
    setText((current) => {
      if (current !== synced.current) return current
      synced.current = next
      return next
    })
  }, [value, sorted])

  useEffect(() => () => clearTimeout(timer.current), [])

  const groups = search?.groups
  // In groups, in the groups' order: the keyboard walks them as they are shown.
  // `limit` holds for each group, so a group never disappears behind another's matches.
  const found = (on: string) => {
    const all = comboMatches(sorted, on, first)
    const cut = (list: ComboMatch[]) => list.slice(0, limit ?? Infinity)
    return groups
      ? groups.flatMap((group) => cut(all.filter((match) => match.entry.group === group.key)))
      : cut(all)
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: `found` reads only these
  const items = useMemo(
    () => (query === null ? [] : found(query)),
    [sorted, query, first, limit, groups],
  )
  const length = query === null ? 0 : comboKey(query.trim()).length
  // The option that acts, numbered after the entries shown.
  const acting = search ? undefined : last
  const actionAt = acting && query !== null ? items.length : -1
  const listShown = query !== null && (items.length > 0 || acting !== undefined)
  // Over the page, never cut by a card or a panel (owner, 15 December 2026); the search
  // presentation keeps its own place (D0 v117).
  useFloatingList(listShown && !search, anchorBox, listBox, { up: 'auto', watch: items.length })
  const noneShown = query !== null && items.length === 0 && !acting
  const emptyShown = noneShown || few
  // Letters and digits only: « s- » is one letter (D0 v79, « deux lettres »).
  const min = search ? SEARCH_MIN : short?.min
  const tooShort = (on: string) =>
    min !== undefined && comboKey(on).replace(/[^\p{L}\p{N}]/gu, '').length < min
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (active < 0) return
    document.getElementById(`${ids.list}-${active}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [active, ids.list])

  const say = (words: string) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setHeard(words), 400)
  }
  const count = (many: number) =>
    many === 0
      ? tx('ui.combo.none', locale)
      : many === 1
        ? tx(search ? 'ui.combo.search.count.one' : 'ui.combo.count.one', locale)
        : fill(tx(search ? 'ui.combo.search.count.many' : 'ui.combo.count.many', locale), {
            count: many,
          })
  const give = (next: string | null) => {
    given.current = next
    if (next !== value) onChange(next)
  }
  // The text the field shows, set by the kit (a choice), never typed.
  const show = (next: string) => {
    synced.current = next
    setText(next)
  }
  const open = (on: string) => {
    setFew(false)
    setQuery(on)
    setActive(-1)
    const shownNow = found(on)
    say(count(shownNow.length))
    return shownNow
  }
  const close = () => {
    setQuery(null)
    setFew(false)
    setActive(-1)
  }
  const pick = (entry: ComboEntry) => {
    show(shown(entry))
    setWrong(false)
    close()
    give(entry.value)
    say(fill(tx('ui.combo.chosen', locale), { label: shown(entry) }))
  }
  // Leaving the field: an empty text changes nothing, an entry's exact name chooses it, any other
  // text that is not the chosen entry's is the error.
  const exactOf = (typed: string) => {
    const key = comboKey(typed)
    return sorted.filter((entry) =>
      [entry.label, shown(entry), ...(entry.aliases ?? [])].some((name) => keyOf(name) === key),
    )
  }
  const settle = () => {
    close()
    const typed = text.trim()
    // Emptied, typing has already let the value go and the error; a value whose entries have
    // not come yet keeps itself.
    if (!typed) return
    if (chosen && text === shown(chosen)) return
    const exact = exactOf(typed)
    const only = exact.length === 1 ? exact[0] : undefined
    if (only) {
      show(shown(only))
      setWrong(false)
      give(only.value)
      return
    }
    // A search left with a text that names no one is a search, never a field's error.
    if (search) return
    if (free && exact.length === 0) {
      setWrong(false)
      give(typed)
      return
    }
    setWrong(exact.length > 1 ? 'several' : 'none')
    give(null)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const isOpen = query !== null || few
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!isOpen) {
        const whole = !text.trim() || (chosen !== undefined && text === shown(chosen))
        // A long list reopens on the chosen entry's name, its namesakes beside it.
        const on = whole ? (short && chosen ? chosen.label : '') : text
        if (short && tooShort(on)) {
          setFew(true)
          say(short.said)
          return
        }
        // A search never opens whole: under two letters, ↓ does nothing.
        if (search && tooShort(on)) return
        const opened = open(on)
        const at = chosen ? opened.findIndex((match) => match.entry.value === chosen.value) : -1
        setActive(at >= 0 ? at : opened.length ? 0 : -1)
        return
      }
      const end = actionAt >= 0 ? actionAt : items.length - 1
      if (end >= 0) setActive(Math.min(active + 1, end))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!isOpen) return
      if (items.length || actionAt >= 0) setActive(Math.max(active - 1, 0))
    } else if (event.key === 'Enter') {
      if (!isOpen) return
      event.preventDefault()
      if (active === actionAt && acting) {
        close()
        acting.onChoose()
        return
      }
      const match = items[active]
      if (match) pick(match.entry)
    } else if (event.key === 'Escape') {
      if (isOpen) {
        event.preventDefault()
        close()
      } else if (text) {
        event.preventDefault()
        show('')
        setWrong(false)
        give(null)
      }
    }
  }

  const fault =
    error ??
    (wrong === 'several'
      ? (several ?? tx('ui.combo.error', locale))
      : wrong
        ? tx('ui.combo.error', locale)
        : undefined)
  const described = [
    proposed?.tagId,
    emptyShown ? ids.empty : undefined,
    fault ? ids.error : help ? ids.help : undefined,
  ]
    .filter(Boolean)
    .join(' ')
  const [before, after] = (search?.empty.title ?? tx('ui.combo.empty', locale)).split('{{text}}')
  const option = (match: ComboMatch, index: number) => {
    const selected = match.entry.value === value
    const icon = groups?.find((group) => group.key === match.entry.group)?.icon
    const Tag = search ? 'div' : 'li'
    return (
      <Tag
        key={match.entry.value}
        id={`${ids.list}-${index}`}
        className={cx(
          'iv-combo__option',
          search && 'iv-combo__option--rich',
          index === active && 'is-active',
        )}
        role="option"
        aria-selected={selected}
        onMouseDown={(event) => {
          event.preventDefault()
          pick(match.entry)
        }}
      >
        {search ? (
          <>
            {icon && <Icon name={icon} />}
            <span className="iv-combo__text">
              <Typed match={match} length={length} mark />
              {match.entry.meta && <small>{match.entry.meta}</small>}
            </span>
          </>
        ) : (
          <>
            <span className="iv-combo__text">
              <Typed match={match} length={length} />
            </span>
            {match.entry.meta && (
              <>
                {' '}
                <span className="iv-combo__meta">{match.entry.meta}</span>
              </>
            )}
          </>
        )}
        {selected && <Icon name="check" className="iv-combo__check" />}
      </Tag>
    )
  }
  // The groups as D0 v117 draws them: each a `group` named by its head, the count read
  // « 2 résultats »; the options numbered in the order shown.
  const grouped = () => {
    let at = 0
    return (groups ?? []).map((group) => {
      const mine = items.filter((match) => match.entry.group === group.key)
      const first = at
      at += mine.length
      if (!mine.length) return null
      const head = `${ids.list}-g-${group.key}`
      return (
        // biome-ignore lint/a11y/useSemanticElements: a group of the listbox (ARIA), as D0 v117 writes it; a fieldset is a form's
        <div key={group.key} role="group" aria-labelledby={head}>
          <div className="iv-combo__group" id={head}>
            <span>{group.label}</span>
            <span>
              {mine.length}
              <span className="iv-sr">
                {tx(mine.length === 1 ? 'ui.combo.group.one' : 'ui.combo.group.many', locale)}
              </span>
            </span>
          </div>
          {mine.map((match, index) => option(match, first + index))}
        </div>
      )
    })
  }
  const anchor = (
    <div ref={anchorBox} className="iv-combo__anchor">
      <div
        className={cx(
          'iv-input',
          search || finder ? 'iv-input--search' : 'iv-input--select',
          (search || finder) && focused && 'is-focus',
        )}
      >
        {(search || finder) && <Icon name="search" size="sm" />}
        <input
          id={id}
          type={search || finder ? 'search' : 'text'}
          placeholder={search?.placeholder ?? finder?.placeholder}
          role="combobox"
          aria-autocomplete="list"
          autoComplete={autoComplete}
          spellCheck={false}
          aria-expanded={listShown}
          aria-controls={ids.list}
          aria-activedescendant={listShown && active >= 0 ? `${ids.list}-${active}` : undefined}
          aria-invalid={fault ? true : undefined}
          aria-describedby={described || undefined}
          disabled={disabled}
          value={text}
          onChange={(event) => {
            // Filled by the browser from another field (`autoComplete`, RGAA 11.13): no blur will
            // come to choose, so an entry's exact name is chosen at once.
            const from = event.target.ownerDocument.activeElement
            const filled =
              from !== event.target && (from?.tagName === 'INPUT' || from?.tagName === 'SELECT')
            const only = filled ? exactOf(event.target.value.trim()) : []
            if (only.length === 1 && only[0]) {
              show(shown(only[0]))
              setWrong(false)
              if (only[0].value !== value) give(only[0].value)
              return
            }
            setText(event.target.value)
            setWrong(false)
            // Typing over a chosen entry lets it go: a form never holds a value the field no
            // longer shows; leaving the field chooses again from what is typed.
            if (value !== null) give(null)
            if (tooShort(event.target.value)) close()
            else open(event.target.value)
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            setFocused(false)
            settle()
          }}
          onFocus={() => {
            setFocused(true)
            if (window.matchMedia?.(dialogSheetMedia).matches)
              field.current?.scrollIntoView?.({ block: 'start' })
          }}
        />
      </div>
      {search ? (
        <div
          className="iv-combo__list iv-combo__list--search"
          id={ids.list}
          role="listbox"
          aria-labelledby={ids.label}
          hidden={!listShown}
          // A press on the list's padding, its heads or its foot keeps the focus in the field.
          onMouseDown={(event) => event.preventDefault()}
        >
          {listShown && grouped()}
          {listShown && search.foot && (
            <div className="iv-combo__foot">
              <p>{search.foot}</p>
            </div>
          )}
        </div>
      ) : (
        <ul
          ref={listBox}
          className="iv-combo__list"
          id={ids.list}
          // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the ARIA combobox pattern's listbox, as D0 v77 writes it
          role="listbox"
          aria-labelledby={ids.label}
          hidden={!listShown}
          // A press on the list's padding or its scrollbar keeps the focus in the field.
          onMouseDown={(event) => event.preventDefault()}
        >
          {listShown && items.map(option)}
          {listShown && acting && items.length === 0 && (
            <li className="iv-combo__none" role="presentation">
              {acting.none}
            </li>
          )}
          {listShown && acting && (
            // biome-ignore lint/a11y/useFocusableInteractive: the focus stays in the field, `aria-activedescendant` names the option
            <li
              id={`${ids.list}-${actionAt}`}
              className={cx(
                'iv-combo__option',
                acting.meta !== undefined && 'iv-combo__option--rich',
                'iv-combo__option--action',
                active === actionAt && 'is-active',
              )}
              // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: an option of the ARIA combobox pattern (D0 v77)
              role="option"
              aria-selected={false}
              onMouseDown={(event) => {
                event.preventDefault()
                close()
                acting.onChoose()
              }}
            >
              <span className="iv-combo__text">
                <Icon name={acting.icon} size="sm" />
                {acting.label}
                {acting.meta !== undefined && <small>{acting.meta}</small>}
              </span>
            </li>
          )}
        </ul>
      )}
      <p
        className={cx('iv-combo__empty', search && 'iv-combo__empty--search')}
        id={ids.empty}
        hidden={!emptyShown}
      >
        {few && short ? (
          <>
            <b>{short.title}</b>
            {short.help && <span>{short.help}</span>}
          </>
        ) : (
          <>
            <b>
              {before}
              <bdi>{noneShown ? (query ?? '').trim() : ''}</bdi>
              {after}
            </b>
            <span>{search ? search.empty.help : tx('ui.combo.empty.help', locale)}</span>
          </>
        )}
      </p>
    </div>
  )

  return (
    <div
      ref={field}
      className={cx(
        'iv-field',
        proposed?.className,
        'iv-combo',
        search && 'iv-combo--search',
        search?.inline && 'iv-combo--inline',
        (query !== null || few) && 'iv-combo--open',
        fault ? 'iv-field--error' : undefined,
        disabled && 'iv-field--disabled',
        className,
      )}
    >
      <label className="iv-field__label" id={ids.label} htmlFor={id}>
        {label}
        {optional && (
          <>
            {' '}
            <small>{tx('ui.field.optional', locale)}</small>
          </>
        )}
      </label>
      {proposed ? (
        <div className="iv-proposed__row">
          {anchor}
          {proposed.action}
        </div>
      ) : (
        anchor
      )}
      {proposed?.tag}
      {name && (
        <input ref={fillable} type="hidden" name={name} value={value ?? ''} disabled={disabled} />
      )}
      {help && !fault && (
        <p className="iv-field__help" id={ids.help}>
          {help}
        </p>
      )}
      {fault && (
        <p className="iv-field__error" id={ids.error}>
          {fault}
        </p>
      )}
      <p className="iv-sr" aria-live="polite">
        {heard}
      </p>
    </div>
  )
}

/**
 * BirthPlace (D0 v77): three linked fields. « Pays de naissance », a Combobox of the countries; in
 * France, « Commune de naissance », a Combobox of the communes with their department (several
 * share a name), whose department is filled from the commune and said under it; elsewhere,
 * « Ville de naissance », a free text. Changing the country empties the commune and the city. The
 * record keeps the country, the commune's official code and the department.
 */
export function BirthPlace({
  countries,
  communes,
  france = 'FR',
  value,
  onChange,
  errors,
  idPrefix,
  locale,
}: {
  /** The closed list of countries, one entry each. */
  countries: readonly ComboEntry[]
  communes: readonly Commune[]
  /** The value of France in `countries`. */
  france?: string
  value: BirthPlaceValue
  onChange: (value: BirthPlaceValue) => void
  errors?: { country?: ReactNode; commune?: ReactNode; city?: ReactNode }
  idPrefix?: string
} & WithLocale) {
  const autoId = useId()
  const id = idPrefix ?? autoId
  const entries = useMemo(() => communeEntries(communes, locale), [communes, locale])
  const commune = communes.find((item) => item.code === value.commune)
  const top = useMemo(() => [france], [france])
  const kept = useRef<BirthPlaceValue | null>(null)
  return (
    <>
      <Combobox
        id={`${id}-country`}
        label={tx('ui.birth.country', locale)}
        entries={countries}
        first={top}
        value={value.country}
        error={errors?.country}
        help={value.country === null ? tx('ui.birth.country.help', locale) : undefined}
        locale={locale}
        onChange={(country) => {
          // The value before each change is kept aside: a country typed over then chosen again
          // gives the commune or the city back, another country empties them (D0 v77).
          const back = kept.current
          kept.current = value
          onChange(
            back && back.country === country
              ? back
              : { country, commune: null, department: null, city: '' },
          )
        }}
      />
      {value.country === france ? (
        <Combobox
          id={`${id}-commune`}
          label={tx('ui.birth.commune', locale)}
          entries={entries}
          value={value.commune}
          error={errors?.commune}
          short={{
            min: 2,
            title: tx('ui.birth.short', locale),
            help: tx('ui.birth.short.help', locale),
            said: tx('ui.birth.short.said', locale),
          }}
          limit={50}
          several={tx('ui.birth.several', locale)}
          help={
            commune
              ? fill(tx('ui.birth.department', locale), { department: communeDepartment(commune) })
              : undefined
          }
          locale={locale}
          onChange={(code) => {
            const next = communes.find((item) => item.code === code)
            onChange({ ...value, commune: code, department: next?.department.code ?? null })
          }}
        />
      ) : value.country !== null ? (
        <TextField
          id={`${id}-city`}
          label={tx('ui.birth.city', locale)}
          help={tx('ui.birth.city.help', locale)}
          error={errors?.city}
          value={value.city}
          locale={locale}
          onChange={(event) => onChange({ ...value, city: event.target.value })}
        />
      ) : null}
    </>
  )
}
