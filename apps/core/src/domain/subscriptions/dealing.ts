import type * as t from '../db/schema'

/**
 * A fund's dealing rule, where its documents set one (INV-52, `order.cut_off`): the weekday
 * (ISO, 1 Monday … 7 Sunday) and the time, in the fund's time zone, by which an order is
 * centralised that week. VCE 3's regulation, article 9.1: « au plus tard le dernier jeudi de
 * ladite Semaine à 12h (heure de Paris) ».
 */
export type DealingRule = { weekday: number; time: string; timeZone: string }

/**
 * The order's next dealing, as the investor portal reads it (`Subscription.dealing`):
 * `cutOff`, the instant by which the order is received to be centralised; `dealingDate`, the
 * day of that centralisation (`YYYY-MM-DD`, in the fund's time zone); and the rule.
 */
export type Dealing = { cutOff: string; dealingDate: string; rule: DealingRule }

/** The rule of a fund's calendar, or null when its documents, as seeded, give none. */
export function dealingRule(fund: Pick<typeof t.fund.$inferSelect, 'dealingCalendar'>) {
  const rule = fund.dealingCalendar?.rule as Partial<DealingRule> | undefined
  if (
    !rule ||
    typeof rule.weekday !== 'number' ||
    !Number.isInteger(rule.weekday) ||
    rule.weekday < 1 ||
    rule.weekday > 7 ||
    typeof rule.time !== 'string' ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(rule.time) ||
    typeof rule.timeZone !== 'string'
  ) {
    return null
  }
  return { weekday: rule.weekday, time: rule.time, timeZone: rule.timeZone }
}

type FundState = Pick<
  typeof t.fund.$inferSelect,
  'status' | 'openForSubscription' | 'dealingCalendar'
>

/**
 * Whether a fund takes subscriptions now (BO-21, line 3): open, open to subscriptions, and its
 * subscription period not over when the calendar gives an end; with that end.
 */
export function fundOpen(fund: FundState, now: Date) {
  const end =
    typeof fund.dealingCalendar?.subscriptionEnd === 'string'
      ? (fund.dealingCalendar.subscriptionEnd as string)
      : null
  const open =
    fund.status === 'open' &&
    fund.openForSubscription &&
    !(end && end < now.toISOString().slice(0, 10))
  return { open, end }
}

/** The fund's next dealing, while it takes subscriptions and its documents set a rule. */
export function fundDealing(fund: FundState, now: Date): Dealing | null {
  const rule = fundOpen(fund, now).open ? dealingRule(fund) : null
  return rule ? nextDealing(rule, now) : null
}

/** The wall clock of an instant in a time zone: its day, its ISO weekday and its minutes. */
function wall(at: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at)
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const day = Date.UTC(part('year'), part('month') - 1, part('day'))
  return { day, minutes: part('hour') * 60 + part('minute') }
}

/** The instant a wall clock (day at UTC midnight, minutes) reads in a time zone. */
function instantOf(day: number, minutes: number, timeZone: string): Date {
  const meant = day + minutes * 60_000
  // The offset of the zone at that time, read twice: once is enough but at a change of offset.
  let guess = meant
  for (let i = 0; i < 2; i++) {
    const seen = wall(new Date(guess), timeZone)
    guess += meant - (seen.day + seen.minutes * 60_000)
  }
  return new Date(guess)
}

/**
 * The next dealing at or after `now`: the first rule's weekday whose time is not passed. The
 * previous business day when that weekday is not one: public holidays are not counted in the
 * demonstration (`payments/calendar.ts`), so a Monday-to-Friday rule always falls on its day.
 */
export function nextDealing(rule: DealingRule, now: Date): Dealing {
  const [h = 0, m = 0] = rule.time.split(':').map(Number)
  const at = h * 60 + m
  const today = wall(now, rule.timeZone)
  const weekday = ((new Date(today.day).getUTCDay() + 6) % 7) + 1
  let ahead = (rule.weekday - weekday + 7) % 7
  // « Au plus tard … à 12h »: an order received at the time itself is still that week's.
  if (ahead === 0 && instantOf(today.day, at, rule.timeZone) < now) ahead = 7
  const day = today.day + ahead * 86_400_000
  return {
    cutOff: instantOf(day, at, rule.timeZone).toISOString(),
    dealingDate: new Date(day).toISOString().slice(0, 10),
    rule,
  }
}
