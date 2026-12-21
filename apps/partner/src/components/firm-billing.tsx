'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { Badge, Check, ChoiceGroup, KeyValue, Note, StatusBanner, Toast, Toasts } from '@1vest/ui'
import NextLink from 'next/link'
import { useState } from 'react'
import { saveVatRegime } from '../app/(espace)/cabinet/actions'
import type { FirmView, VatRegime } from '../lib/core'
import { day, say } from '../lib/format'
import { percent } from '../lib/pay'
import { ChangeAccount } from './change-account'

const REGIMES: VatRegime[] = ['standard', 'franchise']

/** The small line under the account: who changed it and when, then how it was confirmed or refused. */
function changedLine(
  change: NonNullable<NonNullable<FirmView['billing']>['change']>,
  refusedAt: string | null,
  locale: Locale,
) {
  const who = change.byMe ? 'me' : 'by'
  const vars = { date: day(change.at, locale), name: change.by ?? '' }
  return refusedAt
    ? say(`partner.refused.account.changed.${who}`, locale, {
        ...vars,
        refused: day(refusedAt, locale),
      })
    : say(`partner.refused.account.changed.code.${who}`, locale, vars)
}

/**
 * PAR-60 « Facturation » (D2 v147): the account the statements are paid to, masked, when 1vest
 * checked it, and the VAT regime, saved as it is chosen. The firm head's only. D2 v152
 * (`PAR-60-facturation-etats`): a new account reads « À vérifier » until 1vest checks it (state
 * 1), and « Refusé », with the reason and what the head can do, once 1vest refused it (state 2).
 */
export function Billing({
  billing,
  locale,
}: {
  billing: NonNullable<FirmView['billing']>
  locale: Locale
}) {
  const [regime, setRegime] = useState<VatRegime | null>(billing.vatRegime)
  const [toast, setToast] = useState<{ ok: boolean; account?: boolean; status?: number } | null>(
    null,
  )
  const choose = async (next: VatRegime) => {
    const before = regime
    setRegime(next)
    const answer = await saveVatRegime(next)
    if (!answer.ok) setRegime(before)
    setToast(answer.ok ? { ok: true } : { ok: false, status: answer.status })
  }
  const none = say('partner.pay.payment.none', locale)
  const account =
    billing.country && billing.ibanEnd
      ? say('partner.pay.payment.account.value', locale, {
          country: billing.country,
          end: billing.ibanEnd,
        })
      : none
  const refused = billing.refused ?? null
  const change = billing.change ?? null
  // D2 v152 state 1 is the account after « Changer de compte »: one with no change on record
  // (the seed's) keeps v147's « À vérifier » in its row.
  const pending = !refused && !billing.verifiedOn && Boolean(billing.ibanEnd) && Boolean(change)
  const small = (text: string) => (
    <>
      <br />
      <small className="iv-muted">{text}</small>
    </>
  )
  const previous =
    change?.previous && (refused || pending)
      ? {
          label: say('partner.refused.account.previous', locale),
          value: (
            <>
              {say('partner.refused.account.previous.value', locale, {
                country: change.previous.country,
                end: change.previous.ibanEnd,
              })}
              {small(
                say(
                  refused
                    ? 'partner.refused.account.previous.not_back'
                    : 'partner.refused.account.previous.replaced',
                  locale,
                ),
              )}
            </>
          ),
        }
      : null
  const accountValue =
    change && (refused || pending) ? (
      <>
        {account}
        {small(changedLine(change, refused?.at ?? null, locale))}
      </>
    ) : (
      account
    )
  const items = refused
    ? [
        { label: say('partner.refused.account.label', locale), value: accountValue },
        ...(previous ? [previous] : []),
        {
          label: say('partner.refused.account.payments', locale),
          value: say('partner.refused.account.payments.value', locale),
        },
      ]
    : [
        { label: say('partner.pay.payment.account', locale), value: accountValue },
        {
          label: say('partner.pay.payment.verified', locale),
          value: billing.verifiedOn ? (
            say('partner.pay.payment.verified.value', locale, {
              date: day(billing.verifiedOn, locale),
            })
          ) : pending ? (
            say('partner.refused.account.not_yet', locale)
          ) : billing.ibanEnd ? (
            <Badge tone="warning">{say('partner.pay.payment.verified.todo', locale)}</Badge>
          ) : (
            none
          ),
        },
        ...(previous ? [previous] : []),
      ]
  return (
    <section className="iv-box iv-vstack par-firm__billing" aria-labelledby="par-firm-billing">
      <div className="iv-box__head">
        <h2 id="par-firm-billing" className="iv-box__title">
          {say('partner.firm.billing', locale)}
        </h2>
        {refused ? (
          <Badge tone="error">{say('partner.refused.account.badge', locale)}</Badge>
        ) : pending ? (
          <Badge tone="warning">{say('partner.refused.account.todo', locale)}</Badge>
        ) : null}
        <NextLink className="iv-link iv-t-footnote" href="/cabinet/remuneration">
          {say('partner.firm.billing.pay', locale)}
        </NextLink>
      </div>
      {refused && (
        <StatusBanner
          tone="error"
          title={say('partner.refused.account.title', locale, { date: day(refused.at, locale) })}
        >
          {' '}
          {refused.reason
            ? say('partner.refused.account.text', locale, { reason: refused.reason })
            : say('partner.refused.account.text.none', locale)}
        </StatusBanner>
      )}
      <KeyValue items={items} />
      {refused && (
        <div className="iv-vstack">
          <p className="iv-t-body">
            <strong>{say('partner.refused.account.can', locale)}</strong>
          </p>
          <ul className="iv-t-body">
            <li>{say('partner.refused.account.can.other', locale)}</li>
            <li>{say('partner.refused.account.can.back', locale)}</li>
            <li>{say('partner.refused.account.can.ask', locale)}</li>
          </ul>
        </div>
      )}
      {/* State 1 draws no « Changer de compte »: 1vest checks the account first. */}
      {!pending && (
        <ChangeAccount
          onChanged={() => setToast({ ok: true, account: true })}
          locale={locale}
          refused={refused}
        />
      )}
      <ChoiceGroup legend={say('partner.pay.payment.vat', locale)}>
        <div className="iv-hstack par-firm__vat">
          {REGIMES.map((r) => (
            <Check
              key={r}
              type="radio"
              name="par-firm-vat"
              value={r}
              checked={regime === r}
              onChange={() => choose(r)}
              label={say(`partner.pay.payment.vat.${r}`, locale, {
                rate: percent(20, locale, 2, false),
              })}
            />
          ))}
        </div>
      </ChoiceGroup>
      {!refused && (
        <Note>
          {say(pending ? 'partner.refused.account.waiting' : 'partner.firm.billing.note', locale)}
        </Note>
      )}
      {toast && (
        <Toasts>
          <Toast
            icon={toast.ok ? 'check-circle' : 'error'}
            onClose={() => setToast(null)}
            locale={locale}
          >
            {toast.account
              ? say('partner.firm.account.done', locale)
              : toast.ok
                ? say('partner.firm.saved', locale)
                : failedText(toast.status, say('partner.firm.save_failed', locale), locale)}
          </Toast>
        </Toasts>
      )}
    </section>
  )
}
