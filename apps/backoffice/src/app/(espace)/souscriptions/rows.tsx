import { GatePill, type GateState, Icon, OwnerBadge } from '@1vest/ui'
import Link from 'next/link'
import { fileOf, funds, holderOf, type Subscription, subscriptionOf } from '../../../lib/core'
import { daysBetween, type Words } from '../../../lib/say'
import {
  fileGate,
  ownerOf,
  startCaption,
  statusOf,
  statusTone,
  subscriptionGate,
} from '../../../lib/states'
import { adviserOf, nameOfHolder } from '../../../lib/subjects'

/**
 * A line of BO-20's list (D3 v92 `BO-20-liste`), which BO-51 « Souscriptions » shows as it is
 * (D3 v176 `BO-51-souscriptions`: « rows as in BO-20 »).
 */
export type Line = {
  s: Subscription
  name: string
  fundName: string
  fundShort: string
  classCode: string
  firm: string
  adviser: string
  fileStatus: GateState | null
  days: number
}

/** A line with its file's gate: `bareLineOf`, then `withFile`. */
export async function lineOf(s: Subscription): Promise<Line> {
  return withFile(await bareLineOf(s))
}

/**
 * A line without its file's gate: what the filters, the sort and the board read. It reads no
 * holder nor file, so a list of every order costs no call per order (#1126); `withFile` adds
 * the gate to the lines of the page shown.
 */
export async function bareLineOf(s: Subscription): Promise<Line> {
  const [name, byFund, adviser] = await Promise.all([
    nameOfHolder(s.holderId, s.holderName),
    funds(),
    adviserOf(s),
  ])
  const fund = byFund.get(s.fundId)
  return {
    s,
    name,
    fundName: fund?.name ?? s.fund?.name ?? '',
    fundShort: fund?.shortName ?? fund?.name ?? s.fund?.name ?? '',
    classCode: fund?.shareClasses.find((c) => c.id === s.shareClassId)?.code ?? '',
    firm: adviser.firm ?? '',
    adviser: adviser.name ?? '',
    fileStatus: null,
    days: daysBetween(s.statusChangedAt),
  }
}

/** A line's file gate, from its holder's file. */
export async function withFile(line: Line): Promise<Line> {
  const { s } = line
  const holder = s.holderId ? await holderOf(s.holderId) : null
  const file = holder?.file ? await fileOf(holder.file.id) : null
  return {
    ...line,
    fileStatus: file || holder?.file ? fileGate(file, holder?.file?.status, s.fileGate) : null,
  }
}

/**
 * A line of the page shown, with `core`'s file gate: `core` reads it on a subscription it serves
 * alone, not on the list's lines, so BO-20 says what BO-21 says of the same order. Each read is
 * traced by `core` (`file.read`): only the lines of the page shown are read.
 */
export async function withGate(line: Line): Promise<Line> {
  if (line.s.fileGate || line.fileStatus === null) return line
  const gate = (await subscriptionOf(line.s.id))?.fileGate
  return gate ? { ...line, fileStatus: fileGate(null, null, gate) } : line
}

/**
 * One row: the holder, the reference and `who` (BO-20: the channel; BO-51: the adviser), the
 * fund, the amount, the status, whom the next step waits on and since when, and the gates.
 * `labels`: the stacked table's cell names at phone width, when the table stacks.
 */
export function SubscriptionRow({
  l,
  who,
  w,
  labels,
  closed,
}: {
  l: Line
  who: string
  w: Words
  labels?: readonly string[]
  /**
   * A closed order on a firm's tab (D3 v179, 19 and 20): the line under its status, the amount
   * issued, and « Personne » for the action awaited.
   */
  closed?: { line: string; amount?: string }
}) {
  const { say, locale } = w
  const owner = ownerOf(l.s, w)
  const caption = startCaption(l.s)
  const label = (i: number) => (labels ? { 'data-label': labels[i] } : {})
  return (
    <tr>
      <td {...label(0)}>
        {l.name}
        <small>
          <Link className="iv-link iv-rowlink" href={`/souscriptions/${l.s.id}`}>
            {l.s.reference}
          </Link>
        </small>
        {who && <small>{who}</small>}
      </td>
      <td {...label(1)}>
        {l.fundShort}
        {l.classCode && <small>{say('bo.subs.class', { class: l.classCode })}</small>}
      </td>
      <td className="is-num" {...label(2)}>
        {closed?.amount ?? w.money(l.s.amount, l.s.currency, 0)}
      </td>
      <td {...label(3)}>
        <span className={`iv-badge iv-badge--${statusTone(l.s.status)}`}>
          {say(`status.backoffice.${statusOf(l.s)}`)}
        </span>
        {caption && (
          <small>
            {say('bo.subs.started_by', { name: caption.name, date: w.date(caption.at) })}
          </small>
        )}
        {closed && <span className="bo-sub">{closed.line}</span>}
      </td>
      <td {...label(4)}>
        {closed ? (
          <span className="iv-muted">{say('bo.firm.subs.nobody')}</span>
        ) : (
          <div className="bo-pills">
            {owner.owner !== 'none' && (
              <OwnerBadge
                owner={owner.owner}
                label={owner.label}
                icon={owner.icon}
                locale={locale}
              />
            )}
            <span className="iv-age">
              <Icon name="clock" />
              {say('bo.age.days', { n: l.days })}
              <span className="iv-sr">{say('bo.subs.age.sr')}</span>
            </span>
          </div>
        )}
      </td>
      <td {...label(5)}>
        <div className="bo-pills">
          {l.s.channel !== 'institutional' || l.fileStatus ? (
            <GatePill name={say('bo.gate.file')} state={l.fileStatus ?? 'todo'} locale={locale} />
          ) : null}
          {closed && (l.s.status === 'rejected' || l.s.status === 'cancelled') ? (
            // A firm's closed order (D3 v179, 19): the pill names the outcome, without a tone.
            <span className="iv-gatepill">
              <Icon name="cancel" />
              {say('bo.firm.subs.gate', {
                name: say('bo.gate.subscription'),
              })}
              <b>{say(`bo.firm.subs.gate.${l.s.status}`)}</b>
            </span>
          ) : (
            <GatePill
              name={say('bo.gate.subscription')}
              state={subscriptionGate(l.s)}
              locale={locale}
            />
          )}
        </div>
      </td>
    </tr>
  )
}
