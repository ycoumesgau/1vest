'use client'

import type { Locale } from '@1vest/i18n'
import { amountOf } from '@1vest/portal/redemptions/figures'
import { DemoTag, formatAmount, Icon, RunFacts, TextField } from '@1vest/ui'
import Link from 'next/link'
import { type ReactNode, useId, useState } from 'react'
import { SubmitOnce } from '../../../_parts/client'
import { Region } from '../../../_parts/region'
import { executeRedemptions } from '../actions'

/** A unit value as typed, « 158,51 » or « 158.51 »: its decimal text for `core`, else null. */
export function demoNavOf(typed: string): string | null {
  const plain = typed.replace(/[\s  ]/g, '').replace(',', '.')
  if (!/^(0|[1-9][0-9]{0,5})(\.[0-9]{1,6})?$/.test(plain)) return null
  return Number(plain) > 0 ? plain : null
}

/** The decimal text of `core` as typed in the field, the way the language writes it. */
export function typedNav(nav: string | null, locale: Locale): string {
  if (!nav) return ''
  const [whole, fraction = ''] = nav.split('.')
  const kept = fraction.replace(/0+$/, '').padEnd(2, '0')
  return `${whole}${locale === 'en' ? '.' : ','}${kept}`
}

/**
 * BO-83's step 3 for a guided journey's run (D3 v206 `BO-83-parcours-etats`, states 3 and 4):
 * « Valeur liquidative de démonstration », proposed with the last published value and editable,
 * the total and each line's amount at that value (« Rachats à exécuter »), and « Exécuter les rachats », locked with its reason while the value
 * is empty or not a price. `core` checks the value again and keeps it on this run only.
 */
export function DemoNavExecute({
  runId,
  back,
  proposed,
  lines,
  count,
  units,
  fundHref,
  texts,
  locale,
}: {
  runId: string
  back: string
  /** The last published NAV, `core`'s decimal text; null without one. */
  proposed: string | null
  /** Each line: its holder's cell and outcome as the server renders them, its units served. */
  lines: {
    key: string
    holder: ReactNode
    servedScaled: number
    unitDecimals: number
    served: string
    outcome: ReactNode
    left: string
  }[]
  count: string
  units: string
  fundHref: string
  texts: {
    label: string
    help: string
    error: string
    published: string
    count: string
    units: string
    holder: string
    amount: string
    after: string
    left: string
    total: string
    totalNone: string
    payment: string
    paymentValue: string
    paymentSub: string
    note: string
    warning: string
    locked: string
    go: string
  }
  locale: Locale
}) {
  const [typed, setTyped] = useState(typedNav(proposed, locale))
  const goId = useId()
  const nav = demoNavOf(typed)
  const total = nav
    ? lines.reduce((s, l) => s + amountOf(l.servedScaled, l.unitDecimals, nav), 0)
    : null
  return (
    <>
      <div className="bo83-demo-nav">
        <TextField
          label={texts.label}
          name="demoNavTyped"
          inputMode="decimal"
          autoComplete="off"
          suffix="€"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          error={nav ? undefined : texts.error}
          help={texts.help}
          locale={locale}
        />
        <DemoTag locale={locale} />
        <Link className="iv-link" href={fundHref}>
          {texts.published}
        </Link>
      </div>
      <RunFacts
        facts={[
          { label: texts.count, value: count },
          { label: texts.units, value: units },
          {
            label: texts.total,
            value: total === null ? '—' : formatAmount(total / 100, { locale, currency: 'EUR' }),
            detail: total === null ? texts.totalNone : undefined,
          },
          { label: texts.payment, value: texts.paymentValue, detail: texts.paymentSub },
        ]}
      />
      <Region cls="iv-run__table" by={`${goId}-t`}>
        <table className="iv-datatable">
          <caption id={`${goId}-t`} className="iv-sr">
            {texts.count}
          </caption>
          <thead>
            <tr>
              <th scope="col">{texts.holder}</th>
              <th scope="col" className="is-num">
                {texts.units}
              </th>
              <th scope="col" className="is-num">
                {texts.amount}
              </th>
              <th scope="col">{texts.after}</th>
              <th scope="col">{texts.left}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.key}>
                {l.holder}
                <td className="is-num">{l.served}</td>
                <td className="is-num">
                  {nav ? (
                    formatAmount(amountOf(l.servedScaled, l.unitDecimals, nav) / 100, {
                      locale,
                      currency: 'EUR',
                    })
                  ) : (
                    <span className="iv-muted">{texts.totalNone}</span>
                  )}
                </td>
                <td>{l.outcome}</td>
                <td>{l.left}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Region>
      <p className="iv-note">
        <Icon name="info" />
        <span>{texts.note}</span>
      </p>
      <form action={executeRedemptions} className="iv-run__go">
        <input type="hidden" name="run" value={runId} />
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="demoNav" value={nav ?? ''} />
        <p id={goId}>
          <Icon name="info" />
          <span>{nav ? texts.warning : texts.locked}</span>
        </p>
        {nav ? (
          <SubmitOnce className="iv-button iv-button--primary" label={texts.go} />
        ) : (
          <button
            type="button"
            className="iv-button iv-button--primary is-locked"
            aria-disabled="true"
            aria-describedby={goId}
          >
            <Icon name="lock" size="sm" />
            {texts.go}
          </button>
        )}
      </form>
    </>
  )
}
