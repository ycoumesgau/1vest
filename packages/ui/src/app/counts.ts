// What a count says to a screen reader (D0 v89), shared by SideNav, TabBar and AppTabs. No
// 'use client': the navigation renders on the server too.
import { fill, tx, type WithLocale } from '../core'
import { counted } from '../helpers'

/**
 * The space a count is read in (D0 v89): `client` for the investor and partner spaces, `office`
 * for the back office. « Bloquant » is never said to a client.
 */
export type CountSpace = 'client' | 'office'

/** What a count holds, by level: urgent or blocking, to do or to look at, to read, unread. */
export type CountParts = { block?: number; todo?: number; info?: number; unread?: number }

/** The level a count takes: the most critical of its parts, neutral for unread ones only. */
export function countLevel(parts: CountParts): 'block' | 'todo' | 'info' | undefined {
  if (counted(parts.block) > 0) return 'block'
  if (counted(parts.todo) > 0) return 'todo'
  if (counted(parts.info) > 0) return 'info'
  return undefined
}

/** The number a count shows: the sum of its parts. */
export const countTotal = (parts: CountParts) =>
  counted(parts.block) + counted(parts.todo) + counted(parts.info) + counted(parts.unread)

type Key = Parameters<typeof tx>[0]
type Base<K> = K extends `${infer B}.one` ? B : never
type Plural = Base<Key>
const word = (key: Plural, count: number, locale: WithLocale['locale']) =>
  fill(tx(`${key}.${count === 1 ? 'one' : 'many'}` as Key, locale), { count })

/**
 * What a count says after its name, from its parts (D0 v89), when the screen says nothing of its
 * own. Investor and partner spaces: « , 1 action urgente », « , 2 actions à faire », « , 1
 * information à lire », « , 3 non lus »; several levels: « , 3 actions : 1 urgente, 2 à faire »,
 * then what is to read and what is unread. Back office: CheckList's words, « , 1 bloquant », « , 3
 * à regarder », « , 1 information »; several: « , 5 points : 1 bloquant, 3 à regarder, 1
 * information ». Nothing when nothing is left.
 */
export function countWords(
  parts: CountParts,
  space: CountSpace = 'client',
  locale?: WithLocale['locale'],
): string {
  const block = counted(parts.block)
  const todo = counted(parts.todo)
  const info = counted(parts.info)
  const unread = counted(parts.unread)
  const and = tx('ui.tabs.points.and', locale)
  const read = unread > 0 ? word('ui.count.unread', unread, locale) : undefined
  if (space === 'office') {
    const points = [
      block > 0 && word('ui.tabs.points.block', block, locale),
      todo > 0 && word('ui.tabs.points.look', todo, locale),
      info > 0 && word('ui.tabs.points.info', info, locale),
    ].filter((part): part is string => Boolean(part))
    const total = block + todo + info
    const head =
      points.length > 1
        ? fill(tx(`ui.tabs.points.${total === 1 ? 'one' : 'many'}`, locale), {
            count: total,
            parts: points.join(and),
          })
        : points[0] && `${and}${points[0]}`
    return [head, read && `${and}${read}`].filter(Boolean).join('')
  }
  const actions =
    block > 0 && todo > 0
      ? fill(tx('ui.count.client.actions', locale), {
          count: block + todo,
          parts: [
            word('ui.count.client.part.block', block, locale),
            word('ui.count.client.part.todo', todo, locale),
          ].join(and),
        })
      : block > 0
        ? word('ui.count.client.block', block, locale)
        : todo > 0
          ? word('ui.count.client.todo', todo, locale)
          : undefined
  const reading = info > 0 ? word('ui.count.client.info', info, locale) : undefined
  return [actions, reading, read]
    .filter(Boolean)
    .map((part) => `${and}${part}`)
    .join('')
}

/**
 * What a count of actions says (D0 v90): a tab that counts what is left to do (RemainingWork's
 * `todo`). In the back office the orange level is « à faire » for actions (a document to ask for,
 * an order to send) and « à regarder » for control points: the word follows what the items are.
 * A client's space: « , 5 actions à faire ».
 */
export function actionWords(
  count: number,
  space: CountSpace = 'client',
  locale?: WithLocale['locale'],
): string {
  const todo = counted(count)
  if (todo === 0) return ''
  if (space === 'client') return countWords({ todo }, space, locale)
  return `${tx('ui.tabs.points.and', locale)}${word('ui.count.office.todo', todo, locale)}`
}
