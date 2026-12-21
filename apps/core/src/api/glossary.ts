import { askedLocale } from '../cms/glossary/read'
import type { Rights } from '../domain/access/authorize'
import { accountLocale } from '../domain/reads/locale'
import { database } from './context'

/** The language of a read of the lexicon: the one asked, else the account's. */
export async function glossaryLocale(query: URLSearchParams, rights: Rights) {
  const asked = query.get('locale')
  if (asked !== null) return askedLocale(asked, null)
  return askedLocale(null, await accountLocale(database(), rights.userId))
}
