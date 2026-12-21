import { callCore, caller } from '@1vest/portal/server'
import { type Say, short, type Words } from './formats'
import type { HolderGroup } from './holder-groups'

/**
 * BO-44 « Criblage » (D3 v172 `BO-44-criblage`, `-etats`, `-relancer`; #574): what `core` serves
 * (`GET /v1/backoffice/screening`, `screening-runs`, `screening-subjects`, `POST
 * screening-runs`, ADR `2026-12-06-screening-monitor.md`) and how the page says it. The
 * sentences are pure: the page and its tests read the same ones. Apart from `core.ts`, which
 * every page loads.
 */

export type Failure = 'timeout' | 'unavailable' | 'quota'

export type ScreeningView = {
  schedule: {
    sinceDays: number
    /** The next pass, where the platform runs it each night (production); null elsewhere. */
    nextPassAt: string | null
    lastPass: {
      id: string
      startedAt: string
      due: number
      screened: number
      hits: number
      left: number
      interrupted: Failure | null
      /** Not closed: it runs, or was stopped before it could close. */
      running: boolean
    } | null
  }
  provider: {
    name: string
    simulated: boolean
    state: 'failed' | 'limited' | 'simulated' | 'connected'
    lastExchangeAt: string | null
    lastSuccessAt: string | null
    /** The lists the provider last answered against (#808); absent from an older core. */
    listsAsOf?: string | null
    lastFailure: { at: string; reason: Failure } | null
    /** How long one query may take before it is a `timeout`. */
    timeoutSeconds: number
    /**
     * The live provider's ceilings (D3 v187): when the day's was reached, and whether the
     * caller's own share is spent; null for the demonstration's provider. Absent from an older
     * `core`.
     */
    limits?: { dailyReachedAt: string | null; mineReached: boolean } | null
  }
}

export const TRIGGERS = ['file_submitted', 'subscription', 'scheduled', 'manual'] as const
export const RESULTS = ['hits', 'none'] as const

export type RunHit = {
  id: string
  decision: 'pending' | 'cleared' | 'confirmed'
  reason: string | null
  decidedAt: string | null
  name: string
  scoreBp: number
  /** Scenario S-B's namesake beside a live provider's answers: invented, so marked. */
  example: boolean
}

export type RunLine = {
  id: string
  ranAt: string
  /** When the live provider's lists were built (D3 v184 states 4 and 15, #808); none if unread. */
  listsAsOf?: string | null
  provider: string
  trigger: string
  subject: {
    kind: 'person' | 'organisation'
    name: string | null
    civility: string | null
    holderId: string | null
    fileId: string | null
    fileStatus: string | null
    reviewOverdue: boolean
  }
  by: { id: string; name: string | null; isMe: boolean } | null
  subscription: {
    id: string
    reference: string | null
    status: string | null
    /** Signed when it was screened (a retail order at its signature; not an LP's KYB). */
    signed: boolean
  } | null
  /** A file screened at its submission by its holder's own confirmation (`confirmFile`). */
  confirmedByHolder: boolean
  sinceDays: number | null
  hitCount: number
  hits: RunHit[]
}

export type RunsPage = { total: number; page: number; perPage: number; items: RunLine[] }

export type Subject = {
  holderId: string
  kind: 'person' | 'organisation'
  name: string
  civility: string | null
  channel: string | null
  firmName: string | null
  file: {
    id: string
    status: string
    approvedAt: string | null
    vigilanceLevel: string | null
    nextReviewAt: string | null
    reviewOverdue: boolean
  }
  lastRun: { ranAt: string; trigger: string; hits: number } | null
  people: { name: string; roles: string[] }[]
}

async function get<T>(path: string, query: Record<string, string> = {}): Promise<T | null> {
  try {
    const response = await callCore(`backoffice/${path}`, { ...(await caller()), query })
    return response.status === 200 ? ((await response.json()) as T) : null
  } catch {
    return null
  }
}

/** The two boxes; null when `core` refuses (not compliance) or cannot be reached. */
export const screeningView = () => get<ScreeningView>('screening')
/** A page of the runs, newest first. */
export const screeningRuns = (query: Record<string, string>) =>
  get<RunsPage>('screening-runs', query)
/** The holders who have a file, even a closed one: the drawer's list. */
export const screeningSubjects = async () => {
  const read = await get<{ people: Subject[]; entities: Subject[] }>('screening-subjects')
  return read ? [...read.people, ...read.entities] : null
}

const feminine = (civility: string | null) => civility === 'Mme'

/** A provider by its name on screen: the simulated one is never called OpenSanctions. */
export const providerName = (simulated: boolean, say: Say) =>
  say(simulated ? 'bo.screening.provider.simulated' : 'bo.screening.provider.opensanctions')

const lowerFirst = (text: string) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`

/** The provider as a sentence's subject: « Le fournisseur simulé ne répond pas ». */
export const providerSubject = (simulated: boolean, say: Say) =>
  say(simulated ? 'bo.screening.provider.simulated.subject' : 'bo.screening.provider.opensanctions')

/** « Personne, dossier validé », « Entité, revue en retard ». */
export function subjectSub(s: RunLine['subject'], say: Say) {
  const file = s.reviewOverdue
    ? say('bo.screening.file.overdue')
    : s.fileStatus
      ? say(`bo.screening.file.${s.fileStatus}`)
      : ''
  const kind = say(`bo.screening.kind.${s.kind}`)
  return file ? say('bo.screening.subject.sub', { kind, file }) : kind
}

/** The trigger and its line under it (D3 v172 `BO-44-criblage`). */
export function triggerLines(line: RunLine, w: Words) {
  const { say } = w
  const title = say(`bo.screening.trigger.${line.trigger}`) || line.trigger
  let sub = ''
  if (line.trigger === 'manual' && line.by) {
    sub = say(line.by.isMe ? 'bo.screening.trigger.manual.me' : 'bo.screening.trigger.manual.sub', {
      name: short(line.by.name),
    })
  } else if (line.trigger === 'scheduled' && line.sinceDays) {
    sub = say(
      feminine(line.subject.civility)
        ? 'bo.screening.trigger.scheduled.sub.f'
        : 'bo.screening.trigger.scheduled.sub',
      { days: String(line.sinceDays) },
    )
  } else if (line.trigger === 'subscription' && line.subscription?.reference) {
    sub = say(
      line.subscription.signed
        ? 'bo.screening.trigger.subscription.sub'
        : 'bo.screening.trigger.subscription.ref',
      { reference: line.subscription.reference },
    )
  } else if (line.trigger === 'file_submitted' && line.confirmedByHolder) {
    // Screened at its holder's confirmation, in the same transaction: the run's day is that day.
    sub = say('bo.screening.trigger.file_submitted.sub', { date: w.date(line.ranAt) })
  }
  return { title, sub }
}

/**
 * BO-43's address for a match: with its file (`?dossier=`), which the page reads the match from;
 * without it, the page is not found (`core` reads no match alone; the twelfth replay of #824).
 */
export const hitHref = (hitId: string, fileId: string | null | undefined) =>
  `/conformite/correspondances/${hitId}${fileId ? `?dossier=${fileId}` : ''}`

/** The matches' cell: « Aucune », or the count and the state of the first one. */
export function hitLines(line: RunLine, w: Words) {
  const { say } = w
  if (line.hitCount === 0) return { title: say('bo.screening.hits.none'), sub: '', none: true }
  const title =
    line.hitCount === 1
      ? say('bo.screening.hits.one')
      : say('bo.screening.hits', { n: String(line.hitCount) })
  const pending = line.hits.some((h) => h.decision === 'pending')
  const first = line.hits[0]
  const sub = pending
    ? say('bo.screening.hit.pending')
    : first?.decision === 'confirmed'
      ? say('bo.screening.hit.confirmed', { date: w.date(first.decidedAt) })
      : first?.reason
        ? say('bo.screening.hit.cleared', { date: w.date(first.decidedAt), reason: first.reason })
        : say('bo.screening.hit.cleared.bare', { date: w.date(first?.decidedAt) })
  // The match to open: the one still to review, else the first.
  const open = line.hits.find((h) => h.decision === 'pending') ?? first
  return {
    title,
    sub,
    none: false,
    href: open ? hitHref(open.id, line.subject.fileId) : null,
    example: line.hits.some((h) => h.example),
  }
}

function fictitiousText(simulated: boolean, listed: RunHit[], say: Say) {
  if (listed.length === 0) return ''
  if (simulated) return say('bo.screening.result.fictitious')
  const invented = listed.find((h) => h.example)
  return invented ? say('bo.screening.result.example', { name: invented.name }) : ''
}

/**
 * « Règle » and « Prochain passage » (D3 v184 state 9): each night at the cron's hour where the
 * platform calls it (production, its key live), with the next pass; elsewhere at the run the
 * administration starts, with no hour and no next pass.
 */
export function scheduleRule(view: ScreeningView, w: Words) {
  const { say } = w
  const { nextPassAt, sinceDays } = view.schedule
  const days = String(sinceDays)
  if (!nextPassAt) return { rule: say('bo.screening.schedule.rule.manual', { days }), next: null }
  const time = w.time(nextPassAt)
  return {
    rule: say('bo.screening.schedule.rule.nightly', { time, days }),
    next: say('bo.screening.schedule.at', { date: w.date(nextPassAt), time }),
  }
}

/**
 * The foot's end (D3 v184 state 9): « Modifier dans les paramètres » for the administrator, who
 * opens BO-94; for compliance, who cannot, the sentence that says who sets it.
 */
export function scheduleEdit(w: Words) {
  return w.me?.staffRoles.includes('admin')
    ? { link: w.say('bo.screening.schedule.edit'), note: null }
    : { link: null, note: w.say('bo.screening.schedule.byAdmin') }
}

/** « Criblage programmé »'s « Dernier passage » (states 10, 11, 12). */
export function lastPassText(view: ScreeningView, w: Words) {
  const { say } = w
  const pass = view.schedule.lastPass
  if (!pass) return { title: say('bo.screening.schedule.last.none'), sub: '', see: false }
  const when = { date: w.date(pass.startedAt), time: w.time(pass.startedAt) }
  const title = say('bo.screening.schedule.at', when)
  // D3 v184 state 16: the count goes up with each file, said aloud.
  if (pass.running) {
    return {
      title: say('bo.screening.schedule.started', when),
      sub: say(
        pass.screened === 1 ? 'bo.screening.schedule.running.one' : 'bo.screening.schedule.running',
        { n: String(pass.screened), due: String(pass.due) },
      ),
      see: false,
      running: true,
    }
  }
  if (pass.interrupted) {
    return {
      title,
      sub: say(
        // A ceiling of queries reached is not a provider that does not answer.
        `${
          pass.left === 1
            ? 'bo.screening.schedule.interrupted.one'
            : 'bo.screening.schedule.interrupted'
        }${pass.interrupted === 'quota' ? '.quota' : ''}${
          // D3 v184 state 11: « ils passeront la nuit prochaine » where a pass runs each night.
          view.schedule.nextPassAt ? '.night' : ''
        }`,
        {
          // Inside the sentence: « le fournisseur simulé », « OpenSanctions ».
          provider: view.provider.simulated
            ? lowerFirst(providerSubject(true, say))
            : providerSubject(false, say),
          n: String(pass.left),
        },
      ),
      see: pass.screened > 0,
    }
  }
  if (pass.due === 0) {
    return {
      title,
      sub: say('bo.screening.schedule.nothing', { days: String(view.schedule.sinceDays) }),
      see: false,
    }
  }
  const hits =
    pass.hits === 0
      ? say('bo.screening.schedule.hits.none')
      : pass.hits === 1
        ? say('bo.screening.schedule.hits.one')
        : say('bo.screening.schedule.hits', { n: String(pass.hits) })
  return {
    title,
    sub: say(
      pass.screened === 1 ? 'bo.screening.schedule.done.one' : 'bo.screening.schedule.done',
      {
        n: String(pass.screened),
        hits,
      },
    ),
    see: true,
  }
}

/** « Fournisseur »: its badge, its rows (states 8 and the canvas' « Connecté »). */
export function providerBox(view: ScreeningView, w: Words) {
  const { say } = w
  const p = view.provider
  const at = (d: string | null) =>
    d ? say('bo.screening.provider.at', { date: w.date(d), time: w.time(d) }) : ''
  const badge = {
    tone:
      p.state === 'failed'
        ? 'warning'
        : p.state === 'connected'
          ? 'success'
          : p.state === 'limited'
            ? 'info'
            : 'plain',
    text: say(`bo.screening.provider.state.${p.state}`),
  } as const
  // D3 v187 `BO-44-direct-etats` state 2: the day's ceiling reached, said with when it resumes;
  // the provider still answers, so no « Dernière erreur ».
  const reached = p.state === 'limited' ? (p.limits?.dailyReachedAt ?? null) : null
  const limit = reached
    ? {
        row: say('bo.screening.provider.live'),
        value: say('bo.screening.provider.live.resume'),
        sub: say('bo.screening.provider.live.reached', { time: w.time(reached) }),
      }
    : null
  const name = providerName(p.simulated, say)
  const nameSub = say(
    p.simulated ? 'bo.screening.provider.simulated.sub' : 'bo.screening.provider.opensanctions.sub',
  )
  if (p.lastFailure) {
    return {
      badge,
      name,
      nameSub,
      row: say('bo.screening.provider.error'),
      value: say(`bo.screening.provider.error.${p.lastFailure.reason}`, {
        at: at(p.lastFailure.at),
        seconds: String(p.timeoutSeconds),
      }),
      sub: p.lastSuccessAt
        ? say('bo.screening.provider.error.sub', { at: at(p.lastSuccessAt) })
        : say('bo.screening.provider.error.sub.never'),
      limit: null,
    }
  }
  return {
    badge,
    name,
    nameSub,
    row: say('bo.screening.provider.exchange'),
    value: p.lastExchangeAt ? at(p.lastExchangeAt) : say('bo.screening.provider.exchange.none'),
    // « Listes du 11/11/2026 » under the last exchange (D3 v183 `BO-44-criblage`, v187 state 2).
    sub:
      p.simulated && p.lastExchangeAt
        ? say('bo.screening.provider.exchange.simulated')
        : p.listsAsOf
          ? say('bo.screening.provider.exchange.lists', { date: w.date(p.listsAsOf) })
          : '',
    limit,
  }
}

/**
 * « Relancer un criblage » once a ceiling is reached (D3 v187 `BO-44-direct-etats` state 1): the
 * caller's own share, or the day's for every account, or a query refused for one of them. Null
 * while the caller may still screen, and once the total is spent (not drawn yet, #806): the
 * failure says it then.
 */
export function limitBanner(view: ScreeningView | null, failed: string | undefined, w: Words) {
  const limits = view?.provider.limits
  const total = view?.provider.state === 'failed' && view.provider.lastFailure?.reason === 'quota'
  if (total) return null
  const mine = limits?.mineReached === true
  const day = Boolean(limits?.dailyReachedAt)
  if (!mine && !day && failed !== 'quota') return null
  return {
    title: w.say('bo.screening.limit.title'),
    text: w.say(day && !mine ? 'bo.screening.limit.text.day' : 'bo.screening.limit.text'),
  }
}

const firstUpper = (text: string) => (text ? `${text[0]?.toUpperCase()}${text.slice(1)}` : text)

/** A holder in the drawer's list: its name, and « Direct · revue en retard · dernier … ». */
export function subjectEntry(s: Subject, w: Words) {
  const { say } = w
  const who =
    s.kind === 'organisation'
      ? s.people.length === 0
        ? say('bo.screening.panel.meta.entity.none')
        : s.people.length === 1
          ? say('bo.screening.panel.meta.entity.one')
          : say('bo.screening.panel.meta.entity', { n: String(s.people.length) })
      : // D0 v117: the group (« Personnes ») says what it is; the line starts with the channel.
        channelText(s, say)
  const file = s.file.reviewOverdue
    ? say('bo.screening.file.overdue')
    : say(`bo.screening.file.${s.file.status}`)
  const last = s.lastRun
    ? say('bo.screening.panel.meta.last', { date: w.date(s.lastRun.ranAt) })
    : ''
  return {
    value: s.holderId,
    label: s.name,
    meta: [who, file, last].filter(Boolean).join(' · '),
    group: (s.kind === 'organisation' ? 'entities' : 'people') satisfies HolderGroup,
  }
}

export function channelText(s: Pick<Subject, 'channel' | 'firmName'>, say: Say) {
  if (s.channel === 'advised')
    return s.firmName
      ? say('bo.screening.channel.advised.firm', { firm: s.firmName })
      : say('bo.screening.channel.advised')
  return s.channel ? say(`bo.screening.channel.${s.channel}`) : ''
}

/** The chosen holder's card (states 1, 2): file, channel, last screening, scope. */
export function subjectCard(s: Subject, w: Words) {
  const { say } = w
  const approved =
    s.file.approvedAt && ['approved', 'update_due', 'restricted'].includes(s.file.status)
      ? say('bo.screening.panel.file.approved', {
          date: w.date(s.file.approvedAt),
          level: say(`bo.vigilance.${s.file.vigilanceLevel ?? 'standard'}`),
        })
      : firstUpper(say(`bo.screening.file.${s.file.status}`))
  const overdue =
    s.file.reviewOverdue && s.file.nextReviewAt
      ? say('bo.screening.panel.file.overdue', { date: w.date(`${s.file.nextReviewAt}T12:00:00Z`) })
      : ''
  const file = overdue ? `${approved}. ${overdue}` : approved
  const last = s.lastRun
    ? say('bo.screening.panel.last.text', {
        date: w.date(s.lastRun.ranAt),
        trigger: (
          say(`bo.screening.trigger.${s.lastRun.trigger}`) || s.lastRun.trigger
        ).toLowerCase(),
        hits:
          s.lastRun.hits === 0
            ? say('bo.screening.schedule.hits.none')
            : s.lastRun.hits === 1
              ? say('bo.screening.schedule.hits.one')
              : say('bo.screening.schedule.hits', { n: String(s.lastRun.hits) }),
      })
    : ''
  const people = s.people
    .map((p) => `${p.name}, ${rolesText(p.roles, say)}`)
    .join(say('bo.screening.panel.people.sep'))
  const scope =
    s.kind === 'person'
      ? say('bo.screening.panel.scope.person')
      : s.people.length === 0
        ? say('bo.screening.panel.scope.entity')
        : say(
            s.people.length === 1
              ? 'bo.screening.panel.scope.entity.one'
              : 'bo.screening.panel.scope.entity.many',
            { n: String(s.people.length), people },
          )
  return {
    kind: say(`bo.screening.kind.${s.kind}`),
    file,
    // An entity's card has no channel row (D3 v172 `BO-44-etats`, state 2).
    channel: s.kind === 'person' ? channelText(s, say) : '',
    last,
    scope,
  }
}

export const rolesText = (roles: readonly string[], say: Say) =>
  roles.map((r) => say(`bo.screening.role.${r}`)).join(', ')

/**
 * The relaunch's result (states 4, 5): its lines read back from the runs, by the run's time.
 * `earlier`: the holder's earlier lines with a match still to review, which a run does not raise
 * again (one already raised stays with its task).
 */
export function resultText(
  s: Subject,
  lines: RunLine[],
  simulated: boolean,
  w: Words,
  earlier: RunLine[] = [],
) {
  const { say } = w
  const at = lines[0]?.ranAt ?? null
  const hits = lines.flatMap((l) => l.hits.map((h) => ({ ...h, line: l })))
  // « … contre les listes du 11/11/2026 » when the provider said when its lists were built, in
  // the states that draw it: no new match (D3 v184 states 4 and 15).
  const lists = hits.length === 0 ? (lines[0]?.listsAsOf ?? null) : null
  const values = {
    name: s.name,
    date: w.date(at),
    time: w.time(at),
    n: String(s.people.length),
    lists: w.date(lists),
  }
  const tail = lists ? '.lists' : ''
  const who =
    s.kind === 'person'
      ? say(
          `${feminine(s.civility) ? 'bo.screening.result.who.f' : 'bo.screening.result.who.m'}${tail}`,
          values,
        )
      : say(
          `${
            s.people.length === 0
              ? 'bo.screening.result.who.entity'
              : s.people.length === 1
                ? 'bo.screening.result.who.entity.one'
                : 'bo.screening.result.who.entity.many'
          }${tail}`,
          values,
        )
  // `core` opens one task per file screened with a match, for all its matches (D3 v183), and a
  // relaunch screens one file.
  const pending = earlier.flatMap((l) =>
    l.hits.filter((h) => h.decision === 'pending').map((h) => ({ ...h, line: l })),
  )
  const known = hits.length === 0 && pending.length > 0
  const title =
    hits.length === 0
      ? say('bo.screening.result.none')
      : hits.length === 1
        ? say('bo.screening.result.hits.one')
        : say('bo.screening.result.hits', { n: String(hits.length) })
  const after = known
    ? pending.length === 1
      ? say('bo.screening.result.known.one', { date: w.date(pending[0]?.line.ranAt ?? null) })
      : say('bo.screening.result.known', { n: String(pending.length) })
    : hits.length === 0
      ? say(
          lines.length > 1 ? 'bo.screening.result.none.text.many' : 'bo.screening.result.none.text',
        )
      : hits.length === 1
        ? say('bo.screening.result.tasks.one')
        : say('bo.screening.result.tasks.many', { n: String(hits.length) })
  const pct = (bp: number) => new Intl.NumberFormat(w.locale).format(Math.round(bp / 100))
  const items = (known ? pending : hits).map((h) => {
    const person = s.people.find((p) => p.name === h.line.subject.name)
    return {
      id: h.id,
      href: hitHref(h.id, h.line.subject.fileId),
      title: h.line.subject.name ?? h.name,
      // D3 v184 state 15: a match raised before says when, and that it is still to review.
      meta: known
        ? say('bo.screening.result.hit.raised', {
            date: w.date(h.line.ranAt),
            pct: pct(h.scoreBp),
          })
        : h.line.subject.kind === 'organisation'
          ? say('bo.screening.result.hit.entity', { pct: pct(h.scoreBp) })
          : person
            ? say('bo.screening.result.hit', {
                roles: firstUpper(rolesText(person.roles, say)),
                pct: pct(h.scoreBp),
              })
            : say('bo.screening.result.hit.person', { pct: pct(h.scoreBp) }),
    }
  })
  // « Aucune pour Aurélie Montclar »: the people of an entity screened without a match.
  const clear =
    s.kind === 'organisation' && hits.length > 0
      ? lines
          .filter((l) => l.hitCount === 0 && l.subject.kind === 'person' && l.subject.name)
          .map((l) => l.subject.name as string)
      : []
  return {
    ok: hits.length === 0 && !known,
    title: known ? say('bo.screening.result.known.title') : title,
    // D3 v184 state 15: « Aucune nouvelle correspondance pour Étienne Rouvière, criblé le … ».
    text: known ? `${say('bo.screening.result.known.for', { who })} ${after}` : `${who} ${after}`,
    known,
    again: hits.length === 0,
    list: known
      ? say(
          pending.length === 1
            ? 'bo.screening.result.known.list'
            : 'bo.screening.result.known.list.many',
        )
      : say('bo.screening.result.list'),
    items,
    clear: clear.length
      ? say('bo.screening.result.clear', { names: clear.join(say('bo.screening.result.and')) })
      : '',
    // The simulated provider's entries are all fictitious; beside a live provider's answers, only
    // S-B's namesake is, and it alone is named.
    fictitious: fictitiousText(simulated, known ? pending : hits, say),
  }
}

/**
 * BO-43 « Liste(s) et source » (D3 v188 `BO-43-source-etats`, `BO-43-correspondance-reelle`):
 * a provider's entry names its lists in plain words, their code below for the audit trail, a
 * code the demonstration cannot name kept as such, never a guessed name; it links to the entry
 * at OpenSanctions. Scenario S-B's invented namesake is marked and links nowhere.
 */
export function hitSource(
  line: {
    provider: string
    providerEntityId?: string | null
    details?: { lists?: string[] | null; example?: boolean | null } | null
  },
  say: Say,
) {
  // A live provider's entry is a real list's; S-B's namesake beside it, and every entry of the
  // demonstration's provider, are invented, so marked (D3 v188 `BO-43-correspondance`).
  const live = line.provider === 'opensanctions' && line.details?.example !== true
  const example = !live
  const lists = live ? (line.details?.lists ?? []) : []
  const kind = live ? 'live' : 'example'
  return {
    live,
    example,
    title: say(lists.length > 1 ? 'bo.hit.sources' : 'bo.hit.source'),
    label: say(lists.length > 1 ? 'bo.hit.lists' : 'bo.hit.list'),
    lists: lists.map((code) => {
      const name = say(`screening.list.${code}`)
      return { code, name: name || code, sub: name ? code : say('bo.hit.list.unnamed') }
    }),
    /** No list code: the demonstration's list, or « Non précisée » for a provider's entry. */
    list: say(live ? 'bo.hit.list.live' : 'bo.hit.list.demo'),
    nature: say(`bo.hit.nature.${kind}`),
    provider: say(`bo.hit.provider.${kind}`),
    href:
      live && line.providerEntityId
        ? `https://www.opensanctions.org/entities/${encodeURIComponent(line.providerEntityId)}/`
        : null,
  }
}
