import {
  Badge,
  Check,
  EmptyState,
  Icon,
  OwnerBadge,
  Select,
  StatusBanner,
  StatusTimeline,
  TextArea,
  type TimelineStep,
} from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { bo } from '../../../../lib/core'
import {
  type AdviserRequest,
  advisersLine,
  aroundLink,
  CLOSE_REASONS,
  canPropose,
  closeReasonLabel,
  declinedFirm,
  emailedAt,
  followUp,
  fromKeys,
  genderKey,
  maskedAddress,
  ofName,
  proposalMessage,
  relationBadge,
} from '../../../../lib/relations'
import { short, type Words, words } from '../../../../lib/say'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { HeadActions } from '../../_parts/head'
import { UrlDialog } from '../../_parts/overlay'
import { closeRelation } from '../actions'
import { type FirmChoice, ProposeForm } from './propose'

export const dynamic = 'force-dynamic'

/**
 * BO-25-relation (D3 v98 `BO-25-relation`, `-proposee`, `-clore`): a direct client's request to
 * meet an adviser, opened from the sales queue. Sales proposes a partner firm whose agreement
 * opens the class and one of its advisers, with a message from the template, or closes the
 * request « sans suite » with a reason. Once proposed, the page shows the e-mail sent and the
 * follow-up. `core` serves the request (#253); a request it does not serve is not found.
 */
export default async function AdviserRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const answer = await bo.adviserRequestAnswer(id)
  if (answer.status === 404) notFound()
  if (answer.status !== 200) {
    // Refused, or `core` does not answer: the request may exist, so the page says it is not
    // available rather than not found.
    return (
      <Page title={say('bo.rel.back')}>
        <div className="bo-head">
          <Link className="iv-link iv-link--back" href="/">
            <Icon name="chevron-left" />
            {say('bo.rel.back')}
          </Link>
        </div>
        <EmptyState icon="info" title={say('bo.rel.unavailable')} headingLevel="h2" box />
      </Page>
    )
  }
  const request = answer.body
  const g = genderKey(request.holder.gender)
  const here = `/mises-en-relation/${encodeURIComponent(id)}`
  const open = canPropose(request.status)
  const closed = request.status === 'closed' && request.closure
  const proposed = request.proposal && !open && !closed
  const declined = declinedFirm(request)
  const noFirm = open && request.firms.length === 0
  const justProposed = one(query.fait) === 'relation.proposed'
  const accepted = acceptedOf(request)
  const badge = relationBadge(request.status)
  const isSales = (w.me?.staffRoles as string[] | undefined)?.includes('sales') ?? false
  return (
    // A closed request is titled with her name (D3 v99 `BO-25-relation-close`); its entry from her
    // history is owed (BO-31 lists the subscription and file lines only).
    <Page title={closed ? request.holder.name : say('bo.rel.back')}>
      {!justProposed && <Outcome query={query} w={w} />}
      <div className="bo-head">
        {/* D3 v104: the request lives at its task's address; its back link is the queue's. */}
        <Link className="iv-link iv-link--back" href="/">
          <Icon name="chevron-left" />
          {say('bo.rel.back')}
        </Link>
        <HeadActions
          actions={
            open ? [{ label: say('bo.rel.close'), href: `${here}?clore=1`, scroll: false }] : []
          }
          locale={locale}
        />
      </div>
      {/* D3 `BO-25-relation-proposee`: the banner under the back link, over the request. */}
      {justProposed && request.proposal && (
        <StatusBanner tone="success" wide title={say('bo.rel.proposed.title')} locale={locale}>
          {say(`bo.rel.proposed.text${g}`, {
            name: request.holder.name,
            firm: request.proposal.firmName,
          })}
        </StatusBanner>
      )}
      {declined && (
        <StatusBanner tone="warning" wide title={say(`bo.rel.declined.title${g}`)} locale={locale}>
          {say('bo.rel.declined.text', {
            date: w.date(declined.declinedAt),
            name: request.holder.name,
            adviser: declined.adviserName,
            firm: declined.firmName,
          })}
        </StatusBanner>
      )}
      {/* D3 v173 `BO-25-relation-acceptee`: she accepted, nothing left to do. */}
      {accepted && (
        <StatusBanner tone="success" wide title={say(`bo.rel.accepted.title${g}`)} locale={locale}>
          {say(`bo.rel.accepted.text${g}`, {
            name: request.holder.name,
            adviser: accepted.adviserName,
            date: w.date(accepted.at),
            of: ofName(accepted.firmName, say),
          })}
        </StatusBanner>
      )}
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.rel.title')}</h2>
          <Badge tone={badge.tone}>{say(badge.key)}</Badge>
          {/* The request waits on sales (#253): « À vous » for sales, the team for the others. */}
          {open && (
            <OwnerBadge
              owner={isSales ? 'me' : 'other'}
              label={isSales ? undefined : say('bo.owner.sales')}
              locale={locale}
            />
          )}
        </div>
        <dl className="iv-facts">
          <div>
            <dt>{say(`bo.rel.client${g}`)}</dt>
            <dd>
              {request.holder.name}
              <small>
                {accepted
                  ? say(`bo.rel.client.since${g}`, {
                      of: ofName(accepted.firmName, say),
                      date: w.date(accepted.at),
                    })
                  : say(`bo.rel.client.direct${g}`)}
              </small>
            </dd>
          </div>
          {request.fund && request.shareClass ? (
            <div>
              <dt>{say('bo.rel.fund')}</dt>
              <dd>
                {request.fund.name}
                <small>{say('bo.rel.fund.class', { code: request.shareClass.code })}</small>
              </dd>
            </div>
          ) : fromKeys(request).fromAdviser ? (
            // D3 v129 `BO-25-relation-sans-fonds`: asked from « Mon conseiller », no fund.
            <div>
              <dt>{say('bo.rel.from')}</dt>
              <dd>
                {say('bo.rel.from.adviser')}
                <small>{say('bo.rel.from.adviser.space')}</small>
              </dd>
            </div>
          ) : null}
          {accepted ? (
            <>
              <div>
                <dt>{say(`bo.rel.adviser.of${genderKey(accepted.adviserGender)}`)}</dt>
                <dd>
                  {accepted.adviserName}
                  <small>
                    {accepted.firmCity
                      ? say('bo.rel.proposed.firm', {
                          firm: accepted.firmName,
                          city: accepted.firmCity,
                        })
                      : accepted.firmName}
                  </small>
                </dd>
              </div>
              <div>
                <dt>{say('bo.rel.accepted.on')}</dt>
                <dd>
                  {w.date(accepted.at)}
                  <small>{say(`bo.rel.accepted.by${g}`, { time: w.time(accepted.at) })}</small>
                </dd>
              </div>
            </>
          ) : proposed && request.proposal ? (
            <>
              <div>
                <dt>{say('bo.rel.proposed.adviser')}</dt>
                <dd>
                  {request.proposal.adviserName}
                  <small>
                    {request.proposal.firmCity
                      ? say('bo.rel.proposed.firm', {
                          firm: request.proposal.firmName,
                          city: request.proposal.firmCity,
                        })
                      : request.proposal.firmName}
                  </small>
                </dd>
              </div>
              <div>
                <dt>{say('bo.rel.proposed.on')}</dt>
                <dd>
                  {w.date(request.proposal.at)}
                  <small>
                    {say('bo.rel.proposed.by', {
                      time: w.time(request.proposal.at),
                      name: short(request.proposal.by?.name),
                    })}
                  </small>
                </dd>
              </div>
            </>
          ) : (
            <>
              <div>
                <dt>{say('bo.rel.requested')}</dt>
                <dd>
                  {w.date(request.requestedAt)}
                  <small>
                    {say(fromKeys(request).requested, { time: w.time(request.requestedAt) })}
                  </small>
                </dd>
              </div>
              {closed ? (
                <div>
                  <dt>{say('bo.rel.closed.on')}</dt>
                  <dd>
                    {w.date(closed.at)}
                    <small>
                      {say('bo.rel.proposed.by', {
                        time: w.time(closed.at),
                        name: short(closed.by?.name),
                      })}
                    </small>
                  </dd>
                </div>
              ) : (
                <div>
                  <dt>{say('bo.rel.due')}</dt>
                  <dd>
                    {request.dueAt ? w.date(request.dueAt) : say('bo.rec.dash')}
                    <small>{say('bo.rel.due.from')}</small>
                  </dd>
                </div>
              )}
            </>
          )}
        </dl>
      </div>
      <div className="iv-pagecols">
        <div className="iv-pagecols__main">
          {noFirm ? (
            <NoFirm request={request} here={here} w={w} />
          ) : open ? (
            <ProposeForm
              request={request.id}
              firms={firmChoices(request, w)}
              messages={messagesOf(request, w)}
              words={{
                title: say(declined ? 'bo.rel.propose.again' : 'bo.rel.propose'),
                firm: say('bo.rel.firm'),
                firmHelp:
                  request.fund && request.shareClass
                    ? say('bo.rel.firm.help', {
                        fund: request.fund.shortName ?? request.fund.name,
                        code: request.shareClass.code,
                      })
                    : say('bo.rel.firm.help.any'),
                ...(fromKeys(request).everyFirm ? { anyNote: <AnyFirm say={say} /> } : {}),
                adviser: say('bo.rel.adviser'),
                adviserChoose: say('bo.rel.adviser.choose'),
                message: say(`bo.rel.message.label${g}`),
                messageHelp: say('bo.rel.message.help'),
                messageWait: say('bo.rel.message.help.wait'),
                submit: say('bo.rel.submit'),
                cancel: say('bo.rel.cancel'),
                missingFirm: say('bo.rel.missing.firm'),
                missingAdviser: say('bo.rel.missing.adviser'),
                missingMessage: say('bo.rel.missing.message'),
                prepare: say(declined ? `bo.rel.prepare.again${g}` : `bo.rel.prepare${g}`),
                ...(one(query.erreur)?.startsWith('invalid.message.')
                  ? { messageError: say(`bo.error.${one(query.erreur)}`) }
                  : {}),
              }}
              locale={locale}
            />
          ) : closed ? (
            <>
              <Closure request={request} closure={closed} w={w} />
              {closed.email && (
                <SentEmail request={request} email={closed.email} at={emailedAt(closed)} w={w} />
              )}
              <p className="iv-note">
                <Icon name="info" />
                <span>{say(`bo.rel.closure.final${g}`)}</span>
              </p>
            </>
          ) : (
            <>
              {accepted && <WhatChanges request={request} accepted={accepted} w={w} />}
              {request.proposal?.email && (
                <SentEmail
                  request={request}
                  email={request.proposal.email}
                  at={request.proposal.at}
                  w={w}
                />
              )}
            </>
          )}
        </div>
        <aside
          className="iv-pagecols__side iv-pagecols__side--stay"
          aria-label={say(
            noFirm ? 'bo.rel.request' : open && !declined ? 'bo.rel.side' : 'bo.rel.side.follow',
          )}
        >
          {(!open || declined) && (
            <div className="iv-box">
              <div className="iv-box__head">
                <h2 className="iv-box__title">{say('bo.rel.follow')}</h2>
              </div>
              <StatusTimeline flat steps={stepsOf(request, w)} locale={locale} />
            </div>
          )}
          <TheRequest request={request} w={w} />
          {open && !declined && !noFirm && (
            <div className="iv-box">
              <div className="iv-box__head">
                <h2 className="iv-box__title">{say('bo.rel.when')}</h2>
              </div>
              <div className="bo-stack">
                <Note icon="mail">{say(`bo.rel.when.mail${g}`)}</Note>
                <Note icon="entity">{say(`bo.rel.when.firm${g}`)}</Note>
                <Note icon="check-circle">{say(`bo.rel.when.task${g}`)}</Note>
                <Note icon="close">{say(`bo.rel.when.close${g}`)}</Note>
                <Note icon="info">{say(`bo.rel.when.client${g}`)}</Note>
              </div>
            </div>
          )}
        </aside>
      </div>
      {open && one(query.clore) === '1' && (
        <UrlDialog
          close={here}
          title={say('bo.rel.close')}
          form="bo25-clore"
          submit={say('bo.rel.close')}
          cancel={say('bo.rel.close.keep')}
          needs={{ name: 'reason', missing: say('bo.rel.close.missing') }}
          wide
          locale={locale}
        >
          <form id="bo25-clore" action={closeRelation} className="bo-stack">
            <p>
              {say('bo.rel.close.lead', {
                of: ofName(request.holder.name, say),
                date: w.date(request.requestedAt),
              })}
            </p>
            <input type="hidden" name="request" value={request.id} />
            <Select
              name="reason"
              label={say('bo.rel.close.reason')}
              help={say(`bo.rel.close.reason.help${g}`)}
              defaultValue=""
              placeholder={say('bo.rel.close.reason.choose')}
              options={CLOSE_REASONS.map((reason) => ({
                value: reason,
                label: closeReasonLabel(reason, request, say),
              }))}
              locale={locale}
            />
            <TextArea
              name="note"
              label={say('bo.rel.close.note')}
              help={say('bo.rel.close.note.help')}
              optional
              rows={3}
              locale={locale}
            />
            <Check
              name="tellClient"
              defaultChecked
              label={say(`bo.rel.close.tell${g}`)}
              // With no fund, she asks again from her space, not from a fund's page (D3 v129).
              description={say(fromKeys(request).tellHelp)}
            />
          </form>
        </UrlDialog>
      )}
    </Page>
  )
}

function Note({
  icon,
  children,
}: {
  icon: 'mail' | 'entity' | 'check-circle' | 'close' | 'info'
  children: string
}) {
  return (
    <p className="iv-note">
      <Icon name={icon} />
      <span>{children}</span>
    </p>
  )
}

/** « La demande »: what she read, her address, her direct subscriptions in progress. */
function TheRequest({ request, w }: { request: AdviserRequest; w: Words }) {
  const { say } = w
  const g = genderKey(request.holder.gender)
  const subs = request.directSubscriptions
  const email = request.holder.email
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.rel.request')}</h2>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        <dt>{say(`bo.rel.read${g}`)}</dt>
        <dd>
          {email && !maskedAddress(email)
            ? say('bo.rel.read.text', { email })
            : say('bo.rel.read.text.masked')}
        </dd>
        {email && (
          <>
            <dt>{say('bo.rel.email')}</dt>
            <dd>{email}</dd>
          </>
        )}
        <dt>{say('bo.rel.subs')}</dt>
        <dd>
          {subs.length === 0
            ? say('bo.rel.subs.none')
            : say(subs.length === 1 ? 'bo.rel.subs.one' : 'bo.rel.subs.many', { n: subs.length })}
          {subs.map((s) => (
            <span key={s.id} className="bo-sub">
              {say('bo.rel.subs.line', {
                reference: s.reference,
                fund: s.fundShortName,
                code: s.shareClassCode,
                amount: w.money(s.amount, s.currency, 0),
              })}
            </span>
          ))}
        </dd>
        {/* D3 v129 `BO-25-relation-sans-fonds`: her record, where the request stays. */}
        {fromKeys(request).historyRow && (
          <>
            <dt>{say('bo.rel.history')}</dt>
            <dd>
              <Link
                className="iv-link"
                href={`/investisseurs/${encodeURIComponent(request.holder.id)}?onglet=historique`}
              >
                {say('bo.rel.history.link', { of: ofName(request.holder.name, say) })}
              </Link>
            </dd>
          </>
        )}
      </dl>
    </div>
  )
}

function firmChoices(request: AdviserRequest, w: Words): FirmChoice[] {
  const { say } = w
  const declined = declinedFirm(request)
  const g = genderKey(request.holder.gender)
  return request.firms.map((firm) => ({
    id: firm.id,
    title: firm.name,
    desc:
      firm.city && firm.clientCount !== null
        ? say(firm.clientCount === 1 ? 'bo.rel.firm.desc.one' : 'bo.rel.firm.desc', {
            city: firm.city,
            n: firm.clientCount,
          })
        : (firm.city ?? ''),
    // D3 v129 `BO-25-relation-sans-fonds` draws every firm in force by its town and clients
    // only; the advisers come in the list once the firm is chosen.
    who: fromKeys(request).everyFirm ? '' : advisersLine(firm.advisers, say),
    // D3 v104 BO-25-relation-cabinet: « Les conseillers de Brevandel Patrimoine. Aucun n'est choisi d'office. »
    adviserHelp: say('bo.rel.adviser.help', { of: ofName(firm.name, say) }),
    disabled: declined?.firmId === firm.id,
    meta:
      declined?.firmId === firm.id
        ? say(`bo.rel.firm.declined${g}`, {
            proposed: w.date(declined.proposedAt),
            declined: w.date(declined.declinedAt),
          })
        : firm.agreementSince
          ? say('bo.rel.firm.since', { date: w.date(firm.agreementSince) })
          : '',
    advisers: firm.advisers,
  }))
}

function messagesOf(request: AdviserRequest, w: Words) {
  const out: Record<string, Record<string, string>> = {}
  for (const firm of request.firms) {
    const byAdviser: Record<string, string> = {}
    for (const adviser of firm.advisers)
      byAdviser[adviser.id] = proposalMessage(request, firm, adviser, w.say)
    out[firm.id] = byAdviser
  }
  return out
}

/** « Suivi » (`BO-25-relation-proposee`): each step done, then the one awaited. */
function stepsOf(request: AdviserRequest, w: Words): TimelineStep[] {
  const { say } = w
  const g = genderKey(request.holder.gender)
  const { done, next } = followUp(request)
  const when = (at: string) => ({ date: w.date(at), time: w.time(at) })
  const steps: TimelineStep[] = done.map((line, i) => {
    // D3 v173: « Acceptée le 14/11/2026 », « À 10:12, par la cliente. Elle devient cliente du … ».
    const firm = line.kind === 'accepted' ? request.proposal?.firmName : null
    const label = firm
      ? say('bo.rel.tl.accepted.on', { date: w.date(line.at) })
      : say(`bo.rel.tl.${line.kind}${g}`) || say(`bo.rel.tl.${line.kind}`)
    const meta = firm
      ? say(`bo.rel.tl.accepted.meta${g}`, { time: w.time(line.at), of: ofName(firm, say) })
      : line.kind === 'requested'
        ? request.fund
          ? say(`bo.rel.tl.requested.meta${g}`, {
              ...when(line.at),
              of: ofName(request.fund.shortName ?? request.fund.name, say),
            })
          : say(`bo.rel.tl.requested.adviser${g}`, when(line.at))
        : line.kind === 'declined'
          ? say(`bo.rel.tl.declined.meta${g}`, { date: w.date(line.at) })
          : line.kind === 'closed' && request.closure
            ? say('bo.rel.tl.closed.meta', {
                ...when(line.at),
                name: withStop(short(line.by?.name)),
                reason: closeReasonLabel(request.closure.reason, request, say),
              })
            : line.kind === 'proposed' && request.proposal
              ? say('bo.rel.tl.proposed.meta', {
                  ...when(line.at),
                  adviser: request.proposal.adviserName,
                  firm: request.proposal.firmName,
                })
              : line.by?.name
                ? say('bo.rel.tl.at.by', { ...when(line.at), name: short(line.by.name) })
                : say('bo.rel.tl.at', when(line.at))
    const state = line.kind === 'declined' ? 'refused' : 'done'
    return { id: `${line.kind}-${i}`, label, meta, state }
  })
  // Declined, the request is sales' again (D3 v99 `BO-25-relation-refusee`).
  const back =
    request.status === 'declined' ? [...done].reverse().find((l) => l.kind === 'declined') : null
  if (back)
    steps.push({
      id: 'again',
      label: say('bo.rel.tl.again'),
      meta: say(
        (w.me?.staffRoles as string[] | undefined)?.includes('sales')
          ? 'bo.rel.tl.again.meta'
          : 'bo.rel.tl.again.meta.team',
        { date: w.date(back.at) },
      ),
      state: 'current',
    })
  if (next)
    steps.push({
      id: `next-${next}`,
      label: say(`bo.rel.tl.${next}${g}`) || say(`bo.rel.tl.${next}`),
      meta: say(`bo.rel.tl.next.${next}${g}`),
      state: 'todo',
    })
  return steps
}

/** Her acceptance (D3 v173): the firm and adviser proposed, and when she accepted. */
function acceptedOf(request: AdviserRequest) {
  if (request.status !== 'accepted' || !request.proposal) return null
  const line = [...request.timeline]
    .filter((l) => l.kind === 'accepted')
    .sort((a, b) => b.at.localeCompare(a.at))[0]
  return line ? { ...request.proposal, at: line.at } : null
}

/**
 * « Ce qui change pour la cliente » (D3 v173 `BO-25-relation-acceptee`): her channel, her
 * adviser and what the adviser may do, her direct subscriptions that stay direct, her record.
 */
function WhatChanges({
  request,
  accepted,
  w,
}: {
  request: AdviserRequest
  accepted: NonNullable<ReturnType<typeof acceptedOf>>
  w: Words
}) {
  const { say } = w
  const g = genderKey(request.holder.gender)
  const a = accepted.adviserGender ? genderKey(accepted.adviserGender) : ''
  const follows = say(`bo.rel.change.follows${a}`)
  const subs = request.directSubscriptions
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say(`bo.rel.change.title${g}`)}</h2>
        <span className="iv-muted">
          {say('bo.rel.change.since', { date: w.date(accepted.at) })}
        </span>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        <dt>{say('bo.rel.change.channel')}</dt>
        <dd>
          {say(`bo.rel.change.channel.now${g}`)}
          <span className="bo-sub">
            {say(`bo.rel.change.channel.before${g}`, { date: w.date(accepted.at) })}
          </span>
        </dd>
        <dt>{say(`bo.rel.change.adviser${a || '.m'}`)}</dt>
        <dd>
          {say('bo.rel.change.adviser.name', {
            adviser: accepted.adviserName,
            firm: accepted.firmName,
          })}
          <span className="bo-sub">
            {request.fund && request.shareClass
              ? say('bo.rel.change.follows.class', {
                  follows,
                  code: request.shareClass.code,
                  of: ofName(request.fund.name, say),
                })
              : follows}
          </span>
        </dd>
        {subs.length > 0 && (
          <>
            <dt>
              {say(subs.length === 1 ? 'bo.rel.change.direct.one' : 'bo.rel.change.direct.many')}
            </dt>
            <dd>
              {subs.map((sub) => (
                <span key={sub.id} style={{ display: 'block' }}>
                  {say('bo.rel.subs.line', {
                    reference: sub.reference,
                    fund: sub.fundShortName,
                    code: sub.shareClassCode,
                    amount: w.money(sub.amount, sub.currency, 0),
                  })}
                </span>
              ))}
              <span className="bo-sub">
                {say(`bo.rel.change.direct.keep.${subs.length === 1 ? 'one' : 'many'}${g}`)}
              </span>
            </dd>
          </>
        )}
      </dl>
      <div className="bo-actions" style={{ marginTop: 16 }}>
        <Link
          className="iv-button iv-button--secondary"
          href={`/investisseurs/${encodeURIComponent(request.holder.id)}?onglet=historique`}
        >
          {say('bo.rel.change.record')}
        </Link>
      </div>
    </div>
  )
}

/** An e-mail sent to her: the proposal's, or the closure's (D3 `-proposee`, v99 `-close`). */
function SentEmail({
  request,
  email,
  at,
  w,
}: {
  request: AdviserRequest
  email: { subject: string; message: string }
  at: string
  w: Words
}) {
  const { say } = w
  const g = genderKey(request.holder.gender)
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say(`bo.rel.sent${g}`)}</h2>
        <span className="iv-muted">
          {say('bo.rel.sent.at', { date: w.date(at), time: w.time(at) })}
        </span>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        <dt>{say('bo.rel.sent.to')}</dt>
        <dd>
          {request.holder.name}
          {request.holder.email && <span className="bo-sub">{request.holder.email}</span>}
        </dd>
        <dt>{say('bo.rel.sent.subject')}</dt>
        <dd>{email.subject}</dd>
        <dt>{say('bo.rel.sent.message')}</dt>
        <dd>
          {email.message.split('\n').map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the lines of one fixed text
            <span key={i}>
              {i > 0 && <br />}
              {line}
            </span>
          ))}
        </dd>
      </dl>
    </div>
  )
}

/** « Clôture », read only (D3 v99 `BO-25-relation-close`): the reason she does not see, the note, whether she was told. */
function Closure({
  request,
  closure,
  w,
}: {
  request: AdviserRequest
  closure: NonNullable<AdviserRequest['closure']>
  w: Words
}) {
  const { say } = w
  const g = genderKey(request.holder.gender)
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.rel.closure')}</h2>
        <Badge tone="plain">{say('bo.rel.readonly')}</Badge>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        <dt>{say('bo.rel.closure.reason')}</dt>
        <dd>
          {closeReasonLabel(closure.reason, request, say)}
          <span className="bo-sub">{say(`bo.rel.closure.hidden${g}`)}</span>
        </dd>
        {closure.note && (
          <>
            <dt>{say('bo.rel.closure.note')}</dt>
            <dd>
              {closure.note}
              <span className="bo-sub">
                {say('bo.rel.closure.note.by', { name: withStop(short(closure.by?.name)) })}
              </span>
            </dd>
          </>
        )}
        <dt>{say(`bo.rel.closure.told${g}`)}</dt>
        <dd>
          {closure.toldClient && closure.email
            ? say('bo.rel.closure.told.yes', {
                date: w.date(emailedAt(closure)),
                time: w.time(emailedAt(closure)),
              })
            : say('bo.rel.closure.told.no')}
        </dd>
      </dl>
    </div>
  )
}

/** No agreement opens the class (D3 v99 `BO-25-relation-sans-cabinet`): two ways out. */
function NoFirm({ request, here, w }: { request: AdviserRequest; here: string; w: Words }) {
  const { say } = w
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.rel.propose')}</h2>
      </div>
      <div className="bo-stack bo-stack--lg">
        <div className="bo-stack">
          <p className="iv-field__label" style={{ margin: 0 }}>
            {say('bo.rel.firm')}
          </p>
          <EmptyState
            icon="entity"
            title={say(request.fund ? 'bo.rel.nofirm.title' : 'bo.rel.nofirm.title.any')}
            headingLevel="h3"
          >
            {request.fund && request.shareClass
              ? say('bo.rel.nofirm.text', {
                  fund: request.fund.shortName ?? request.fund.name,
                  code: request.shareClass.code,
                })
              : say('bo.rel.nofirm.text.any')}
          </EmptyState>
        </div>
        {/* D3 v99 `BO-25-relation-sans-cabinet`, v129 `BO-25-relation-sans-fonds-aucun`. */}
        <div className="bo-row">
          <Link className="iv-button iv-button--secondary" href="/partenaires">
            {say('bo.rel.partners')}
          </Link>
          <Link className="iv-button iv-button--tertiary" href={`${here}?clore=1`} scroll={false}>
            {say('bo.rel.close')}
          </Link>
        </div>
        {/* Its reason as the request says it (D3 v129 `BO-25-relation-sans-fonds-aucun`). */}
        <p className="iv-note">
          <Icon name="info" />
          <span>{say(fromKeys(request).noFirmNote)}</span>
        </p>
      </div>
    </div>
  )
}

/**
 * Under the firms of a request with no fund (D3 v129 `BO-25-relation-sans-fonds`): nothing narrows
 * the choice, and each firm's agreement is in « Partenaires ».
 */
function AnyFirm({ say }: { say: Words['say'] }) {
  const [before, after] = aroundLink(say('bo.rel.firm.any.note'))
  return (
    <p className="iv-note">
      <Icon name="info" />
      <span>
        {before}
        <Link className="iv-link" href="/partenaires">
          {say('bo.rel.firm.any.link')}
        </Link>
        {after}
      </span>
    </p>
  )
}

/** « Grégoire A. » ends its sentence; « Grégoire » takes the stop. */
const withStop = (name: string) => (!name || name.endsWith('.') ? name : `${name}.`)
