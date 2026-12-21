import { visitorProxy } from '@1vest/portal/visitor'
import type { NextRequest } from 'next/server'

/** The browser's visitor mark, given on its first page (guided journeys ADR, point C). */
export function proxy(request: NextRequest) {
  return visitorProxy(request)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon|icons|images|fonts|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2?|css|js|map|txt|xml|json)$).*)',
  ],
}
