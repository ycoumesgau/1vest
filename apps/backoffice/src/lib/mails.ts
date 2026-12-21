import type { Say } from './formats'

/**
 * BO-92 « Journal des e-mails » (D3 v92, `BO-92-emails`): the e-mail log of `core`
 * (`GET backoffice/outbox`), its lines, its filters and their words.
 */

/** A line of `GET backoffice/outbox`: the fields BO-92 reads. */
export type MailLine = {
  id: string
  template: string
  /** The key of the e-mail's subject; null when no template renders the row. */
  subjectKey: string | null
  /** The address, masked by `core` outside the demo mailbox (demo guards). */
  recipientAddress: string
  recipient: {
    name: string
    audience: 'investor' | 'partner' | 'backoffice'
    civility: string | null
    firm: string | null
    roles: string[]
  } | null
  /** `kept`: an e-mail of a journey run, never sent (PRD 50, section 5). */
  status: 'pending' | 'sent' | 'failed' | 'held' | 'kept'
  /** A code, never a text (demo guards): why it failed or was held. */
  lastError: string | null
  /** After a passing failure: when it failed, when it is tried again, which try of how many. */
  retry: { failedAt: string; nextAt: string; attempt: number; of: number } | null
  sentAt: string | null
  createdAt: string
  /** A message of a guided journey's run (D3 v199): its code, a file or none, to its client. */
  run?: { journey: string; file: boolean; client: boolean } | null
}

/** The filter « État » (D3 v116): its values in the address, and the status of `core` each keeps. */
export const STATES = {
  'en-attente': 'pending',
  envoye: 'sent',
  retenu: 'held',
  'non-distribue': 'failed',
  'garde-pour-la-demo': 'kept',
} as const
export type StateParam = keyof typeof STATES
export const stateOf = (value: string | undefined) =>
  value && value in STATES ? STATES[value as StateParam] : null

/** The badge of each status: green, orange, grey and red (D3 v116); blue, kept (D3 v199). */
export const TONE = {
  sent: 'success',
  pending: 'warning',
  held: 'plain',
  failed: 'error',
  kept: 'info',
} as const

export const PERIODS = ['hier', '7-jours', '30-jours', 'autre'] as const
export type Period = (typeof PERIODS)[number]

/** The Paris calendar day of an instant, `YYYY-MM-DD`. */
const parisDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(at)

/** The instant a Paris day starts (UTC+1 in winter, UTC+2 in summer). */
export function parisMidnight(day: string): Date {
  const utc = new Date(`${day}T00:00:00Z`)
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(utc),
  )
  return new Date(utc.getTime() - hour * 3_600_000)
}

/** The Paris day `n` days after (or before) a day, `YYYY-MM-DD`. */
export function dayAfter(day: string, n: number): string {
  // Noon of the day, so that a change of hour never lands on the wrong day.
  return parisDay(new Date(parisMidnight(day).getTime() + 12 * 3_600_000 + n * 86_400_000))
}

/**
 * Where a fixed period starts: « Depuis hier » at midnight yesterday, Paris time; « 7 derniers
 * jours » and « 30 derniers jours » at midnight that many days ago, today counted.
 */
export function periodStart(period: Exclude<Period, 'autre'>, now: Date = new Date()): Date {
  const back = period === 'hier' ? 1 : period === '7-jours' ? 6 : 29
  return parisMidnight(dayAfter(parisDay(now), -back))
}

/**
 * The years a typed date may fall in: those `core` reads a period's bounds in (`instantOf`, from
 * 1900), the end's next day included. Any other is a typing error, said as one.
 */
export const YEARS = { first: 1900, last: 9998 } as const

/** A date typed as JJ/MM/AAAA, `YYYY-MM-DD` when it is a real day of `YEARS`; null otherwise. */
export function typedDay(text: string | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((text ?? '').trim())
  if (!m) return null
  const [, d, mo, y] = m
  if (Number(y) < YEARS.first || Number(y) > YEARS.last) return null
  const day = `${y}-${mo}-${d}`
  const at = new Date(`${day}T12:00:00Z`)
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day ? null : day
}

/**
 * « Autre période » (D3 v116 `BO-92-emails-periode`): the two dates typed, each checked. The
 * period runs from midnight of « Du » to the end of « Au », Paris time; a date left empty leaves
 * that end open; « Au » before « Du » is an error and no date is kept.
 */
export function typedRange(from: string | undefined, to: string | undefined) {
  const start = typedDay(from)
  const end = typedDay(to)
  const errors = {
    from: from?.trim() && !start ? ('format' as const) : null,
    to:
      to?.trim() && !end
        ? ('format' as const)
        : start && end && end < start
          ? ('order' as const)
          : null,
  }
  const kept = !errors.from && !errors.to
  return {
    since: kept && start ? parisMidnight(start) : null,
    until: kept && end ? parisMidnight(dayAfter(end, 1)) : null,
    start,
    end,
    errors,
  }
}

export const periodOf = (value: string | undefined): Period =>
  (PERIODS as readonly string[]).includes(value ?? '') ? (value as Period) : 'hier'

/** The line under a recipient's name: « Cliente », « Conseiller, Hélianthe Patrimoine », « Middle office ». */
export function recipientSub(
  recipient: MailLine['recipient'],
  say: Say,
  run: MailLine['run'] = null,
): string {
  if (!recipient) return ''
  const woman = recipient.civility === 'Mme'
  // The invented client of a journey file (D3 v199): « Cliente, dossier du parcours J1 ».
  if (run?.client)
    return say(woman ? 'bo.mails.client.run.f' : 'bo.mails.client.run.m', { journey: run.journey })
  if (recipient.audience === 'investor')
    return say(woman ? 'bo.mails.client.f' : 'bo.mails.client.m')
  if (recipient.audience === 'partner') {
    const role = say(woman ? 'bo.mails.adviser.f' : 'bo.mails.adviser.m')
    return recipient.firm ? say('bo.mails.adviser.firm', { role, firm: recipient.firm }) : role
  }
  return recipient.roles
    .map((role) => say(`bo.mails.role.${role}`))
    .filter(Boolean)
    .join(', ')
}

/** The delivery codes `core` records (`domain/outbox/delivery.ts`, `email/smtp.ts`) that BO-92 explains. */
const REASONS = [
  'smtp_rejected',
  'smtp_deferred',
  'smtp_auth',
  'smtp_tls',
  'smtp_connection',
  'smtp_message',
  'daily_cap',
  'outside_demo_mailbox',
  'lease_expired',
] as const

/** Why a message was not delivered, in words: its code's, or the general one. */
export const reasonKey = (code: string | null) =>
  code && (REASONS as readonly string[]).includes(code)
    ? `bo.mails.reason.${code}`
    : 'bo.mails.reason.other'

/**
 * Whether the sending service is not plugged in (D3 v116 `BO-92-emails-retenu`): the newest
 * e-mail of the period was held. A message held stays held (`delivery.ts`), so an older one says
 * nothing of the service today.
 */
export const heldNow = (lines: MailLine[]) => lines[0]?.status === 'held'

/**
 * What the page shows of the period's e-mails: the lines of the state chosen, the banner of held
 * e-mails and the caption's « aucun envoyé », both read from every e-mail of the period.
 */
export function logView(all: MailLine[], filters: { etat: string; destinataire: string }) {
  const status = stateOf(filters.etat)
  const held = heldShown(all, filters.destinataire)
  return {
    lines: status ? all.filter((l) => l.status === status) : all,
    held,
    none: held && noneSent(all),
  }
}

/**
 * The banner « Les e-mails sont retenus »: read from every e-mail of the period, never from those
 * of one name, whose newest may be older than the service plugged in since.
 */
export const heldShown = (all: MailLine[], name: string) => !name && heldNow(all)

/** The caption's « aucun envoyé »: none of the period's e-mails sent, whatever the state chosen. */
export const noneSent = (all: MailLine[]) => !all.some((l) => l.status === 'sent')

type Read = (
  query: Record<string, string>,
) => Promise<{ items: MailLine[]; next: string | null } | null>

/**
 * The e-mails of the period, newest first, every state, at most `most` pages of `core`. `more`
 * when the period holds more than are read; null when any page could not be read, so that no
 * count is said of a part of the log.
 */
export async function readAll(
  read: Read,
  query: Record<string, string>,
  most: number,
): Promise<{ items: MailLine[]; more: boolean } | null> {
  const items: MailLine[] = []
  let cursor: string | null = null
  for (let n = 0; n < most; n++) {
    const page = await read(cursor ? { ...query, cursor } : query)
    if (!page) return null
    items.push(...page.items)
    cursor = page.next
    if (!cursor) break
  }
  return { items, more: cursor !== null }
}

/** Whether a count takes the singular: 0 and 1 in French, 1 alone in English. */
export const one = (n: number, locale: 'fr' | 'en') =>
  new Intl.PluralRules(locale).select(n) === 'one'

/**
 * « 2e », « 2nd »: the try's number and its ending, by the language's ordinal rule; the ending is
 * raised in French (D3 v116).
 */
export function ordinal(n: number, locale: 'fr' | 'en', say: Say) {
  const rule = new Intl.PluralRules(locale, { type: 'ordinal' }).select(n)
  return { n, end: say(`bo.mails.ordinal.${rule}`), raised: locale === 'fr' }
}
