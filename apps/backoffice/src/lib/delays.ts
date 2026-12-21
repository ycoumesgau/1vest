/**
 * BO-94 « File de travail » (D3 v98 `BO-94-file`): the delay and the alert of each kind of task,
 * in working days, held by `core` as the parameter `work.task_delays`,
 * `{ [kind]: { role, delay, alert } }` (#253). The due date of a task is its creation plus its
 * delay; its age turns amber `alert` working days before it.
 */
export const TASK_DELAYS = 'work.task_delays'

export type Delay = { role: string; delay: number; alert: number }
export type DelayRow = Delay & { kind: string }

/** The order of D3's table: the middle office's kinds, compliance's, then sales'. */
const ORDER = [
  'check_subscription',
  'payment_mismatch',
  'paper_signature',
  'accept_commitment',
  'decide_open_orders',
  'merge_duplicate',
  'spot_check_close',
  'attach_emailed_document',
  'review_file',
  'screening_hit',
  'second_look',
  'invite',
  'adviser_request',
]

const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0

/** The rows of the table, in D3's order, then any other kind `core` holds by its name. */
export function delayRows(value: unknown): DelayRow[] {
  if (!value || typeof value !== 'object') return []
  const rows: DelayRow[] = []
  for (const [kind, raw] of Object.entries(value as Record<string, unknown>)) {
    const d = raw as Partial<Delay> | null
    if (!d || typeof d.role !== 'string' || !whole(d.delay) || !whole(d.alert)) continue
    rows.push({ kind, role: d.role, delay: d.delay, alert: d.alert })
  }
  const rank = (kind: string) => {
    const i = ORDER.indexOf(kind)
    return i === -1 ? ORDER.length : i
  }
  return rows.sort((a, b) => rank(a.kind) - rank(b.kind) || a.kind.localeCompare(b.kind))
}

/**
 * The value a form asks for: each row's delay and alert, whole numbers of days, the alert no
 * longer than the delay. The first wrong field is named, as `core` would refuse it.
 */
export function readDelays(
  rows: DelayRow[],
  field: (name: string) => string,
): { value: Record<string, Delay> } | { error: string } {
  const value: Record<string, Delay> = {}
  for (const row of rows) {
    const delayText = field(`d-${row.kind}`)
    const alertText = field(`a-${row.kind}`)
    if (!/^\d{1,3}$/.test(delayText)) return { error: 'delay' }
    if (!/^\d{1,3}$/.test(alertText)) return { error: 'alert' }
    const delay = Number(delayText)
    const alert = Number(alertText)
    if (alert > delay) return { error: 'alert_after_due' }
    value[row.kind] = { role: row.role, delay, alert }
  }
  return { value }
}

/**
 * The value to save: `core`'s value as read, with only the delay and the alert of the rows shown
 * changed. A kind the page does not show, or a field it does not know, is kept as it was.
 */
export function mergeDelays(current: unknown, read: Record<string, Delay>) {
  const base =
    current && typeof current === 'object' && !Array.isArray(current)
      ? (current as Record<string, unknown>)
      : {}
  const merged: Record<string, unknown> = { ...base }
  for (const [kind, { delay, alert }] of Object.entries(read)) {
    const was = base[kind]
    merged[kind] = {
      ...(was && typeof was === 'object' ? (was as Record<string, unknown>) : {}),
      delay,
      alert,
    }
  }
  return merged
}

export type HistoryLine = {
  before: unknown
  after: unknown
  by: { id: string; name: string | null } | null
  at: string
}

export type DelayChange =
  | { kind: string; change: 'new'; delay: number; at: string; by: HistoryLine['by'] }
  | {
      kind: string
      change: 'delay' | 'alert'
      before: number
      after: number
      at: string
      by: HistoryLine['by']
    }

/** « Derniers changements »: each kind's delay or alert changed, newest first. */
export function delayChanges(history: HistoryLine[], limit = 5): DelayChange[] {
  const out: DelayChange[] = []
  const lines = [...history].sort((a, b) => b.at.localeCompare(a.at))
  for (const line of lines) {
    const before = new Map(delayRows(line.before).map((r) => [r.kind, r]))
    for (const row of delayRows(line.after)) {
      const was = before.get(row.kind)
      const at = line.at
      const by = line.by
      if (!was) out.push({ kind: row.kind, change: 'new', delay: row.delay, at, by })
      else {
        if (was.delay !== row.delay)
          out.push({ kind: row.kind, change: 'delay', before: was.delay, after: row.delay, at, by })
        if (was.alert !== row.alert)
          out.push({ kind: row.kind, change: 'alert', before: was.alert, after: row.alert, at, by })
      }
    }
  }
  return out.slice(0, limit)
}

/**
 * BO-94 « Échéance d'une demande » (D3 v209 `BO-94-file-demande`, #972): the default delay of a
 * request sent without a date, in calendar days, held by `core` as `work_queue.request_due_days`
 * (1 to 365; 7 while unset).
 */
export const REQUEST_DUE = 'work_queue.request_due_days'

/** The field as typed: a whole number of days from 1 to 365, or why not (D3's three errors). */
export function readRequestDue(typed: string): { value: number } | { error: string } {
  const text = typed.trim()
  if (!text) return { error: 'request_due.empty' }
  if (!/^-?\d+$/.test(text)) return { error: 'request_due.whole' }
  const n = Number(text)
  if (n < 1 || n > 365) return { error: 'request_due.range' }
  return { value: n }
}

/** « Délai par défaut d'une demande : 10 jours, au lieu de 7 » lines, newest first. */
export function requestDueChanges(history: HistoryLine[], limit = 3) {
  const days = (v: unknown) => (Number.isInteger(v) ? (v as number) : null)
  return [...history]
    .sort((a, b) => b.at.localeCompare(a.at))
    .flatMap((line) => {
      const after = days(line.after)
      if (after === null) return []
      return [{ before: days(line.before), after, at: line.at, by: line.by }]
    })
    .slice(0, limit)
}
