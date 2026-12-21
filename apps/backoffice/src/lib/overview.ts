import type { Say } from './formats'
import { dayAfter, type MailLine, one, parisMidnight, reasonKey } from './mails'

/**
 * BO-90 « Vue d'ensemble » (D3 `BO-90-administration`): what the cards and « À regarder » say,
 * read from the screens they open.
 */

/** Where « Cette semaine » starts: Monday at midnight, Paris time. */
export function weekStart(now: Date = new Date()): Date {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now)
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay()
  return parisMidnight(dayAfter(today, -((weekday + 6) % 7)))
}

/** « 7 envoyés, 1 non distribué »: the e-mails of the period sent and not delivered. */
export function mailCounts(lines: MailLine[], say: Say, locale: 'fr' | 'en') {
  const sent = lines.filter((l) => l.status === 'sent').length
  const failed = lines.filter((l) => l.status === 'failed').length
  return [
    say(one(sent, locale) ? 'bo.overview.mails.sent.one' : 'bo.overview.mails.sent', { n: sent }),
    say(
      one(failed, locale) ? 'bo.overview.mails.failed.count.one' : 'bo.overview.mails.failed.count',
      {
        n: failed,
      },
    ),
  ].join(say('bo.audit.sep.list'))
}

/**
 * Names in a sentence (D3 v168 `BO-90-etats`, state 2): two at most, « Fabien Roussillon et
 * Odile Ferrand », then « …, Odile Ferrand et 1 autre personne ».
 */
export function namesSaid(names: string[], others: number, say: Say, locale: 'fr' | 'en') {
  const sep = say('bo.audit.sep.list')
  if (others > 0) {
    return say('bo.overview.and', {
      list: names.join(sep),
      last: say(one(others, locale) ? 'bo.overview.others.one' : 'bo.overview.others', {
        n: others,
      }),
    })
  }
  if (names.length < 2) return names.join(sep)
  return say('bo.overview.and', {
    list: names.slice(0, -1).join(sep),
    last: names[names.length - 1] as string,
  })
}

/**
 * « À regarder » (D3 v168 `BO-90-etats`, state 2): « 3 e-mails non distribués, à Fabien
 * Roussillon et Odile Ferrand. Leurs adresses ont été refusées. » The count is every e-mail not
 * delivered; the names, two at most, are those of the lines read, then the other people; the
 * count alone when no name can be read. One e-mail: BO-92's sentence for its reason; several
 * refused: the plural sentence; other reasons, or reasons that differ: « Les motifs sont dans le
 * journal des e-mails. » Null when none is waiting.
 */
export function failedMails(count: number, lines: MailLine[], say: Say, locale: 'fr' | 'en') {
  if (count === 0) return null
  const failed = lines.filter((l) => l.status === 'failed')
  // A person: a name, else an address shown whole; a masked address (`•••@domain`) can stand for
  // several people, so each such line counts as its own.
  const people = [
    ...new Set(
      failed.map(
        (l) =>
          l.recipient?.name ??
          (l.recipientAddress.includes('•') ? `line:${l.id}` : l.recipientAddress),
      ),
    ),
  ]
  const named = [...new Set(failed.flatMap((l) => (l.recipient?.name ? [l.recipient.name] : [])))]
  const shown = named.slice(0, 2)
  const lead =
    shown.length === 0
      ? say(one(count, locale) ? 'bo.overview.mails.unnamed.one' : 'bo.overview.mails.unnamed', {
          n: count,
        })
      : say(one(count, locale) ? 'bo.overview.mails.failed.one' : 'bo.overview.mails.failed', {
          n: count,
          names: namesSaid(shown, Math.max(0, people.length - shown.length), say, locale),
        })
  const only = count === 1 && failed.length === 1 ? (failed[0] as MailLine) : null
  const errors = new Set(failed.map((l) => l.lastError))
  // Names unreadable: the count alone (state 2).
  const reason = !shown.length
    ? ''
    : only
      ? only.lastError === 'smtp_rejected'
        ? say('bo.overview.mails.rejected')
        : say(reasonKey(only.lastError))
      : failed.length === count && errors.size === 1 && errors.has('smtp_rejected')
        ? say('bo.overview.mails.rejected.all')
        : say('bo.overview.mails.reasons')
  return { lead, reason }
}
