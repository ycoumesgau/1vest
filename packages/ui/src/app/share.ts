/** The step of an arrow key on ResizeHandle, in points of the conversation's share (D0 v142). */
export const RESIZE_STEP = 5

/** The share both columns return to: on Enter, on a double click, and when a view first shows. */
export const RESIZE_EVEN = 50

/** `value` within the bounds; with bounds that cross (a window too narrow), the even share. */
export function clampShare(value: number, min: number, max: number): number {
  if (min > max) return RESIZE_EVEN
  return Math.min(max, Math.max(min, value))
}
