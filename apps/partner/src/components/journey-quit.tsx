'use client'

import NextLink from 'next/link'
import { usePathname } from 'next/navigation'

/**
 * « Quitter le parcours » (D2 `Parcours`): a client's tunnels (PAR-22, PAR-24) lead back to the
 * clients (PAR-20), the subscription's to the subscriptions (PAR-30), the yearly attestation
 * (PAR-62) to the firm (PAR-60), « Préparer un rachat » to the client's portfolio (PAR-25).
 */
export function JourneyQuit({ label }: { label: string }) {
  const path = usePathname() ?? ''
  // PAR-21 « Préparer un rachat » leads back to the client's portfolio (PAR-25), where it began.
  const redeem = /^\/clients\/([^/]+)\/rachat$/.exec(path)
  return (
    <NextLink
      className="iv-link iv-t-footnote"
      href={
        redeem
          ? `/clients/${redeem[1]}/portefeuille`
          : path.startsWith('/clients')
            ? '/clients'
            : path.startsWith('/attestation')
              ? '/cabinet'
              : '/souscriptions'
      }
    >
      {label}
    </NextLink>
  )
}
