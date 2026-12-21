/**
 * BO-82, an assembly's vote as `core` serves it (`GET /v1/backoffice/fund-events/{id}/vote`,
 * `domain/votes/backoffice.ts`): no choice before the close, the weighted result after. The
 * client forms import this module too, so it imports nothing of the server (`vote-reads.ts`).
 */
export type Majority = 'simple' | 'two_thirds' | 'unanimity'
export const MAJORITIES: readonly Majority[] = ['simple', 'two_thirds', 'unanimity']
export type VoteState = 'draft' | 'upcoming' | 'open' | 'closed' | 'cancelled'
export type Choice = 'for' | 'against' | 'abstain'

export type AssemblyVote = {
  fund: { id: string; name: string }
  assembly: { id: string; date: string; status: string; classCode: string | null } | null
  consultation: {
    id: string
    state: VoteState
    opensOn: string | null
    closesAt: string | null
    openedAt: string | null
    openedBy: { id: string; name: string } | null
    started: boolean
    /** When the weights were last read: at the opening, or again on the opening day. */
    weighedAt: string | null
    cancelledAt: string | null
    example: boolean
    commitmentsTotal: number | null
  } | null
  resolutions: {
    id: string
    rank: number
    title: string
    text: string
    majority: Majority
    result: {
      for: number
      against: number
      abstain: number
      novote: number
      adopted: boolean
    } | null
  }[]
  voters: {
    holderId: string
    name: string
    commitmentAmount: number
    weightPpm: number
    signatories: { id: string; name: string }[]
    vote: { at: string; by: { id: string; name: string } } | null
    choices: Record<string, Choice> | null
  }[]
  hiddenVoters: number
  others: {
    weightPpm: number
    shares: Record<string, { forBp: number; againstBp: number; abstainBp: number }> | null
  } | null
  commitments: number
  cannotOpen: 'no_resolution' | 'no_holder' | null
}

/** The vote has been opened (its resolutions frozen): programmed, open, closed or cancelled. */
export const opened = (v: AssemblyVote | null) =>
  Boolean(v?.consultation && v.consultation.state !== 'draft' && v.consultation.openedAt)

/** The singular of a count: « 0 entité a voté » in French, "0 entities voted" in English. */
export const singular = (n: number, locale: string) => (locale === 'en' ? n === 1 : n <= 1)

/** A share in parts per million as a percentage (« 50 % », « 0,25 % »). */
export function ppmPercent(ppm: number, locale: string) {
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'percent',
    maximumFractionDigits: 2,
  }).format(ppm / 1_000_000)
}

/** Paris's offset from UTC at an instant, in minutes (60 in winter, 120 in summer). */
function offsetAt(at: Date) {
  // Paris's wall clock read as if it were UTC, minus the instant: independent of the server's zone.
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at)
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const wall = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'))
  return Math.round((wall - Math.floor(at.getTime() / 1000) * 1000) / 60_000)
}

/**
 * A Paris wall-clock time as an instant: the offset is taken at the instant itself, twice, so a
 * time on the day the clocks change reads right (28 March, 31 October).
 */
function parisInstant(day: string, time: string) {
  const wall = Date.parse(`${day}T${time}:00Z`)
  let at = wall - offsetAt(new Date(wall)) * 60_000
  at = wall - offsetAt(new Date(at)) * 60_000
  return at
}

/**
 * « JJ/MM/AAAA, HH:MM » (D3 v145 « Clôture »), read in Paris, as an ISO instant; `null` when it
 * is no day of the calendar or no hour.
 */
export function closingOfInput(typed: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2})[:h](\d{2})$/.exec(typed.trim())
  if (!m) return null
  const [, d, mo, y, h, mi] = m
  const day = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const check = new Date(`${day}T12:00:00Z`)
  if (Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== day) return null
  if (Number(h) > 23 || Number(mi) > 59) return null
  return new Date(parisInstant(day, `${String(h).padStart(2, '0')}:${mi}`)).toISOString()
}
