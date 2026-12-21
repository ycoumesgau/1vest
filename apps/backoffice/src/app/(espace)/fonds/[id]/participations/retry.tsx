'use client'

import { useEffect, useRef } from 'react'
import { useFormStatus } from 'react-dom'
import { retryTranslationAction } from './actions'

/**
 * « Réessayer la traduction » (D3 v151, 5): the model answers in the request, so the button is
 * busy (`aria-busy`, the kit's spinner) and sent once while its own request runs; « Enregistrer »
 * sending the same form leaves it as it is.
 */
export function RetryTranslation({ label }: { label: string }) {
  const { pending } = useFormStatus()
  const mine = useRef(false)
  const busy = pending && mine.current
  useEffect(() => {
    if (!pending) mine.current = false
  }, [pending])
  return (
    <button
      type="submit"
      formAction={retryTranslationAction}
      formNoValidate
      className="iv-button iv-button--secondary iv-button--sm"
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      onClick={(event) => {
        if (busy) event.preventDefault()
        else mine.current = true
      }}
    >
      {label}
    </button>
  )
}
