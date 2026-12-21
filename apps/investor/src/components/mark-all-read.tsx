'use client'

import { Button } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

/** « Tout marquer comme lu » (D1 `MNotifications`): `core` marks them, the page is read again. */
export function MarkAllRead({
  ids,
  label,
  failed,
}: {
  ids: string[]
  label: string
  /** Said when `core` refused: the notifications stay unread. */
  failed: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState(false)
  return (
    <>
      <Button
        variant="tertiary"
        size="sm"
        busy={busy}
        onClick={async () => {
          setBusy(true)
          setRefused(false)
          const response = await fetch('/auth/notifications', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ids }),
          }).catch(() => null)
          setBusy(false)
          if (!response?.ok) setRefused(true)
          else router.refresh()
        }}
      >
        {label}
      </Button>
      {refused && (
        <p className="iv-t-caption inv-refused" role="alert">
          {failed}
        </p>
      )}
    </>
  )
}
