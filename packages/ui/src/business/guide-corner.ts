/**
 * Moving the guide (D0 v137, GuideCard): four corners, never a free place, the card and the pill
 * sharing one. At phone width, the bar is at the bottom or at the top (`top-*` there).
 */
export type GuideCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'

export const GUIDE_CORNERS: readonly GuideCorner[] = [
  'bottom-right',
  'bottom-left',
  'top-right',
  'top-left',
]

/** The visitor's choice of corner, and what to do with a new one. */
export type GuidePlace = { corner: GuideCorner; onMove: (corner: GuideCorner) => void }

/** The corner nearest a point of the window. */
export function nearestCorner(x: number, y: number, width: number, height: number): GuideCorner {
  return `${y < height / 2 ? 'top' : 'bottom'}-${x < width / 2 ? 'left' : 'right'}` as GuideCorner
}

/** The corner an arrow key sends the guide to from `corner`; at phone width, up or down only. */
export function cornerBy(corner: GuideCorner, key: string, sheet = false): GuideCorner | null {
  const [v, h] = corner.split('-') as ['top' | 'bottom', 'left' | 'right']
  const to =
    key === 'ArrowUp'
      ? `top-${h}`
      : key === 'ArrowDown'
        ? `bottom-${h}`
        : !sheet && key === 'ArrowLeft'
          ? `${v}-left`
          : !sheet && key === 'ArrowRight'
            ? `${v}-right`
            : null
  return to === null || to === corner ? null : (to as GuideCorner)
}

/** Whether a corner is at the top of the window (at phone width, the bar's « En haut »). */
export const isTop = (corner: GuideCorner) => corner.startsWith('top')
