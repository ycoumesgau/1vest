'use client'

import type { Locale } from '@1vest/i18n'
import { Button, Combobox, EmptyState, StatusBanner } from '@1vest/ui'
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { addCountry } from '../../../../../lib/compliance-params'
import { saveCountries } from './actions'

/** The texts of « Pays à risque », filled by the page (`{{name}}`, `{{n}}` left to fill here). */
export type CountriesWords = {
  add: string
  placeholder: string
  caption: string
  captionSub: string
  country: string
  /** At phone width, one column: « Pays, code et section » (D3 v189 `BO-94-pays-390`). */
  countryAll: string
  /** « AF, section I ». */
  codeSection: string
  code: string
  section: string
  actions: string
  remove: string
  removeSr: string
  euBack: string
  added: string
  addedSub: string
  already: string
  empty: string
  emptyText: string
  option: string
  none: string
}

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{\{(\w+)\}\}/g, (all, key: string) => (key in values ? String(values[key]) : all))

/**
 * The body of « Pays à risque » (D3 v189 `BO-94-pays`, state 5): « Ajouter un pays » searches by
 * name or by code, one country at a time, and says a country already listed; each row has its
 * « Retirer »; a list emptied says so and offers to go back to the European Union's. Nothing is
 * saved before « Enregistrer », which posts the list as codes (`codes`).
 */
export function CountriesForm({
  id,
  held,
  names,
  sections,
  eu,
  words,
  lead,
  note,
  locale,
}: {
  /** The form's id, which the panel's « Enregistrer » submits. */
  id: string
  /** The codes `core` holds, in their order. */
  held: readonly string[]
  /** Each code offered and its name in the reader's language. */
  names: Record<string, string>
  /** The EU annex's section of each of its codes (I to IV). */
  sections: Record<string, string>
  /** The EU's list, in the annex's order. */
  eu: readonly string[]
  words: CountriesWords
  /** The panel's first section and its last: the source of the default list, the note. */
  lead: ReactNode
  note: ReactNode
  locale: Locale
}) {
  const [list, setList] = useState<string[]>(() => [...held])
  const [picked, setPicked] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  // After a « Retirer », the row that takes its place (or the field, the list emptied).
  const [after, setAfter] = useState<number | null>(null)
  // Each country added makes the field anew, empty.
  const [round, setRound] = useState(0)
  const table = useRef<HTMLTableSectionElement>(null)
  const entries = useMemo(
    () =>
      Object.entries(names).map(([code, name]) => ({
        value: code,
        label: fill(words.option, { name, code }),
        aliases: [name, code],
      })),
    [names, words.option],
  )
  const name = (code: string) => names[code] ?? code
  const cap = `${id}-cap`

  useEffect(() => {
    if (after === null) return
    const buttons = table.current?.querySelectorAll<HTMLButtonElement>('button') ?? []
    const next = buttons[Math.min(after, buttons.length - 1)]
    if (next) next.focus()
    else document.getElementById(`${id}-add`)?.focus()
    setAfter(null)
  }, [after, id])
  useEffect(() => {
    if (round > 0) document.getElementById(`${id}-add`)?.focus()
  }, [round, id])

  const choose = (code: string | null) => {
    setAdded(null)
    if (code === null) {
      setPicked(null)
      setError(null)
      return
    }
    const next = addCountry(list, code)
    if (!next.added) {
      // The field keeps the name, under it the error.
      setPicked(code)
      setError(fill(words.already, { name: name(code) }))
      return
    }
    setError(null)
    setList(next.list)
    setAdded(code)
    // The field empties for the next country: the kit keeps the text of a value it gave, so the
    // field is made anew, and keeps the focus.
    setPicked(null)
    setRound(round + 1)
  }
  const remove = (code: string, at: number) => {
    setAdded(null)
    setError(null)
    setPicked(null)
    setList(list.filter((c) => c !== code))
    setAfter(at)
  }
  const backToEu = () => {
    setAdded(null)
    setError(null)
    setPicked(null)
    setList([...eu])
  }

  return (
    <form id={id} action={saveCountries} onKeyDown={holdEnter}>
      <input type="hidden" name="codes" value={JSON.stringify(list)} />
      {/* What the panel showed: only what it changed is applied over what `core` holds then. */}
      <input type="hidden" name="shown" value={JSON.stringify(held)} />
      <section className="iv-sidepanel__sec">{lead}</section>
      <section className="iv-sidepanel__sec">
        <Combobox
          key={round}
          id={`${id}-add`}
          className="bo-fill"
          label={words.add}
          entries={entries}
          value={picked}
          onChange={choose}
          error={error ?? undefined}
          finder={{ placeholder: words.placeholder }}
          locale={locale}
        />
        {added && (
          <StatusBanner title={fill(words.added, { name: name(added) })} wide locale={locale}>
            {fill(words.addedSub, { n: list.length })}
          </StatusBanner>
        )}
      </section>
      <section className="iv-sidepanel__sec">
        {list.length === 0 ? (
          <EmptyState
            icon="flag"
            title={words.empty}
            headingLevel="h3"
            action={
              <Button variant="secondary" size="sm" onClick={backToEu}>
                {words.euBack}
              </Button>
            }
          >
            {words.emptyText}
          </EmptyState>
        ) : (
          <Region label={cap}>
            <table className="iv-datatable iv-datatable--compact iv-datatable--dense">
              <caption id={cap}>
                {fill(words.caption, { n: list.length })}
                <small>{words.captionSub}</small>
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="bo94c-wide">{words.country}</span>
                    <span className="bo94c-narrow">{words.countryAll}</span>
                  </th>
                  <th scope="col" className="bo94c-wide" style={{ width: 64 }}>
                    {words.code}
                  </th>
                  <th scope="col" className="bo94c-wide" style={{ width: 72 }}>
                    {words.section}
                  </th>
                  <th scope="col" style={{ width: 88 }}>
                    <span className="iv-sr">{words.actions}</span>
                  </th>
                </tr>
              </thead>
              <tbody ref={table}>
                {list.map((code, at) => (
                  <tr key={code}>
                    <td>
                      {name(code)}
                      <span className="bo-sub bo94c-narrow">
                        {sections[code]
                          ? fill(words.codeSection, { code, section: sections[code] })
                          : code}
                      </span>
                    </td>
                    <td className="bo94c-wide">{code}</td>
                    <td className="bo94c-wide">{sections[code] ?? words.none}</td>
                    <td>
                      <Button
                        variant="tertiary"
                        size="sm"
                        aria-label={fill(words.removeSr, { name: name(code) })}
                        onClick={() => remove(code, at)}
                      >
                        {words.remove}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Region>
        )}
      </section>
      {list.length > 0 && (
        <section className="iv-sidepanel__sec">
          <div className="bo-row">
            <Button variant="tertiary" size="sm" onClick={backToEu}>
              {words.euBack}
            </Button>
          </div>
        </section>
      )}
      <section className="iv-sidepanel__sec">{note}</section>
    </form>
  )
}

/**
 * Enter in « Ajouter un pays », its list closed, would submit the form and save the list: nothing
 * is saved before « Enregistrer » (D3 v189 state 5). The field keeps Enter for its list.
 */
function holdEnter(event: KeyboardEvent<HTMLFormElement>) {
  const target = event.target as HTMLElement
  if (event.key === 'Enter' && target.getAttribute('role') === 'combobox') event.preventDefault()
}

/** A wide table in the panel: a region that takes the focus, to scroll it by keyboard. */
function Region({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap iv-flat" tabIndex={0} role="region" aria-labelledby={label}>
      {children}
    </div>
  )
}
