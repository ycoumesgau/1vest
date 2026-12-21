import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

/**
 * Where the QR code's address sends a link that leads nowhere: always a 404, whose page
 * (`not-found.tsx`) is D1 v246 `MAgendaCodeIntrouvable`.
 */
export default function CodeGonePage() {
  notFound()
}
