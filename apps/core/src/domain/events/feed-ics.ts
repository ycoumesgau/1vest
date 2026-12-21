import { createHash } from 'node:crypto'
import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import type { CalendarItem } from './calendar'

/**
 * The calendar feed's file (#101, RFC 5545): one all-day entry per line for an investor, one per
 * day and kind for a firm. An entry never holds an amount; an investor's never holds a fund's name
 * either (D1 v236 `CalendrierAgenda`); a firm's holds its funds and its clients' names (D2 v153
 * `PAR-27-etats` 7, the owner's answer of 29 November 2026 on #101).
 */
export type FeedAudience = 'investor' | 'partner'

export type FeedFile = {
  audience: FeedAudience
  locale: Locale
  /** The portal's own address, never the request's host: each entry's link. */
  spaceUrl: string
  items: CalendarItem[]
  now: Date
}

const say = (key: MessageKey, locale: Locale, values: Record<string, string | number> = {}) =>
  text(key, locale).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name] ?? ''))

/**
 * RFC 5545 3.3.11: a backslash, a semicolon, a comma and a line break are escaped; any other
 * control character (a lone carriage return included) is dropped, since TEXT allows none.
 */
export function escapeText(value: string) {
  return (
    value
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r\n|\r|\n/g, '\\n')
      // biome-ignore lint/suspicious/noControlCharactersInRegex: the control characters are the point
      .replace(/[\u0000-\u0008\u000a-\u001f\u007f]/g, '')
  )
}

/** RFC 5545 3.1: a line longer than 75 octets folds, its rest on lines that start with a space. */
export function fold(line: string) {
  const out: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const n = Buffer.byteLength(char)
    if (size + n > (out.length === 0 ? 75 : 74)) {
      out.push(current)
      current = ''
      size = 0
    }
    current += char
    size += n
  }
  out.push(current)
  return out.join('\r\n ')
}

const day = (iso: string) => iso.replaceAll('-', '')
function nextDay(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return day(d.toISOString().slice(0, 10))
}
const stamp = (now: Date) => `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`
const uid = (seed: string) =>
  `${createHash('sha256').update(seed).digest('hex').slice(0, 32)}@1vest`

type Entry = {
  uid: string
  date: string
  kind: CalendarItem['kind']
  title: string
  /** A firm's clients, by fund, before the link and the demonstration line; none for an investor. */
  detail: string
  description: string
  cancelled: boolean
}

const kindKey = (item: CalendarItem): MessageKey =>
  item.kind === 'distribution' && item.first
    ? 'feed.kind.distribution.first'
    : (`feed.kind.${item.kind}` as MessageKey)

const withExample = (title: string, example: boolean, locale: Locale) =>
  example ? say('feed.suffix.example', locale, { title }) : title
/** « annulé » agrees with the kind: « appel de fonds » and « rachat » are masculine. */
const MASCULINE: readonly CalendarItem['kind'][] = ['capital_call', 'redemption', 'debit']
const withCancel = (
  title: string,
  cancelled: boolean,
  locale: Locale,
  kind: CalendarItem['kind'],
  plural = false,
) =>
  cancelled
    ? say(
        `feed.title.cancelled.${MASCULINE.includes(kind) ? 'm' : 'f'}${plural ? 'p' : ''}` as MessageKey,
        locale,
        { title },
      )
    : title
/** PRD INV-27: every entry says in its description that it comes from a demonstration. */
const footer = (f: FeedFile) =>
  `${say('feed.open', f.locale, { url: f.spaceUrl })}\n${say('feed.demo', f.locale)}`

/**
 * An investor's entry: the day, the kind as the PRD lists them (« 1vest : distribution », never
 * « première »), the demonstration mark and a link to her space.
 */
function investorEntry(item: CalendarItem, f: FeedFile): Entry {
  const cancelled = item.status === 'cancelled'
  const title = say('feed.title', f.locale, {
    kind: say(`feed.kind.${item.kind}` as MessageKey, f.locale),
  })
  return {
    // The line's key names its subject and holder: it changes with neither the date nor the state.
    uid: uid(`investor:${item.key}`),
    date: item.date,
    kind: item.kind,
    title: withExample(withCancel(title, cancelled, f.locale, item.kind), item.example, f.locale),
    detail: '',
    description: footer(f),
    cancelled,
  }
}

const clientsOf = (n: number, locale: Locale) =>
  n === 1 ? say('feed.clients.one', locale) : say('feed.clients', locale, { n })

/**
 * A firm's entry for one day and kind: one fund, « distribution, Cap Innovation 2018,
 * 2 clients »; several, « distributions, 2 fonds, 4 clients », each fund then its clients in the
 * description. Cancelled only when every line of the day is.
 */
function firmEntry(date: string, lines: CalendarItem[], f: FeedFile): Entry {
  const first = lines[0] as CalendarItem
  const kind = first.kind
  const clients = new Set(lines.map((l) => l.holder.id)).size
  const byFund = new Map<string, { name: string; holders: Map<string, string> }>()
  for (const l of lines) {
    const fundKey = l.fund?.id ?? ''
    const group = byFund.get(fundKey) ?? { name: l.fund?.name ?? '', holders: new Map() }
    group.holders.set(l.holder.id, l.holder.name)
    byFund.set(fundKey, group)
  }
  const funds = [...byFund.values()].sort((a, b) => a.name.localeCompare(b.name, f.locale))
  const names = (g: { holders: Map<string, string> }) =>
    [...g.holders.values()].sort((a, b) => a.localeCompare(b, f.locale)).join(', ')
  let title: string
  let description: string
  if (kind === 'debit') {
    // D2 v207 `PAR-27-prelevement`: neither amount, nor fund, nor name.
    title =
      clients === 1
        ? say('feed.title.debit.one', f.locale)
        : say('feed.title.debit', f.locale, { n: clients })
    description = ''
  } else if (kind === 'file_update') {
    title = say('feed.title.clients.noFund', f.locale, {
      kind: say('feed.client.file_update', f.locale),
      clients: clientsOf(clients, f.locale),
    })
    description = funds.map(names).join(', ')
  } else if (funds.length === 1) {
    title = say('feed.title.clients', f.locale, {
      kind: say(lines.every((l) => l.first) ? kindKey(first) : `feed.kind.${kind}`, f.locale),
      fund: funds[0]?.name ?? '',
      clients: clientsOf(clients, f.locale),
    })
    description = names(funds[0] as { holders: Map<string, string> })
  } else {
    title = say('feed.title.funds', f.locale, {
      kinds: say(`feed.kinds.${kind}` as MessageKey, f.locale),
      funds: funds.length,
      clients: clientsOf(clients, f.locale),
    })
    description = funds.map((g) => `${g.name} : ${names(g)}`).join('\n')
  }
  const cancelled = lines.every((l) => l.status === 'cancelled')
  return {
    uid: uid(`partner:${date}:${kind}`),
    date,
    kind,
    title: withExample(
      withCancel(title, cancelled, f.locale, kind, kind !== 'file_update' && funds.length > 1),
      lines.some((l) => l.example),
      f.locale,
    ),
    detail: description,
    description: description ? `${description}\n\n${footer(f)}` : footer(f),
    cancelled,
  }
}

/** The calendar's lines a feed holds: a debit not completed leaves it (D1 (suite) v48). */
export const feedItems = (items: CalendarItem[]) =>
  items.filter((i) => i.status !== 'debit_rejected')

export function entriesOf(f: FeedFile): Entry[] {
  if (f.audience === 'investor') return f.items.map((i) => investorEntry(i, f))
  const groups = new Map<string, CalendarItem[]>()
  for (const item of f.items) {
    const key = `${item.date}|${item.kind}`
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups.entries()].map(([key, lines]) => firmEntry(key.split('|')[0] ?? '', lines, f))
}

export type FeedPreview = {
  /** The first coming entries, as the calendar will show them. */
  entries: { date: string; title: string; detail: string }[]
  /** The kinds of the other coming entries that the first ones do not show, in date order. */
  more: CalendarItem['kind'][]
}

/** The day in Paris, `YYYY-MM-DD`: what « coming » is counted from. */
export const parisDay = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now)

/**
 * « Ce que votre agenda affichera » (D1 v236 `CalendrierAgenda`, D2 v153 `PAR-27-etats` 7): the
 * first coming entries of the file, from `today` on, not cancelled, then the other kinds to come.
 */
export function previewOf(f: FeedFile, today: string, size = 2): FeedPreview {
  const coming = entriesOf(f)
    .filter((e) => e.date >= today && !e.cancelled)
    .sort((a, b) => a.date.localeCompare(b.date))
  const shown = coming.slice(0, size)
  const more: CalendarItem['kind'][] = []
  for (const e of coming.slice(size))
    if (!shown.some((s) => s.kind === e.kind) && !more.includes(e.kind)) more.push(e.kind)
  return {
    entries: shown.map((e) => ({ date: e.date, title: e.title, detail: e.detail })),
    more,
  }
}

/** The whole file; with no item, an empty calendar (an ended feed's one answer). */
export function feedFile(f: FeedFile): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//1vest Demo//Calendar feed//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(say(`feed.name.${f.audience}`, f.locale))}`,
    'X-WR-TIMEZONE:Europe/Paris',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
  ]
  for (const e of entriesOf(f)) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${stamp(f.now)}`,
      `DTSTART;VALUE=DATE:${day(e.date)}`,
      `DTEND;VALUE=DATE:${nextDay(e.date)}`,
      `SUMMARY:${escapeText(e.title)}`,
      `DESCRIPTION:${escapeText(e.description)}`,
      `URL:${f.spaceUrl}`,
      `STATUS:${e.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return `${lines.map(fold).join('\r\n')}\r\n`
}
