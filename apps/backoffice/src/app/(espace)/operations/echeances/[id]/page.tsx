import {
  DemoTag,
  Icon,
  KeyFacts,
  OwnerBadge,
  StatusBanner,
  StatusTimeline,
  TextArea,
} from '@1vest/ui'
import Link from 'next/link'
import { fundEvent } from '../../../../../lib/event-reads'
import {
  amountLabel,
  byWhom,
  classLabel,
  daysTo,
  type Entitlement,
  type EventDetail,
  parisToday,
  percent,
  sizeLabel,
  titleOf,
  toneOf,
  unitsLabel,
  unitsOf,
  whenLine,
} from '../../../../../lib/events'
import { short, type Words, words } from '../../../../../lib/say'
import { assemblyVote } from '../../../../../lib/vote-reads'
import { type AssemblyVote, opened, singular } from '../../../../../lib/votes'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { UrlDialog } from '../../../_parts/overlay'
import { Region } from '../../../_parts/region'
import { cancelEvent, holdEvent, payEvent } from '../actions'
import { ConfirmForm } from '../confirm-form'
import { stepsOf } from '../steps'
import {
  AssemblyVoteMain,
  CancelledVoteRead,
  cancelVoteLine,
  closedBeforeCancel,
  VoteReads,
  VoteResult,
  voteBadge,
  voteFacts,
  WhoVotes,
} from './vote'
import '../events.css'

export const dynamic = 'force-dynamic'

/**
 * BO-82, one event (D3 v145 `BO-82-confirmation`, `-distribution`, `-appel`, `-assemblee`,
 * `-annulation`, and D3 v153's states, lot 7, #439): its facts; announced, its confirmation (a
 * distribution, a call) or its convocation (an assembly); confirmed, each holder's amount and
 * payment, « Payer la distribution » or the transfers awaited; « Marquer comme tenue » from an
 * assembly's day on (D3 v156: none before it); « Annuler l'échéance », with a reason, until it is paid. Paid, held
 * or cancelled (v153 `-appel-paye`, `-distribution-payee`, `-assemblee-tenue`, `-annulee`): what
 * happened, and what the holders read.
 */
export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const w = await words()
  const { say, locale } = w
  const e = await fundEvent(id)
  const here = `/operations/echeances/${encodeURIComponent(id)}`
  if (!e)
    return (
      <Page>
        <Back w={w} />
        <p role="alert">{say('bo.ev.unavailable.one')}</p>
      </Page>
    )
  const today = parisToday()
  // An assembly's vote (BO-82, D3 v145 `BO-82-resolutions`, `-resultat`; v228, #1199).
  const vote = e.kind === 'assembly' ? await assemblyVote(e.id) : null
  // The vote's sections: once its vote was opened, or while the assembly is announced and its day
  // not past. After its day, a vote can no longer open (its closing is on the day at the latest):
  // the page is the assembly's alone, to mark as held (D3 v156), never a button that fails.
  const voting =
    vote && (opened(vote) || (e.status === 'announced' && daysTo(e.dueDate, today) >= 0))
      ? vote
      : null
  const closedVote = voting?.consultation?.state === 'closed' ? voting : null
  // D3 v228 4: an assembly cancelled with its vote opened.
  const cancelledVote =
    e.status === 'cancelled' && voting?.consultation?.state === 'cancelled' && opened(voting)
      ? voting
      : null
  const keptVote =
    cancelledVote?.consultation && closedBeforeCancel(cancelledVote.consultation)
      ? cancelledVote
      : null
  // An assembly is held from its day on (`core` refuses before it); D3 v156 draws no « Clore »
  // box before that day.
  const past = daysTo(e.dueDate, today) <= 0
  // A payment that left or was matched holds the event: `core` refuses its cancellation.
  const moved = e.entitlements.some(
    (l) => l.payment && ['sent', 'matched', 'received'].includes(l.payment.status),
  )
  const cancellable = (e.status === 'announced' || e.status === 'confirmed') && !moved
  const confirming = e.status === 'announced' && e.kind !== 'assembly'
  // An assembly is the middle office's to act on: its draft vote, or, from its day, « Marquer
  // comme tenue » once its vote (if any) is closed; a vote still open asks nothing of it.
  const mine =
    (e.status === 'announced' &&
      (e.kind !== 'assembly' ||
        (past && voting?.consultation?.state !== 'open') ||
        (voting !== null && !opened(voting)))) ||
    (e.status === 'confirmed' && e.kind === 'distribution')
  return (
    <Page>
      <Outcome query={query} w={w} />
      <Back w={w}>
        {cancellable && (
          <div className="bo-actions">
            <Link
              className="iv-button iv-button--secondary"
              href={`${here}?annuler=1`}
              scroll={false}
            >
              {say('bo.ev.cancel')}
            </Link>
          </div>
        )}
      </Back>
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title" data-page-title="">
            {titleOf(e, w)}
          </h2>
          {e.example && <DemoTag locale={locale} />}
          {/* D3 v228 1, 1 bis, 6: the vote's badge stands in for « Annoncée » while it leads. */}
          {voteBadge(voting, past, w) ?? (
            <span className={`iv-badge ${toneOf(e.status)}`.trim()}>
              {say(`bo.ev.status.${e.status}`)}
            </span>
          )}
          {mine && <OwnerBadge owner="me" locale={locale} />}
        </div>
        <Facts e={e} vote={voting} today={today} w={w} />
      </div>
      {confirming ? (
        <ConfirmForm
          event={{
            id: e.id,
            kind: e.kind as 'distribution' | 'capital_call',
            fundId: e.fund.id,
            shareClassId: e.shareClass?.id ?? '',
            dueDate: e.dueDate,
          }}
          notice={e.notice ? { id: e.notice.id, title: e.notice.title } : null}
          noticeTitle={say(`bo.ev.a.notice.title.${e.kind}`, { date: w.date(e.dueDate) })}
          announced={e.amount ? { typed: typedOf(e.amount, locale), on: e.announcedOn } : null}
          today={today}
          locale={locale}
        />
      ) : (
        <>
          {e.kind === 'capital_call' && <LateBanner e={e} w={w} />}
          {/* D3 v145 `BO-82-resultat`: the weighted result across the page, above its columns. */}
          {/* v229 5: cancelled once closed, the result kept for the record, said so. */}
          {(closedVote ?? keptVote) && (
            <VoteResult v={(closedVote ?? keptVote) as AssemblyVote} w={w} />
          )}
          <div className="iv-pagecols">
            <div className="iv-pagecols__main">
              {/* D3 v228 4: cancelled with its vote opened, the reason above the resolutions. */}
              {cancelledVote && <CancelReason e={e} w={w} />}
              {e.kind === 'assembly' ? (
                <Assembly e={e} vote={voting} past={past} today={today} w={w} />
              ) : e.entitlements.length > 0 ? (
                e.kind === 'distribution' ? (
                  <Distribution e={e} w={w} />
                ) : (
                  <Call e={e} here={here} chosen={one(query.porteur)} today={today} w={w} />
                )
              ) : null}
              {e.status === 'cancelled' &&
                (cancelledVote ? <CancelledNote e={e} w={w} /> : <Cancelled e={e} w={w} />)}
            </div>
            <aside className="iv-pagecols__side" aria-label={say('bo.ev.track.label')}>
              {cancelledVote && <CancelledReads e={e} vote={cancelledVote} w={w} />}
              {/* D3 v228 1 bis: before its day, no « Qui vote » (the weights are read that day). */}
              {voting &&
                !closedVote &&
                !cancelledVote &&
                voting.consultation?.state !== 'upcoming' && <WhoVotes v={voting} w={w} />}
              <div className="iv-box">
                <div className="iv-box__head">
                  <h2 className="iv-box__title">{say('bo.ev.track')}</h2>
                </div>
                <StatusTimeline flat steps={stepsOf(e, today, w, voting)} locale={locale} />
              </div>
              {closedVote && <VoteReads held={e.status === 'held'} w={w} />}
              {e.status !== 'cancelled' && e.kind !== 'assembly' && e.entitlements.length > 0 && (
                <Reads e={e} chosen={one(query.porteur)} w={w} />
              )}
            </aside>
          </div>
        </>
      )}
      {cancellable && one(query.annuler) === '1' && (
        <CancelDialog e={e} vote={voting} here={here} w={w} />
      )}
    </Page>
  )
}

function Back({ w, children }: { w: Words; children?: React.ReactNode }) {
  return (
    <div className="bo-head">
      <Link className="iv-link iv-link--back" href="/operations/echeances">
        <Icon name="chevron-left" />
        {w.say('bo.ev.back')}
      </Link>
      {children}
    </div>
  )
}

/** « Le 02/11/2026 », « Par vous » or « Par Sarah B. ». */
function announcedFact(e: EventDetail, w: Words) {
  const by = byWhom(e.createdBy, w, short)
  return {
    label: w.say('bo.ev.fact.announced'),
    value: w.say('bo.ev.fact.announced.on', { date: w.date(e.announcedOn) }),
    sub:
      by === 'me'
        ? w.say('bo.ev.fact.by.me')
        : by
          ? w.say('bo.ev.fact.by', { name: by })
          : undefined,
  }
}

function Facts({
  e,
  vote,
  today,
  w,
}: {
  e: EventDetail
  vote: AssemblyVote | null
  today: string
  w: Words
}) {
  const { say } = w
  const head: Parameters<typeof KeyFacts>[0]['facts'] = [
    { label: say('bo.ev.fact.fund'), value: e.fund.name, sub: classLabel(e, w) },
    {
      label: say(`bo.ev.fact.due.${e.kind}`),
      value: w.date(e.dueDate),
      sub: dueSub(e, today, w),
    },
  ]
  // An assembly with a vote (D3 v145 `BO-82-resolutions`, `-resultat`): « Vote », then
  // « Porteurs » or « Participation »; held or cancelled, its end in place of the second.
  if (vote) {
    const [voteFact, second] = voteFacts(vote, w)
    const end =
      e.status === 'cancelled'
        ? closingFact(say('bo.ev.fact.cancelled'), e.cancelledAt, e.cancelledBy, w)
        : e.status === 'held'
          ? heldFact(e, w)
          : second
    return (
      <div className="bo-ev__facts">
        <KeyFacts facts={[...head, ...(voteFact ? [voteFact] : []), ...(end ? [end] : [])]} />
      </div>
    )
  }
  const facts: Parameters<typeof KeyFacts>[0]['facts'] = [
    ...head,
    {
      label: say('bo.ev.fact.amount'),
      // D3 v153 `BO-82-annulee`: a date cancelled before its confirmation, « Jamais confirmé ».
      value:
        e.status === 'cancelled' && !e.confirmedAt && e.kind !== 'assembly'
          ? say('bo.ev.amount.neverConfirmed')
          : amountLabel(e, w, 'bo.ev.amount.short'),
      // `BO-82-echeance-etats` 2: an amount given at the announcement, still to confirm.
      sub:
        e.status === 'announced' && e.amount && e.kind !== 'assembly'
          ? say('bo.ev.fact.amount.announced')
          : undefined,
    },
  ]
  if (e.status === 'cancelled') {
    facts.push(closingFact(say('bo.ev.fact.cancelled'), e.cancelledAt, e.cancelledBy, w))
  } else if (e.status === 'held') {
    facts.push(heldFact(e, w))
  } else if (e.kind !== 'assembly' && e.entitlements.length > 0 && e.total !== null) {
    const units = e.entitlements.reduce(
      (s, l) => s + unitsOf(l.unitsScaled, l.shareClass?.unitDecimals ?? null),
      0,
    )
    const matched = e.entitlements
      .filter((l) => l.payment?.status === 'matched')
      .reduce((s, l) => s + l.amount, 0)
    facts.push({
      label: say(`bo.ev.fact.total.${e.kind}`),
      value: w.money(e.total),
      sub:
        e.kind === 'distribution'
          ? say(e.concerned === 1 ? 'bo.ev.fact.total.holders.one' : 'bo.ev.fact.total.holders', {
              holders: e.concerned,
              units: unitsLabel(units, w),
            })
          : matched === e.total && e.total > 0
            ? say('bo.ev.fact.total.matched.all')
            : say('bo.ev.fact.total.matched', { amount: w.money(matched) }),
    })
  } else {
    facts.push(announcedFact(e, w))
  }
  return (
    <div className="bo-ev__facts">
      <KeyFacts facts={facts} />
    </div>
  )
}

/**
 * Under the date: « Dans 22 jours » once confirmed, « Il y a 2 jours » for an assembly, « Payée ce
 * jour-là » for a paid distribution, « Rien n'a été payé » for a cancelled date (D3 v145, v153).
 */
function dueSub(e: EventDetail, today: string, w: Words) {
  // A cancelled assembly « N'aura pas lieu » (D3 v228 4); a cancelled payment, nothing was paid.
  if (e.status === 'cancelled')
    // D3 v229 5: cancelled once its day had passed, « Pas tenue ».
    return w.say(
      e.kind !== 'assembly'
        ? 'bo.ev.fact.due.nothingPaid'
        : e.dueDate < today
          ? 'bo.ev.fact.due.notHeld'
          : 'bo.ev.fact.due.wontHappen',
    )
  if (e.status === 'paid' && e.kind === 'distribution' && e.closedAt) {
    const paid = parisDay(e.closedAt)
    return paid === e.dueDate
      ? w.say('bo.ev.fact.due.paid.sameDay')
      : w.say('bo.ev.fact.due.paid.on', { date: w.date(e.closedAt) })
  }
  if (e.status === 'confirmed' || e.kind === 'assembly') return whenLine(e, today, w)
  return undefined
}

/** « Annulée. Le 26/10/2026. Par Sarah B. », or « Par vous ». */
function closingFact(label: string, at: string | null, who: EventDetail['createdBy'], w: Words) {
  const by = byWhom(who, w, short)
  return {
    label,
    value: at ? w.say('bo.ev.fact.announced.on', { date: w.date(at) }) : '',
    sub:
      by === 'me'
        ? w.say('bo.ev.fact.by.me')
        : by
          ? w.say('bo.ev.fact.by', { name: by })
          : undefined,
  }
}

/** « Tenue. Le 10/11/2026. Marquée le 12/11/2026, par vous » (D3 v153 `BO-82-assemblee-tenue`). */
function heldFact(e: EventDetail, w: Words) {
  const by = byWhom(e.closedBy, w, short)
  const date = e.closedAt ? w.date(e.closedAt) : ''
  return {
    label: w.say('bo.ev.fact.held'),
    value: w.say('bo.ev.fact.held.on', { date: w.date(e.dueDate) }),
    sub: !date
      ? undefined
      : by === 'me'
        ? w.say('bo.ev.fact.held.marked.me', { date })
        : by
          ? w.say('bo.ev.fact.held.marked.by', { date, name: by })
          : w.say('bo.ev.fact.held.marked', { date }),
  }
}

/** The day an instant falls on in Paris, `YYYY-MM-DD`. */
function parisDay(at: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(at))
}

/** An amount as the field takes it: « 100,00 », « 15 » (% of each commitment). */
function typedOf(amount: NonNullable<EventDetail['amount']>, locale: string) {
  const n = amount.basis === 'per_unit' ? Number(amount.perUnit) : amount.commitmentShareBp / 100
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    useGrouping: false,
    minimumFractionDigits: amount.basis === 'per_unit' ? 2 : 0,
    maximumFractionDigits: amount.basis === 'per_unit' ? 6 : 2,
  }).format(n)
}

/** « 1 paiement en retard » over a call's table (D3 v145 `BO-82-appel`). */
function LateBanner({ e, w }: { e: EventDetail; w: Words }) {
  const late = e.entitlements.filter((l) => l.payment?.late)
  const first = late[0]
  if (!first) return null
  const { say } = w
  return (
    <StatusBanner
      tone="warning"
      wide
      title={say(late.length === 1 ? 'bo.ev.line.late.one' : 'bo.ev.line.late', { n: late.length })}
      locale={w.locale}
    >
      {late.length === 1
        ? say('bo.ev.late.body', {
            name: first.holder.name,
            amount: w.money(first.amount),
            date: w.date(e.dueDate),
          })
        : say('bo.ev.late.body.many', { n: late.length, date: w.date(e.dueDate) })}
    </StatusBanner>
  )
}

function payBadge(e: EventDetail, l: Entitlement, today: string, w: Words) {
  const { say } = w
  const p = l.payment
  if (!p) return { tone: '', label: '', sub: '' }
  if (p.status === 'cancelled')
    return { tone: 'iv-badge--plain', label: say('bo.ev.pay.cancelled'), sub: '' }
  if (p.status === 'sent')
    return {
      tone: 'iv-badge--success',
      label: say('bo.ev.pay.sent'),
      sub: p.settledAt ? say('bo.ev.pay.sent.on', { date: w.date(p.settledAt) }) : '',
    }
  if (p.status === 'matched') {
    // D3 v153 `BO-82-appel-paye`: « Virement reçu le 16/11/2026, 11 jours après la date limite ».
    const after = p.settledAt ? -daysTo(e.dueDate, parisDay(p.settledAt)) : 0
    return {
      tone: 'iv-badge--success',
      label: say('bo.ev.pay.matched'),
      sub: !p.settledAt
        ? ''
        : after > 0
          ? say(after === 1 ? 'bo.ev.pay.received.late.one' : 'bo.ev.pay.received.late', {
              date: w.date(p.settledAt),
              n: after,
            })
          : say('bo.ev.pay.received.on', { date: w.date(p.settledAt) }),
    }
  }
  if (e.kind === 'distribution')
    return { tone: '', label: say('bo.ev.pay.expected.distribution'), sub: '' }
  if (p.late) {
    const n = -daysTo(e.dueDate, today)
    return {
      tone: 'iv-badge--warning',
      label: say('bo.ev.pay.late'),
      sub: say(n === 1 ? 'bo.ev.pay.awaited.late.one' : 'bo.ev.pay.awaited.late', { n }),
    }
  }
  return {
    tone: '',
    label: say('bo.ev.pay.expected.capital_call'),
    sub: say('bo.ev.pay.awaited', { date: w.date(e.dueDate) }),
  }
}

function Distribution({ e, w }: { e: EventDetail; w: Words }) {
  const { say } = w
  const today = parisToday()
  const units = (l: Entitlement) => unitsOf(l.unitsScaled, l.shareClass?.unitDecimals ?? null)
  const toSend = e.entitlements.filter((l) => l.payment?.status === 'expected').length
  const sent = e.entitlements.filter((l) => l.payment?.status === 'sent').length
  return (
    <>
      <Region cls="iv-datatable-wrap" by="bo82d-droits">
        <table className="iv-datatable">
          <caption id="bo82d-droits">
            {say('bo.ev.entitled.distribution')}
            {e.confirmedAt && (
              <small>
                {say('bo.ev.entitled.distribution.note', { date: w.date(e.confirmedAt) })}
              </small>
            )}
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.ev.col.holder')}</th>
              <th scope="col" className="is-num">
                {say('bo.ev.col.units')}
              </th>
              <th scope="col" className="is-num">
                {say('bo.ev.col.toReceive')}
              </th>
              <th scope="col">{say('bo.ev.col.payment')}</th>
              <th scope="col">{say('bo.ev.col.notice')}</th>
            </tr>
          </thead>
          <tbody>
            {e.entitlements.map((l) => {
              const badge = payBadge(e, l, today, w)
              return (
                <tr key={l.id}>
                  <td>
                    <Link
                      className="iv-link"
                      href={`/investisseurs/${encodeURIComponent(l.holder.id)}`}
                    >
                      <b>{l.holder.name}</b>
                    </Link>
                    <span className="bo-sub">{adviserLine(l, w)}</span>
                  </td>
                  <td className="is-num">{unitsLabel(units(l), w)}</td>
                  <td className="is-num">{w.money(l.amount, l.currency)}</td>
                  <td>
                    <span className={`iv-badge ${badge.tone}`.trim()}>{badge.label}</span>
                    {badge.sub && <span className="bo-sub">{badge.sub}</span>}
                  </td>
                  <td>
                    {l.noticeId ? (
                      <a
                        aria-haspopup="dialog"
                        className="iv-link"
                        href={`/piece/${encodeURIComponent(l.noticeId)}`}
                      >
                        {say('bo.ev.see')}
                        <span className="iv-sr">
                          {say('bo.ev.see.notice', { name: l.holder.name })}
                        </span>
                      </a>
                    ) : (
                      // D3 v156 13: « Aucun », in grey.
                      <span className="iv-muted">{say('bo.ev.notice.none')}</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{say('bo.ev.total')}</th>
              <td className="is-num">
                {unitsLabel(
                  e.entitlements.reduce((s, l) => s + units(l), 0),
                  w,
                )}
              </td>
              <td className="is-num">{w.money(e.total)}</td>
              <td>{e.status === 'paid' && countOf('bo.ev.pay.count.sent', sent, w)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </Region>
      {e.status === 'confirmed' && toSend > 0 && (
        <div className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{say('bo.ev.payBox.title')}</h2>
          </div>
          <p>{say(toSend === 1 ? 'bo.ev.payBox.text.one' : 'bo.ev.payBox.text', { n: toSend })}</p>
          <div className="iv-box__foot">
            <form id="bo82-payer" action={payEvent}>
              <input type="hidden" name="event" value={e.id} />
              <button type="submit" className="iv-button iv-button--primary">
                {say('bo.ev.payBox.go')}
              </button>
            </form>
            <p className="iv-note bo-ev__paynote">
              <Icon name="info" />
              <span>{say('bo.ev.payBox.note')}</span>
            </p>
          </div>
        </div>
      )}
    </>
  )
}

/** « Julien Abadie, Hélianthe Patrimoine », « Sans conseiller ». */
function adviserLine(l: Pick<Entitlement, 'adviser' | 'firm'>, w: Words) {
  if (!l.adviser) return w.say('bo.ev.adviser.none')
  return l.firm
    ? w.say('bo.ev.adviser.line', { adviser: l.adviser.name, firm: l.firm.name })
    : l.adviser.name
}

/** The holder « Ce que lit … » speaks of: the one chosen, or the first late, or the first. */
function chosenOf(e: EventDetail, chosen: string | undefined) {
  return (
    e.entitlements.find((l) => l.holder.id === chosen) ??
    e.entitlements.find((l) => l.payment?.late) ??
    e.entitlements[0]
  )
}

function Call({
  e,
  here,
  chosen,
  today,
  w,
}: {
  e: EventDetail
  here: string
  chosen: string | undefined
  today: string
  w: Words
}) {
  const { say } = w
  const current = chosenOf(e, chosen)
  const settled = e.entitlements.filter((l) => l.payment?.status === 'matched').length
  return (
    <>
      <Region cls="iv-datatable-wrap" by="bo82p-droits">
        <table className="iv-datatable">
          <caption id="bo82p-droits">
            {say('bo.ev.entitled.capital_call')}
            {e.confirmedAt && e.amount?.basis === 'commitment_share' && (
              <small>
                {say('bo.ev.entitled.capital_call.note', {
                  date: w.date(e.confirmedAt),
                  pct: percent(e.amount.commitmentShareBp, w),
                })}
              </small>
            )}
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.ev.col.holder')}</th>
              <th scope="col" className="is-num">
                {say('bo.ev.col.commitment')}
              </th>
              <th scope="col" className="is-num">
                {say('bo.ev.col.called')}
              </th>
              <th scope="col" style={{ width: 236 }}>
                {say('bo.ev.col.payment')}
              </th>
            </tr>
          </thead>
          <tbody>
            {e.entitlements.map((l) => {
              const badge = payBadge(e, l, today, w)
              const open = current?.id === l.id
              return (
                <tr key={l.id} aria-current={open || undefined}>
                  <td>
                    <Link
                      className="iv-link"
                      href={`${here}?porteur=${encodeURIComponent(l.holder.id)}`}
                      aria-expanded={open}
                      scroll={false}
                    >
                      {l.holder.name}
                    </Link>
                    <span className="bo-sub">{l.group?.name ?? say('bo.ev.group.none')}</span>
                  </td>
                  <td className="is-num">{w.money(l.commitmentAmount, l.currency, 0)}</td>
                  <td className="is-num">{w.money(l.amount, l.currency)}</td>
                  <td>
                    <span className={`iv-badge ${badge.tone}`.trim()}>{badge.label}</span>
                    {badge.sub && <span className="bo-sub">{badge.sub}</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{say('bo.ev.total')}</th>
              <td className="is-num">
                {w.money(
                  e.entitlements.reduce((s, l) => s + (l.commitmentAmount ?? 0), 0),
                  'EUR',
                  0,
                )}
              </td>
              <td className="is-num">{w.money(e.total)}</td>
              <td>
                {e.status === 'paid'
                  ? countOf('bo.ev.pay.count.matched', settled, w)
                  : say(
                      settled === 0
                        ? 'bo.ev.pay.count.none'
                        : settled === 1
                          ? 'bo.ev.pay.count.one'
                          : 'bo.ev.pay.count',
                      {
                        n: settled,
                        of: e.entitlements.length,
                      },
                    )}
              </td>
            </tr>
          </tfoot>
        </table>
      </Region>
      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.ev.call.note')}</span>
      </p>
    </>
  )
}

function Assembly({
  e,
  vote,
  past,
  today,
  w,
}: {
  e: EventDetail
  vote: AssemblyVote | null
  past: boolean
  today: string
  w: Words
}) {
  const { say } = w
  const notice = e.notice
  const by = notice ? byWhom(notice.uploadedBy, w, short) : null
  const size = notice ? sizeLabel(notice.sizeBytes, w) : ''
  // D3 v228 `BO-82-resultat`: once closed, the result and the votes by entity come first; the
  // convocation follows them.
  const noticeLast =
    vote?.consultation?.state === 'closed' ||
    (vote?.consultation?.state === 'cancelled' && closedBeforeCancel(vote.consultation))
  const card = notice && (
    <div className="iv-box">
      <div className="iv-docrow">
        <span className="iv-docrow__icon">
          <Icon name="document" />
        </span>
        <span className="iv-docrow__text">
          <span className="iv-docrow__title">{notice.title}</span>
          <span className="iv-docrow__meta">
            {by === 'me'
              ? say('bo.ev.doc.meta.me', { size, date: w.date(notice.uploadedAt) })
              : by
                ? say('bo.ev.doc.meta.by', { size, date: w.date(notice.uploadedAt), name: by })
                : say('bo.ev.doc.meta', { size, date: w.date(notice.uploadedAt) })}
          </span>
        </span>
        {/* The row's own download (D3 BO-41-visionneuse keeps it): saved without opening. */}
        <a
          className="iv-iconbtn"
          href={`/piece/${encodeURIComponent(notice.id)}`}
          download
          aria-label={say('bo.ev.doc.download', { title: notice.title, size })}
        >
          <Icon name="download" />
        </a>
      </div>
    </div>
  )
  return (
    <>
      {!noticeLast && card}
      {vote && <AssemblyVoteMain e={e} v={vote} today={today} w={w} />}
      {noticeLast && card}
      {e.convoked.length > 0 && !(vote && opened(vote)) && (
        <Region cls="iv-datatable-wrap" by="bo82s-porteurs">
          <table className="iv-datatable">
            <caption id="bo82s-porteurs">
              {say('bo.ev.convoked')}
              <small>
                {say(
                  // D3 v156 11: without a convocation, the caption says none was filed.
                  e.status === 'held'
                    ? notice
                      ? 'bo.ev.convoked.note.held'
                      : 'bo.ev.convoked.note.held.noNotice'
                    : notice
                      ? 'bo.ev.convoked.note'
                      : 'bo.ev.convoked.note.noNotice',
                )}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col">{say('bo.ev.col.holder')}</th>
                <th scope="col">{say('bo.ev.col.group')}</th>
                <th scope="col">{say('bo.ev.col.told')}</th>
              </tr>
            </thead>
            <tbody>
              {e.convoked.map((c) => (
                <tr key={c.holder.id}>
                  <td>
                    <Link
                      className="iv-link"
                      href={`/investisseurs/${encodeURIComponent(c.holder.id)}`}
                    >
                      <b>{c.holder.name}</b>
                    </Link>
                  </td>
                  <td>
                    {c.group ? (
                      c.group.name
                    ) : (
                      <span className="iv-muted">{say('bo.ev.group.none')}</span>
                    )}
                  </td>
                  <td>
                    {c.toldAt ? (
                      say('bo.ev.told.on', { date: w.date(c.toldAt) })
                    ) : (
                      <span className="iv-muted">{say('bo.ev.told.not')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Region>
      )}
      {/* A vote opened is closed first; once closed, its own box holds the assembly. */}
      {e.status === 'announced' && past && !(vote && opened(vote)) && (
        <div className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{say('bo.ev.hold.title')}</h2>
          </div>
          {/* On the day itself the date has not passed yet: the box says so. */}
          <p>{say(daysTo(e.dueDate, today) === 0 ? 'bo.ev.hold.text.today' : 'bo.ev.hold.text')}</p>
          <div className="iv-box__foot">
            <form action={holdEvent}>
              <input type="hidden" name="event" value={e.id} />
              <button type="submit" className="iv-button iv-button--primary">
                {say('bo.ev.hold.go')}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

/** « Ce que lisent les porteurs », or a call's « Ce que lit … » for one holder. */
function Reads({ e, chosen, w }: { e: EventDetail; chosen: string | undefined; w: Words }) {
  const { say } = w
  const date = w.date(e.dueDate)
  if (e.kind === 'distribution')
    return (
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.ev.read.title')}</h2>
        </div>
        <dl className="iv-kv iv-kv--stacked">
          <dt>{say('bo.ev.read.calendar')}</dt>
          <dd>
            {e.status === 'paid' && e.closedAt
              ? say('bo.ev.read.calendar.distribution.paid', { date: w.date(e.closedAt) })
              : say('bo.ev.read.calendar.distribution', { date })}
          </dd>
          {e.status === 'paid' && (
            <>
              <dt>{say('bo.ev.read.portfolio')}</dt>
              <dd>{say('bo.ev.read.portfolio.distribution')}</dd>
            </>
          )}
          <dt>{say('bo.ev.read.documents')}</dt>
          {/* D3 v156 13: « Dans leurs documents : aucun avis » when none is filed. */}
          <dd>
            {say(
              e.noticesFiled === 0
                ? 'bo.ev.read.documents.none'
                : 'bo.ev.read.documents.distribution',
            )}
          </dd>
          <dt>{say('bo.ev.read.advisers')}</dt>
          <dd>{say('bo.ev.read.advisers.text')}</dd>
        </dl>
      </div>
    )
  const l = chosenOf(e, chosen)
  if (!l) return null
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.ev.read.title.one', { name: l.holder.name })}</h2>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        <dt>{say('bo.ev.read.calendar.one')}</dt>
        <dd>
          {l.payment?.status === 'matched' && l.payment.settledAt
            ? say('bo.ev.read.calendar.capital_call.paid', { date: w.date(l.payment.settledAt) })
            : say('bo.ev.read.calendar.capital_call', { date })}
        </dd>
        <dt>{say('bo.ev.read.documents.one')}</dt>
        <dd>
          {say(l.noticeId ? 'bo.ev.read.documents.capital_call' : 'bo.ev.read.documents.none')}
          {l.noticeId && (
            <>
              {' '}
              <a
                aria-haspopup="dialog"
                className="iv-link"
                href={`/piece/${encodeURIComponent(l.noticeId)}`}
              >
                {say('bo.ev.read.see')}
              </a>
            </>
          )}
        </dd>
      </dl>
    </div>
  )
}

/** « 4 paiements envoyés », « 1 paiement rapproché ». */
function countOf(key: string, n: number, w: Words) {
  return w.say(n === 1 ? `${key}.one` : key, { n })
}

/**
 * « Motif de l'annulation » (D3 v153 `BO-82-annulee`): read in the back office only, who wrote it
 * and when; then that a cancelled date has no action left.
 */
function Cancelled({ e, w }: { e: EventDetail; w: Words }) {
  return (
    <>
      <CancelReason e={e} w={w} />
      <CancelledReads e={e} w={w} />
      <CancelledNote e={e} w={w} />
    </>
  )
}

function CancelledNote({ e, w }: { e: EventDetail; w: Words }) {
  return (
    <p className="iv-note">
      <Icon name="info" />
      <span>{w.say(`bo.ev.cancelled.final.${e.kind}`)}</span>
    </p>
  )
}

/** « Motif de l'annulation », read in the back office only (D3 v145 `BO-82-annulee`). */
function CancelReason({ e, w }: { e: EventDetail; w: Words }) {
  const { say } = w
  const by = e.cancelledBy?.name ? short(e.cancelledBy.name) : null
  const at = e.cancelledAt
  return (
    <>
      {e.cancelReason && (
        <div className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{say('bo.ev.cancelled.reason')}</h2>
            {/* An assembly's reason is read in INV-29 (D1 v57 `AssembleesVotesEtats` 5). */}
            <span className="iv-muted">
              {say(
                e.kind === 'assembly'
                  ? 'bo.ev.cancelled.readByHolders'
                  : 'bo.ev.cancelled.staffOnly',
              )}
            </span>
          </div>
          <div className="bo-stack">
            <div className="bo-subcard">
              <p>{e.cancelReason}</p>
            </div>
            {at && (
              <p className="iv-muted">
                {by
                  ? say('bo.ev.cancelled.written.by', {
                      name: by,
                      date: w.date(at),
                      time: w.time(at),
                    })
                  : say('bo.ev.cancelled.written', { date: w.date(at), time: w.time(at) })}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  )
}

/**
 * « Ce que lisent les porteurs » of a cancelled date: its state, and the message they got; with a
 * vote opened, its closing (D3 v228 4).
 */
function CancelledReads({ e, vote, w }: { e: EventDetail; vote?: AssemblyVote; w: Words }) {
  const { say } = w
  const n = e.concerned
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.ev.read.title')}</h2>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        <dt>{say(e.kind === 'assembly' ? 'bo.ev.read.assemblies' : 'bo.ev.read.calendar')}</dt>
        <dd>
          {say(
            e.kind === 'assembly'
              ? 'bo.ev.read.calendar.cancelled.assembly'
              : 'bo.ev.read.calendar.cancelled',
            { date: w.date(e.dueDate) },
          )}
        </dd>
        {vote && <CancelledVoteRead v={vote} w={w} />}
        {e.cancelledAt && n > 0 && (
          <>
            <dt>{say('bo.ev.read.message')}</dt>
            <dd>
              {say(
                e.kind === 'assembly'
                  ? n === 1
                    ? 'bo.ev.read.message.cancelled.assembly.one'
                    : 'bo.ev.read.message.cancelled.assembly'
                  : n === 1
                    ? 'bo.ev.read.message.cancelled.one'
                    : 'bo.ev.read.message.cancelled',
                { date: w.date(e.cancelledAt), n },
              )}
            </dd>
          </>
        )}
      </dl>
    </div>
  )
}

/** « Annuler l'échéance » (D3 v145 `BO-82-annulation`): what it undoes, and the reason. */
function CancelDialog({
  e,
  vote,
  here,
  w,
}: {
  e: EventDetail
  vote: AssemblyVote | null
  here: string
  w: Words
}) {
  const { say, locale } = w
  const payments = e.entitlements.filter((l) => l.payment?.status === 'expected').length
  const holders = e.concerned
  return (
    <UrlDialog
      close={here}
      title={say('bo.ev.cancel')}
      form="bo82-annuler"
      submit={say('bo.ev.cancel')}
      cancel={say('bo.ev.x.keep')}
      needs={{ name: 'reason', missing: say('bo.ev.x.reason.missing') }}
      danger
      wide
      locale={locale}
    >
      <form id="bo82-annuler" action={cancelEvent} className="bo-stack">
        <input type="hidden" name="event" value={e.id} />
        <p>
          {say('bo.ev.x.summary', {
            title: titleOf(e, w),
            fund: e.fund.name,
            class: lowerFirst(classLabel(e, w), locale),
            amount: amountLabel(e, w),
            holders: say(holders === 1 ? 'bo.ev.x.holders.one' : 'bo.ev.x.holders', { n: holders }),
          })}
        </p>
        <dl className="iv-kv">
          <dt>{say('bo.ev.x.payments')}</dt>
          <dd>
            {payments > 0
              ? say(
                  `bo.ev.x.payments.${e.kind === 'capital_call' ? 'capital_call' : 'distribution'}`,
                  {
                    n: payments,
                  },
                )
              : say('bo.ev.x.payments.none')}
          </dd>
          {/* D3 v228 4: an opened vote closes with the assembly, its votes not counted. */}
          {vote && opened(vote) && (
            <>
              <dt>{say('bo.vote.fact')}</dt>
              <dd>{cancelVoteLine(vote, w)}</dd>
            </>
          )}
          <dt>{say('bo.ev.x.calendar')}</dt>
          <dd>
            {say(
              e.kind === 'assembly' ? 'bo.ev.x.calendar.text.assembly' : 'bo.ev.x.calendar.text',
            )}
          </dd>
          <dt>{say('bo.ev.x.message')}</dt>
          <dd>{say('bo.ev.x.message.text')}</dd>
        </dl>
        <TextArea
          name="reason"
          label={say('bo.ev.x.reason')}
          help={say('bo.ev.x.reason.help')}
          rows={3}
          locale={locale}
        />
        <p className="iv-note">
          <Icon name="warning" />
          <span>{say('bo.ev.x.warning')}</span>
        </p>
      </form>
    </UrlDialog>
  )
}

/** « part A », « toutes les parts »: a class inside a sentence keeps its code's case. */
function lowerFirst(text: string, locale: string) {
  return text.charAt(0).toLocaleLowerCase(locale) + text.slice(1)
}
