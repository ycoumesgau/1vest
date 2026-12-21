import { type Caller, callCore } from '../core'

/**
 * The guided journeys' calls to `core` (`/v1/demo/…`, `docs/adr/2026-12-07-guided-journeys.md`):
 * from a portal's server only, with the browser's mark; `core` answers 404 without it.
 */

export type Space = 'investor' | 'partner' | 'backoffice'
export type Profession =
  | 'retail'
  | 'institutional'
  | 'adviser'
  | 'head'
  | 'middle'
  | 'compliance'
  | 'sales'

/** One journey of the catalogue, as `core` serves it (`GET /v1/demo/journeys`). */
export type CatalogueJourney = {
  id: string
  kind: 'explore' | 'play'
  minutes: number
  spaces: Space[]
  professions: Profession[]
  /** Each entry with the profile and the application its first step is played in. */
  entries: {
    id: string
    professions: Profession[]
    profile?: string
    app?: Space
    /** The step it starts at; the detail offers those that start at step 1 (D0 v138). */
    step?: number
    /** Its steps: each one's text key (`demo.journey.<id>.<text>.label`), application, profile. */
    path?: { text: string; app: Space; profile: string }[]
  }[]
  steps: number
  availability: 'open' | 'busy' | 'played'
  /** DL-16, PRD 6.7: the capped functions it spends whose ceiling of the day is reached. */
  capped?: string[]
  /** D0 v130: the day's files to play used up, whose, and the ceilings. */
  full?: { whose: 'mine' | 'all'; perVisitor: number; perDay: number }
  /** Finished once from this browser, kept by a reset, even while played again. */
  ended: boolean
  /** The entries it was finished from. */
  endedEntries: string[]
  progress:
    | { state: 'new' }
    | { state: 'doing'; run: string; step: number; steps: number; entry?: string }
    | { state: 'done' }
}

/**
 * The client of a journey's file (`core`'s `steps.ts`): no demo profile. The guide opens no
 * session for them (PRD 50, section 5, point 5): the visitor enters from the demo mailbox.
 */
export const RUN_CLIENT = 'run-client'

/** A line of the demonstration mailbox (`GET /v1/demo/mailbox`). */
export type MailboxLine = {
  id: string
  to: string
  toName: string | null
  subjectKey: string | null
  persona: string | null
  app: string
  template: string
  status: string
  runId: string | null
  at: string
}

/** One message of the mailbox, rendered as its reader sees it. */
export type MailboxMessage = {
  subject: string
  html: string
  text: string
  fromName?: string
  to?: string
}

async function read<T>(path: string, caller: Caller, method: 'GET' | 'POST' = 'GET') {
  if (!caller.visitor) return { status: 404, body: null }
  try {
    const response = await callCore(path, { ...caller, method })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : null) as T | null }
  } catch {
    return { status: 502, body: null }
  }
}

/**
 * A step of a journey (`core`'s `domain/demo/steps.ts`): its application and demo profile, the
 * page the guide opens when the step is played from its start, the pathnames that validate it.
 */
export type JourneyStep = {
  app: Space
  profile: string
  at: string
  reach: string
  /** A step done on the state of its page (`core`'s `steps.ts`): the kit's selectors. */
  shows?: string
  /** The step's texts when its entry plays it its own way (`demo.journey.<id>.<text>`). */
  text?: string
  clicks?: string
  points?: string
  /** A journey to play's step, done on the state of its file as `core` reads it. */
  file?: string
  /** « Remplir avec un exemple » (DL-08): by page, the fields filled and the sample piece. */
  examples?: StepExample[]
}

export type StepExample = {
  page: string
  fields?: Record<string, string | boolean>
  piece?: { kind: string }
  /** Blocks of the file the page saves as it is typed: their values, as `core` made them. */
  blocks?: { kind: string; data: Record<string, unknown> }[]
}

/**
 * A run of the visitor with its journey's steps from its entry (`GET /v1/demo/runs/{id}`); for a
 * journey to play, its file's client and whether the step it is on is done on the file.
 */
export type GuideRun = {
  run: RunLine
  steps: JourneyStep[]
  validated?: boolean | null
  /** The furthest step the guide may move to on its own (`core`'s `guided.ts`). */
  ahead?: number
  file?: { holderId: string; userId: string | null; name: string; civility: string } | null
}

async function send<T>(path: string, caller: Caller, method: 'POST' | 'PATCH', body: unknown) {
  if (!caller.visitor) return { status: 404, body: null }
  try {
    const response = await callCore(path, { ...caller, method, body })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : null) as T | null }
  } catch {
    return { status: 502, body: null }
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const guideApi = {
  /** « Commencer » (DL-01): a run of an offered journey, from one of its entries. */
  start: (caller: Caller, journey: string, entry: string) =>
    send<RunLine>('demo/runs', caller, 'POST', { journey, entry }),
  /** The run with its steps, for the visitor who holds it; null for any other. */
  run: async (caller: Caller, id: string): Promise<GuideRun | null> => {
    if (!UUID.test(id)) return null
    const answer = await read<GuideRun>(`demo/runs/${id}`, caller)
    return answer.status === 200 && answer.body ? answer.body : null
  },
  /** The guide's step (`{ step }`), or the run's end (`{ state: 'ended' }`). */
  move: (caller: Caller, id: string, change: { step: number } | { state: 'ended' }) =>
    UUID.test(id)
      ? send<RunLine>(`demo/runs/${id}`, caller, 'PATCH', change)
      : Promise.resolve({ status: 404, body: null }),
  /** « Déposer l'exemple » (D0 v120): a sample piece made for the run's client, its PDF. */
  piece: async (caller: Caller, id: string, kind: string): Promise<ArrayBuffer | null> => {
    if (!caller.visitor || !UUID.test(id) || !/^[a-z]{2,20}$/.test(kind)) return null
    try {
      const response = await callCore(`demo/runs/${id}/pieces/${kind}`, {
        ...caller,
        method: 'GET',
      })
      if (response.status !== 200) return null
      return await response.arrayBuffer()
    } catch {
      return null
    }
  },
  /** The offered journeys; none while the layer is dormant, or when `core` cannot be reached. */
  journeys: async (caller: Caller): Promise<CatalogueJourney[]> => {
    const answer = await read<{ journeys: CatalogueJourney[] }>('demo/journeys', caller)
    return answer.status === 200 ? (answer.body?.journeys ?? []) : []
  },
  progress: async (caller: Caller): Promise<{ done: string[]; videoSeen: boolean }> => {
    const answer = await read<{ done: string[]; videoSeen: boolean }>('demo/progress', caller)
    return answer.status === 200 && answer.body ? answer.body : { done: [], videoSeen: false }
  },
  videoSeen: (caller: Caller) => read('demo/progress/video', caller, 'POST'),
  mailbox: async (caller: Caller): Promise<MailboxLine[] | null> => {
    const answer = await read<{ items: MailboxLine[] }>('demo/mailbox', caller)
    return answer.status === 200 ? (answer.body?.items ?? []) : null
  },
  message: (caller: Caller, id: string) =>
    read<MailboxMessage>(`demo/mailbox/${encodeURIComponent(id)}`, caller),
}

/** A run of the visitor, started or joined (`GET /v1/demo/runs`). */
export type RunLine = {
  id: string
  journey: string
  entry: string
  state: 'started' | 'ended' | 'abandoned'
  step: number
  mine: boolean
  startedAt: string
  endedAt: string | null
}

export async function guideRuns(caller: Caller): Promise<RunLine[]> {
  if (!caller.visitor) return []
  try {
    const response = await callCore('demo/runs', caller)
    if (response.status !== 200) return []
    return ((await response.json()) as { items?: RunLine[] }).items ?? []
  } catch {
    return []
  }
}
