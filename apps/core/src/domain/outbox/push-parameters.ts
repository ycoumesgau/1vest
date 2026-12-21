import { parisDayStart } from './outside'

/**
 * The house parameters of the app's pushes (BO-94): the quiet hours, in Paris time, and the
 * daily cap per user that holds a loop (`push.ts`).
 */
export const QUIET_HOURS_PARAMETER = 'push.quiet_hours'
export const QUIET_HOURS_DEFAULT = { from: 21, to: 8 }
export const PUSHES_PER_DAY_PARAMETER = 'demo.pushes_per_day'
export const PUSHES_PER_DAY_DEFAULT = 50
/**
 * The grouping of reminders (investor PRD, section 7: « daily », BO-94): `daily`, one reminder
 * push a day per phone, the later ones grouped into the next morning's; `each`, one push each.
 */
export const REMINDERS_PARAMETER = 'push.reminders'
export const REMINDERS = ['daily', 'each'] as const
export const REMINDERS_DEFAULT: (typeof REMINDERS)[number] = 'daily'
export const invalidReminders = (v: unknown) =>
  (REMINDERS as readonly unknown[]).includes(v) ? null : { value: 'daily_or_each' }

export type QuietHours = { from: number; to: number }

const hour = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23

export const invalidQuietHours = (v: unknown) => {
  const o = v as Record<string, unknown> | null
  return typeof o === 'object' && o !== null && hour(o.from) && hour(o.to) && o.from !== o.to
    ? null
    : { value: 'hours_from_to' }
}

const PARIS_HOUR = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** The hour and minute in Paris at `at`. */
function parisTime(at: Date) {
  const parts = PARIS_HOUR.formatToParts(at)
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return { hour: n('hour'), minute: n('minute') }
}

/** Whether `at` falls in the quiet hours, which may span midnight. */
export function isQuiet(at: Date, quiet: QuietHours): boolean {
  const { hour: h } = parisTime(at)
  return quiet.from > quiet.to ? h >= quiet.from || h < quiet.to : h >= quiet.from && h < quiet.to
}

/** The first moment after `at`, on the hour, when the quiet hours end, in Paris time. */
export function quietEnd(at: Date, quiet: QuietHours): Date {
  // Walk forward to the next whole hour, then hour by hour: at most a day, and right across a
  // change of the clocks, which a fixed offset would get wrong by an hour.
  const { minute } = parisTime(at)
  let next = new Date(at.getTime() - (at.getTime() % 60_000) + (60 - minute) * 60_000)
  for (let i = 0; i < 26 && isQuiet(next, quiet); i++) next = new Date(next.getTime() + 3_600_000)
  return next
}

/** The first moment of the next day in Paris when no quiet hour holds pushes. */
export function nextMorning(at: Date, quiet: QuietHours): Date {
  // Paris's next midnight: a day and a half on, back to the day's start (a day of 23 or 25 hours).
  const midnight = parisDayStart(new Date(parisDayStart(at).getTime() + 36 * 3_600_000))
  return isQuiet(midnight, quiet) ? quietEnd(midnight, quiet) : midnight
}
