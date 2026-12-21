import { en } from './en'
import { fr, type MessageKey } from './fr'

type Locale = 'fr' | 'en'
const catalogue = (locale: Locale): Readonly<Record<MessageKey, string>> =>
  locale === 'en' ? en : fr

const UNIT = { k: 1_000, m: 1_000_000 } as const
const amountOf = (code: string) => {
  const found = /^(\d+)([km])$/.exec(code)
  return found ? Number(found[1]) * UNIT[found[2] as 'k' | 'm'] : null
}

/**
 * A band of INV-43 in words, from its code (D1 v180, the bands of BO-94: a code tells its bounds):
 * « Moins de 25 000 € », « De 25 000 à 50 000 € », « Plus de 300 000 € », « Aucun ». A code of
 * another form is shown as it is, never guessed.
 */
export function bandLabel(code: string, locale: Locale): string {
  const n = new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB')
  const fr = locale === 'fr'
  const euro = (v: number) => (fr ? `${n.format(v)}\u00a0€` : `€${n.format(v)}`)
  const say = (key: string, values: Record<string, string> = {}) =>
    Object.entries(values).reduce(
      (text, [k, v]) => text.replace(`{{${k}}}`, v),
      catalogue(locale)[`inv.band.${key}` as MessageKey],
    )
  if (code === 'none') return say('none')
  const under = /^under_(\w+)$/.exec(code)
  const over = /^over_(\w+)$/.exec(code)
  const between = /^(\w+?)_to_(\w+)$/.exec(code)
  if (under) {
    const v = amountOf(under[1] as string)
    if (v !== null) return say('under', { amount: euro(v) })
  }
  if (over) {
    const v = amountOf(over[1] as string)
    if (v !== null) return say('over', { amount: euro(v) })
  }
  if (between) {
    const from = amountOf(between[1] as string)
    const to = amountOf(between[2] as string)
    // « De 25 000 à 50 000 € »: the sign once in French, with each amount in English.
    if (from !== null && to !== null)
      return say('between', { from: fr ? n.format(from) : euro(from), to: euro(to) })
  }
  return code
}

/**
 * A sector of INV-43 in words (D1 6.75): its label where the texts hold one, else its code, so
 * that a sector compliance adds in BO-94 stays choosable before its label is written.
 */
export const sectorLabel = (code: string, locale: Locale) =>
  catalogue(locale)[`inv.file.sector.${code}` as MessageKey] ?? code
