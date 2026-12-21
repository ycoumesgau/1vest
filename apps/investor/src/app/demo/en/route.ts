import { cookieOptions, LOCALE_COOKIE } from '@1vest/portal/server'
import { NextResponse } from 'next/server'

/** `1vest.app/en`: the home page in English. The language is a cookie, so the address sets it and leaves. */
export function GET(request: Request) {
  const response = NextResponse.redirect(new URL('/', request.url), 303)
  response.cookies.set(LOCALE_COOKIE, 'en', { ...cookieOptions(365 * 86_400), httpOnly: false })
  return response
}
