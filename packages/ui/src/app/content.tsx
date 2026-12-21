import { type ElementType, Fragment, type ReactNode } from 'react'
import { cx, fill, Icon, tx, vars, type WithLocale } from '../core'
import { DATA_COLOURS } from '../helpers'
import type { IconName } from '../icons'
import { Button } from './actions'
import { ChartCaption, type ChartHeadProps } from './chart-caption'

/** A list of ListItem or DocumentRow rows (`ul.iv-list`). */
export function List({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cx('iv-list', className)}>{children}</ul>
}

/**
 * ListItem: a row with a lead (icon, avatar), a title, a meta line and a trail (chevron, amount,
 * badge, switch). With `href` the whole row is a link; it is then wrapped in its `li`.
 */
export function ListItem({
  title,
  meta,
  icon,
  lead,
  trail,
  href,
  linkAs: As = 'a',
  bare,
  select,
  selected,
  current,
  disabled,
}: {
  title: ReactNode
  meta?: ReactNode
  icon?: IconName
  lead?: ReactNode
  /** Defaults to a chevron when the row is a link. */
  trail?: ReactNode
  href?: string
  linkAs?: ElementType
  /** Without its `li` (inside a container that is not a list). */
  bare?: boolean
  /**
   * The selectable variant: a check box leads the row and the whole row is its label. The box is
   * the caller's (`name`, `checked`, `onChange`), so a form can post it.
   */
  select?: {
    name?: string
    value?: string
    checked?: boolean
    onChange?: (checked: boolean) => void
  }
  /** Selected (`state-selected`), for a row picked in a list. */
  selected?: boolean
  /** The current row of a list that drives a detail panel (`aria-current="true"`, D0 v14). */
  current?: boolean
  /** Disabled: neither a link nor a box any more, written in `text-disabled`. */
  disabled?: boolean
}) {
  const state = cx('iv-listitem', selected && 'is-selected', disabled && 'is-disabled')
  const box = select && (
    <span className="iv-listitem__lead">
      <input
        type="checkbox"
        className="iv-listitem__box"
        name={select.name}
        value={select.value}
        checked={select.checked}
        disabled={disabled}
        onChange={select.onChange && ((event) => select.onChange?.(event.currentTarget.checked))}
        readOnly={select.checked !== undefined && !select.onChange}
      />
    </span>
  )
  const body = (
    <>
      {box}
      {!select && (lead || icon) && (
        <span className="iv-listitem__lead">{lead ?? (icon && <Icon name={icon} />)}</span>
      )}
      <span className="iv-listitem__text">
        <span className="iv-listitem__title">{title}</span>
        {meta && <span className="iv-listitem__meta">{meta}</span>}
      </span>
      {(trail ?? href) && (
        <span className="iv-listitem__trail">{trail ?? <Icon name="chevron-right" />}</span>
      )}
    </>
  )
  const row = select ? (
    // biome-ignore lint/a11y/noLabelWithoutControl: the check box is the row's lead, inside `body`
    <label className={state}>{body}</label>
  ) : href && !disabled ? (
    <As className={state} href={href} aria-current={current || undefined}>
      {body}
    </As>
  ) : (
    <div className={state} aria-disabled={disabled || undefined}>
      {body}
    </div>
  )
  return bare ? row : <li>{row}</li>
}

/**
 * Amount: a figure already formatted (`formatAmount`, `formatPercent`), in tabular digits. A
 * variation carries its arrow, its sign and the words « hausse » or « baisse » for screen readers;
 * a zero variation has neither colour nor arrow. `masked` shows « •••• € ».
 */
export function Amount({
  children,
  trend,
  strong,
  masked,
  unavailable,
  locale,
}: {
  children?: ReactNode
  trend?: 'up' | 'down' | 'flat'
  strong?: boolean
  /** « •••• € »: the amounts are hidden by AmountsToggle (the caller holds the state). */
  masked?: boolean
  /** Unknown: « — » and why (« Valeur liquidative publiée le 15 »). */
  unavailable?: ReactNode
} & WithLocale) {
  if (unavailable) {
    return (
      <span className="iv-amount iv-amount--na">
        <span aria-hidden="true">{'—'}</span>
        <span className="iv-amount__why">{unavailable}</span>
      </span>
    )
  }
  if (masked) {
    return (
      <span className={cx('iv-amount iv-amount--masked', strong && 'iv-amount--strong')}>
        <span aria-hidden="true">{tx('ui.amount.masked', locale)}</span>
        <span className="iv-sr">{tx('ui.amount.hidden', locale)}</span>
      </span>
    )
  }
  return (
    <span
      className={cx(
        'iv-amount',
        trend === 'up' && 'iv-amount--pos',
        trend === 'down' && 'iv-amount--neg',
        strong && 'iv-amount--strong',
      )}
    >
      {trend === 'up' && <Icon name="arrow-upward" />}
      {trend === 'down' && <Icon name="arrow-downward" />}
      {children}
      {trend === 'up' && <span className="iv-sr">{tx('ui.amount.up', locale)}</span>}
      {trend === 'down' && <span className="iv-sr">{tx('ui.amount.down', locale)}</span>}
    </span>
  )
}

/**
 * AmountsToggle: the button that hides and shows the amounts of a view (D0 v14), placed at the
 * end of its title row. Pressed, every Amount of the view is `masked`; the caller holds the state.
 */
export function AmountsToggle({
  masked,
  onToggle,
  locale,
}: { masked: boolean; onToggle?: () => void } & WithLocale) {
  return (
    <button
      type="button"
      className="iv-iconbtn iv-amount__reveal"
      aria-pressed={masked}
      aria-label={tx('ui.amount.toggle', locale)}
      onClick={onToggle}
    >
      <Icon name={masked ? 'visibility-off' : 'visibility'} />
    </button>
  )
}

/** SummaryCard: the headline figure of a screen on the brand surface, with its date of value. */
export function SummaryCard({
  id,
  label,
  value,
  meta,
  values,
  action,
  loading,
  note,
  wide,
  brand,
  small,
  locale,
}: {
  id: string
  label: ReactNode
  /** The one value; masked amounts are an `Amount masked` here. */
  value?: ReactNode
  /** A variation (Amount) and the date of value; with `values`, their shared date under the grid. */
  meta?: ReactNode
  /** Two to four values in a grid, each with its own label, instead of `value`. Four take
   * `.iv-summary--four`, whose grid follows the card's width (D0 v106); past four, a DataTable
   * under the card holds the rest. */
  values?: { label: ReactNode; value: ReactNode; meta?: ReactNode }[]
  /** One small secondary button under the figures (« Voir le détail »), never another kind (D0). */
  action?: ReactNode
  /** Loading: skeletons in place of the figures (`aria-busy`). */
  loading?: boolean
  /** « Valeurs d'exemple, non réelles. » where it applies. */
  note?: ReactNode
  /** No maximum width of 420 px, for a dashboard. */
  wide?: boolean
  /** The brand shape (16 px radius, a 24 px top-right corner) instead of the 8 px radius of the
   * cards beside it, for a card standing alone on its screen (D0 v30). */
  brand?: boolean
  /** A 32 px figure, for a card sharing its row with other figures or in a narrow column (D0 v26). */
  small?: boolean
} & WithLocale) {
  return (
    <section
      className={cx(
        'iv-summary',
        wide && 'iv-summary--wide',
        brand && 'iv-summary--brand',
        small && 'iv-summary--sm',
        values?.length === 4 && 'iv-summary--four',
      )}
      aria-labelledby={id}
      aria-busy={loading || undefined}
    >
      <h2 className="iv-summary__label" id={id}>
        {label}
      </h2>
      {loading ? (
        <>
          {/* D0 v14: two shapes in place of the figure and its date, no provisional figure. */}
          <span className="iv-sr" role="status">
            {tx('ui.summary.loading', locale)}
          </span>
          <span
            className="iv-summary__bone"
            aria-hidden="true"
            style={{ width: 190, height: 44, margin: '6px 0 8px' }}
          />
          <span
            className="iv-summary__bone"
            aria-hidden="true"
            style={{ width: 240, height: 14 }}
          />
        </>
      ) : values ? (
        <>
          <dl className="iv-summary__grid">
            {values.map((item, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the values have no identity of their own
              <div key={i}>
                <dt>{item.label}</dt>
                <dd>
                  {item.value}
                  {item.meta && <small>{item.meta}</small>}
                </dd>
              </div>
            ))}
          </dl>
          {/* The values' shared date of value, under the grid (D0 v106 `SummaryCard-quatre-montants`). */}
          {meta && <div className="iv-summary__meta">{meta}</div>}
        </>
      ) : (
        <>
          <p className="iv-summary__value">{value}</p>
          {meta && <div className="iv-summary__meta">{meta}</div>}
        </>
      )}
      {action && !loading && <div className="iv-summary__action">{action}</div>}
      {note && <p className="iv-t-caption iv-summary__note">{note}</p>}
    </section>
  )
}

export type Column<Row> = {
  key: string
  /** With its unit (« Engagé (€) »): units live in the headers, not in each cell. */
  header: string
  cell: (row: Row) => ReactNode
  numeric?: boolean
  /** The current sort of this column; the header becomes a button. */
  sort?: 'ascending' | 'descending' | 'none'
  /** With `fixed`: this column's width (« 120px », « 18% »), set on its header. */
  width?: string
  /** A second line under the cell's value, muted (`small`): « SOUS-2026-00042 » (D0 v47). */
  sub?: (row: Row) => ReactNode
  /** The header for screen readers only: a column of row actions (D1 suite v52 `EquipeActions`). */
  hideHeader?: boolean
}

/**
 * DataTable: a real table with its caption, numbers on the right in tabular digits, a focusable
 * scrolling container. `stack` turns rows into cards under 600 px; `density`: `compact`, `dense`
 * (24 px between columns) or `tight` (10 px, six columns or more), drawn by D0 v14; `fixed` lays
 * the columns out at the widths of their headers; `total` adds the ruled total row; `level`
 * indents a row of a tree (kit addition, asked by D3 for BO-32). D0 v47: `rowHead` makes the
 * first column the rows' headers (`th.iv-datatable__rowhead`); `groups` puts each group in its
 * own `tbody`, opened by its `tr.is-group` row (its label, its subtotal in the last column); `wrap`
 * names the scrolling region's class when a component draws it edge to edge (`iv-run__table`),
 * and `hideCaption` keeps the caption for screen readers only. D0 v49: `open` names the one row
 * whose detail is open beside or under the table (`tr[aria-current="true"]`: the selected fill,
 * a 4 px bar at its start, its first cell bold); the link or button in the row that opens the
 * detail carries `aria-expanded` (the screen's). It is not a selection to tick. D0 v67: `rowLink`,
 * for a list whose rows each open a record or a panel: the whole row is the click target of its
 * main link, which the screen marks `.iv-rowlink` (one per row, a real link: the row's one tab
 * stop and its name); the row's other buttons and links keep their own action, over it. A row
 * with no `.iv-rowlink` opens nothing and takes no hover.
 */
export function DataTable<Row>({
  id,
  caption,
  note,
  columns,
  rows,
  groups,
  rowKey,
  rowHead,
  wrap = 'iv-datatable-wrap',
  hideCaption,
  stack,
  density = 'standard',
  fixed,
  total,
  level,
  selected,
  open,
  rowLink,
  onSort,
  className,
  locale,
}: {
  id: string
  caption: ReactNode
  /** The date of value and the unit, under the caption. */
  note?: ReactNode
  columns: Column<Row>[]
  /** The rows, or `[]` with `groups`. */
  rows: Row[]
  /** In place of `rows`: the rows by group, each with its label and its subtotal. */
  groups?: { key: string; label: ReactNode; subtotal?: ReactNode; rows: Row[] }[]
  rowKey: (row: Row) => string
  rowHead?: boolean
  wrap?: string
  hideCaption?: boolean
  stack?: boolean
  density?: 'standard' | 'compact' | 'dense' | 'tight'
  fixed?: boolean
  /** « Total » and the value of each column that has one, by column key. */
  /** `span`: the label's columns (D2 PAR-52: « Total, du 01/10 au 27/11/2026 » over five). */
  total?: { label: ReactNode; values: Record<string, ReactNode>; span?: number }
  level?: (row: Row) => number
  selected?: (row: Row) => boolean
  /** The key of the row whose detail is open, one at a time. */
  open?: string
  /** Each row opens a record: a click anywhere in it follows its `.iv-rowlink` (D0 v67). */
  rowLink?: boolean
  onSort?: (key: string) => void
  /** A variant of a component built on the table (`iv-fees--compare`). */
  className?: string
} & WithLocale) {
  const body = (list: Row[]) =>
    list.map((row) => (
      <tr
        key={rowKey(row)}
        className={selected?.(row) ? 'is-selected' : undefined}
        aria-selected={selected ? selected(row) : undefined}
        aria-current={open !== undefined && rowKey(row) === open ? 'true' : undefined}
      >
        {columns.map((column, i) => {
          const sub = column.sub?.(row)
          const content = (
            <>
              {column.cell(row)}
              {sub !== undefined && sub !== null && sub !== '' && <small>{sub}</small>}
            </>
          )
          const Cell = i === 0 && rowHead ? 'th' : 'td'
          return (
            <Cell
              key={column.key}
              scope={Cell === 'th' ? 'row' : undefined}
              className={
                cx(Cell === 'th' && 'iv-datatable__rowhead', column.numeric && 'is-num') ||
                undefined
              }
              data-label={column.hideHeader ? undefined : column.header}
              style={i === 0 && level ? vars({ '--level': level(row) }) : undefined}
            >
              {content}
            </Cell>
          )
        })}
      </tr>
    ))
  const last = columns[columns.length - 1]
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className={wrap} role="region" aria-labelledby={id} tabIndex={0}>
      <table
        className={cx(
          'iv-datatable',
          stack && 'iv-datatable--stack',
          density !== 'standard' && `iv-datatable--${density}`,
          fixed && 'iv-datatable--fixed',
          level && 'iv-datatable--tree',
          rowLink && 'iv-datatable--rowlink',
          className,
        )}
      >
        <caption id={id} className={hideCaption ? 'iv-sr' : undefined}>
          {caption}
          {note && <small>{note}</small>}
        </caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={column.numeric ? 'is-num' : undefined}
                aria-sort={column.sort}
                style={fixed && column.width ? { width: column.width } : undefined}
              >
                {column.sort && onSort ? (
                  <button
                    type="button"
                    className="iv-datatable__sort"
                    onClick={() => onSort(column.key)}
                  >
                    {column.header}
                    <Icon name="sort" size="sm" />
                  </button>
                ) : column.hideHeader ? (
                  <span className="iv-sr">{column.header}</span>
                ) : (
                  column.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        {groups ? (
          groups.map((group) => (
            <tbody key={group.key}>
              <tr className="is-group">
                <th
                  scope="rowgroup"
                  className="iv-datatable__rowhead"
                  colSpan={Math.max(1, columns.length - (group.subtotal !== undefined ? 1 : 0))}
                >
                  {group.label}
                  {group.subtotal !== undefined && (
                    <span className="iv-sr">{tx('ui.table.subtotal', locale)}</span>
                  )}
                </th>
                {group.subtotal !== undefined && (
                  <td className={last?.numeric ? 'is-num' : undefined} data-label={last?.header}>
                    {group.subtotal}
                  </td>
                )}
              </tr>
              {body(group.rows)}
            </tbody>
          ))
        ) : (
          <tbody>{body(rows)}</tbody>
        )}
        {total && (
          <tfoot>
            <tr>
              {columns.map((column, i) =>
                i === 0 ? (
                  <th key={column.key} scope="row" colSpan={total.span}>
                    {total.label}
                  </th>
                ) : i < (total.span ?? 1) ? null : (
                  <td
                    key={column.key}
                    className={column.numeric ? 'is-num' : undefined}
                    data-label={column.hideHeader ? undefined : column.header}
                  >
                    {total.values[column.key]}
                  </td>
                ),
              )}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

/**
 * BarChart (Chart of the design system): horizontal bars with their values, and the same data
 * as a table under « Voir les données en tableau ». Colours are the data palette, in order.
 */
export function BarChart({
  id,
  title,
  note,
  bars,
  valueHeader,
  labelHeader,
  asOf,
  single,
  after,
  action,
  actionNote,
  locale,
}: {
  id: string
  title: ReactNode
  note?: ReactNode
  /** What the figure adds under its bars, before its date (BO-12 « De la signature aux parts émises », D3 v162). */
  after?: ReactNode
  /** `sub`: a short line under the bar's label (« dont 20 928 € souscrits en direct », D2 v133). */
  bars: { label: string; value: number; display: string; tableValue?: string; sub?: string }[]
  labelHeader: string
  valueHeader: string
  /** The date the figures are read from, under the bars (D1 `Fonds`: « Rapport de gestion au … »). */
  asOf?: ReactNode
  /** One colour for every bar: the parts of one whole, as D1 `Fonds` draws them. */
  single?: boolean
} & ChartHeadProps &
  WithLocale) {
  const max = Math.max(...bars.map((bar) => bar.value), 0) || 1
  return (
    <figure className="iv-chart">
      <ChartCaption id={id} title={title} note={note} action={action} actionNote={actionNote} />
      <ul className="iv-bars" aria-labelledby={id}>
        {bars.map((bar, i) => (
          <li key={bar.label}>
            <span className="iv-bars__label">
              {bar.label}
              {bar.sub && (
                <>
                  <br />
                  <small className="iv-t-footnote iv-muted">{bar.sub}</small>
                </>
              )}
            </span>
            <span className="iv-bars__track" aria-hidden="true">
              <span
                className="iv-bars__bar"
                style={{
                  width: `${(bar.value / max) * 100}%`,
                  background: `var(--data-${single ? 1 : (i % DATA_COLOURS) + 1})`,
                }}
              />
            </span>
            <span className="iv-bars__value">{bar.display}</span>
          </li>
        ))}
      </ul>
      {after}
      {asOf && (
        <p className="iv-chart__asof">
          <Icon name="calendar" />
          {asOf}
        </p>
      )}
      <details>
        <summary>{tx('ui.chart.table', locale)}</summary>
        <table className="iv-datatable iv-datatable--compact">
          <thead>
            <tr>
              <th scope="col">{labelHeader}</th>
              <th scope="col" className="is-num">
                {valueHeader}
              </th>
            </tr>
          </thead>
          <tbody>
            {bars.map((bar) => (
              <tr key={bar.label}>
                <td>
                  {bar.label}
                  {bar.sub && (
                    <>
                      <br />
                      <small className="iv-t-footnote iv-muted">{bar.sub}</small>
                    </>
                  )}
                </td>
                <td className="is-num">{bar.tableValue ?? bar.display}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}

/**
 * DocumentRow: a document with its type, size and date, and its download button named in full.
 * The type label is 12 px (D1). With `href` (D0 v18) the row opens the document: with no action
 * it is a link as a whole (`a.iv-docrow`, the chevron `.iv-docrow__go`); with a download or a
 * preview the title holds the link `.iv-docrow__link`, whose area covers the row, and the buttons
 * stay above it. `reading` is the reading state, a badge after the title and inside its link:
 * « Non lu », or « Lu » when reading is asked before signing; `status`, any other state, a Badge
 * at the end of the row. A row can carry both.
 * The download button gives way to a state while it runs and once it is done: the state takes
 * focus from a script (`tabIndex` -1), so the page that changes `download` moves focus to
 * `.iv-docrow__state` (or to the retry button on failure), and focus does not fall back to the
 * top of the page.
 */
export function DocumentRow({
  title,
  type,
  meta,
  onDownload,
  downloadLabel,
  href,
  linkAs: As = 'a',
  reading,
  fresh,
  status,
  download = 'idle',
  onPreview,
  toRead,
  locale,
}: {
  title: string
  /** « PDF », « XLS ». */
  type: string
  /** « PDF · 2,4 Mo · 15/03/2027 ». */
  meta: ReactNode
  /**
   * « Télécharger Brochure AG 2027 (PDF, 2,4 Mo) », D0's form. Without it the button reads
   * « Télécharger {title} », never the title alone, which a title link already carries.
   */
  downloadLabel?: string
  href?: string
  linkAs?: ElementType
  reading?: 'unread' | 'read'
  /**
   * A recent document, not opened yet (D0 v49): a discreet dot before the title, read « Nouveau : »;
   * it goes once the document is opened. In place of « Non lu », which stays for a document to
   * read before signing.
   */
  fresh?: boolean
  /**
   * The download (D0 v14): at rest; in progress and done, a state in place of the button and
   * the line under the title says it; failed, the error replaces that line and the button
   * retries.
   */
  download?: 'idle' | 'busy' | 'done' | 'error'
  onDownload?: () => void
  /** The preview variant: an eye before the download opens the document in the app's viewer. */
  onPreview?: () => void
  /**
   * A state that is not a reading state (« Signé », « En attente »): a Badge at the row's end
   * (D0 v24), outside the title's link: the last element of a row with no action, before the
   * chevron of a row that is a link (and so part of its name), before the buttons of a row
   * with an action. Under 600 px the sheet moves it under the text.
   */
  status?: ReactNode
  /**
   * A document to read before signing (D0 v38, in `ul.iv-list--toread`): its reading drives the
   * row. Not opened yet: no badge, `meta` (« PDF · 6 pages ») and « Lire ». Started and closed
   * before the end: « Lecture arrêtée à la page 12 sur 48 » and « Reprendre », which opens it at
   * that page. Read: the « Lu » badge after the title, « Lu le 26/11/2026 à 10:43 » and
   * « Relire » (tertiary). Each button is named with the document. No download here: it is in
   * the viewer. Under 600 px the sheet hides the format icon.
   */
  toRead?:
    | { state: 'new'; onRead: () => void }
    | { state: 'started'; page: number; pages: number; onRead: () => void }
    | { state: 'read'; date: string; time: string; onRead: () => void }
} & WithLocale) {
  if (toRead)
    return <ToReadRow title={title} type={type} meta={meta} toRead={toRead} locale={locale} />
  const metaLine =
    download === 'busy'
      ? tx('ui.doc.busy.meta', locale)
      : download === 'done'
        ? tx('ui.doc.done.meta', locale)
        : meta
  // A row that opens the document and also downloads or previews it keeps its buttons.
  const actions = onDownload !== undefined || onPreview !== undefined
  // The reading badge is part of the title, inside its link when it has one (D0 v23), so the
  // link reads « Rapport annuel 2026, Non lu »; the space keeps the two words apart in that name.
  const badge = reading && (
    <>
      {' '}
      <span className={cx('iv-badge', reading === 'read' ? 'iv-badge--success' : 'iv-badge--info')}>
        {tx(reading === 'read' ? 'ui.doc.read' : 'ui.doc.unread', locale)}
      </span>
    </>
  )
  const mark = fresh && (
    <span className="iv-docrow__new">
      <span className="iv-sr">{tx('ui.doc.new', locale)}</span>
    </span>
  )
  const text = (
    <>
      <span className="iv-docrow__icon" aria-hidden="true">
        {type}
      </span>
      <span className="iv-docrow__text">
        <span className="iv-docrow__title">
          {href && actions ? (
            <As className="iv-docrow__link" href={href}>
              {mark}
              {title}
              {badge}
            </As>
          ) : (
            <>
              {mark}
              {title}
              {badge}
            </>
          )}
        </span>
        {download === 'error' ? (
          <span className="iv-docrow__error" role="alert">
            <Icon name="error" />
            {tx('ui.doc.failed.short', locale)}
          </span>
        ) : (
          <span className="iv-docrow__meta">{metaLine}</span>
        )}
      </span>
    </>
  )
  return (
    <li>
      {href && !actions ? (
        <As className="iv-docrow" href={href}>
          {text}
          {status}
          <span className="iv-docrow__go">
            <Icon name="chevron-right" />
          </span>
        </As>
      ) : (
        <div className="iv-docrow">
          {text}
          {status}
          {onPreview && download !== 'busy' && (
            <button
              type="button"
              className="iv-iconbtn"
              aria-label={fill(tx('ui.doc.preview', locale), { name: title })}
              onClick={onPreview}
            >
              <Icon name="visibility" />
            </button>
          )}
          {download === 'busy' && (
            <span className="iv-docrow__state" role="status" tabIndex={-1}>
              <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
              <span className="iv-sr">
                {fill(tx('ui.doc.downloading', locale), { name: title })}
              </span>
            </span>
          )}
          {download === 'done' && (
            <span className="iv-docrow__state iv-docrow__state--done" role="status" tabIndex={-1}>
              <Icon name="check-circle" />
              <span className="iv-sr">
                {fill(tx('ui.doc.downloaded', locale), { name: title })}
              </span>
            </span>
          )}
          {download === 'error' && (
            <button
              type="button"
              className="iv-iconbtn"
              aria-label={fill(tx('ui.doc.failed', locale), { name: title })}
              onClick={onDownload}
            >
              <Icon name="refresh" />
            </button>
          )}
          {download === 'idle' && onDownload && (
            <button
              type="button"
              className="iv-iconbtn"
              aria-label={downloadLabel ?? fill(tx('ui.doc.download', locale), { name: title })}
              onClick={onDownload}
            >
              <Icon name="download" />
            </button>
          )}
        </div>
      )}
    </li>
  )
}

function ToReadRow({
  title,
  type,
  meta,
  toRead,
  locale,
}: {
  title: string
  type: string
  meta: ReactNode
  toRead: NonNullable<Parameters<typeof DocumentRow>[0]['toRead']>
} & WithLocale) {
  const line =
    toRead.state === 'started'
      ? fill(tx('ui.doc.toread.stopped', locale), { page: toRead.page, pages: toRead.pages })
      : toRead.state === 'read'
        ? fill(tx('ui.doc.toread.at', locale), { date: toRead.date, time: toRead.time })
        : meta
  return (
    <li>
      <div className="iv-docrow">
        <span className="iv-docrow__icon" aria-hidden="true">
          {type}
        </span>
        <span className="iv-docrow__text">
          <span className="iv-docrow__title">
            {title}
            {toRead.state === 'read' && (
              <>
                {' '}
                <span className="iv-badge iv-badge--success">{tx('ui.doc.read', locale)}</span>
              </>
            )}
          </span>
          <span className="iv-docrow__meta">{line}</span>
        </span>
        <Button
          variant={toRead.state === 'read' ? 'tertiary' : 'secondary'}
          size="sm"
          aria-label={fill(tx(`ui.doc.toread.${toRead.state}.name`, locale), { title })}
          onClick={toRead.onRead}
        >
          {tx(`ui.doc.toread.${toRead.state}`, locale)}
        </Button>
      </div>
    </li>
  )
}

/**
 * KeyValue: label and value pairs (`dl.iv-kv`). `stacked` (kit addition, asked by D1) puts the
 * value under its label for a narrow side column.
 */
export function KeyValue({
  items,
  stacked,
  className,
}: {
  items: { label: ReactNode; value: ReactNode; key?: string }[]
  stacked?: boolean
  className?: string
}) {
  return (
    <dl className={cx('iv-kv', stacked && 'iv-kv--stacked', className)}>
      {items.map((item, i) => (
        <Fragment key={item.key ?? i}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

/**
 * Disclosure: a « Voir le détail » block, the native `details`, which needs no script and is
 * announced as expanded or collapsed. `meta` sits at the end of the title row (« 3 frais »);
 * `plain` drops the frame, for a « En savoir plus » link inside a card. Several framed blocks go
 * in one frame with `Disclosures`.
 */
export function Disclosure({
  summary,
  meta,
  children,
  open,
  plain,
}: {
  summary: ReactNode
  meta?: ReactNode
  children: ReactNode
  open?: boolean
  plain?: boolean
}) {
  return (
    <details className={cx('iv-disclosure', plain && 'iv-disclosure--plain')} open={open}>
      <summary>
        <Icon name="chevron-down" />
        <span className="iv-disclosure__title">{summary}</span>
        {meta && <span className="iv-disclosure__meta">{meta}</span>}
      </summary>
      <div className="iv-disclosure__body">{children}</div>
    </details>
  )
}

/** Disclosures: several Disclosure blocks in one frame, a rule between them; each opens alone. */
export function Disclosures({ children }: { children: ReactNode }) {
  return <div className="iv-disclosures">{children}</div>
}

/** EmptyState: nothing to show yet, why, and the one action that changes it. */
export function EmptyState({
  icon = 'folder',
  title,
  children,
  action,
  headingLevel: H = 'h2',
  box,
}: {
  icon?: IconName
  title: ReactNode
  children?: ReactNode
  action?: ReactNode
  headingLevel?: 'h2' | 'h3'
  /** Set as a card: it fills its column like the cards beside it. */
  box?: boolean
}) {
  return (
    <div className={cx('iv-empty', box && 'iv-box')}>
      <span className="iv-empty__icon">
        <Icon name={icon} size="lg" />
      </span>
      <H className="iv-t-title-3">{title}</H>
      {children && <p className="iv-t-body">{children}</p>}
      {action}
    </div>
  )
}

/** ErrorState: what failed, that nothing is lost, « Réessayer », and the code with help. */
export function ErrorState({
  title,
  children,
  onRetry,
  code,
  help,
  retrying,
  locale,
}: {
  title: ReactNode
  children?: ReactNode
  onRetry?: () => void
  /** A new attempt is running: the button shows it (`aria-busy`) and stays where it is. */
  retrying?: boolean
  /** « ERR-503 ». */
  code?: string
  /** A link to the support. */
  help?: ReactNode
} & WithLocale) {
  return (
    <div className="iv-empty" role="alert" aria-busy={retrying || undefined}>
      <span className="iv-empty__icon">
        <Icon name="error" size="lg" />
      </span>
      <h2 className="iv-t-title-3">{title}</h2>
      {children && <p className="iv-t-body">{children}</p>}
      {onRetry && (
        <Button icon="refresh" onClick={onRetry} busy={retrying}>
          {tx('ui.retry', locale)}
        </Button>
      )}
      {(code || help) && (
        <p className="iv-t-footnote iv-muted">
          {code && `${tx('ui.error.code', locale)} ${code}`}
          {code && help && ' · '}
          {help}
        </p>
      )}
    </div>
  )
}
