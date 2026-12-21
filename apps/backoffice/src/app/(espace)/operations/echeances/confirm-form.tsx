'use client'

import type { Locale } from '@1vest/i18n'
import { Icon, RunFacts, StatusBanner, TextField } from '@1vest/ui'
import { useActionState, useEffect, useState } from 'react'
import { callShares, namesOf } from '../../../../lib/call-share'
import { type EventKind, type Preview, percent, unitsLabel, unitsOf } from '../../../../lib/events'
import { formatsOf } from '../../../../lib/formats'
import { Region } from '../../_parts/region'
import { confirm, previewOf } from './actions'
import { type Notice, NoticeDrop } from './notice-drop'

/**
 * BO-82 « Confirmer » (D3 v145 `BO-82-confirmation`): the amount the fund decided and the notice
 * (1), each holder's amount as `core` computes it, nothing written (2), then the confirmation
 * (3). A call (D3 v153 `BO-82-confirmation-appel`) reads a share of each commitment against what
 * earlier calls asked of it, and a share that would pass a commitment cannot be confirmed
 * (`BO-82-echeance-etats` 1). An amount given at the announcement fills step 1 (`-etats` 2).
 */
export function ConfirmForm({
  event,
  notice: given,
  noticeTitle,
  announced,
  today,
  locale,
}: {
  event: {
    id: string
    kind: Exclude<EventKind, 'assembly'>
    fundId: string
    shareClassId: string
    dueDate: string
  }
  notice: Notice | null
  noticeTitle: string
  /** The amount given at the announcement, as typed (« 100,00 », « 15 »), and its day. */
  announced: { typed: string; on: string } | null
  today: string
  locale: Locale
}) {
  const w = { ...formatsOf(locale), me: null }
  const { say } = w
  const call = event.kind === 'capital_call'
  const [typed, setTyped] = useState(announced?.typed ?? '')
  const [notice, setNotice] = useState<Notice | null>(given)
  const [preview, setPreview] = useState<Preview | { error: string } | null>(null)
  // From the key typed to core's answer, the preview on screen is not the amount's: busy.
  const [pending, setPending] = useState(false)
  const [refused, act, sending] = useActionState(confirm, null)
  // The preview follows the amount typed, a moment after the last key.
  useEffect(() => {
    if (!typed.trim()) {
      setPreview(null)
      setPending(false)
      return
    }
    let live = true
    setPending(true)
    const later = setTimeout(async () => {
      const read = await previewOf(event.id, event.kind, typed).catch(() => ({ error: 'failed' }))
      if (live) {
        setPreview(read)
        setPending(false)
      }
    }, 350)
    return () => {
      live = false
      clearTimeout(later)
    }
  }, [typed, event.id, event.kind])
  const lines = preview && 'lines' in preview ? preview.lines : []
  const units = lines.reduce((s, l) => s + unitsOf(l.unitsScaled, l.unitDecimals), 0)
  const shares = callShares(lines)
  const committed = shares.committed
  // A call passing a commitment: its rows marked, the reason said, the confirmation refused.
  const above = new Set(preview && 'lines' in preview ? preview.aboveCommitment : [])
  const over = call && above.size > 0
  const overNames = [
    ...new Set(
      lines.filter((l) => l.commitmentId && above.has(l.commitmentId)).map((l) => l.holderName),
    ),
  ]
  // D3 v153: an amount given at the announcement replaces the field's first sentence with
  // « Repris de l'annonce du … » (`BO-82-echeance-etats` 2).
  const help = [
    announced
      ? say(call ? 'bo.ev.c.share.announced' : 'bo.ev.c.amount.announced', {
          date: w.date(announced.on),
        })
      : say(call ? 'bo.ev.c.share.help' : 'bo.ev.c.amount.help'),
    call && lines.length > 0 && shares.before > 0
      ? say('bo.ev.c.share.called', { pct: percent(shares.before, w) })
      : '',
  ]
    .filter(Boolean)
    .join(' ')
  const shown =
    preview && 'lines' in preview
      ? call
        ? percent(Math.round(Number(typed.replace(',', '.')) * 100), w)
        : w.money(Math.round(Number(typed.replace(',', '.')) * 100))
      : ''
  const form = `bo82c-${event.id}`
  return (
    <>
      <form id={form} action={act} className="iv-box" aria-labelledby="bo82c-montant">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo82c-montant">
            {say(call ? 'bo.ev.c.step1.capital_call' : 'bo.ev.c.step1')}
          </h2>
        </div>
        <input type="hidden" name="event" value={event.id} />
        <input type="hidden" name="kind" value={event.kind} />
        <div className="bo-filters bo-filters--top">
          <TextField
            className="bo-ev__amount"
            name="amount"
            label={say(call ? 'bo.ev.c.share' : 'bo.ev.c.perUnit')}
            help={help}
            error={
              over
                ? say('bo.ev.c.share.over', {
                    typed: shown,
                    reach: percent(shares.reach, w),
                    left: percent(shares.left, w),
                  })
                : undefined
            }
            inputMode="decimal"
            suffix={call ? '%' : '€'}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            locale={locale}
          />
          <div className="iv-field bo-ev__notice">
            <span className="iv-field__label" id="bo82c-avis">
              {say(`bo.ev.c.notice.${event.kind}`)}
            </span>
            <NoticeDrop
              fundId={event.fundId}
              shareClassId={event.shareClassId}
              title={noticeTitle}
              notice={notice}
              onNotice={setNotice}
              labelledBy="bo82c-avis"
              words={{
                deposit: say('bo.ev.a.deposit'),
                depositOther: say('bo.ev.a.depositOther'),
                see: say('bo.ev.see'),
                sending: say('bo.ev.a.deposit.sending'),
                failed: say('bo.ev.a.deposit.failed'),
                cap: say('bo.ev.a.deposit.cap'),
              }}
            />
            <span className="iv-field__help">
              {notice ? say('bo.ev.c.notice.help') : say('bo.ev.c.notice.missing')}
            </span>
          </div>
        </div>
      </form>
      {over && (
        <StatusBanner
          tone="warning"
          wide
          title={say(overNames.length === 1 ? 'bo.ev.c.above.title.one' : 'bo.ev.c.above.title', {
            n: overNames.length,
          })}
          locale={locale}
        >
          {say(overNames.length === 1 ? 'bo.ev.c.above.body.one' : 'bo.ev.c.above.body', {
            names: namesOf(overNames, locale),
          })}
        </StatusBanner>
      )}
      <div className="iv-box" aria-busy={pending || undefined}>
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.ev.c.step2')}</h2>
          <span className="iv-muted">{say('bo.ev.c.nothing')}</span>
        </div>
        {!preview && <p>{say('bo.ev.c.typeAmount')}</p>}
        {preview && 'error' in preview && (
          <p role="alert">
            {preview.error === 'amount'
              ? say(
                  call
                    ? 'bo.error.invalid.amount.commitmentShareBp.invalid'
                    : 'bo.error.invalid.amount.perUnit.invalid',
                )
              : say(`bo.error.${preview.error}`) || say('bo.ev.c.previewFailed')}
          </p>
        )}
        {preview && 'lines' in preview && (
          <div className="bo-stack bo-stack--lg">
            <RunFacts
              facts={[
                { label: say('bo.ev.c.concerned'), value: String(preview.holders) },
                call
                  ? {
                      label: say('bo.ev.c.committed'),
                      value: w.money(committed, 'EUR', 0),
                      detail: say('bo.ev.c.committed.before', { pct: percent(shares.before, w) }),
                    }
                  : {
                      label: say('bo.ev.c.unitsHeld'),
                      value: unitsLabel(units, w),
                      detail: say('bo.ev.c.asOf', { date: w.date(today) }),
                    },
                call
                  ? {
                      label: say('bo.ev.c.share.fact'),
                      value: shown,
                      detail: say('bo.ev.c.share.after', { pct: percent(shares.after, w) }),
                    }
                  : { label: say('bo.ev.c.perUnit'), value: shown },
                {
                  label: say(`bo.ev.fact.total.${event.kind}`),
                  value: w.money(preview.total),
                },
              ]}
            />
            <Region cls="iv-run__table" by="bo82c-apercu">
              <table className="iv-datatable">
                <caption id="bo82c-apercu" className="iv-sr">
                  {say(`bo.ev.entitled.${event.kind}`)}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{say('bo.ev.col.holder')}</th>
                    {!call && <th scope="col">{say('bo.ev.col.adviser')}</th>}
                    <th scope="col" className="is-num">
                      {say(call ? 'bo.ev.col.commitment' : 'bo.ev.col.held')}
                    </th>
                    {call && (
                      <th scope="col" className="is-num">
                        {say('bo.ev.col.calledBefore')}
                      </th>
                    )}
                    <th scope="col" className="is-num">
                      {say(call ? 'bo.ev.col.called' : 'bo.ev.col.toReceive')}
                    </th>
                    <th scope="col">{say('bo.ev.col.payment')}</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={`${l.holderId}:${l.origin ?? l.commitmentId}`}>
                      <th scope="row" className="iv-datatable__rowhead">
                        <a
                          className="iv-link"
                          href={`/investisseurs/${encodeURIComponent(l.holderId)}`}
                        >
                          {l.holderName}
                        </a>
                        {call && (
                          <span className="bo-sub">{l.group?.name ?? say('bo.ev.group.none')}</span>
                        )}
                      </th>
                      {!call && (
                        <td>
                          {l.adviser ? (
                            <>
                              {l.adviser.name}
                              {l.firm && <span className="bo-sub">{l.firm.name}</span>}
                            </>
                          ) : (
                            <span className="iv-muted">{say('bo.ev.adviser.none')}</span>
                          )}
                        </td>
                      )}
                      <td className="is-num">
                        {call
                          ? w.money(l.commitmentAmount, 'EUR', 0)
                          : unitsLabel(unitsOf(l.unitsScaled, l.unitDecimals), w)}
                      </td>
                      {call && <td className="is-num">{w.money(l.calledBefore, 'EUR', 0)}</td>}
                      <td className="is-num">
                        {w.money(l.amount)}
                        {l.commitmentId && above.has(l.commitmentId) && (
                          <span className="bo-sub">{say('bo.ev.c.above.row')}</span>
                        )}
                      </td>
                      <td>{say(`bo.ev.c.payment.${event.kind}`)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={call ? 1 : 2}>
                      {say('bo.ev.total')}
                    </th>
                    <td className="is-num">
                      {call ? w.money(committed, 'EUR', 0) : unitsLabel(units, w)}
                    </td>
                    {call && (
                      <td className="is-num">
                        {w.money(
                          lines.reduce((s, l) => s + (l.calledBefore ?? 0), 0),
                          'EUR',
                          0,
                        )}
                      </td>
                    )}
                    <td className="is-num">{w.money(preview.total)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </Region>
            <p className="iv-note">
              <Icon name="info" />
              <span>{say(`bo.ev.c.rule.${event.kind}`)}</span>
            </p>
          </div>
        )}
      </div>
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.ev.c.step3')}</h2>
        </div>
        <p>{say(`bo.ev.c.text.${event.kind}`, { date: w.date(event.dueDate) })}</p>
        <div className="iv-run__go bo-ev__go">
          <p>
            <Icon name={over ? 'warning' : 'info'} />
            <span>{say(over ? 'bo.ev.c.above.go' : `bo.ev.c.go.note.${event.kind}`)}</span>
          </p>
          <button
            type="submit"
            form={form}
            className="iv-button iv-button--primary"
            disabled={over || undefined}
            aria-busy={sending || pending || undefined}
            onClick={(e) => {
              // Never confirmed while the preview shown is another amount's.
              if (sending || pending) e.preventDefault()
            }}
          >
            {say(`bo.ev.c.go.${event.kind}`)}
          </button>
        </div>
        {refused && (
          <p className="iv-field__error" role="alert">
            {say(`bo.error.${refused.error}`) ||
              say(`bo.error.${refused.error.split('.')[0]}`) ||
              say('bo.error.failed')}
          </p>
        )}
      </div>
    </>
  )
}
