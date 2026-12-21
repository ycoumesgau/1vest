'use client'

import { useId, useState } from 'react'
import { IconButton } from '../app/actions'
import { cx, fill, Icon, pluralForm, tx, type WithLocale } from '../core'

/** A generic cloud, never the registered logo (D0 v133). */
function Cloud() {
  return (
    <svg className="iv-crmfeed__cloud" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M7.2 19.5h10.3a4.5 4.5 0 0 0 .9-8.9 6 6 0 0 0-11.3-1.4A5.2 5.2 0 0 0 7.2 19.5z"
        fill="currentColor"
      />
    </svg>
  )
}

function updatesIn(n: number, locale: WithLocale['locale']) {
  if (n === 0) return tx('ui.crmfeed.count.none', locale)
  return fill(tx(`ui.crmfeed.count.${pluralForm(n, locale)}`, locale), { n })
}

/**
 * SalesforceFeed (D0 v133, #823): what 1vest does in Salesforce at each step of a journey that
 * declares it, beside the guide card. `updates` holds each step's updates, from step 1; `step`
 * counts from 1. Open, the widget: the current step's updates (« À l'instant »), the earlier
 * steps folded under « Plus tôt » (unfolded at phone width), the note. `folded`: the pill above
 * the guide's card. `sheet` (phone width): a strip on the guide's sheet, which opens the widget.
 */
export function SalesforceFeed({
  step,
  updates,
  folded,
  sheet,
  onFold,
  locale,
}: {
  step: number
  updates: readonly (readonly string[])[]
  folded?: boolean
  sheet?: boolean
  onFold: (folded: boolean) => void
  locale?: WithLocale['locale']
}) {
  const id = useId()
  const [before, setBefore] = useState(false)
  const now = updates[step - 1] ?? []
  const earlier = updates
    .slice(0, Math.max(0, step - 1))
    .map((lines, i) => ({ step: i + 1, lines }))
    .filter((s) => s.lines.length > 0)
    .reverse()
  const earlierCount = earlier.reduce((n, s) => n + s.lines.length, 0)
  const latest = now.at(-1) ?? earlier[0]?.lines.at(-1)

  if (folded && sheet) {
    if (!latest) return null
    return (
      <button
        type="button"
        className="iv-crmstrip"
        aria-expanded="false"
        aria-label={fill(tx('ui.crmfeed.strip', locale), { update: latest })}
        onClick={() => onFold(false)}
      >
        <Cloud />
        <span className="iv-crmstrip__text">
          <b>{tx('ui.crmfeed.strip.head', locale)}</b> {latest}
        </span>
        <Icon name="chevron-up" size="sm" />
      </button>
    )
  }
  if (folded) {
    return (
      <button
        type="button"
        className="iv-crmpill"
        aria-expanded="false"
        onClick={() => onFold(false)}
      >
        <Cloud />
        <span>{tx('ui.crmfeed.name', locale)}</span>
        <span className="iv-crmpill__count">{updatesIn(now.length, locale)}</span>
        <Icon name="chevron-up" size="sm" />
      </button>
    )
  }
  const open = sheet || before
  return (
    <section
      className={cx('iv-crmfeed', sheet && 'iv-crmfeed--sheet')}
      aria-label={tx('ui.crmfeed.label', locale)}
    >
      <header className="iv-crmfeed__head">
        <span className="iv-crmfeed__logo">
          <Cloud />
        </span>
        <p className="iv-crmfeed__title">
          {tx('ui.crmfeed.name', locale)}
          <span>{tx('ui.crmfeed.parallel', locale)}</span>
        </p>
        <IconButton
          icon="chevron-down"
          label={tx('ui.crmfeed.fold', locale)}
          onClick={() => onFold(true)}
        />
      </header>
      <div className="iv-crmfeed__body">
        <div className="iv-crmfeed__now" aria-live="polite">
          <p className="iv-crmfeed__when">
            <span className="iv-crmfeed__dot" aria-hidden="true" />
            {fill(tx('ui.crmfeed.now', locale), { step })}
          </p>
          {now.length > 0 ? (
            <ul className="iv-crmfeed__nowlist">
              {now.map((line) => (
                <li key={`${step}-${line}`}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="iv-crmfeed__none">{tx('ui.crmfeed.none', locale)}</p>
          )}
        </div>
        {earlierCount > 0 && (
          <>
            <button
              type="button"
              className="iv-crmfeed__beforebtn"
              aria-expanded={open}
              aria-controls={`${id}-b`}
              onClick={() => setBefore(!open)}
            >
              {fill(tx('ui.crmfeed.before', locale), { updates: updatesIn(earlierCount, locale) })}
              <Icon name={open ? 'chevron-up' : 'chevron-down'} size="sm" />
            </button>
            {open && (
              // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div (D0 v133)
              <div
                className="iv-crmfeed__before"
                id={`${id}-b`}
                role="region"
                // biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls is reached by the keyboard
                tabIndex={0}
                aria-label={tx('ui.crmfeed.before.label', locale)}
              >
                <ol className="iv-crmfeed__log">
                  {earlier.map((s) => (
                    <li key={s.step}>
                      <p className="iv-crmfeed__logstep">
                        {fill(tx('ui.crmfeed.step', locale), { step: s.step })}
                      </p>
                      <ul>
                        {s.lines.map((line) => (
                          <li key={line}>
                            <Icon name="check" size="sm" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
        <p className="iv-crmfeed__note">{tx('ui.crmfeed.note', locale)}</p>
      </div>
    </section>
  )
}
