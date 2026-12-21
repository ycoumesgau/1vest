import { Icon, Select } from '@1vest/ui'
import Link from 'next/link'
import {
  OBJECTS,
  type Outgoing,
  type OutgoingObject,
  objectOf,
  payeeOf,
  sentLine,
} from '../../../lib/outgoing'
import { short, type Words } from '../../../lib/say'
import { FilterForm } from '../_parts/client'
import { Region } from '../_parts/region'
import { sendOutgoing } from './send-actions'
import './outgoing.css'

/**
 * BO-80 « À envoyer » (D3 v145 `BO-80-a-envoyer`, lot 7, #439): the payments to send, soonest
 * first, then those sent, latest first, each with its payee and account, what it is for, its
 * amount and day; « Simuler l'envoi » on each one still to send. « État » keeps one group,
 * « Objet » one kind of payment.
 */
export function OutgoingList({
  sends,
  expected,
  sent,
  state,
  object,
  back,
  w,
}: {
  /** Whether the viewer sends (the middle office): no « Simuler l'envoi » otherwise (#897). */
  sends: boolean
  expected: Outgoing[] | null
  sent: Outgoing[] | null
  state: '' | 'expected' | 'sent'
  object: '' | OutgoingObject
  back: string
  w: Words
}) {
  const { say, locale } = w
  const keep = (p: Outgoing) => !object || p.object === object
  const toSend = state === 'sent' ? [] : (expected ?? []).filter(keep)
  const done = state === 'expected' ? [] : (sent ?? []).filter(keep)
  const failed = expected === null || sent === null
  return (
    <>
      <FilterForm className="bo-head">
        <input type="hidden" name="sens" value="envoyer" />
        <div className="bo-filters">
          <Select
            name="etat"
            label={say('bo.out.filter.state')}
            defaultValue={state}
            options={[
              { value: '', label: say('bo.filter.all') },
              {
                value: 'expected',
                label: say('bo.out.filter.state.expected', { n: expected?.length ?? 0 }),
              },
              { value: 'sent', label: say('bo.out.filter.state.sent') },
            ]}
            locale={locale}
          />
          <Select
            className="bo-out__object"
            name="objet"
            label={say('bo.out.filter.object')}
            defaultValue={object}
            options={[
              { value: '', label: say('bo.filter.all') },
              ...OBJECTS.map((o) => ({ value: o, label: say(`bo.out.filter.object.${o}`) })),
            ]}
            locale={locale}
          />
        </div>
      </FilterForm>
      <Region cls="iv-datatable-wrap" by="bo80o-list">
        <table className="iv-datatable iv-datatable--dense">
          <caption id="bo80o-list">
            {say('bo.pay.list.out')}
            <small>{say('bo.out.list.note', { at: w.dateTime(new Date().toISOString()) })}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 240 }}>
                {say('bo.out.col.payee')}
              </th>
              <th scope="col">{say('bo.out.col.object')}</th>
              <th scope="col" className="is-num" style={{ width: 120 }}>
                {say('bo.out.col.amount')}
              </th>
              <th scope="col" style={{ width: 110 }}>
                {say('bo.out.col.due')}
              </th>
              <th scope="col" style={{ width: 210 }}>
                {say('bo.out.col.state')}
              </th>
              <th scope="col" style={{ width: 140 }}>
                <span className="iv-sr">{say('bo.out.col.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {failed && (
              <tr>
                <td colSpan={6}>{say('bo.out.unavailable')}</td>
              </tr>
            )}
            {!failed && toSend.length === 0 && done.length === 0 && (
              <tr>
                <td colSpan={6}>{say('bo.out.none')}</td>
              </tr>
            )}
            {toSend.length > 0 && (
              <tr>
                <th scope="colgroup" colSpan={6}>
                  {say('bo.out.group.expected')}
                </th>
              </tr>
            )}
            {toSend.map((p) => (
              <Line key={p.id} p={p} back={back} sends={sends} w={w} />
            ))}
            {done.length > 0 && (
              <tr>
                <th scope="colgroup" colSpan={6}>
                  {say('bo.out.group.sent')}
                </th>
              </tr>
            )}
            {done.map((p) => (
              <Line key={p.id} p={p} back={back} sends={sends} w={w} />
            ))}
          </tbody>
        </table>
      </Region>
      <p className="iv-note">
        <Icon name="info" />
        <span>{say('bo.out.note')}</span>
      </p>
    </>
  )
}

function Line({ p, back, sends, w }: { p: Outgoing; back: string; sends: boolean; w: Words }) {
  const { say } = w
  const payee = payeeOf(p, w)
  const object = objectOf(p, w)
  const sentOn = sentLine(p, w, short)
  return (
    <tr>
      <td>
        <b>{payee.name}</b>
        <span className="bo-sub">{payee.account}</span>
      </td>
      <td>
        {object.href ? (
          <Link className="iv-link" href={object.href}>
            {object.label}
          </Link>
        ) : (
          object.label
        )}
        {object.sub && <span className="bo-sub">{object.sub}</span>}
        {'order' in object && object.order && (
          <span className="bo-sub">
            <Link className="iv-link" href={object.order.href}>
              {object.order.label}
            </Link>
            {object.order.rest && `, ${object.order.rest}`}
          </span>
        )}
      </td>
      <td className="is-num">{w.money(p.amount, p.currency)}</td>
      <td className="iv-nowrap">{w.date(p.dueDate)}</td>
      <td>
        <span className={`iv-badge${p.status === 'sent' ? ' iv-badge--success' : ''}`}>
          {say(`bo.out.state.${p.status}`)}
        </span>
        {sentOn && <span className="bo-sub">{sentOn}</span>}
      </td>
      <td>
        {sends && p.status === 'expected' && (
          <form action={sendOutgoing}>
            <input type="hidden" name="payment" value={p.id} />
            <input type="hidden" name="back" value={back} />
            <button type="submit" className="iv-button iv-button--tertiary iv-button--sm">
              {say('bo.out.send')}
              <span className="iv-sr">{say('bo.out.send.to', { name: payee.name })}</span>
            </button>
          </form>
        )}
      </td>
    </tr>
  )
}
