import type { Locale } from '@1vest/i18n'
import { cookies, headers } from 'next/headers'
import { cache } from 'react'
import { type Audience, type Caller, core, type Me } from './core'
import { visitorOf } from './visitor'

/**
 * The portal's own cookies (auth ADR): host-only, HttpOnly, Secure, SameSite=Lax, set by the
 * portal's server. The session cookie holds the opaque token `core` opened; the sign-in cookie
 * holds the address between the two steps, so it never reaches an address bar; the language
 * cookie holds the choice of INV-01's selector.
 */
export const SESSION_COOKIE = 'iv_session'
export const SIGNIN_COOKIE = 'iv_signin'
export const LOCALE_COOKIE = 'iv_locale'
/** INV-03: the invitation's token while its code is awaited, never the address. */
export const INVITATION_COOKIE = 'iv_invitation'
/** INV-05: a sign-up's code is awaited; its session opens on INV-04 « Bienvenue ». */
export const SIGNUP_COOKIE = 'iv_signup'
/** INV-103 « Apparence » on this browser: `light` or `dark`; none follows the device (Auto). */
export const APPEARANCE_COOKIE = 'iv_appearance'

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  path: '/',
  maxAge,
})

/** The visitor's address and browser, as the portal's server received them. */
export function callerOf(request: { headers: Headers }, token?: string | null): Caller {
  return {
    token: token ?? null,
    ip: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
    userAgent: request.headers.get('user-agent'),
    ...visitorOf(request.headers),
  }
}

/** The session's token, from the portal's cookie. */
export async function sessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null
}

/** The caller of a server component: its token, address and browser. */
export async function caller(): Promise<Caller> {
  return callerOf({ headers: await headers() }, await sessionToken())
}

/**
 * Who the session is, read from `core` once per request (`me`); null without a session, or for
 * one `core` no longer knows (ended, idle, of another audience).
 */
export const viewer = cache(async (audience: Audience): Promise<Me | null> => {
  const who = await caller()
  if (!who.token) return null
  const answer = await core.me(audience, who)
  return answer.status === 200 ? answer.body : null
})

/**
 * The theme of the page (INV-103 « Apparence »): this browser's choice, else the account's when
 * `core` gives it with the session; none (Auto) follows the device's setting.
 */
export const appearance = cache(async (audience: Audience): Promise<'light' | 'dark' | null> => {
  const chosen = (await cookies()).get(APPEARANCE_COOKIE)?.value
  if (chosen === 'light' || chosen === 'dark') return chosen
  if (chosen === 'auto') return null
  const account = (await viewer(audience))?.user.appearance
  return account === 'light' || account === 'dark' ? account : null
})

/** The language: the visitor's choice, else the account's, else French. */
export const locale = cache(async (audience: Audience): Promise<Locale> => {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value
  if (chosen === 'fr' || chosen === 'en') return chosen
  return (await viewer(audience))?.user.locale ?? 'fr'
})
