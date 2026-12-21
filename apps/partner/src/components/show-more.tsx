'use client'

import { Button } from '@1vest/ui'
import { type ReactNode, useState } from 'react'

/**
 * Five lines, then « Voir les 7 demandes », which opens the list in place and becomes « Voir
 * moins » (D2 v180 `PAR-25-rachats` 2 bis). The lines are the server's; past the fifth, CSS hides
 * them until the list is open (`.par-more-rows`).
 */
export function ShowMore({
  id,
  more,
  less,
  children,
}: {
  id: string
  more: string
  less: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div id={id} className="par-more-rows" data-open={open || undefined}>
        {children}
      </div>
      <Button
        variant="tertiary"
        size="sm"
        className="par-more-rows__toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? less : more}
      </Button>
    </>
  )
}
