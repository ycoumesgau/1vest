'use client'

import type { Locale } from '@1vest/i18n'
import { LexiconPanel, TermHelp } from '@1vest/ui'
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react'
import { useAssistantMaybe } from './assistant/provider'

/** An entry of the lexicon, as `core` reads it for an audience (CMS collection `glossary`). */
export type GlossaryEntry = {
  slug: string
  term: string
  aliases: string[]
  /** One or two sentences: the help of a term. */
  short: string
  /** What the lexicon adds after `short`. */
  long: string | null
  related: string[]
}

/**
 * The lexicon of the portals' pages (D1 section 6.38, versions 108 to 141; D2 PAR-80-aide): a marked term opens
 * its help (TermHelp, `short`), whose « Voir le lexique » opens the panel on that term (the
 * SidePanel's glossary variant, a drawer under 600 px), where the whole entry reads `short` then
 * `long`. One source, `core`'s `glossary`: no definition is written in a screen.
 */

type Lexicon = {
  entry: (slug: string) => GlossaryEntry | undefined
  open: (slug?: string) => void
  /** D2 PAR-80-aide, state 6: the panel opened on a search typed in the page. */
  search: (text: string) => void
  /** How many entries the reader's lexicon holds (« Voir tout le lexique, 14 termes »). */
  count: number
}

const LexiconContext = createContext<Lexicon | null>(null)

/** The lexicon of the page, or null outside one (a test, a page with no provider). */
export const useLexicon = () => useContext(LexiconContext)

/** The whole entry, as the panel reads it: the help's sentences, then what the lexicon adds. */
export const fullDefinition = (entry: GlossaryEntry) =>
  entry.long ? `${entry.short} ${entry.long}` : entry.short

export function LexiconProvider({
  entries,
  intro,
  back,
  ask,
  children,
  locale,
}: {
  entries: GlossaryEntry[]
  /** « Les mots des documents des fonds, expliqués simplement. » */
  intro: string
  /** In a journey, the foot's return (« Revenir à ma souscription »); « Fermer » elsewhere. */
  back?: string
  /**
   * D2 PAR-80-aide: « Demander à l'assistante » in the panel's foot, and from « Aucun terme
   * trouvé » with the word typed; the assistant of the shell, when there is one.
   */
  ask?: boolean
  children: ReactNode
  locale: Locale
}) {
  const [shown, setShown] = useState<{ open: boolean; target?: string; query?: string }>({
    open: false,
  })
  const bySlug = useMemo(() => new Map(entries.map((entry) => [entry.slug, entry])), [entries])
  // In the order of the language read (D1 `PortefeuilleLexique`: « Date de prise en compte »,
  // « Distribution », « DPI »), whatever order the list comes in.
  const terms = useMemo(
    () =>
      [...entries]
        .sort((a, b) => a.term.localeCompare(b.term, locale, { sensitivity: 'base' }))
        .map((entry) => ({
          key: entry.slug,
          term: entry.term,
          definition: fullDefinition(entry),
        })),
    [entries, locale],
  )
  const open = useCallback((slug?: string) => setShown({ open: true, target: slug }), [])
  const assistant = useAssistantMaybe()
  const onAsk =
    ask && assistant
      ? (question?: string) => {
          setShown((now) => ({ ...now, open: false }))
          assistant.openCompanion()
          if (question) void assistant.send(question)
        }
      : undefined
  const search = useCallback((text: string) => setShown({ open: true, query: text }), [])
  const value = useMemo<Lexicon>(
    () => ({ entry: (slug) => bySlug.get(slug), open, search, count: entries.length }),
    [bySlug, open, search, entries.length],
  )
  return (
    <LexiconContext.Provider value={value}>
      {children}
      {entries.length > 0 && (
        <LexiconPanel
          open={shown.open}
          onClose={() => setShown((now) => ({ ...now, open: false }))}
          intro={intro}
          terms={terms}
          target={shown.target}
          query={shown.query}
          back={back}
          onAsk={onAsk}
          locale={locale}
        />
      )}
    </LexiconContext.Provider>
  )
}

/**
 * A technical word marked where it is written (D1 v108): the word as the screen writes it, the
 * entry `slug` names. Without the lexicon (`core` did not answer, or no such entry) the word is
 * written plain. Once per screen and per term, never in a title, a button, a link, a tab or a
 * badge: the screen decides where.
 */
export function Term({
  slug,
  children,
  up,
  locale,
}: {
  slug: string
  children: ReactNode
  /** Over a figure, the help opens above the word (D0 v46). */
  up?: boolean
  locale: Locale
}) {
  const lexicon = useContext(LexiconContext)
  const entry = lexicon?.entry(slug)
  if (!lexicon || !entry) return <>{children}</>
  return (
    <TermHelp
      term={entry.term}
      definition={entry.short}
      onLexicon={() => lexicon.open(slug)}
      up={up}
      locale={locale}
    >
      {children}
    </TermHelp>
  )
}

/**
 * A sentence with a technical word inside (D1 v141 `Suivi`: « …parts émises à la prochaine date
 * de prise en compte »): the entry's term, or one of its aliases, found in the text as it is
 * written, case aside, and marked there. Not found, or no lexicon: the sentence plain.
 */
export function TermIn({ slug, text, locale }: { slug: string; text: string; locale: Locale }) {
  const lexicon = useContext(LexiconContext)
  const entry = lexicon?.entry(slug)
  if (!lexicon || !entry) return <>{text}</>
  const lower = text.toLocaleLowerCase(locale)
  const found = [entry.term, ...(entry.aliases ?? [])]
    .map((word) => ({ word, at: lower.indexOf(word.toLocaleLowerCase(locale)) }))
    .find((hit) => hit.word !== '' && hit.at >= 0)
  if (!found) return <>{text}</>
  const end = found.at + found.word.length
  return (
    <>
      {text.slice(0, found.at)}
      <TermHelp
        term={entry.term}
        definition={entry.short}
        onLexicon={() => lexicon.open(slug)}
        locale={locale}
      >
        {text.slice(found.at, end)}
      </TermHelp>
      {text.slice(end)}
    </>
  )
}
