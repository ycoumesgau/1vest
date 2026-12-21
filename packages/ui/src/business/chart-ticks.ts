/** The room a date of the x axis takes (« févr. 2026 ») with its gap, in pixels. */
const DATE_ROOM = 84

/**
 * Which points carry a date under the x axis: five at most, as many as fit the plot's width so
 * that no two dates run into each other on a phone (D1 `MFonds`), the first and the last always.
 */
export function dateTicksOf(points: number, plotWidth: number): number[] {
  const count = Math.min(5, points, Math.max(2, Math.floor(plotWidth / DATE_ROOM)))
  return Array.from({ length: count }, (_, k) =>
    Math.round((k * (points - 1)) / Math.max(1, count - 1)),
  ).filter((v, i, a) => a.indexOf(v) === i)
}
