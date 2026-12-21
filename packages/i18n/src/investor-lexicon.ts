// The lexicon of the investor's pages (D1 section 6.38): the panel's introduction. The terms and
// their definitions are `core`'s (CMS collection `glossary`), never text keys.

export const investorLexiconFr = {
  'inv.lexicon.intro': 'Les mots des documents des fonds, expliqués simplement.',
} as const

export const investorLexiconEn: Record<keyof typeof investorLexiconFr, string> = {
  'inv.lexicon.intro': 'The words of the funds’ documents, explained simply.',
}
