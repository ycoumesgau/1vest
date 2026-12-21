import type { StatusTimeline } from '@1vest/ui'
import { amountLabel, daysTo, type EventDetail } from '../../../../lib/events'
import { parisDay } from '../../../../lib/holders'
import { short, type Words } from '../../../../lib/say'
import { type AssemblyVote, opened, singular } from '../../../../lib/votes'

type Step = Parameters<typeof StatusTimeline>[0]['steps'][number]

/**
 * « Le 20/10/2026, par Sarah B. »: « Suivi » names the person, the session's own too (D3 v145
 * `BO-82-assemblee` writes « Par vous » in the header and « par Sarah B. » here).
 */
function onBy(at: string, who: { id: string; name: string | null } | null, w: Words) {
  const date = w.date(at)
  return who?.name
    ? w.say('bo.ev.track.on.by', { date, name: short(who.name) })
    : w.say('bo.ev.track.on', { date })
}

/** Parts of one line as sentences: « Le 29/11/2026. 50,00 € par part, 1 avis classé ». */
export function sentences(parts: string[]) {
  const kept = parts.filter(Boolean)
  return kept.map((p, i) => (i < kept.length - 1 && !/[.!?]$/.test(p) ? `${p}.` : p)).join(' ')
}

/** « 1 paiement rapproché sur 3 », as the list says it. */
function settledOf(settled: number, of: number, w: Words) {
  return settled === 0
    ? w.say('bo.ev.line.settled.none', { of })
    : w.say(settled === 1 ? 'bo.ev.line.settled.one' : 'bo.ev.line.settled', { n: settled, of })
}

/**
 * « Suivi » (D3 v145, and v153 for a date paid, held or cancelled): announced, confirmed, then
 * what waits, then its end.
 */
export function stepsOf(
  e: EventDetail,
  today: string,
  w: Words,
  vote: AssemblyVote | null = null,
): Step[] {
  const { say } = w
  // D3 v145 `BO-82-resultat`: « Le 12/10/2026, par Sarah B. Convocation et 2 résolutions ».
  const n = vote && opened(vote) ? vote.resolutions.length : 0
  const announcedMeta = sentences([
    onBy(e.announcedOn, e.createdBy, w),
    e.kind === 'distribution' && !e.announcedAmount ? say('bo.ev.track.noAmount') : '',
    e.kind === 'assembly' && n > 0
      ? say(
          e.notice
            ? n === 1
              ? 'bo.vote.track.withNotice.one'
              : 'bo.vote.track.withNotice'
            : n === 1
              ? 'bo.vote.track.resolutions.one'
              : 'bo.vote.track.resolutions',
          { n },
        )
      : e.kind === 'assembly' && e.notice
        ? say('bo.ev.track.withNotice')
        : '',
  ])
  const steps: Step[] = [
    { id: 'announced', label: say('bo.ev.track.announced'), state: 'done', meta: announcedMeta },
  ]
  if (e.status === 'cancelled') {
    // D3 v229 1 and 5: the vote's steps as they went, then « Annulée ».
    if (e.kind === 'assembly' && vote && opened(vote)) voteSteps(vote, steps, today, w)
    steps.push({
      id: 'cancelled',
      label: say('bo.ev.track.cancelled'),
      state: 'done',
      meta: e.cancelledAt
        ? sentences([
            onBy(e.cancelledAt, e.cancelledBy, w),
            e.concerned > 0
              ? w.say(
                  e.concerned === 1
                    ? 'bo.ev.track.cancelled.told.one'
                    : 'bo.ev.track.cancelled.told',
                  { n: e.concerned },
                )
              : '',
          ])
        : undefined,
    })
    return steps
  }
  if (e.kind === 'assembly') {
    const pending = vote && opened(vote) ? voteSteps(vote, steps, today, w) : false
    if (e.status === 'held') {
      // D3 v153 `BO-82-assemblee-tenue`: « Le 10/11/2026. Marquée le 12/11/2026, par Sarah B. »
      const marked = e.closedAt
        ? e.closedBy?.name
          ? say('bo.ev.track.held.marked.by', {
              date: w.date(e.closedAt),
              name: short(e.closedBy.name),
            })
          : say('bo.ev.track.held.marked', { date: w.date(e.closedAt) })
        : ''
      steps.push({
        id: 'held',
        label: say('bo.ev.track.held'),
        state: 'done',
        meta: sentences([say('bo.ev.track.on', { date: w.date(e.dueDate) }), marked]),
      })
      return steps
    }
    const left = daysTo(e.dueDate, today)
    // D3 v229 2 and 3: a vote programmed or open holds the assembly; « À clore » waits after
    // the open vote's close, then « Tenue ».
    if (pending) {
      if (vote?.consultation?.state === 'open')
        steps.push({
          id: 'toHold',
          label: say('bo.vote.track.toClose'),
          state: 'todo',
          meta: left > 0 ? say('bo.vote.track.toClose.on', { date: w.date(e.dueDate) }) : undefined,
        })
      steps.push({ id: 'held', label: say('bo.ev.track.held'), state: 'todo' })
      return steps
    }
    // D3 v228 `BO-82-resultat`: the vote closed, from the assembly's day « À clore ».
    if (vote && opened(vote) && left <= 0) {
      steps.push({
        id: 'toHold',
        label: say('bo.vote.track.toClose'),
        state: 'current',
        meta: left < 0 ? say('bo.vote.track.toClose.past', { date: w.date(e.dueDate) }) : undefined,
      })
      steps.push({ id: 'held', label: say('bo.ev.track.held'), state: 'todo' })
      return steps
    }
    // D3 v156 `BO-82-echeance-etats-suite` A: before its day, « Réunion à venir, le 21/01/2027,
    // dans 70 jours »; then « À marquer comme tenue » (D3 v153). The session's decision: from the
    // day itself, as `core` holds it from that day and v156 draws no « Clore » before it.
    steps.push(
      left <= 0
        ? {
            id: 'toHold',
            label: say('bo.ev.track.toHold.due'),
            state: 'current',
            meta: say('bo.ev.track.toHold.past', { date: w.date(e.dueDate) }),
          }
        : {
            id: 'upcoming',
            label: say('bo.ev.track.upcoming'),
            state: 'current',
            meta: say(left === 1 ? 'bo.ev.track.upcoming.meta.one' : 'bo.ev.track.upcoming.meta', {
              date: w.date(e.dueDate),
              n: left,
            }),
          },
    )
    steps.push({ id: 'held', label: say('bo.ev.track.held'), state: 'todo' })
    return steps
  }
  if (e.confirmedAt) {
    const amount = amountLabel(e, w)
    steps.push({
      id: 'confirmed',
      label: say('bo.ev.track.confirmed'),
      state: 'done',
      meta: sentences([
        onBy(e.confirmedAt, e.confirmedBy, w),
        say(
          e.noticesFiled === 0
            ? 'bo.ev.track.filed.none'
            : e.noticesFiled === 1
              ? 'bo.ev.track.filed.one'
              : 'bo.ev.track.filed',
          { amount, n: e.noticesFiled },
        ),
      ]),
    })
  }
  if (e.status === 'paid') {
    // D3 v153 `BO-82-appel-paye`: the payments received, then paid when the last one is matched;
    // `BO-82-distribution-payee`: paid by someone, its payments sent and written in portfolios.
    const n = e.entitlements.length
    if (e.kind === 'capital_call')
      steps.push({
        id: 'received',
        label: say('bo.ev.track.received'),
        state: 'done',
        meta: say(n === 1 ? 'bo.ev.track.received.meta.one' : 'bo.ev.track.received.meta', {
          n: e.entitlements.filter((l) => l.payment?.status === 'matched').length,
          of: n,
        }),
      })
    const sent = e.entitlements.filter((l) => l.payment?.status === 'sent').length
    steps.push({
      id: 'paid',
      label: say('bo.ev.track.paid'),
      state: 'done',
      meta: !e.closedAt
        ? undefined
        : e.kind === 'capital_call'
          ? say('bo.ev.track.paid.matched', { date: w.date(e.closedAt) })
          : sentences([
              onBy(e.closedAt, e.closedBy, w),
              sent > 0
                ? say(sent === 1 ? 'bo.ev.track.paid.sent.one' : 'bo.ev.track.paid.sent', {
                    n: sent,
                  })
                : '',
            ]),
    })
    return steps
  }
  if (e.kind === 'distribution') {
    const open = e.entitlements.filter((l) => l.payment?.status === 'expected').length
    steps.push({
      id: 'toPay',
      label: say('bo.ev.track.toPay'),
      state: 'current',
      meta: say('bo.ev.track.toPay.meta', {
        date: w.date(e.dueDate),
        payments: say(open === 1 ? 'bo.ev.line.toSend.one' : 'bo.ev.line.toSend', { n: open }),
      }),
    })
  } else {
    const settled = e.entitlements.filter((l) => l.payment?.status === 'matched').length
    const late = e.entitlements.filter((l) => l.payment?.late).length
    steps.push({
      id: 'awaited',
      label: say('bo.ev.track.awaited'),
      state: 'current',
      meta:
        late > 0
          ? sentences([
              settledOf(settled, e.entitlements.length, w),
              say('bo.ev.track.awaited.late', { late, date: w.date(e.dueDate) }),
            ])
          : settledOf(settled, e.entitlements.length, w),
    })
  }
  steps.push({ id: 'paid', label: say('bo.ev.track.paid'), state: 'todo' })
  return steps
}

/**
 * The vote's steps (D3 v145 `BO-82-resultat`, v229 1, 2 and 5). Programmed: « Vote programmé,
 * le …, par Sarah B. », then « Vote ouvert, ouvre le … » under way and « Vote clos, le … à … »;
 * cancelled before its day, « Devait ouvrir le … ». Opened: « Vote ouvert, le …, par Sarah B. »,
 * then « Vote clos », under way with « Clôture le … à …. 1 entité sur 2 a voté » or done.
 * Answers whether the vote is still to close.
 */
function voteSteps(v: AssemblyVote, steps: Step[], today: string, w: Words): boolean {
  const { say } = w
  const c = v.consultation
  if (!c?.openedAt) return false
  const k = v.voters.filter((x) => x.vote).length
  const count = say(singular(k, w.locale) ? 'bo.vote.track.voted.one' : 'bo.vote.track.voted', {
    n: k,
    of: v.voters.length,
  })
  const closes = c.closesAt ? { date: w.date(c.closesAt), time: w.time(c.closesAt) } : null
  if (!c.started) {
    // Programmed, or cancelled before its day: it never opened.
    steps.push({
      id: 'voteScheduled',
      label: say('bo.vote.track.upcoming'),
      state: 'done',
      meta: sentences([
        onBy(c.openedAt, c.openedBy, w),
        c.state === 'cancelled' && c.opensOn
          ? say('bo.vote.track.wasToOpen', { date: w.date(c.opensOn) })
          : '',
      ]),
    })
    if (c.state === 'cancelled') return false
    steps.push({
      id: 'voteOpened',
      label: say('bo.vote.track.opened'),
      state: 'current',
      meta: c.opensOn ? say('bo.vote.track.upcoming.meta', { date: w.date(c.opensOn) }) : undefined,
    })
    steps.push({
      id: 'voteClosed',
      label: say('bo.vote.track.closed'),
      state: 'todo',
      meta: closes ? say('bo.vote.track.closed.on', closes) : undefined,
    })
    return true
  }
  steps.push({
    id: 'voteOpened',
    label: say('bo.vote.track.opened'),
    state: 'done',
    meta: onBy(c.openedAt, c.openedBy, w),
  })
  // Cancelled while open: v228 4 draws no « Vote clos »; after its close it stays (v229 5).
  const closedThen =
    c.state === 'closed' ||
    (c.state === 'cancelled' &&
      Boolean(c.closesAt && c.cancelledAt && Date.parse(c.cancelledAt) >= Date.parse(c.closesAt)))
  if (c.state === 'cancelled' && !closedThen) return false
  const isToday = c.closesAt ? parisDay(new Date(c.closesAt)) === today : false
  steps.push({
    id: 'voteClosed',
    label: say('bo.vote.track.closed'),
    state: closedThen ? 'done' : 'current',
    meta: closes
      ? sentences([
          closedThen
            ? say('bo.vote.track.closed.on', closes)
            : isToday
              ? say('bo.vote.track.closes.today', { time: closes.time })
              : say('bo.vote.track.closes.on', closes),
          count,
        ])
      : undefined,
  })
  return !closedThen
}
