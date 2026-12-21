import { LinkPage } from '@1vest/portal/server'
import type { Metadata } from 'next'

// The token is in the address: the page's Referer is its origin only, never the token. Not
// `no-referrer`, under which a browser posts the form with `Origin: null`, which the sign-in
// refuses as it refuses any opaque origin.
export const metadata: Metadata = { referrer: 'strict-origin' }

/** The e-mail's link: the page posts its token, never a GET (see LinkForm). */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  return <LinkPage audience="backoffice" token={(await searchParams).token} />
}
