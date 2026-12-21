'use client'

import type { Locale } from '@1vest/i18n'
import { type FooterPage, LegalSheet } from '@1vest/portal/client'
import { useLexicon } from '@1vest/portal/lexicon'
import { type IconName, List, ListItem } from '@1vest/ui'
import NextLink from 'next/link'
import {
  type ComponentProps,
  createContext,
  type MouseEvent,
  useCallback,
  useContext,
  useState,
} from 'react'

/** A plain click opens over the page; a new tab (Ctrl, ⌘, middle button) keeps the address. */
const plainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

/** What a row's address opens over the page; false leaves the link to the browser. */
const Over = createContext<(href: string) => boolean>(() => false)

/** A row's link that opens something over the page instead of leaving it, by its address. */
function OverLink({ href, children, ...props }: ComponentProps<typeof NextLink>) {
  const over = useContext(Over)
  return (
    <NextLink
      {...props}
      href={href}
      onClick={(event) => {
        if (plainClick(event) && typeof href === 'string' && over(href)) event.preventDefault()
      }}
    >
      {children}
    </NextLink>
  )
}

/** « Lexique »'s link, which opens a dialog (D2 v211 PAR-volets 4): it says so. */
function DialogLink(props: ComponentProps<typeof NextLink>) {
  return <OverLink {...props} aria-haspopup="dialog" />
}

/** The legal pages by their address (the footer's, `FOOTER_HREFS`). */
const PAGES: Record<string, FooterPage> = {
  '/mentions-legales': 'legal',
  '/donnees-personnelles': 'privacy',
  '/accessibilite': 'accessibility',
  '/a-propos': 'about',
}
/** « Lexique »'s address without scripts: the help page's lexicon. */
const LEXICON = '/aide#lexique'

/**
 * PAR-80 « Mentions et aide » (#1241, the owner on 15/12): the legal pages open in a panel over
 * the profile, as the footer's do; « Écrire à 1vest » leads to PAR-80-aide's form; « Lexique »
 * opens the lexicon's panel, with its search. Each link keeps its address for a new tab.
 */
export function HelpLinks({
  labels,
  locale,
}: {
  labels: Record<FooterPage | 'write' | 'lexicon', string>
  locale: Locale
}) {
  const [page, setPage] = useState<FooterPage>()
  const lexicon = useLexicon()
  const over = useCallback(
    (href: string) => {
      const legal = PAGES[href]
      if (legal) setPage(legal)
      else if (href === LEXICON && lexicon) lexicon.open()
      else return false
      return true
    },
    [lexicon],
  )
  const row = (key: FooterPage, href: string, icon: IconName) => (
    <ListItem href={href} linkAs={OverLink} icon={icon} title={labels[key]} />
  )
  return (
    <Over.Provider value={over}>
      <List>
        {row('legal', '/mentions-legales', 'gavel')}
        {row('privacy', '/donnees-personnelles', 'lock')}
        {row('accessibility', '/accessibilite', 'visibility')}
      </List>
      <List>
        {row('about', '/a-propos', 'info')}
        <ListItem href="/aide" linkAs={NextLink} icon="mail" title={labels.write} />
        {lexicon && lexicon.count > 0 && (
          <ListItem href={LEXICON} linkAs={DialogLink} icon="help" title={labels.lexicon} />
        )}
      </List>
      <LegalSheet page={page} onClose={() => setPage(undefined)} locale={locale} />
    </Over.Provider>
  )
}
