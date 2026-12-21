import type { RegistryReport } from './core'
import type { Words } from './formats'

/**
 * The reports block 3 answers: the register's lines and the persons' cards (D3 v219, v221). A
 * report on a link is block 1's (D3 v232 2): its panels there, never block 3's.
 */
export const registerReports = (reports: readonly RegistryReport[] | null | undefined) =>
  (reports ?? []).filter((r) => !r.link)

/**
 * The work queue's line of a file's open reports (D3 v225 `BO-42-signalement-personne-suite` 9):
 * the register's lines first, then the cards, « Capital et fiche de Hugues Montclar, signalés par
 * Paul Estève »; « Fiches de … et de …, signalées par … »; beyond three, « 4 signalements, par … ».
 * The participle follows the number of items (answer 9); a line after the first is lowered
 * (« Capital et activité »), but an acronym (« SIREN »).
 */
export function reportTaskLine(
  reports: readonly RegistryReport[],
  w: Pick<Words, 'say' | 'locale'>,
) {
  const open = reports.filter((r) => r.state === 'open')
  if (open.length === 0) return null
  const { say, locale } = w
  const list = (items: string[]) =>
    new Intl.ListFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' }).format(items)
  const unique = (items: string[]) => [...new Set(items)]
  const lines = unique(
    open.flatMap((r) => (r.person ? [] : r.lines)).map((l) => say(`bo.reg.report.line.${l}`)),
  ).map((l, i) =>
    i > 0 && /^.\p{Ll}/u.test(l) ? `${l.charAt(0).toLocaleLowerCase(locale)}${l.slice(1)}` : l,
  )
  const people = unique(open.flatMap((r) => (r.person?.name ? [r.person.name] : [])))
  const names = list(unique(open.map((r) => r.by.name ?? '').filter(Boolean)))
  // A card is counted by its person, named or not: one with no name is said in the count alone.
  const persons = unique(open.flatMap((r) => (r.person ? [r.person.id] : [])))
  // A report on a link of block 1 (D3 v232 2) is said in the count, as a card with no name.
  const links = open.filter((r) => r.link).length
  const count = lines.length + persons.length + links
  if (count > 3 || persons.length > people.length || links > 0)
    return say(count > 1 ? 'bo.pr.task.count' : 'bo.pr.task.count.one', { n: count, names })
  const cards =
    people.length === 0
      ? []
      : [
          say(`bo.pr.task.cards.${people.length > 1 ? 'many' : 'one'}`, {
            // « de Hugues Montclar », « d'Aurélie Montclar ».
            people: list(
              people.map((p) =>
                say(/^[aeiouyàâéèêëîïôûü]/i.test(p) ? 'bo.pr.task.of.vowel' : 'bo.pr.task.of', {
                  name: p,
                }),
              ),
            ),
          }),
        ]
  const items = list([...lines, ...cards])
  const by =
    lines.length === 0
      ? `bo.pr.task.by.${people.length > 1 ? 'cards' : 'card'}`
      : `bo.pr.task.by.${count > 1 ? 'lines' : 'line'}`
  const text = say('bo.pr.task.line', { items, by: say(by), names })
  return `${text.charAt(0).toLocaleUpperCase(locale)}${text.slice(1)}`
}
