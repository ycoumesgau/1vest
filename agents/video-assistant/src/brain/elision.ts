import type { Locale } from '../texts.js'

/**
 * The apostrophe the model sometimes drops in a spoken answer (the owner's third live call,
 * 8 December 2026: « d abord », « c est », and the voice spelled the letter). `core`'s spoken rule
 * now asks for it; this puts it back where French cannot do without it, as the words reach the
 * voice: an elided word of one letter (or `qu` and its compounds) standing alone before a vowel or
 * an `h`. In English, only the common contractions. Text already right is left as it is.
 */

const VOWEL = /^[aeiouyhâàäéèêëîïôöûùüœæ]/iu

/** A lone word that loses its apostrophe before a vowel: one letter, or `qu` and its compounds. */
const FRENCH = /(?<=^|[^\p{L}\p{N}’'])([cdjlmns]|qu|jusqu|lorsqu|puisqu|quoiqu) (?=\p{L})/giu
const TODAY = /(^|[^\p{L}])([Aa]ujourd) (?=hui)/gu

/** Whether the elision at `at` in `text` is one, not a letter that names (« la part C », « 5 s »). */
function elided(text: string, at: number, word: string, next: string): boolean {
  if (!VOWEL.test(next)) return false
  if (word.length > 1) return true
  const before = text.slice(0, at)
  const previous = before.match(/(\S+)\s*$/u)?.[1] ?? ''
  if (/\p{N}$/u.test(previous)) return false
  // A capital letter alone is an elision only where a sentence starts (« C est »).
  return word === word.toLowerCase() || /(?:^|[.!?…:«“"(]\s*)$/u.test(before.trimEnd())
}

const ENGLISH: [RegExp, string][] = [
  [
    /\b(can|don|doesn|didn|isn|aren|wasn|weren|couldn|wouldn|shouldn|won|haven|hasn|hadn) t\b/gi,
    '$1’t',
  ],
  [/\b(it|that|there|here|what|who|he|she|let) s\b/gi, '$1’s'],
  [/\b(I) (m|ve|ll|d)\b/g, '$1’$2'],
  [/\b(you|we|they) (re|ve|ll|d)\b/gi, '$1’$2'],
]

/** The text with its dropped apostrophes put back. */
export function restoreElisions(text: string, locale: Locale): string {
  if (locale === 'fr')
    return text
      .replace(FRENCH, (whole, word: string, at: number, all: string) =>
        elided(all, at, word, all.slice(at + whole.length)) ? `${word}’` : whole,
      )
      .replace(TODAY, '$1$2’')
  return ENGLISH.reduce((done, [pattern, by]) => done.replace(pattern, by), text)
}

/** Words that, standing alone, may lose an apostrophe with the word after them. */
const ELIDED: Record<Locale, RegExp> = {
  fr: /^(?:[cdjlmns]|qu|jusqu|lorsqu|puisqu|quoiqu|aujourd)$/iu,
  en: /^(?:can|don|doesn|didn|isn|aren|wasn|weren|couldn|wouldn|shouldn|won|haven|hasn|hadn|it|that|there|here|what|who|he|she|let|I|you|we|they)$/iu,
}

/**
 * The same, on an answer that comes in pieces. A piece's last word is held for the next piece
 * (or `flush`) when the next may complete it: cut inside the word, or a word such as « d » whose
 * apostrophe the next piece may need. Any other piece goes to the voice whole, at once.
 */
export function elisions(locale: Locale) {
  let held = ''
  return {
    push(piece: string): string {
      const text = restoreElisions(held + piece, locale)
      const [tail = '', word = '', space = ''] = text.match(/(\S*)(\s*)$/u) ?? []
      const open =
        /\p{L}$/u.test(word) && (!space || ELIDED[locale].test(word.replace(/^[^\p{L}]+/u, '')))
      held = open ? tail : ''
      return open ? text.slice(0, text.length - tail.length) : text
    },
    flush(): string {
      const rest = restoreElisions(held, locale)
      held = ''
      return rest
    },
  }
}
