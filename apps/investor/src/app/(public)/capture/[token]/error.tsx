'use client'

import { LoadError } from '@/components/load-error'

/** A fault of `core` while the phone page opens: the portal's own words and « Réessayer ». */
export default function CaptureError({ reset }: { error: Error; reset: () => void }) {
  return <LoadError reset={reset} />
}
