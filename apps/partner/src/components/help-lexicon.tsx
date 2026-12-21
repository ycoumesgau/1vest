'use client'

import type { Locale } from '@1vest/i18n'
import { useLexicon } from '@1vest/portal/lexicon'
import { Button, fill, Icon, pluralForm } from '@1vest/ui'
import { type FormEvent, useId, useState } from 'react'

/**
 * PAR-80-aide « Lexique » (D2 `PAR-80-aide`, `PAR-80-aide-etats` 5, 6, 9): the search, which
 * opens the panel on what was typed; « Souvent consultés », each opening the panel on its term;
 * « Voir tout le lexique ». On a phone, one row that opens the panel (a sheet there). Nothing
 * when the lexicon did not come: no link that opens an empty panel.
 */
export function HelpLexicon({
  often,
  texts,
  locale,
}: {
  /** The entries « Souvent consultés » names, by slug; one the lexicon lacks is left out. */
  often: readonly string[]
  texts: {
    title: string
    lead: string
    search: string
    often: string
    /** « Voir tout le lexique, {{count}} termes », by the language's plural forms. */
    all: Record<'one' | 'many', string>
    /** « {{count}} termes »: the phone's row. */
    count: Record<'one' | 'many', string>
  }
  locale: Locale
}) {
  const lexicon = useLexicon()
  const id = useId()
  const [typed, setTyped] = useState('')
  if (!lexicon || lexicon.count === 0) return null
  const form = pluralForm(lexicon.count, locale)
  const counted = (text: Record<'one' | 'many', string>) =>
    fill(text[form], { count: String(lexicon.count) })
  const known = often
    .map((slug) => ({ slug, entry: lexicon.entry(slug) }))
    .filter((o) => o.entry !== undefined)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (typed.trim()) lexicon.search(typed.trim())
    else lexicon.open()
  }
  return (
    <section className="iv-box par-help__lexicon" id="lexique" aria-labelledby={`${id}-h`}>
      <h2 className="iv-box__title" id={`${id}-h`}>
        {texts.title}
      </h2>
      <div className="par-help__wide">
        <p className="iv-t-subhead par-help__flush">{texts.lead}</p>
        <search>
          <form onSubmit={submit}>
            <label className="iv-sr" htmlFor={`${id}-q`}>
              {texts.search}
            </label>
            <div className="iv-input iv-input--search">
              <Icon name="search" size="sm" />
              <input
                id={`${id}-q`}
                type="search"
                placeholder={texts.search}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            </div>
          </form>
        </search>
        {known.length > 0 && (
          <>
            <h3 className="iv-t-footnote iv-muted par-help__often">{texts.often}</h3>
            <ul className="iv-list">
              {known.map((o) => (
                <li key={o.slug}>
                  <button
                    type="button"
                    className="iv-listitem"
                    onClick={() => lexicon.open(o.slug)}
                  >
                    <span className="iv-listitem__text">
                      <span className="iv-listitem__title">{o.entry?.term}</span>
                    </span>
                    <span className="iv-listitem__trail">
                      <Icon name="chevron-right" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <div>
          <Button variant="secondary" size="sm" icon="help" onClick={() => lexicon.open()}>
            {counted(texts.all)}
          </Button>
        </div>
      </div>
      <ul className="iv-list par-help__narrow">
        <li>
          <button type="button" className="iv-listitem" onClick={() => lexicon.open()}>
            <span className="iv-listitem__text">
              <span className="iv-listitem__title">{texts.title}</span>
            </span>
            <span className="iv-listitem__trail">
              <span className="iv-listitem__meta">{counted(texts.count)}</span>
              <Icon name="chevron-right" />
            </span>
          </button>
        </li>
      </ul>
    </section>
  )
}
