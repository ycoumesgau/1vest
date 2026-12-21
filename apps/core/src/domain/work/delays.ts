import { eq } from 'drizzle-orm'
import * as t from '../db/schema'
import { parisDayStart } from '../outbox/outside'
import { addBusinessDays, parisDay } from '../payments/calendar'
import { ATTACH_EMAILED_TASK, type Tx } from '../write'

/**
 * BO-94 « File de travail » (D3 v98 `BO-94-file`; issue #253): the delay and the alert of each
 * kind of task, in working days, `{ [kind]: { role, delay, alert } }`. A task's due date is its
 * creation plus its delay; its age turns amber `alert` working days before it, red past it.
 * The values are D3's, chosen so that every queue drawn reads true. Only « Proposer un
 * conseiller » takes its due date from it so far; the other kinds keep theirs (none) until their
 * lot reads it (issue #263).
 */
export const TASK_DELAYS_PARAMETER = 'work.task_delays'

type StaffRole = (typeof t.staffRoleName.enumValues)[number]
export type TaskDelay = { role: StaffRole; delay: number; alert: number }

/** « Proposer un conseiller »: the sales task of a request « Être mis en relation ». */
export const ADVISER_REQUEST_TASK = 'adviser_request'

export const TASK_DELAYS_DEFAULT: Record<string, TaskDelay> = {
  check_subscription: { role: 'middle_office', delay: 4, alert: 1 },
  payment_mismatch: { role: 'middle_office', delay: 2, alert: 1 },
  paper_signature: { role: 'middle_office', delay: 4, alert: 1 },
  accept_commitment: { role: 'middle_office', delay: 4, alert: 1 },
  merge_duplicate: { role: 'middle_office', delay: 2, alert: 1 },
  review_file: { role: 'compliance', delay: 4, alert: 1 },
  screening_hit: { role: 'compliance', delay: 4, alert: 1 },
  second_look: { role: 'compliance', delay: 2, alert: 0 },
  invite: { role: 'sales', delay: 2, alert: 1 },
  [ADVISER_REQUEST_TASK]: { role: 'sales', delay: 2, alert: 1 },
  /** « Clore un contrôle par sondage » (BO-51, D3 v200): 3 working days. */
  spot_check_close: { role: 'middle_office', delay: 3, alert: 1 },
  /** « Joindre une pièce reçue par e-mail » (BO-94, D3 v209; #972): 2 working days. */
  [ATTACH_EMAILED_TASK]: { role: 'middle_office', delay: 2, alert: 1 },
  /** « Décider des ordres ouverts » once a file is refused (BO-94, D3 v209; #1009): 3 days. */
  decide_open_orders: { role: 'middle_office', delay: 3, alert: 1 },
}

const LONGEST = 365
const KIND = /^[a-z][a-z0-9_.]{0,63}$/
const days = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0

/**
 * The parameter's check: an object of kinds, each with a staff role, a delay of 0 to 365
 * working days and an alert no longer than its delay. The first wrong field is named.
 */
export function invalidTaskDelays(value: unknown): Record<string, string> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { value: 'object_of_kinds' }
  }
  const roles = t.staffRoleName.enumValues as readonly string[]
  const entries = Object.entries(value as Record<string, unknown>)
  if (entries.length === 0) return { value: 'object_of_kinds' }
  for (const [kind, raw] of entries) {
    if (!KIND.test(kind)) return { [kind]: 'invalid_kind' }
    const d = raw as Partial<Record<keyof TaskDelay, unknown>> | null
    if (typeof d !== 'object' || d === null) return { [kind]: 'invalid' }
    const keys = Object.keys(d)
    if (keys.some((k) => !['role', 'delay', 'alert'].includes(k))) return { [kind]: 'invalid' }
    if (typeof d.role !== 'string' || !roles.includes(d.role))
      return { [`${kind}.role`]: 'invalid' }
    // « Proposer un conseiller » is sales's alone to do (#253): its queue cannot move.
    if (kind === ADVISER_REQUEST_TASK && d.role !== 'sales')
      return { [`${kind}.role`]: 'sales_only' }
    if (!days(d.delay) || d.delay > LONGEST) return { [`${kind}.delay`]: 'days_0_to_365' }
    if (!days(d.alert) || d.alert > d.delay) return { [`${kind}.alert`]: 'alert_after_due' }
  }
  return null
}

/** The delays as BO-94 holds them, each kind falling back to D3's default. */
export async function taskDelays(tx: Pick<Tx, 'select'>): Promise<Record<string, TaskDelay>> {
  const [row] = await tx
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, TASK_DELAYS_PARAMETER))
  const held =
    row && invalidTaskDelays(row.value) === null ? (row.value as Record<string, TaskDelay>) : {}
  return { ...TASK_DELAYS_DEFAULT, ...held }
}

/** The day `count` working days before `day` (Monday to Friday, as `addBusinessDays`). */
function subtractBusinessDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  let left = count
  while (left > 0) {
    date.setUTCDate(date.getUTCDate() - 1)
    const weekday = date.getUTCDay()
    if (weekday !== 0 && weekday !== 6) left -= 1
  }
  return date.toISOString().slice(0, 10)
}

/** The first instant of a calendar day in Paris. */
const startOf = (day: string) => parisDayStart(new Date(`${day}T12:00:00Z`))

/**
 * The due date of a task created at `now`: the last instant of the day `delay` working days
 * later, in Paris (D3: asked on 12/11/2026, due 16/11/2026, with a delay of 2).
 */
export function dueAtOf(now: Date, delay: number): Date {
  const due = new Date(`${addBusinessDays(parisDay(now), delay)}T00:00:00Z`)
  due.setUTCDate(due.getUTCDate() + 1)
  return new Date(startOf(due.toISOString().slice(0, 10)).getTime() - 1)
}

/**
 * When a task's age turns amber: the first instant of the day `alert` working days before its
 * due day; its due date itself when the alert is 0 (no amber, red past it).
 */
export function alertAtOf(dueAt: Date, alert: number): Date {
  if (alert === 0) return dueAt
  return startOf(subtractBusinessDays(parisDay(dueAt), alert))
}
