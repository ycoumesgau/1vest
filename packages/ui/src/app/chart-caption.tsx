import type { ReactNode } from 'react'

// Not exported from the kit's index: a part of its charts, drawn in their gallery blocks.

/**
 * What a chart can carry beside its title (D0 v144, « Épingler un graphique »): an action right
 * of the title (`figcaption.iv-chart__head`, the title in `__title`, the action in `__pin`), and
 * the line that explains it when it cannot act (`p.iv-chart__capnote`, under the caption).
 */
export type ChartHeadProps = { action?: ReactNode; actionNote?: ReactNode }

/**
 * A chart's caption. With an action, the title keeps the caption's id, so that what names the
 * chart is its title, never the action's words.
 */
export function ChartCaption({
  id,
  title,
  note,
  action,
  actionNote,
}: { id?: string; title: ReactNode; note?: ReactNode } & ChartHeadProps) {
  if (!action) {
    return (
      <figcaption id={id}>
        {title}
        {note && <small>{note}</small>}
      </figcaption>
    )
  }
  return (
    <>
      <figcaption className="iv-chart__head">
        <span className="iv-chart__title" id={id}>
          {title}
          {note && <small>{note}</small>}
        </span>
        <span className="iv-chart__pin">{action}</span>
      </figcaption>
      {actionNote}
    </>
  )
}
