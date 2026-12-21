'use client'

import { Button } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { openEntityUpdate } from '@/app/(espace)/entites/actions'

/**
 * « Mettre à jour » on an entity's card (D1 v249 `Entites`): `core` opens the update of its
 * approved file, then the cards' page opens. An update already open is answered as it is.
 */
export function OpenEntityUpdate({
  holderId,
  label,
  failed,
  primary,
}: {
  holderId: string
  label: string
  failed: string
  primary: boolean
}) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const [error, setError] = useState(false)
  return (
    <>
      {error && (
        <p className="iv-field__error inv-entity__error" role="alert">
          {failed}
        </p>
      )}
      <Button
        variant={primary ? 'primary' : 'secondary'}
        size="sm"
        busy={busy}
        onClick={() =>
          start(async () => {
            setError(false)
            const done = await openEntityUpdate(holderId)
            if (done.ok) router.push(`/entites/${holderId}/mise-a-jour`)
            else setError(true)
          })
        }
      >
        {label}
      </Button>
    </>
  )
}
