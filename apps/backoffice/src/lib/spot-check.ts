import { type AttestationHousehold, householdReview } from './firm-remuneration'

/**
 * BO-51 « Contrôler par sondage » (D3 v200 `BO-51-sondage*`, #850): what `core` serves with the
 * attestation, and the pure rules the panel and the joined list apply. `core` decides: the page
 * repeats its date check and its exclusions only to answer before sending.
 */

export type SurveyState = 'requested' | 'late' | 'report' | 'message' | 'unanswered'

export type SurveyMessage = {
  id: string
  on: string
  by: string | null
  role: 'firm_admin' | 'adviser' | 'onevest' | null
  body: string
  documents: { id: string; name: string; pages: number | null }[]
}

export type HouseholdSurvey = {
  requestId: string
  checkId: string
  state: SurveyState
  requestedOn: string
  requestedBy: string | null
  dueOn: string
  answer: SurveyMessage | null
  /** 1vest wrote again after the answer (D3 v202 `-suite` 3): the day. */
  relaunchedOn: string | null
  /** The request's thread, oldest first (BO-24). */
  thread: SurveyMessage[]
  /** Another request of the household open in a later check (D3 v208 `-relance-etats` 6). */
  waitingIn?: { checkId: string; year: number; dueOn: string } | null
}

export type SpotCheckView = {
  id: string
  requestedOn: string
  requestedBy: string | null
  dueOn: string
  closed: boolean
  closedOn: string | null
  closedBy: string | null
  reopenedOn: string | null
  relaunched: { householdId: string; dueOn: string }[]
  households: number
  waiting: number
  late: number
  reports: number
  messages: number
  unanswered: number
  lastAnswerOn: string | null
  closable: boolean
}

export type FirmSpotChecks = {
  settings: { draw: number; horizonDays: number; defaultDays: number }
  checks: SpotCheckView[]
  households: Record<string, HouseholdSurvey>
  requested: string[]
}

/** The values of the filter « Sondage », in the address (`?sondage=`). */
export const SURVEY_FILTERS = [
  'demandes',
  'attente',
  'retard',
  'compte-rendu',
  'message',
  'sans-reponse',
  'jamais',
] as const
export type SurveyFilter = (typeof SURVEY_FILTERS)[number]

/** The filter's key of each value, for its label (`bo.spot.filter.<key>`). */
export const FILTER_KEY: Record<SurveyFilter, string> = {
  demandes: 'requested',
  attente: 'waiting',
  retard: 'late',
  'compte-rendu': 'report',
  message: 'message',
  'sans-reponse': 'unanswered',
  jamais: 'never',
}

/**
 * Whether a household passes « Sondage »: « Demandés » is every household asked, whatever its
 * state; « En attente » is « Demandé » in the column, a late one counts under « En retard » only.
 */
export function surveyMatches(survey: HouseholdSurvey | undefined, filter: string): boolean {
  if (!filter) return true
  if (filter === 'jamais') return !survey
  if (!survey) return false
  if (filter === 'demandes') return true
  const state: Record<string, SurveyState> = {
    attente: 'requested',
    retard: 'late',
    'compte-rendu': 'report',
    message: 'message',
    'sans-reponse': 'unanswered',
  }
  return survey.state === state[filter]
}

export function surveyCounts(list: AttestationHousehold[], s: FirmSpotChecks) {
  return Object.fromEntries(
    SURVEY_FILTERS.map((f) => [
      f,
      list.filter((h) => surveyMatches(s.households[h.householdId], f)).length,
    ]),
  ) as Record<SurveyFilter, number>
}

/** A household that can be asked: a household of the firm, not a holder alone (`holder:…`). */
export const askable = (h: Pick<AttestationHousehold, 'householdId'>) =>
  !h.householdId.startsWith('holder:')

/** Whether a household waits on an answer of a check of the year: greyed in the list. */
export const waiting = (s: FirmSpotChecks, householdId: string) => {
  const state = s.households[householdId]?.state
  return state === 'requested' || state === 'late'
}

/** The households the draw takes from: askable, never asked in the year (v200, state 7). */
export function drawPool(list: AttestationHousehold[], s: FirmSpotChecks) {
  const asked = new Set(s.requested)
  return list.filter((h) => askable(h) && !asked.has(h.householdId))
}

/** A small seeded generator (mulberry32): the server and the browser draw the same list. */
function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** `size` households drawn from the pool, in the order of the joined list. */
export function draw(pool: string[], size: number, seed: number): string[] {
  const next = random(seed)
  const left = [...pool]
  const taken: string[] = []
  while (taken.length < size && left.length > 0) {
    const [one] = left.splice(Math.floor(next() * left.length), 1)
    if (one) taken.push(one)
  }
  return pool.filter((id) => taken.includes(id))
}

/** `YYYY-MM-DD` plus `days` calendar days. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** « 14/12/2026 » to `2026-12-14`; null for anything not a real day (31/11/2026, 14-12). */
export function dayOf(typed: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(typed.trim())
  if (!m) return null
  const day = `${m[3]}-${m[2]}-${m[1]}`
  const date = new Date(`${day}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : null
}

/** `2026-12-14` to « 14/12/2026 ». */
export const typed = (day: string) => day.split('-').reverse().join('/')

/** The date's check, as `core`'s (`dueOnError`): from tomorrow, to `today + horizon` days. */
export function dueError(
  input: string,
  today: string,
  horizonDays: number,
): 'format' | 'past' | 'beyond' | null {
  const day = dayOf(input)
  if (!day) return 'format'
  if (day <= today) return 'past'
  if (day > addDays(today, horizonDays)) return 'beyond'
  return null
}

/** The review the panel's row names: its outcome, day, channel, and whether a report is joined. */
export function panelReview(h: AttestationHousehold) {
  const review = householdReview(h)
  return review ? { ...review, report: h.lines.some((l) => l.report) } : null
}

/** The check the panel's block « Un contrôle est en cours » speaks of: the latest still open. */
export const ongoing = (s: FirmSpotChecks) =>
  s.checks.find((c) => !c.closed && c.waiting + c.late > 0) ?? null
