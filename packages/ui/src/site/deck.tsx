import { type ReactNode, useId } from 'react'
import { cx, tx, type WithLocale } from '../core'
import { logoOnDark, logoOnLight } from '../logos'

// The components of the presentations and of the site's key figures, as the design system
// draws them (components Slide, Cover, Band, KpiTile, Pillar, Pill, KeyFigures, StackedBars).
// They keep the brand's own light ground in every theme.

// ---------- Slide ----------

/**
 * Slide: a 16:9 slide of 960 × 540 (`--slide-width`, `--slide-height`): its kicker and title at
 * the margin, the content placed by the consumer, and the footer line with the logo. `ink` is
 * the section slide. Scaled down by the consumer with a transform, never redrawn.
 */
export function Slide({
  variant = 'light',
  kicker,
  title,
  footer,
  children,
  locale,
}: {
  variant?: 'light' | 'navy'
  /** « Fundraising », above the title. */
  kicker?: ReactNode
  title?: ReactNode
  /** « 3 · 9M 2026 trading update · 05.11.2026 », beside the logo. */
  footer?: ReactNode
  children?: ReactNode
} & WithLocale) {
  return (
    <section className={cx('iv-slide', variant === 'navy' && 'iv-slide--ink')}>
      {kicker && <p className="iv-slide__kicker">{kicker}</p>}
      {title && <h2 className="iv-slide__title">{title}</h2>}
      {children}
      {footer !== undefined && (
        <div className="iv-slide__footer">
          <span>{footer}</span>
          <img
            src={variant === 'navy' ? logoOnDark : logoOnLight}
            alt={tx('ui.logo.alt', locale)}
          />
        </div>
      )}
    </section>
  )
}

// ---------- Cover ----------

/**
 * Cover: the brand's cover: a ink slab with three bronze quarter circles and an offset bronze and
 * teal stack, each block with the rounded top-right corner, beside the title. The art is
 * decorative; the title and the line carry the meaning.
 */
export function Cover({ title, text }: { title: ReactNode; text?: ReactNode }) {
  return (
    <div className="iv-cover">
      <svg className="iv-cover__art" viewBox="0 0 960 320" aria-hidden="true" focusable="false">
        <path className="iv-cover__navy" d="M480 320V40H560A200 200 0 0 1 760 240V320Z" />
        <path className="iv-cover__arc" d="M530 320A50 50 0 0 0 480 270" />
        <path className="iv-cover__arc" d="M580 320A100 100 0 0 0 480 220" />
        <path className="iv-cover__arc" d="M630 320A150 150 0 0 0 480 170" />
        <path className="iv-cover__mint" d="M780 140H890A50 50 0 0 1 940 190V320H780Z" />
        <path className="iv-cover__teal" d="M780 40H890A50 50 0 0 1 940 90V120H780Z" />
      </svg>
      <div className="iv-cover__text">
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
    </div>
  )
}

// ---------- Band, KpiTile, Pillar, Pill, KeyFigures ----------

/** Band: a headline bar of a slide; `em` (bronze on ink) for the figure. */
export function Band({
  tone,
  children,
}: {
  /** Ink by default; teal; blue for one large figure. */
  tone?: 'teal' | 'blue'
  children: ReactNode
}) {
  return <div className={cx('iv-band', tone && `iv-band--${tone}`)}>{children}</div>
}

/** KpiTile: a key figure of a slide: its name, the figure, and its detail in brackets. */
export function KpiTile({
  label,
  value,
  detail,
}: {
  label: ReactNode
  value: ReactNode
  /** « (€40Bn) ». */
  detail?: ReactNode
}) {
  return (
    <div className="iv-kpi">
      <small>{label}</small>
      <b>
        {value}
        {detail && (
          <>
            {' '}
            <i>{detail}</i>
          </>
        )}
      </b>
    </div>
  )
}

/** Pillar: a numbered pillar of a strategy, the number on teal. */
export function Pillar({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div className="iv-pillar">
      <span className="iv-pillar__n">{n}</span>
      {children}
    </div>
  )
}

/** Pill: the label of an asset class on a slide, in its data colour. */
export function Pill({
  tone,
  children,
}: {
  tone: 'blue' | 'amber' | 'coral' | 'teal'
  children: ReactNode
}) {
  return <span className={cx('iv-pill', `iv-pill--${tone}`)}>{children}</span>
}

/**
 * KeyFigures: the site's large figures: `xl` for the first (« 40 », « Mds€ », its line), `lg` for
 * the others.
 */
export function KeyFigures({
  items,
}: {
  items: { value: ReactNode; unit: ReactNode; note?: ReactNode; size?: 'xl' | 'lg' }[]
}) {
  return (
    <div className="iv-kf">
      {items.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: figures of a fixed row
        <div key={i}>
          <p
            className={(item.size ?? (i === 0 ? 'xl' : 'lg')) === 'xl' ? 'iv-kf__xl' : 'iv-kf__lg'}
          >
            {item.value}
          </p>
          <span className="iv-kf__label">{item.unit}</span>
          {item.note && <small>{item.note}</small>}
        </div>
      ))}
    </div>
  )
}

// ---------- StackedBars ----------

const stackColour = {
  blue: 'var(--viz-steel)',
  amber: 'var(--viz-bronze)',
  coral: 'var(--viz-sage)',
  navy: 'var(--ink)',
  teal: 'var(--sage)',
} as const

/**
 * StackedBars: a stacked column chart of a slide or a card: one column per period, one colour
 * per series, its legend, and the data as a table under « Voir les données ». A value is
 * written inside its segment when the segment is tall enough.
 */
export function StackedBars({
  title,
  label,
  series,
  periods,
  format,
  locale,
}: {
  /** « Par stratégie (illustratif) ». */
  title: ReactNode
  /** The chart's name for assistive technologies. */
  label: string
  /** From the bottom of the column up. */
  series: { name: string; colour: keyof typeof stackColour }[]
  periods: { label: string; values: number[] }[]
  /** How a value is written (`formatNumber`). */
  format: (value: number) => string
} & WithLocale) {
  const id = useId()
  const total = (values: number[]) => values.reduce((sum, v) => sum + Math.max(v, 0), 0)
  const max = Math.max(1e-9, ...periods.map((period) => total(period.values)))
  const width = 300
  const plot = 150
  const top = 12
  const column = 80
  const pitch = (width - 40) / Math.max(periods.length, 1)
  return (
    <figure className="iv-card iv-stacked" aria-labelledby={id}>
      <figcaption className="iv-label" id={id}>
        {title}
      </figcaption>
      <svg viewBox={`0 0 ${width} 190`} role="img" aria-label={label}>
        {periods.map((period, p) => {
          const x = 20 + p * pitch + (pitch - column) / 2
          let y = top + plot
          return (
            <g key={period.label}>
              {period.values.map((value, s) => {
                const h = (Math.max(value, 0) / max) * plot
                y -= h
                const serie = series[s]
                const dark = serie?.colour === 'navy' || serie?.colour === 'blue'
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: segments of a fixed column
                  <g key={s}>
                    <rect
                      x={x}
                      y={y}
                      width={column}
                      height={h}
                      fill={stackColour[serie?.colour ?? 'navy']}
                    />
                    {h >= 18 && (
                      <text
                        className={cx('iv-stacked__value', dark && 'iv-stacked__value--on-dark')}
                        x={x + column / 2}
                        y={y + h / 2 + 4}
                        textAnchor="middle"
                      >
                        {format(value)}
                      </text>
                    )}
                  </g>
                )
              })}
              <text className="iv-stacked__period" x={x + column / 2} y={182} textAnchor="middle">
                {period.label}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="iv-legend">
        {series.map((serie) => (
          <span key={serie.name}>
            <i style={{ background: stackColour[serie.colour] }} />
            {serie.name}
          </span>
        ))}
      </div>
      <details>
        <summary>{tx('ui.chart.data', locale)}</summary>
        <table className="iv-datatable iv-datatable--compact">
          <thead>
            <tr>
              <th scope="col">{tx('ui.stacked.period', locale)}</th>
              {series.map((serie) => (
                <th key={serie.name} scope="col" className="is-num">
                  {serie.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map((period) => (
              <tr key={period.label}>
                <td>{period.label}</td>
                {series.map((serie, s) => (
                  <td key={serie.name} className="is-num">
                    {format(period.values[s] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
