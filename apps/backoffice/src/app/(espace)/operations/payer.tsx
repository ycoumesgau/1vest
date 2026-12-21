'use client'

import { Icon } from '@1vest/ui'
import { type ReactNode, useEffect, useState } from 'react'

/**
 * « Accepter le payeur » (D3 v205 `BO-80-payeur`): inactive with its reason until the reason is
 * written and a document of the holder chosen, read from the form it submits; with no document
 * in the file, inactive with the way to ask for one. `core` checks both again.
 */
export function AcceptPayer({
  form,
  label,
  why,
  children,
}: {
  form: string
  /** What follows the button in the foot, before its reason (« Refuser le payeur »). */
  children?: ReactNode
  label: string
  /** The reasons, by what is missing; `none` when the file holds no document to choose. */
  why: { both: string; reason: string; evidence: string; none: string | null }
}) {
  const [missing, setMissing] = useState<'both' | 'reason' | 'evidence' | null>('both')
  useEffect(() => {
    const el = document.getElementById(form) as HTMLFormElement | null
    if (!el) return
    const read = () => {
      const data = new FormData(el)
      const reason = String(data.get('reason') ?? '').trim() !== ''
      const evidence = String(data.get('documentId') ?? '') !== ''
      setMissing(
        reason && evidence ? null : !reason && !evidence ? 'both' : reason ? 'evidence' : 'reason',
      )
    }
    read()
    el.addEventListener('input', read)
    el.addEventListener('change', read)
    return () => {
      el.removeEventListener('input', read)
      el.removeEventListener('change', read)
    }
  }, [form])
  const reason = why.none ?? (missing ? why[missing] : null)
  const id = `${form}-accept-why`
  return (
    <>
      <button
        type="submit"
        form={form}
        name="decision"
        value="match"
        className="iv-button iv-button--primary"
        aria-disabled={reason ? true : undefined}
        aria-describedby={reason ? id : undefined}
        onClick={(event) => {
          if (reason) event.preventDefault()
        }}
      >
        {label}
      </button>
      {children}
      {reason && (
        <p className="iv-note bo-foot-why" id={id}>
          <Icon name="info" />
          <span>{reason}</span>
        </p>
      )}
    </>
  )
}
