import { DemoTag, Icon } from '@1vest/ui'
import Link from 'next/link'
import { daysTo, type EventDetail } from '../../../../../lib/events'
import { parisDay } from '../../../../../lib/holders'
import type { Words } from '../../../../../lib/say'
import { type AssemblyVote, opened, ppmPercent, singular } from '../../../../../lib/votes'
import { Region } from '../../../_parts/region'
import { holdEvent } from '../actions'
import { AddResolution, OpenVote, ResolutionsTable } from '../vote-forms'

/**
 * BO-82, an assembly's vote (D3 v145 `BO-82-resolutions`, `BO-82-resultat`; v228
 * `BO-82-vote-etats` 1 to 6, #1199): the resolutions and « Ouvrir le vote » while it is a draft,
 * who votes and who voted while it is open (never a choice), the weighted result and the votes
 * of each entity once closed, « Clore l'assemblée ».
 */

type Fact = { label: string; value: string; sub?: string }

const voted = (v: AssemblyVote) => v.voters.filter((x) => x.vote).length

/** « 3 entités », « 1 entité ». */
const entities = (n: number, w: Words) =>
  w.say(singular(n, w.locale) ? 'bo.vote.entities.one' : 'bo.vote.entities', { n })

/**
 * The cancel dialog's « Vote » line (D3 v228 4): an opened vote closes with the assembly, its
 * votes not counted; one programmed was never seen; one closed takes its result with it (#1211).
 */
export function cancelVoteLine(v: AssemblyVote, w: Words) {
  const k = v.voters.filter((x) => x.vote).length
  if (v.consultation?.state === 'closed') return w.say('bo.vote.x.text.closed')
  if (!v.consultation?.started) return w.say('bo.vote.x.text.scheduled')
  return w.say(singular(k, w.locale) ? 'bo.vote.x.text.one' : 'bo.vote.x.text', {
    n: k,
    of: v.voters.length,
  })
}

/** A vote cancelled with its assembly after its closing time: holders had read its result. */
export const closedBeforeCancel = (c: { closesAt: string | null; cancelledAt: string | null }) =>
  Boolean(c.closesAt && c.cancelledAt && Date.parse(c.cancelledAt) >= Date.parse(c.closesAt))

/** « Le 10/11/2026 à 18:00 ». */
const onAt = (at: string, w: Words) =>
  w.say('bo.vote.on.at', { date: w.date(at), time: w.time(at) })

/** The facts « Vote » and « Porteurs » or « Participation » of an assembly with a vote. */
export function voteFacts(v: AssemblyVote, w: Words): Fact[] {
  const { say } = w
  const c = v.consultation
  const n = v.resolutions.length
  // The entities the page names, as « Qui vote », « Participation » and the PDF count them.
  const holders = v.voters.length
  if (!c || !opened(v)) {
    return [
      {
        label: say('bo.vote.fact'),
        value: say('bo.vote.fact.notYet'),
        sub:
          n === 0
            ? say('bo.vote.fact.none')
            : say(n === 1 ? 'bo.vote.fact.ready.one' : 'bo.vote.fact.ready', { n }),
      },
      holdersFact(v, holders, w),
    ]
  }
  if (c.state === 'cancelled') {
    const k = voted(v)
    return [
      {
        label: say('bo.vote.fact'),
        value: say('bo.vote.fact.cancelled'),
        // A vote programmed for a later day and cancelled before it started was never open.
        sub:
          !c.started && c.opensOn
            ? say('bo.vote.fact.cancelled.sub.scheduled', { date: w.date(c.opensOn) })
            : closedBeforeCancel(c)
              ? say(
                  singular(k, w.locale)
                    ? 'bo.vote.fact.cancelled.sub.closed.one'
                    : 'bo.vote.fact.cancelled.sub.closed',
                  { date: w.date(c.closesAt as string), n: k },
                )
              : say(
                  singular(k, w.locale)
                    ? 'bo.vote.fact.cancelled.sub.one'
                    : 'bo.vote.fact.cancelled.sub',
                  { date: w.date(c.openedAt as string), n: k },
                ),
      },
    ]
  }
  if (c.state === 'closed') {
    const share = v.voters.filter((x) => x.vote).reduce((s, x) => s + x.weightPpm, 0)
    return [
      {
        label: say('bo.vote.fact'),
        value: say('bo.vote.fact.closed'),
        sub: c.closesAt ? onAt(c.closesAt, w) : undefined,
      },
      {
        label: say('bo.vote.fact.participation'),
        value: say(
          singular(voted(v), w.locale)
            ? 'bo.vote.fact.participation.value.one'
            : 'bo.vote.fact.participation.value',
          { n: voted(v), of: v.voters.length },
        ),
        sub: say('bo.vote.fact.participation.sub', { share: ppmPercent(share, w.locale) }),
      },
    ]
  }
  const closes = c.closesAt ? { date: w.date(c.closesAt), time: w.time(c.closesAt) } : null
  // D3 v228 1 bis: programmed, « Ouvre le … », and its holders told on that day.
  if (c.state === 'upcoming')
    return [
      {
        label: say('bo.vote.fact'),
        value: say('bo.vote.fact.upcoming', { opens: w.date(c.opensOn as string) }),
        sub: closes ? say('bo.vote.fact.upcoming.sub', closes) : undefined,
      },
      holdersFact(v, holders, w, c.opensOn),
    ]
  return [
    {
      label: say('bo.vote.fact'),
      value: say('bo.vote.fact.open'),
      // D3 v229 3: « Ouvert, clôture aujourd'hui à 18:00 » on its last day.
      sub:
        c.closesAt && parisDay(new Date(c.closesAt)) === parisDay(new Date())
          ? say('bo.vote.fact.open.sub.today', { time: w.time(c.closesAt) })
          : say('bo.vote.fact.open.sub', {
              opens: w.date(c.opensOn as string),
              ...(closes ?? { date: '', time: '' }),
            }),
    },
    holdersFact(v, holders, w),
  ]
}

function holdersFact(v: AssemblyVote, holders: number, w: Words, told?: string | null): Fact {
  const { say } = w
  // D3 v228 1: an example's other holders are named as such, never counted as entities.
  const value = v.others
    ? say(
        singular(holders, w.locale) ? 'bo.vote.fact.holders.demo.one' : 'bo.vote.fact.holders.demo',
        { n: holders },
      )
    : entities(holders, w)
  // D3 v228 1 bis: a programmed vote's holders are told on its opening day.
  if (told)
    return {
      label: say('bo.vote.fact.holders'),
      value,
      sub: say(
        singular(holders, w.locale) ? 'bo.vote.fact.holders.told.one' : 'bo.vote.fact.holders.told',
        {
          date: w.date(told),
        },
      ),
    }
  if (v.others)
    return { label: say('bo.vote.fact.holders'), value, sub: say('bo.vote.fact.holders.example') }
  return {
    label: say('bo.vote.fact.holders'),
    value: entities(holders, w),
    sub: say('bo.vote.fact.holders.sub', { amount: w.money(v.commitments, 'EUR', 0) }),
  }
}

/**
 * The badge of the vote's state, in the head in place of « Annoncée » (D3 v228 1, 1 bis, 6). From
 * the assembly's day on, a closed vote leaves « Annoncée » and « À vous d'agir » (D3 v145
 * `BO-82-resultat`); cancelled, the assembly's own badge says it (v228 4).
 */
export function voteBadge(v: AssemblyVote | null, past: boolean, w: Words) {
  const s = v?.consultation?.state
  if (!s || !opened(v) || s === 'cancelled' || (s === 'closed' && past)) return null
  return (
    <span className={`iv-badge ${s === 'closed' ? 'iv-badge--plain' : 'iv-badge--info'}`}>
      {w.say(`bo.vote.badge.${s}`)}
    </span>
  )
}

/** The vote's sections of the main column and its side, by state. */
export function AssemblyVoteMain({
  e,
  v,
  today,
  w,
}: {
  e: EventDetail
  v: AssemblyVote
  today: string
  w: Words
}) {
  const c = v.consultation
  const announced = e.status === 'announced'
  if (announced && !opened(v))
    return (
      <>
        {v.resolutions.length > 0 && (
          <ResolutionsTable eventId={e.id} resolutions={v.resolutions} editable locale={w.locale} />
        )}
        <AddResolution eventId={e.id} locale={w.locale} />
        <OpenVote
          eventId={e.id}
          fund={v.fund.name}
          dueDate={e.dueDate}
          today={today}
          cannot={v.cannotOpen}
          locale={w.locale}
        />
      </>
    )
  if (!c) return null
  // Cancelled once closed (D3 v229 5): the votes by entity, kept for the record, no PDF.
  if (c.state === 'cancelled' && closedBeforeCancel(c)) return <VotesByEntity v={v} w={w} />
  if (c.state === 'closed')
    return (
      <>
        <VotesByEntity v={v} w={w} />
        {announced ? (
          <CloseBox e={e} today={today} w={w} />
        ) : (
          // Held: the result stays printable (D3 v228 6, « La boîte garde « Résultat en PDF » »).
          <div className="bo-actions">
            <ResultPdf e={e} w={w} />
          </div>
        )}
      </>
    )
  // Programmed, open or cancelled with the assembly (D3 v228 1, 1 bis, 4): frozen, said so.
  // On the assembly's day with the vote open, when « Marquer comme tenue » comes (v229 3).
  const closesToday = c.state === 'open' && c.closesAt && parisDay(new Date(c.closesAt)) === today
  return (
    <>
      <ResolutionsTable
        eventId={e.id}
        resolutions={v.resolutions}
        editable={false}
        state={c.state}
        neverOpened={c.state === 'cancelled' && !c.started}
        locale={w.locale}
      />
      {closesToday && e.dueDate === today && (
        <p className="bo-sub">
          {w.say('bo.vote.hold.when', { time: w.time(c.closesAt as string) })}
        </p>
      )}
    </>
  )
}

/**
 * « Qui vote » (D3 v145; v228 1, 3): weights and signatories; once opened, who voted, when and by
 * which signatory, never a choice. An example's other holders on one line, marked. With no
 * committed holder, empty, with the sentence of « Ouvrir le vote ».
 */
export function WhoVotes({ v, w }: { v: AssemblyVote; w: Words }) {
  const { say } = w
  // Who voted is read once the vote has started; a vote scheduled for a later day has no voter
  // yet (D3 v228 1 bis draws none).
  const isOpen = v.consultation?.state === 'open' || v.consultation?.state === 'closed'
  const amount = (n: number) => w.money(n, 'EUR', 0)
  const names = (x: AssemblyVote['voters'][number]) => x.signatories.map((s) => s.name).join(', ')
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.vote.who')}</h2>
        {isOpen && (
          <span className="iv-muted">
            {say(singular(voted(v), w.locale) ? 'bo.vote.who.count.one' : 'bo.vote.who.count', {
              n: voted(v),
              of: v.voters.length,
            })}
          </span>
        )}
      </div>
      {v.voters.length === 0 && !v.others ? (
        <p className="iv-note">
          <Icon name="info" />
          <span>
            <b>{say('bo.vote.open.noHolder.title')}</b>{' '}
            {say('bo.vote.open.noHolder.text', { fund: v.fund.name })}
          </span>
        </p>
      ) : (
        <>
          <ul className="bo82v-who">
            {v.voters.map((x) => (
              <li key={x.holderId}>
                <span className="iv-muted">{x.name}</span>
                <span className="bo82v-who__head">
                  <span className="bo82v-who__weight">
                    {say('bo.vote.who.weight', { share: ppmPercent(x.weightPpm, w.locale) })}
                  </span>
                  {isOpen && (
                    <span className={`iv-badge${x.vote ? ' iv-badge--success' : ''}`}>
                      {say(x.vote ? 'bo.vote.who.voted' : 'bo.vote.who.notYet')}
                    </span>
                  )}
                </span>
                <small className="iv-muted">
                  {x.vote
                    ? say('bo.vote.who.votedBy', {
                        date: w.date(x.vote.at),
                        time: w.time(x.vote.at),
                        name: x.vote.by.name,
                        amount: amount(x.commitmentAmount),
                      })
                    : x.signatories.length === 0
                      ? say('bo.vote.who.amount', { amount: amount(x.commitmentAmount) })
                      : isOpen
                        ? say('bo.vote.who.signatory', {
                            names: names(x),
                            amount: amount(x.commitmentAmount),
                          })
                        : say('bo.vote.who.amount.signatory', {
                            amount: amount(x.commitmentAmount),
                            names: names(x),
                          })}
                </small>
              </li>
            ))}
            {v.others && (
              <li>
                <span className="bo82v-who__head">
                  <span className="iv-muted">{say('bo.vote.others')}</span>
                  <DemoTag locale={w.locale} />
                </span>
                <span className="bo82v-who__weight">
                  {say('bo.vote.who.weight', { share: ppmPercent(v.others.weightPpm, w.locale) })}
                </span>
                {v.consultation?.commitmentsTotal != null && (
                  <small className="iv-muted">
                    {say('bo.vote.who.others', {
                      amount: amount(v.consultation.commitmentsTotal),
                    })}
                  </small>
                )}
              </li>
            )}
          </ul>
          <p className="iv-note">
            <Icon name="info" />
            <span>{say(isOpen ? 'bo.vote.who.secret' : 'bo.vote.who.note')}</span>
          </p>
        </>
      )}
    </div>
  )
}

/** « Résultat pondéré des votes » (D3 v145 `BO-82-resultat`; v228 5 with an example). */
export function VoteResult({ v, w }: { v: AssemblyVote; w: Words }) {
  const { say } = w
  const pct = (ppm: number) => ppmPercent(ppm, w.locale)
  return (
    <Region cls="iv-datatable-wrap" by="bo82v-result">
      <table className="iv-datatable">
        <caption id="bo82v-result">
          {say('bo.vote.result')}
          <small>
            {v.consultation?.state === 'cancelled'
              ? say('bo.vote.result.note.cancelled')
              : v.others
                ? say('bo.vote.result.note.example', { share: pct(v.others.weightPpm) })
                : say('bo.vote.result.note')}
          </small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.vote.col.resolution')}</th>
            <th scope="col" className="is-num">
              {say('bo.vote.choice.for')}
            </th>
            <th scope="col" className="is-num">
              {say('bo.vote.choice.against')}
            </th>
            <th scope="col" className="is-num">
              {say('bo.vote.choice.abstain')}
            </th>
            <th scope="col" className="is-num">
              {say('bo.vote.choice.novote')}
            </th>
            <th scope="col">{say('bo.vote.col.majority')}</th>
            <th scope="col">{say('bo.vote.col.outcome')}</th>
          </tr>
        </thead>
        <tbody>
          {v.resolutions.map((r) => (
            <tr key={r.id}>
              <td>
                <b>{say('bo.vote.resolution.title', { n: r.rank, title: r.title })}</b>
              </td>
              <td className="is-num">{r.result ? pct(r.result.for) : ''}</td>
              <td className="is-num">{r.result ? pct(r.result.against) : ''}</td>
              <td className="is-num">{r.result ? pct(r.result.abstain) : ''}</td>
              <td className="is-num">{r.result ? pct(r.result.novote) : ''}</td>
              <td>
                {say(`bo.vote.majority.${r.majority}`)}
                {r.result &&
                  !r.result.adopted &&
                  r.majority === 'simple' &&
                  r.result.for === 500_000 && (
                    <span className="bo-sub">{say('bo.vote.result.half')}</span>
                  )}
              </td>
              <td>
                {r.result && (
                  <span
                    className={`iv-badge ${r.result.adopted ? 'iv-badge--success' : 'iv-badge--error'}`}
                  >
                    {say(r.result.adopted ? 'bo.vote.adopted' : 'bo.vote.rejected')}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Region>
  )
}

/** « Votes par entité » (D3 v145 `BO-82-resultat`; v228 5, the example's « Autres porteurs »). */
function VotesByEntity({ v, w }: { v: AssemblyVote; w: Words }) {
  const { say } = w
  const pct = (ppm: number) => ppmPercent(ppm, w.locale)
  const bp = (n: number) => ppmPercent(n * 100, w.locale)
  const total = v.voters.reduce((s, x) => s + x.weightPpm, 0) + (v.others?.weightPpm ?? 0)
  const weighed = v.consultation?.weighedAt ?? v.consultation?.openedAt
  return (
    <Region cls="iv-datatable-wrap" by="bo82v-entities">
      <table className="iv-datatable">
        <caption id="bo82v-entities">
          {say('bo.vote.byEntity')}
          <small>
            {say('bo.vote.byEntity.note', {
              date: weighed ? w.date(weighed) : '',
            })}
          </small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.vote.col.entity')}</th>
            <th scope="col" className="is-num">
              {say('bo.vote.col.weight')}
            </th>
            {v.resolutions.map((r) => (
              <th scope="col" key={r.id}>
                {say('bo.vote.col.resolutionN', { n: r.rank })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {v.voters.map((x) => (
            <tr key={x.holderId}>
              <td>
                <Link className="iv-link" href={`/investisseurs/${encodeURIComponent(x.holderId)}`}>
                  <b>{x.name}</b>
                </Link>
                <span className="bo-sub">
                  {x.vote
                    ? say('bo.vote.byEntity.by', {
                        name: x.vote.by.name,
                        date: w.date(x.vote.at),
                      })
                    : say('bo.vote.byEntity.none')}
                </span>
              </td>
              <td className="is-num">{pct(x.weightPpm)}</td>
              {v.resolutions.map((r) => {
                const choice = x.choices?.[r.id]
                return (
                  <td key={r.id}>
                    {choice ? (
                      say(`bo.vote.choice.${choice}`)
                    ) : (
                      <span className="iv-muted">{say('bo.vote.choice.novote')}</span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
          {v.others && (
            <tr>
              <td>
                <b>{say('bo.vote.others')}</b> <DemoTag locale={w.locale} />
                <span className="bo-sub">{say('bo.vote.byEntity.others')}</span>
              </td>
              <td className="is-num">{pct(v.others.weightPpm)}</td>
              {v.resolutions.map((r) => {
                const s = v.others?.shares?.[r.id]
                if (!s) return <td key={r.id} />
                const novote = Math.max(
                  0,
                  Math.round((v.others?.weightPpm ?? 0) / 100) -
                    s.forBp -
                    s.againstBp -
                    s.abstainBp,
                )
                return (
                  <td key={r.id}>
                    {say('bo.vote.others.for', { share: bp(s.forBp) })}
                    <span className="bo-sub">
                      {say('bo.vote.others.rest', {
                        against: bp(s.againstBp),
                        abstain: bp(s.abstainBp),
                        novote: bp(novote),
                      })}
                    </span>
                  </td>
                )
              })}
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{say('bo.vote.total')}</th>
            <td className="is-num">
              <b>{pct(total)}</b>
            </td>
            {v.resolutions.map((r) => (
              <td key={r.id} />
            ))}
          </tr>
        </tfoot>
      </table>
    </Region>
  )
}

/**
 * « Clore l'assemblée » with its vote closed (D3 v145 `BO-82-resultat`; v228 6 before the day):
 * « Marquer comme tenue » from the day on, « Résultat en PDF » always.
 */
function CloseBox({ e, today, w }: { e: EventDetail; today: string; w: Words }) {
  const { say } = w
  const past = daysTo(e.dueDate, today) <= 0
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.ev.hold.title')}</h2>
      </div>
      <p>
        {past
          ? say('bo.vote.close.text')
          : say('bo.vote.close.notYet', { date: w.date(e.dueDate) })}
      </p>
      <div className="iv-box__foot bo-actions">
        {past && (
          <form action={holdEvent}>
            <input type="hidden" name="event" value={e.id} />
            <button type="submit" className="iv-button iv-button--primary">
              {say('bo.ev.hold.go')}
            </button>
          </form>
        )}
        <ResultPdf e={e} w={w} />
      </div>
    </div>
  )
}

/** « Résultat en PDF » (D3 v228 7): the back office's document of the recorded votes. */
export function ResultPdf({ e, w }: { e: Pick<EventDetail, 'id'>; w: Words }) {
  return (
    <a
      className="iv-button iv-button--secondary"
      // No `download`: the PDF comes as an attachment; a refusal lands on the page with its reason.
      href={`/operations/echeances/${encodeURIComponent(e.id)}/resultat`}
    >
      <Icon name="download" size="sm" />
      {w.say('bo.vote.pdf')}
    </a>
  )
}

/**
 * The row « Le vote » of « Ce que lisent les porteurs » when an assembly is cancelled with its vote
 * opened (D3 v228 4).
 */
export function CancelledVoteRead({ v, w }: { v: AssemblyVote; w: Words }) {
  // What INV-29 shows: a vote that had started leaves the list; one programmed was never seen.
  return (
    <>
      <dt>{w.say('bo.vote.read.vote')}</dt>
      <dd>
        {w.say(
          !v.consultation?.started
            ? 'bo.vote.read.vote.cancelled.scheduled'
            : closedBeforeCancel(v.consultation)
              ? 'bo.vote.read.vote.cancelled.closed'
              : 'bo.vote.read.vote.cancelled',
        )}
      </dd>
    </>
  )
}

/** « Ce que lisent les porteurs » of an assembly with a vote (D3 v145 `BO-82-resultat`). */
export function VoteReads({ held, w }: { held?: boolean; w: Words }) {
  const { say } = w
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.ev.read.title')}</h2>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        {held ? (
          // D3 v229 4: held, the calendar's « Tenue » and the result since the close.
          <>
            <dt>{say('bo.ev.read.calendar')}</dt>
            <dd>{say('bo.vote.read.calendar.held')}</dd>
            <dt>{say('bo.vote.read.vote')}</dt>
            <dd>{say('bo.vote.read.vote.held')}</dd>
          </>
        ) : (
          <>
            <dt>{say('bo.vote.read.during')}</dt>
            <dd>{say('bo.vote.read.during.text')}</dd>
            <dt>{say('bo.vote.read.after')}</dt>
            <dd>{say('bo.vote.read.after.text')}</dd>
          </>
        )}
        <dt>{say('bo.vote.read.never')}</dt>
        <dd>{say('bo.vote.read.never.text')}</dd>
      </dl>
    </div>
  )
}
