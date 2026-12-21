'use client'

import { Button } from '@1vest/ui'
import { useLexicon } from '@/components/lexicon'

/** « Voir le lexique » (D1 v239 `AideContact`): the page's lexicon panel, at its start. */
export function LexiconButton({ label }: { label: string }) {
  const lexicon = useLexicon()
  if (!lexicon) return null
  return (
    <Button variant="secondary" size="sm" onClick={() => lexicon.open()}>
      {label}
    </Button>
  )
}
