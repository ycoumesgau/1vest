import { CheckResult, CheckSummary, Gate, type GateState, Icon, OwnerBadge } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import {
  type CheckContext,
  checkText,
  checkTitle,
  countsOf,
  resultOf,
} from '../../../../lib/checks'
import type { CheckLine, InvestorFile, Subscription } from '../../../../lib/core'
import { feesWords, type PaperStory, payWords } from '../../../../lib/paper'
import { opportunityUrl } from '../../../../lib/salesforce'
import { daysBetween, short, type Words } from '../../../../lib/say'
import { fileGate, ownerOf, statusOf, statusTone, subscriptionGate } from '../../../../lib/states'
import { adviserOf, channelWords, fundWords } from '../../../../lib/subjects'

/**
 * The parts of BO-21 (D3 v92, `BO-21-controle`, `-paiement`, `-historique`): the head of the
 * record with its two gates, and the control's lines.
 */

/** The head of the record: who, what, how much, the status, who acts, and the two gates. */
export async function RecordHead({
  s,
  holder,
  file,
  names,
  w,
  remaining,
  paper,
  reviewLink = false,
}: {
  s: Subscription
  holder: string
  file: InvestorFile | null
  names: Map<string, { name: string; role: string }>
  w: Words
  remaining: ReactNode
  /** A form signed on paper (#243): how it pays, and the signature the middle office recorded. */
  paper?: PaperStory
  /** BO-22: the session may open BO-42's review of the entity's file. */
  reviewLink?: boolean
}) {
  const { say, locale } = w
  const fund = await fundWords(s, w)
  const ownerSaid = ownerOf(s, w)
  // D3 v107, v109: the order waits on the client, named (« Thibault Lescure »), not « Client ».
  const owner =
    ownerSaid.owner === 'other' && s.ownerRole === 'investor' && holder
      ? { ...ownerSaid, label: holder }
      : ownerSaid
  const days = daysBetween(s.statusChangedAt)
  const meId = w.me?.user.id
  const who = (id: string | null | undefined) => {
    if (!id) return ''
    const name = short(names.get(id)?.name)
    return id === meId ? say('bo.queue.you', { name }) : name
  }
  const fileState: GateState = fileGate(file, file?.status, s.fileGate)
  // Who refused the file and when, from the line the refusal wrote on the order (D3 v211, v217).
  const stop = paper?.held ?? paper?.closed ?? null
  const subState = subscriptionGate(s)
  const adviser = await adviserOf(s)
  const recorded = paper?.recorded ?? null
  const pay = payWords(s, paper, w)
  const fees = feesWords(s, w)
  const channel =
    s.channel === 'advised' && adviser.name
      ? adviser.firm
        ? say('bo.sub.channel.advised', { adviser: adviser.name, firm: adviser.firm })
        : say('bo.sub.channel.adviser', { adviser: adviser.name })
      : channelWords(s, w, adviser.firm)
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{holder}</h2>
        <span className={`iv-badge iv-badge--${statusTone(s.status)}`}>
          {say(`status.backoffice.${statusOf(s)}`)}
        </span>
        <OwnerBadge owner={owner.owner} label={owner.label} icon={owner.icon} locale={locale} />
      </div>
      <div className="bo-cols bo-cols--2">
        {s.channel === 'institutional' ? (
          <InstitutionalFacts s={s} holder={holder} fund={fund.long} days={days} w={w} />
        ) : (
          <dl className="iv-kv">
            <dt>{say('bo.sub.holder')}</dt>
            <dd>
              {s.holderId ? (
                <Link className="iv-link" href={`/investisseurs/${encodeURIComponent(s.holderId)}`}>
                  {holder}
                </Link>
              ) : (
                holder
              )}
            </dd>
            <dt>{say('bo.sub.fund')}</dt>
            <dd>
              {fund.isin
                ? say('bo.sub.fund.isin', { fund: fund.long, isin: fund.isin })
                : fund.long}
            </dd>
            <dt>{say('bo.sub.amount')}</dt>
            <dd>
              {w.money(s.amount, s.currency)}
              {fees && <span className="bo-sub">{fees}</span>}
            </dd>
            <dt>{say('bo.sub.channel')}</dt>
            <dd>{channel}</dd>
            {s.startedBy?.by === 'client' && (
              <>
                <dt>{say('bo.sub.started')}</dt>
                <dd>
                  {say('bo.sub.started.client', {
                    name: s.startedBy.name,
                    date: w.date(s.startedBy.at),
                  })}
                </dd>
              </>
            )}
            {pay && (
              <>
                <dt>{say('bo.sub.pay')}</dt>
                <dd>
                  {pay.text}
                  {pay.sub && <span className="bo-sub">{pay.sub}</span>}
                </dd>
              </>
            )}
            {s.signedAt &&
              (recorded ? (
                <>
                  <dt>{say('bo.sub.signed')}</dt>
                  <dd>
                    {say('bo.sub.signed.paper', {
                      date: w.date(recorded.signedOn?.day ?? s.signedAt),
                    })}
                    <span className="bo-sub">
                      {say('bo.sub.signed.paper.by', {
                        name: short(recorded.by.name),
                        date: w.date(recorded.at),
                        time: w.time(recorded.at),
                      })}
                    </span>
                  </dd>
                </>
              ) : (
                <>
                  <dt>{say('bo.sub.signed')}</dt>
                  <dd>{w.dateTime(s.signedAt)}</dd>
                </>
              ))}
            <dt>{say('bo.sub.since')}</dt>
            <dd>
              {days === 0
                ? say('bo.sub.since.today')
                : say(days === 1 ? 'bo.sub.since.one' : 'bo.sub.since.many', { n: days })}
            </dd>
          </dl>
        )}
        <div className="bo-stack">
          <div className="iv-gates">
            <Gate
              name={say('bo.gate.file.long')}
              state={fileState}
              locale={locale}
              // BO-22: the entity's file is reviewed in BO-42 (D3 v174 « Voir la revue du dossier
              // de l'entité »), whose page is served to compliance only.
              actions={
                s.channel === 'institutional' && file && reviewLink ? (
                  <Link
                    className="iv-link"
                    href={`/conformite/entites/${encodeURIComponent(file.id)}`}
                  >
                    {say('bo.inst.file.review')}
                  </Link>
                ) : undefined
              }
              by={
                fileState === 'ok' && file?.approvedAt
                  ? say('bo.gate.by.done', {
                      who: who(file.approvedBy) || say('bo.owner.compliance'),
                      date: w.date(file.approvedAt),
                    })
                  : // D3 v211, v217: refused, who refused it and when, its reason kept by compliance.
                    fileState === 'refused' && stop
                    ? stop.by.name
                      ? say('bo.gate.by.refused', {
                          team: say('bo.owner.compliance'),
                          who: short(stop.by.name),
                          date: w.date(stop.at),
                        })
                      : say('bo.gate.by.refused.team', {
                          team: say('bo.owner.compliance'),
                          date: w.date(stop.at),
                        })
                    : say('bo.gate.by.since', {
                        team: say('bo.owner.compliance'),
                        date: w.date(file?.updatedAt ?? s.statusChangedAt),
                      })
              }
            />
            <Gate
              name={say('bo.gate.subscription')}
              state={subState}
              locale={locale}
              by={
                subState === 'ok' && s.middleOfficeCheckedAt
                  ? say('bo.gate.by.team.done', {
                      team: say('bo.owner.middle_office'),
                      who: who(s.middleOfficeCheckedBy),
                      date: w.date(s.middleOfficeCheckedAt),
                    })
                  : // D3 v107, v109: before the signature, the order's gate waits on it.
                    paper?.closed
                    ? say('bo.gate.by.closed_file')
                    : paper?.held
                      ? say('bo.gate.by.refused_file')
                      : paper?.waiting
                        ? say('bo.gate.by.paper')
                        : s.status === 'awaiting_signature'
                          ? say('bo.gate.by.signature')
                          : say('bo.gate.by.since', {
                              team: say('bo.owner.middle_office'),
                              date: w.date(s.statusChangedAt),
                            })
              }
            />
          </div>
          <div className="iv-outcome bo-fill">
            <div className="iv-outcome__text">
              <p className="iv-outcome__title">{say('bo.sub.gates.title')}</p>
              <p>{say('bo.sub.gates.text')}</p>
            </div>
          </div>
        </div>
      </div>
      {remaining}
    </div>
  )
}

/** The control's lines (CheckList's markup, D0 v83): each with its source and its result. */
export function CheckLines({
  id,
  lines,
  w,
  base,
  context,
  ask,
  actions = {},
  open,
  panel,
}: {
  id: string
  lines: CheckLine[]
  w: Words
  /** The record's address, for « Regarder » and « Revoir ». */
  base: string
  context: CheckContext
  /** BO-24's address, when a request may be opened: a blocking line offers it (D3). */
  ask: string | null
  /**
   * A blocking line's own action, in place of the request (D3 v165 `BO-21-minimum-etats`): line 1
   * with no NAV, BO-62; line 2 on a class without the pure registered form, BO-61. Null: the
   * session may not open that page, and the line has no button.
   */
  actions?: Partial<Record<number, { href: string; label: string } | null>>
  /** The line open in the panel (`?voir=`), marked in the list (D3 BO-21-regarder). */
  open: number | null
  /** The panel's id, which « Regarder » and « Revoir » control. */
  panel: string
}) {
  const { say, locale } = w
  return (
    <ul className="iv-checks" id={id} aria-label={say('bo.check.title')}>
      <CheckSummary inList label={say('bo.check.title')} counts={countsOf(lines)} locale={locale} />
      {lines
        .slice()
        .sort((a, b) => a.n - b.n)
        .map((line, i) => {
          const result = resultOf(line)
          const text = checkText(line, w, context)
          const seen = line.seen
          const by =
            seen?.mine || (seen && !seen.byName)
              ? say('bo.check.seen.you')
              : say('bo.check.seen.by', { name: short(seen?.byName) })
          const isOpen = open === line.n
          return (
            <li key={line.n}>
              <div
                className={[
                  'iv-checkrow',
                  result === 'block' && 'iv-checkrow--block',
                  isOpen && 'bo-checkrow--open',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-current={isOpen ? 'true' : undefined}
              >
                {/* BO-22 numbers its seven lines as it shows them (D3 v174); `core` keeps BO-21's
                    numbers for the lines they share (#721 point 29). */}
                <span className="iv-checkrow__n">
                  {context.channel === 'institutional' ? i + 1 : line.n}
                </span>
                <div>
                  <span className="iv-checkrow__label">{checkTitle(line, say) || line.code}</span>
                  <span className="iv-checkrow__src">{text.source}</span>
                </div>
                <CheckResult kind={result} locale={locale} />
                {result === 'block' && (
                  <div className="iv-checkrow__block">
                    <span>{text.block}</span>
                    {line.n in actions
                      ? actions[line.n] && (
                          <Link
                            className="iv-button iv-button--secondary iv-button--sm"
                            href={actions[line.n]?.href ?? ''}
                          >
                            {actions[line.n]?.label}
                          </Link>
                        )
                      : ask && (
                          <Link className="iv-button iv-button--secondary iv-button--sm" href={ask}>
                            {say('bo.check.ask')}
                          </Link>
                        )}
                  </div>
                )}
                {result === 'look' &&
                  (seen ? (
                    <div className="iv-checkrow__ack bo-ack bo-ack--done">
                      <span className="bo-ack__text">
                        <Icon name="check" size="sm" />
                        <span>
                          <b>{by}</b>
                          {seen.comment ? ` ${say('bo.quote', { text: seen.comment })}` : ''}
                        </span>
                      </span>
                      <Link
                        className="iv-button iv-button--tertiary iv-button--sm"
                        href={`${base}&voir=${line.n}`}
                        aria-controls={panel}
                        aria-expanded={isOpen}
                        scroll={false}
                      >
                        {say('bo.check.review')}
                      </Link>
                    </div>
                  ) : (
                    <div className="iv-checkrow__ack bo-ack">
                      <span className="bo-ack__text">
                        <span>{say('bo.check.look')}</span>
                      </span>
                      <Link
                        className="iv-button iv-button--secondary iv-button--sm"
                        href={`${base}&voir=${line.n}`}
                        aria-controls={panel}
                        aria-expanded={isOpen}
                        scroll={false}
                      >
                        {say('bo.check.open')}
                      </Link>
                    </div>
                  ))}
              </div>
            </li>
          )
        })}
    </ul>
  )
}

/**
 * BO-22's facts (D3 v174 `BO-22-institutionnel`): the client group, the subscribing entity, the
 * fund, the commitment, the Salesforce opportunity and the days in this status.
 */
function InstitutionalFacts({
  s,
  holder,
  fund,
  days,
  w,
}: {
  s: Subscription
  holder: string
  fund: string
  days: number
  w: Words
}) {
  const { say } = w
  return (
    <dl className="iv-kv">
      {s.clientGroup?.name && (
        <>
          <dt>{say('bo.inst.group')}</dt>
          <dd>{s.clientGroup.name}</dd>
        </>
      )}
      <dt>{say('bo.inst.entity')}</dt>
      <dd>
        {s.holderId ? (
          <Link className="iv-link" href={`/investisseurs/${encodeURIComponent(s.holderId)}`}>
            {holder}
          </Link>
        ) : (
          say('bo.inst.entity.none')
        )}
      </dd>
      <dt>{say('bo.sub.fund')}</dt>
      <dd>{fund}</dd>
      <dt>{say('bo.inst.commitment')}</dt>
      <dd>{w.money(s.amount, s.currency)}</dd>
      {s.salesforceId && (
        <>
          <dt>{say('bo.inst.salesforce')}</dt>
          <dd>
            {/* The org's address unknown, the id alone, never a link that fails (#897). */}
            {opportunityUrl(s.salesforceId) ? (
              <a
                className="iv-link"
                href={opportunityUrl(s.salesforceId) as string}
                target="_blank"
                rel="noopener noreferrer"
              >
                {say('bo.inst.salesforce.linked', { id: s.salesforceId })}
              </a>
            ) : (
              say('bo.inst.salesforce.linked', { id: s.salesforceId })
            )}
          </dd>
        </>
      )}
      <dt>{say('bo.sub.since')}</dt>
      <dd>
        {days === 0
          ? say('bo.sub.since.today')
          : say(days === 1 ? 'bo.sub.since.one' : 'bo.sub.since.many', { n: days })}
      </dd>
    </dl>
  )
}
