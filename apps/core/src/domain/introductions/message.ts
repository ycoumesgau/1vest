import type { Executor } from '../auth/signIn'
import * as t from '../db/schema'

/**
 * Rule 9 on a free message of « Être mis en relation » (#253): sales's message to the client
 * leaves by e-mail, and the adviser's is read in her space beside a notice, so neither may hold
 * an amount or a fund's name. The back office's templates hold neither; a text changed by hand is
 * held here, on the server, and refused rather than cut.
 *
 * An amount is told by its currency (a euro sign, or the word "EUR", "euro" or "euros"), by a
 * grouped or long number (« 50 000 », « 50'000 », « 50000 »), or by a multiplier (« 50k »,
 * « 2 millions »). A French phone number (« 06 12 34 56 78 », « 0612345678 », « +33 4 72 00 00
 * 00 ») and a postcode before its town (« 69002 Lyon ») are not amounts, and are set aside
 * first; a day, a time or a year passes. A holding is a number of units (« 120 parts », « 2
 * actions »). A fund is told by its name or its short name, as whole words, whatever the case
 * and accents, or by its short name written without its spaces (« VCE3 »).
 *
 * What passes, and no pattern holds without refusing ordinary sentences: an amount of four
 * digits or fewer with no currency (« 5000 »), an amount in words without « euro », a part of a
 * fund's name (« VFO » for « VFO 3 »).
 */
export type MessageProblem = 'holds_an_amount' | 'holds_a_holding' | 'names_a_fund'

const words = (s: string) =>
  ` ${s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `

const END = '(?![\\p{L}\\p{N}])'
const CURRENCY = new RegExp(`€|(?<![\\p{L}])(?:eur|euros?)${END}`, 'iu')
/** A grouped or long number, or a number with a multiplier. */
const AMOUNT = new RegExp(
  `\\d{1,3}(?:[ .,'’\\u00a0\\u2009\\u202f]\\d{3})+(?!\\d)|\\d{5,}|\\d+(?:[.,]\\d+)?\\s*(?:k|m|md|mds|mille|millions?|milliards?|thousand|million|billion)${END}`,
  'iu',
)
/** A number of units or shares: a holding. */
const HOLDING = new RegExp(
  `\\d+(?:[.,]\\d+)?\\s*(?:parts?|unités?|units?|titres?|actions?|shares?)${END}`,
  'iu',
)

/** A French phone number, and a postcode before its town: set aside before the amounts. */
const PHONE = /(?<![\p{L}\p{N}])(?:\+33[ .\u00a0]?|0)[1-9](?:[ .\u00a0]?\d{2}){4}(?!\d)/gu
const POSTCODE = /(?<![\p{L}\p{N}])\d{5}(?=[ \u00a0]+\p{Lu})/gu

export function messageProblem(
  message: string,
  fundNames: readonly string[],
): MessageProblem | null {
  const plain = message.replace(PHONE, ' ').replace(POSTCODE, ' ')
  if (CURRENCY.test(plain) || AMOUNT.test(plain)) return 'holds_an_amount'
  if (HOLDING.test(plain)) return 'holds_a_holding'
  const said = words(message)
  const tokens = new Set(said.trim().split(' '))
  for (const name of fundNames) {
    const w = words(name)
    if (w.trim() && (said.includes(w) || tokens.has(w.trim().replaceAll(' ', '')))) {
      return 'names_a_fund'
    }
  }
  return null
}

/** The names and short names of every fund, to check a message against. */
export async function fundNames(db: Executor): Promise<string[]> {
  const rows = await db.select({ name: t.fund.name, shortName: t.fund.shortName }).from(t.fund)
  return rows.flatMap((r) => [r.name, r.shortName].filter((n): n is string => Boolean(n)))
}
