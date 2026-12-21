import { type AppLinks, type Platform, platformOf } from '@1vest/portal/server'

/**
 * What `/application` does for one visit (#1107, D1 suite v41 `ApplicationPublique`): a phone
 * whose platform has its link goes straight to its store; with no link at all, the page says the
 * app is not offered (state 3); a phone whose platform has none is told so (state 4 a); anything
 * else, a computer or an unknown device, chooses among the links there are (states 1, 2, 4 b). A
 * choice without its link is never shown: no « bientôt disponible » (the owner, 8 December 2026).
 */
export type ApplicationView =
  | { kind: 'store'; to: string }
  | { kind: 'none' }
  | { kind: 'missing'; platform: Platform }
  | { kind: 'choose'; links: AppLinks }

export function applicationView(
  links: AppLinks | null,
  userAgent: string | null | undefined,
): ApplicationView {
  if (!links || (!links.ios && !links.android)) return { kind: 'none' }
  const platform = platformOf(userAgent)
  if (!platform) return { kind: 'choose', links }
  const to = links[platform]
  return to ? { kind: 'store', to } : { kind: 'missing', platform }
}
