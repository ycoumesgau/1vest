import { GUIDE_CORNERS, type GuideCorner } from '@1vest/ui'

/**
 * The corner the visitor put the guide in (D0 v137): kept on every page and in the three
 * applications until the journey ends, a new journey starting at the top right of a desk (the
 * owner on 16 December 2026, after the bottom left of 15 December), the phone's sheet at the
 * bottom. A cookie of
 * the guide layer, host-only as every cookie but the visitor's mark (guided journeys ADR, point
 * C), holding the run it was chosen in and the corner (`<run>.<corner>`, a dot that no encoding of a cookie touches): another run reads the
 * default. A relay to another application carries it in its form (`corner`), and that
 * application's « Reprendre » sets it there. It holds nothing of the visitor, and the server
 * reads it so that the page is drawn with the guide in its place.
 */
export const CORNER_COOKIE = 'iv_guide_corner'
export const DEFAULT_CORNER: GuideCorner = 'top-right'
/** The phone's sheet, when the visitor has not moved it: at the bottom, under the thumb. */
export const PHONE_CORNER: GuideCorner = 'bottom-left'

/** Whether a value is one of the four corners. */
export const isCorner = (value: unknown): value is GuideCorner =>
  GUIDE_CORNERS.includes(value as GuideCorner)

/** The corner kept for `run` in a `cookie` header, else none (the default, by the screen). */
export function cornerOf(header: string | null, run: string): GuideCorner | undefined {
  for (const part of (header ?? '').split(';')) {
    const [key, value = ''] = part.trim().split('=')
    if (key !== CORNER_COOKIE) continue
    const [of, corner] = value.split('.')
    if (of === run && isCorner(corner)) return corner
  }
  return undefined
}

/** The visitor's corner kept for this run, in this application, until the browser closes. */
export function keepCorner(run: string, corner: GuideCorner) {
  document.cookie = [
    `${CORNER_COOKIE}=${run}.${corner}`,
    'path=/',
    'SameSite=Lax',
    ...(window.location.protocol === 'https:' ? ['Secure'] : []),
  ].join('; ')
}
