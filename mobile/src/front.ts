// Back in front (#714): the page asked the phone's settings for the microphone, or simply went
// away; once the app is in front again and nothing covers the page (the lock passed), the shell
// says `app.active` once, so that the page reads the microphone again. A pure rule, tested off the
// phone; `App.tsx` keeps the flag and sends the message.

/** Whether the page was away, after a change of the app's state (`AppState`). */
export function away(was: boolean, event: { app: string }): boolean {
  if (event.app !== 'active') return true
  return was
}

/** Whether to say `app.active` now: the page was away and is uncovered. */
export function sayBackInFront(wasAway: boolean, covered: boolean): boolean {
  return wasAway && !covered
}

/**
 * Whether the page is uncovered: its space open (past the lock), no question, scan, offline page
 * or app-switcher cover over it. Only then may `app.active` reach it, never behind Face ID.
 */
export function uncovered(cover: {
  phase: string
  ask: unknown
  scan: unknown
  offline: boolean
  switcher: boolean
}): boolean {
  return (
    cover.phase === 'open' &&
    cover.ask === null &&
    cover.scan === null &&
    !cover.offline &&
    !cover.switcher
  )
}

/**
 * The web view's media rule (#714): inline playback, and on iOS the microphone granted to the
 * portal's own host with no prompt of the web view, refused to any other origin.
 */
export const MEDIA = {
  allowsInlineMediaPlayback: true,
  mediaCapturePermissionGrantType: 'grantIfSameHostElseDeny',
} as const
