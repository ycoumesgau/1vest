'use client'

import type { Locale } from '@1vest/i18n'
import { failedText } from '@1vest/portal/refusal'
import { formatAmount, parseEuros, RadioCard, RadioCards, StatusBanner, TextField } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useContext, useState, useTransition } from 'react'
import type { Done } from '@/lib/done'
import { HoldNext } from './journey'

/**
 * INV-52 « Montant investi » (D1 `Montant`, `MMontant`): the amount she enters on her own order,
 * in euros before the entry fee. It is saved in `core` when she leaves the field (or presses
 * Enter); « Continuer » waits while it is saved, and the page is read again after, so that the
 * fee, the total, the gauge and the payment method follow the amount `core` holds. A refusal is
 * said under the field: under the class's minimum, not a number, missing, or not saved; while the
 * field differs from the amount `core` holds, « Continuer » waits.
 */
export function AmountEntry({
  saved,
  held,
  save,
  texts,
  locale,
}: {
  /** The amount `core` holds, in cents; null before the first one. */
  saved: number | null
  /** The step's own hold, without the field (the concentration box not ticked). */
  held: boolean
  save: (amount: number) => Promise<Done>
  texts: {
    label: string
    help: string
    below: string
    /** The fund's floor for a first subscription of a client who is not professional (#615). */
    belowFloor: string
    invalid: string
    missing: string
    failed: string
  }
  locale: Locale
}) {
  const router = useRouter()
  const hold = useContext(HoldNext)
  const shown = (cents: number | null) =>
    cents == null ? '' : formatAmount(cents / 100, { locale, decimals: 2 })
  const [text, setText] = useState(shown(saved))
  const [error, setError] = useState<string | null>(null)
  const [, start] = useTransition()
  const send = () => {
    const amount = parseEuros(text)
    // Emptied or not a number: what `core` holds is not what she reads, « Continuer » waits.
    if (amount === null || Number.isNaN(amount) || amount <= 0) {
      if (amount === null && saved === null) return setError(null)
      hold({ held: true })
      return setError(amount === null ? texts.missing : texts.invalid)
    }
    if (amount === saved) {
      hold({ held })
      return setError(null)
    }
    setError(null)
    hold({ held: true, busy: true })
    start(async () => {
      const result = await save(amount)
      if (result.ok) {
        // The page is read again: the step's own hold comes back with it (`Journey` is keyed on
        // the amount).
        router.refresh()
        return
      }
      const field = result.fields?.amount
      setError(
        field === 'below_minimum'
          ? texts.below
          : field === 'below_access_floor'
            ? texts.belowFloor
            : field === 'invalid'
              ? texts.invalid
              : failedText(result.status, texts.failed, locale),
      )
      hold({ held: true })
    })
  }
  return (
    <TextField
      label={texts.label}
      name="amount"
      inputMode="decimal"
      autoComplete="off"
      suffix="€"
      className="inv-amount"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={send}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          send()
        }
      }}
      help={texts.help}
      error={error ?? undefined}
      locale={locale}
    />
  )
}

/**
 * INV-52 « Mode de règlement », rule 5 (D1 `Montant`): direct debit selected while the total is at
 * or under the threshold, the transfer the other card; the mandate under the cards while the
 * debit is chosen (`mandate`). Saved in `core` at once (`answers.paymentMethod`); a refusal is
 * said, and the choice goes back.
 */
export function MethodChoice({
  method,
  save,
  mandate,
  texts,
  locale,
}: {
  method: 'direct_debit' | 'transfer'
  save: (answers: Record<string, unknown>) => Promise<{ ok: true } | { ok: false; status: number }>
  mandate: ReactNode
  texts: {
    legend: string
    small: string
    debit: string
    debitDesc: string
    transfer: string
    transferDesc: string
    failed: string
  }
  locale: Locale
}) {
  const router = useRouter()
  const [chosen, setChosen] = useState(method)
  const [failed, setFailed] = useState<number | false>(false)
  const [, start] = useTransition()
  const choose = (next: 'direct_debit' | 'transfer') => {
    const before = chosen
    setChosen(next)
    setFailed(false)
    start(async () => {
      const result = await save({ paymentMethod: next })
      if (!result.ok) {
        setChosen(before)
        setFailed(result.status)
      }
      router.refresh()
    })
  }
  return (
    <>
      <RadioCards
        legend={
          <>
            {texts.legend}
            <small>{texts.small}</small>
          </>
        }
        more={chosen === 'direct_debit' ? mandate : undefined}
      >
        <RadioCard
          name="paymentMethod"
          value="direct_debit"
          checked={chosen === 'direct_debit'}
          onChange={() => choose('direct_debit')}
          label={texts.debit}
          description={texts.debitDesc}
        />
        <RadioCard
          name="paymentMethod"
          value="transfer"
          checked={chosen === 'transfer'}
          onChange={() => choose('transfer')}
          label={texts.transfer}
          description={texts.transferDesc}
        />
      </RadioCards>
      {failed !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(failed, texts.failed, locale)}
        </StatusBanner>
      )}
    </>
  )
}
