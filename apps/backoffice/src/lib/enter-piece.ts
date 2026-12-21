/**
 * « Une pièce reçue, sans champ » (D3 v136 `BO-21-saisir-piece`): the piece alone joins the
 * holder's documents, under « Titre dans ses documents », in the category « Correspondance ».
 * Nothing of the file changes; `core` publishes the piece filed held (`POST documents/{id}/publish`,
 * #353) with the reason, the day received and the title she reads.
 */

import type { Say } from './formats'

/** Accents and case set aside, for a file name against a person's name. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** The words of a name that are not one: a particle, an article (« de », « des », « La », « van »). */
const PARTICLES = new Set([
  'd',
  'da',
  'das',
  'de',
  'del',
  'della',
  'den',
  'der',
  'des',
  'di',
  'do',
  'dos',
  'du',
  'e',
  'l',
  'la',
  'le',
  'les',
  'van',
  'von',
  'y',
])

const two = (n: number) => String(n).padStart(2, '0')

/** A day of the calendar, or null (« 31-02-2026 » is none). */
function dayOf(year: number, month: number, day: number): string | null {
  const at = new Date(Date.UTC(year, month - 1, day))
  // A day past its month's end moves the month (31-02 is in March).
  return at.getUTCFullYear() === year && at.getUTCMonth() === month - 1
    ? `${two(day)}/${two(month)}/${year}`
    : null
}

/**
 * The title « Proposé d'après le nom du fichier » (D3 v136): the name's words without its
 * extension, the holder's names or its day, and the day it carries, as `jj/mm/aaaa`
 * (`lettre-aubrac-10-11-2026.pdf`: « Lettre », « 10/11/2026 »). A name of nothing but those is
 * kept as it is; the dialog joins words and day in its language (« Lettre du 10/11/2026 »).
 */
export function proposedTitle(
  fileName: string,
  names: readonly string[],
): { words: string; day: string | null } {
  // Its extension, never a year (« lettre 10.11.2026 » has none).
  const base = fileName.replace(/\.(?!\d+$)[a-z0-9]{1,5}$/i, '').trim()
  const tokens = base.split(/[\s_.-]+/).filter(Boolean)
  let day: string | null = null
  let at = -1
  let span = 0
  for (let i = 0; i < tokens.length && !day; i++) {
    const [a, b, c] = tokens.slice(i, i + 3).map((t) => (/^\d+$/.test(t) ? Number(t) : Number.NaN))
    const [ta, , tc] = tokens.slice(i, i + 3)
    // 10-11-2026, then 2026-11-10.
    if (tc?.length === 4 && ta && ta.length <= 2) day = dayOf(c as number, b as number, a as number)
    else if (ta?.length === 4 && tc && tc.length <= 2)
      day = dayOf(a as number, b as number, c as number)
    if (day) {
      at = i
      span = 3
    }
  }
  // Her names' words; a particle (« de », « La ») only beside one of them, so that
  // « lettre-de-la-banque » keeps its words and « courrier-anne-de-la-tour » loses her name.
  const theirs = new Set(names.flatMap((n) => plain(n).split(/[\s'’-]+/)).filter(Boolean))
  const hers = tokens.map((t) => theirs.has(plain(t)))
  const dropped = hers.map((h, i) => {
    if (!h) return false
    // The run of her words this token sits in: dropped when it holds a name, not particles only.
    let a = i
    let b = i
    while (a > 0 && hers[a - 1]) a--
    while (b < tokens.length - 1 && hers[b + 1]) b++
    return tokens.slice(a, b + 1).some((t) => !PARTICLES.has(plain(t)))
  })
  const words = tokens.filter((_, i) => !(i >= at && i < at + span) && !dropped[i])
  const capital = (text: string) => text.charAt(0).toLocaleUpperCase('fr') + text.slice(1)
  // Nothing but her name or a day: the name as it is, its day in it.
  if (words.length === 0) return { words: capital(base), day: null }
  return { words: capital(words.join(' ')), day }
}

/** The longest title `core` publishes (#385). */
export const TITLE_MAX = 200

/** What the save publishes: the title she reads, required and bounded, as `core` takes it. */
export function pieceTitle(title: string | undefined): { title: string } | { error: string } {
  const t = (title ?? '').trim()
  if (!t) return { error: 'invalid.title.required' }
  return t.length > TITLE_MAX ? { error: 'invalid.title.too_long' } : { title: t }
}

/**
 * The entry's words in the dialog (D3 v136 `-piece`), by the client's gender: the note under the
 * title, the note atop the buttons (one, whatever the status: line 12 does not move), and the
 * title's label, help, join and button. The names left out of a proposal are hers.
 */
export function pieceWords(
  say: Say,
  g: 'f' | 'm',
  name: string,
  person: { lastName: string; firstNames: string } | null,
) {
  return {
    hint: say(`bo.enter.piece.hint.${g}`, { name }),
    note: say(`bo.enter.note.piece.${g}`),
    piece: {
      names: [name, person?.lastName ?? '', person?.firstNames ?? ''].filter(Boolean),
      label: say('bo.enter.piece.title'),
      help: say(`bo.enter.piece.title.help.${g}`),
      titled: say('bo.enter.piece.titled'),
      submit: say('bo.enter.piece.submit'),
      // « 1 page. Déposé par vous » (D3 v136 `-piece`), as `core` counted it.
      filed: { one: say('bo.enter.piece.filed.one'), many: say('bo.enter.piece.filed.many') },
    },
  }
}
