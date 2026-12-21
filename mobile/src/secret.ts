// When the shell gives the phone's secret, and when it draws a new one (`2026-12-01-face-id-proof.md`,
// #426): pure rules, so that each is tested off the phone.

/** The secret goes with `device` only right after it was drawn, Face ID chosen and available. */
export const secretToSend = (
  key: string | null | undefined,
  ready: boolean,
  faceIdOn: boolean,
): string | undefined => (key && ready && faceIdOn ? key : undefined)

/**
 * A page saying « signed in » draws a new secret only for a new session (`core` dropped the
 * former with its session), Face ID chosen and available; never on each page.
 */
export const drawsOnSession = (wasSignedIn: boolean, faceIdOn: boolean, ready: boolean) =>
  !wasSignedIn && faceIdOn && ready

/** Face ID proves an act only when the person chose Face ID on this phone. */
export const mayProve = (faceIdOn: boolean) => faceIdOn === true
