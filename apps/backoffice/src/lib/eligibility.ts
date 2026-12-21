/**
 * How the back office labels a class from its subscribers (#616; D3 v163
 * `BO-61-eligibilite-etats`): the page and « Qui peut souscrire » (a client component) read the
 * same rule. It is core's `onThePlatform` as the frames draw it, a class with no subscriber
 * checked aside (ADR `2026-12-02-share-class-eligibility.md`): subscribers who never subscribe
 * here (state 1), or holding routes without the pure registered form (state 7, D3 v165, #656).
 */

/** « Jamais proposée »: only the management team or financial institutions, who do not subscribe on the platform. */
export const neverOffered = (kinds: readonly string[]) =>
  kinds.length > 0 && kinds.every((k) => k === 'management_team' || k === 'financial_institution')

/** A class only insurers subscribe: their unit-linked contracts, outside the demonstration. */
export const insurersOnly = (kinds: readonly string[]) =>
  kinds.length > 0 && kinds.every((k) => k === 'insurer')

/** Holding routes set, the pure registered form not among them: the platform records none (#656). */
export const withoutPureRegistered = (routes: readonly string[]) =>
  routes.filter(Boolean).length > 0 && !routes.includes('pure_registered')

/** A class the platform never offers, for either reason: its badge, its line, its picker. */
export const classNeverOffered = (c: {
  subscriberKinds: readonly string[]
  holdingRoutes: readonly string[]
}) => neverOffered(c.subscriberKinds) || withoutPureRegistered(c.holdingRoutes)
