import { authRoutes } from '@1vest/portal/server'
import { NextResponse } from 'next/server'

export const POST = authRoutes('backoffice').profile

/**
 * A profile opened from the mobile app's home reaches this space in the phone's browser as an
 * address, its form's fields left behind: that browser was offered a file to download (owner's
 * test of 16/12/2026). It is sent to the space's sign-in page, whose people open it in one tap;
 * nobody is signed in by an address.
 */
export const GET = (request: Request) =>
  NextResponse.redirect(new URL('/connexion', request.url), 303)
