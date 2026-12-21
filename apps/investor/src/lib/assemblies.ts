/**
 * INV-29 and INV-28 (D1 v269 `AssembleesVotes`, `Consultation`, (suite) v57): what `core` serves
 * of a fund's assemblies and consultations, and how a page reads a consultation's state.
 */

/** The singular of a count: « 0 résolution adoptée » in French, "0 resolutions adopted" in English. */
export const singularIn = (locale: string, n: number) => (locale === 'en' ? n === 1 : n <= 1)

export type Choice = 'for' | 'against' | 'abstain'
export const CHOICES: readonly Choice[] = ['for', 'against', 'abstain']

export type AssemblyItem = {
  id: string
  fund: { id: string; name: string }
  holders: { id: string; name: string }[]
  date: string
  status: 'announced' | 'held' | 'cancelled'
  type: 'annual' | 'extraordinary' | null
  example: boolean
  convocation: { id: string } | null
  minutes: { id: string } | null
  cancelled: { at: string; reason: string } | null
}

export type ConsultationItem = {
  id: string
  fund: { id: string; name: string }
  assemblyId: string | null
  state: 'open' | 'closed'
  opensOn: string | null
  closesAt: string | null
  resolutions: number
  example: boolean
  holders: { id: string; name: string; canVote: boolean; voted: { at: string } | null }[]
  result: { adopted: number; of: number } | null
}

export type Assemblies = {
  consultations: ConsultationItem[]
  assemblies: AssemblyItem[]
  funds: { id: string; name: string }[]
  entities: { id: string; name: string; ongoing: string[] }[]
  toVote: number
}

export type Person = { id: string; name: string; me: boolean }

export type ConsultationVoter = {
  holderId: string
  name: string
  commitmentAmount: number
  weightPpm: number
  signatory: boolean
  canVote: boolean
  signatories: Person[]
  teamAdmins: Person[]
  vote: { at: string; by: Person } | null
}

export type Tally = {
  for: number
  against: number
  abstain: number
  novote: number
  adopted: boolean
}

export type Consultation = {
  id: string
  fund: { id: string; name: string }
  assembly: { id: string; date: string } | null
  state: 'open' | 'closed'
  opensOn: string | null
  closesAt: string | null
  openedAt: string | null
  example: boolean
  letter: { id: string } | null
  commitmentsTotal: number | null
  voters: ConsultationVoter[]
  notConcerned: { id: string; name: string }[]
  resolutions: {
    id: string
    rank: number
    title: string
    text: string
    textDocument: { id: string } | null
    majority: 'simple' | 'two_thirds' | 'unanimity'
    choices: Record<string, Choice>
    result: Tally | null
  }[]
}

/** The page's « État » filter (D1 v269): « À voter », « À venir », « Tenues ». */
export type StateFilter = '' | 'to_vote' | 'coming' | 'held'

/**
 * Where a consultation's row goes (D1 (suite) v57 3 a and 3 b): to vote while an entity the
 * session signs for has not voted; voted, its result to come, « À venir »; closed, « Tenues ».
 * For whom signs for none, open is « En cours », with the coming ones (7 b).
 */
export function consultationRow(c: ConsultationItem, holderId = '') {
  const holders = c.holders.filter((h) => !holderId || h.id === holderId)
  if (c.state === 'closed') return { kind: 'closed' as const, filter: 'held' as const, holders }
  const missing = holders.filter((h) => h.canVote && !h.voted)
  if (missing.length > 0) return { kind: 'to_vote' as const, filter: 'to_vote' as const, holders }
  if (holders.some((h) => h.voted))
    return { kind: 'voted' as const, filter: 'coming' as const, holders }
  return { kind: 'ongoing' as const, filter: 'coming' as const, holders }
}

/**
 * Where an assembly goes: « À venir » until its day, then « Tenues »; a cancelled one follows its
 * date (D1 (suite) v57 5).
 */
export function assemblyFilter(a: AssemblyItem, today: string): 'coming' | 'held' {
  if (a.status === 'held') return 'held'
  return a.date >= today ? 'coming' : 'held'
}

/** Parts per million to the percent the kit shows (784 000 → 78.4). */
export const percentOf = (ppm: number) => ppm / 10_000

/** Paris's wall clock of a moment: its day `YYYY-MM-DD` and `HH:MM`. */
export function parisClock(iso: string) {
  const at = new Date(iso)
  const day = at.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  const time = at.toLocaleTimeString('fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  })
  return { day, time, hour: Number(time.slice(0, 2)), minute: Number(time.slice(3, 5)) }
}

export type Filters = { fund: string; entity: string; state: StateFilter }

/**
 * INV-29's lists under the filters (D1 v269 `AssembleesVotes`, (suite) v57 `AssembleesVotesEtats`):
 * the consultations, to vote first (the nearest close first), then voted or in progress, then
 * closed (the latest first); the assemblies by date, coming then held (the latest first). With
 * what the page says when they are empty: `scope`, the entity's (or the group's) count before the
 * fund and the state (2 a when none, « Le périmètre en compte N » in 2 b), and each state's count
 * for the « État » list (`MAssembleesVotes` 1 b).
 */
export function assembliesView(data: Assemblies, filters: Filters, today: string) {
  const ofEntity = <T extends { holders: { id: string }[] }>(list: T[]) =>
    filters.entity ? list.filter((i) => i.holders.some((h) => h.id === filters.entity)) : list
  const ofFund = <T extends { fund: { id: string } }>(list: T[]) =>
    filters.fund ? list.filter((i) => i.fund.id === filters.fund) : list
  const consultations = ofEntity(data.consultations).map((c) => ({
    ...c,
    row: consultationRow(c, filters.entity),
  }))
  const assemblies = ofEntity(data.assemblies).map((a) => ({
    ...a,
    filter: assemblyFilter(a, today),
  }))
  const scope = consultations.length + assemblies.length
  const funded = { consultations: ofFund(consultations), assemblies: ofFund(assemblies) }
  const counts = {
    to_vote: { consultations: 0, assemblies: 0 },
    coming: { consultations: 0, assemblies: 0 },
    held: { consultations: 0, assemblies: 0 },
  }
  for (const c of funded.consultations) counts[c.row.filter].consultations += 1
  for (const a of funded.assemblies) counts[a.filter].assemblies += 1
  const order = { to_vote: 0, voted: 1, ongoing: 1, closed: 2 } as const
  const closes = (c: ConsultationItem) => c.closesAt ?? ''
  return {
    scope,
    counts,
    consultations: funded.consultations
      .filter((c) => !filters.state || c.row.filter === filters.state)
      .sort(
        (a, b) =>
          order[a.row.kind] - order[b.row.kind] ||
          (a.row.kind === 'closed'
            ? closes(b).localeCompare(closes(a))
            : closes(a).localeCompare(closes(b))),
      ),
    assemblies: funded.assemblies
      .filter((a) => !filters.state || a.filter === filters.state)
      .sort((a, b) => b.date.localeCompare(a.date)),
  }
}
