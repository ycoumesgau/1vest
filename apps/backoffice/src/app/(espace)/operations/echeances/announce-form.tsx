'use client'

import type { Locale } from '@1vest/i18n'
import { DateField, Icon, SegmentedControl, Select, TextField } from '@1vest/ui'
import Link from 'next/link'
import { useActionState, useEffect, useState } from 'react'
import { dayOfInput, type EventKind, KINDS } from '../../../../lib/events'
import { formatsOf } from '../../../../lib/formats'
import { announce, audienceOf } from './actions'
import { type Notice, NoticeDrop } from './notice-drop'

export type FundChoice = { id: string; name: string; classes: { id: string; code: string }[] }

/**
 * BO-82 « Annoncer une échéance » (D3 v145 `BO-82-annonce`): the fund, its class or all of them,
 * the nature, the day and, when known, the amount and the notice; beside it, who will see the
 * event, as `core` counts them. The date and the amount come from the person: nothing is
 * proposed.
 */
export function AnnounceForm({ funds, locale }: { funds: FundChoice[]; locale: Locale }) {
  const w = { ...formatsOf(locale), me: null }
  const { say } = w
  const [fundId, setFund] = useState(funds[0]?.id ?? '')
  const fund = funds.find((f) => f.id === fundId)
  const [cls, setCls] = useState(fund?.classes[0]?.id ?? '')
  const [kind, setKind] = useState<EventKind>('distribution')
  const [due, setDue] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [who, setWho] = useState<
    { holders: number; advisers: number; firms: number } | null | 'loading'
  >('loading')
  const [refused, act, sending] = useActionState(announce, null)
  const call = kind === 'capital_call'
  const classId = call ? '' : cls
  useEffect(() => {
    let live = true
    setWho('loading')
    audienceOf(fundId, classId, kind)
      .catch(() => null)
      .then((read) => {
        if (live) setWho(read)
      })
    return () => {
      live = false
    }
  }, [fundId, classId, kind])
  const day = dayOfInput(due)
  const noticeTitle = day
    ? say(`bo.ev.a.notice.title.${kind}`, { date: w.date(day) })
    : say(`bo.ev.a.notice.title.undated.${kind}`)
  const code = fund?.classes.find((c) => c.id === classId)?.code
  const holdersText =
    who && who !== 'loading'
      ? call
        ? say('bo.ev.a.who.holders.call', { n: who.holders })
        : code
          ? say('bo.ev.a.who.holders.class', { n: who.holders, code })
          : say('bo.ev.a.who.holders.fund', { n: who.holders })
      : ''
  const optional = <span className="iv-muted">{say('bo.ev.a.optional')}</span>
  return (
    <div className="iv-pagecols">
      <div className="iv-pagecols__main">
        <form action={act} className="iv-box" aria-labelledby="bo82a-titre">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="bo82a-titre" data-page-title="">
              {say('bo.ev.announce')}
            </h2>
          </div>
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="class" value={classId} />
          <div className="iv-fieldgrid">
            <Select
              name="fund"
              label={say('bo.ev.a.fund')}
              value={fundId}
              onChange={(e) => {
                setFund(e.target.value)
                setCls(funds.find((f) => f.id === e.target.value)?.classes[0]?.id ?? '')
                setNotice(null)
              }}
              options={funds.map((f) => ({ value: f.id, label: f.name }))}
              locale={locale}
            />
            <Select
              label={say('bo.ev.a.class')}
              value={classId}
              onChange={(e) => setCls(e.target.value)}
              options={[
                ...(call ? [] : (fund?.classes ?? [])).map((c) => ({
                  value: c.id,
                  label: say('bo.ev.class.one', { code: c.code }),
                })),
                { value: '', label: say('bo.ev.class.all') },
              ]}
              locale={locale}
            />
            <fieldset className="iv-fieldgrid__wide bo-ev__kind">
              <legend className="iv-field__label">{say('bo.ev.a.kind')}</legend>
              <SegmentedControl
                className="bo-start"
                label={say('bo.ev.a.kind')}
                value={kind}
                onChange={(k) => {
                  setKind(k)
                  setNotice(null)
                }}
                options={KINDS.map((k) => ({ value: k, label: say(`bo.ev.kind.${k}`) }))}
              />
            </fieldset>
            <DateField
              name="due"
              label={say('bo.ev.a.due')}
              help={say('bo.ev.a.due.help')}
              value={due}
              onChange={(e) => setDue(e.target.value)}
              autoComplete="off"
              locale={locale}
            />
            {kind !== 'assembly' && (
              <TextField
                key={kind}
                name="amount"
                label={say(call ? 'bo.ev.c.share' : 'bo.ev.c.perUnit')}
                optional
                help={say('bo.ev.a.amount.help')}
                inputMode="decimal"
                suffix={call ? '%' : '€'}
                autoComplete="off"
                locale={locale}
              />
            )}
            <div className="iv-field iv-fieldgrid__wide">
              <span className="iv-field__label" id="bo82a-avis">
                {kind === 'assembly'
                  ? say('bo.ev.a.notice.assembly')
                  : say(`bo.ev.c.notice.${kind}`)}{' '}
                {optional}
              </span>
              <NoticeDrop
                fundId={fundId}
                shareClassId={classId}
                title={noticeTitle}
                notice={notice}
                onNotice={setNotice}
                labelledBy="bo82a-avis"
                words={{
                  deposit: say('bo.ev.a.deposit'),
                  depositOther: say('bo.ev.a.depositOther'),
                  later: kind === 'assembly' ? undefined : say('bo.ev.a.deposit.later'),
                  see: say('bo.ev.see'),
                  sending: say('bo.ev.a.deposit.sending'),
                  failed: say('bo.ev.a.deposit.failed'),
                  cap: say('bo.ev.a.deposit.cap'),
                }}
              />
            </div>
          </div>
          {refused && (
            <p className="iv-field__error" role="alert">
              {say(`bo.error.${refused.error}`) ||
                say(`bo.error.${refused.error.split('.')[0]}`) ||
                say('bo.error.failed')}
            </p>
          )}
          <div className="iv-box__foot">
            <button
              type="submit"
              className="iv-button iv-button--primary"
              aria-busy={sending || undefined}
              onClick={(e) => {
                if (sending) e.preventDefault()
              }}
            >
              {say('bo.ev.a.go')}
            </button>
            <Link className="iv-button iv-button--tertiary" href="/operations/echeances">
              {say('bo.ev.a.abandon')}
            </Link>
          </div>
        </form>
      </div>
      <aside
        className="iv-pagecols__side iv-pagecols__side--stay"
        aria-label={say('bo.ev.a.who.label')}
      >
        <div className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{say('bo.ev.a.who')}</h2>
          </div>
          <div className="bo-stack">
            {who === null ? (
              <p>{say('bo.ev.a.who.unavailable')}</p>
            ) : (
              <dl className="iv-kv" aria-busy={who === 'loading' || undefined}>
                <dt>{say('bo.ev.a.who.holders')}</dt>
                <dd>{holdersText}</dd>
                <dt>{say('bo.ev.a.who.advisers')}</dt>
                <dd>{who === 'loading' ? '' : who.advisers}</dd>
                <dt>{say('bo.ev.a.who.firms')}</dt>
                <dd>{who === 'loading' ? '' : who.firms}</dd>
              </dl>
            )}
            <p>{say('bo.ev.a.who.text')}</p>
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.ev.a.who.note')}</span>
            </p>
          </div>
        </div>
      </aside>
    </div>
  )
}
