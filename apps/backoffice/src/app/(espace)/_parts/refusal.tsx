'use client'

import type { Locale } from '@1vest/i18n'
import { FormPanel, RefusalReasons } from '@1vest/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type ComponentProps, useRef, useState } from 'react'
import { type RefusalReason, refusalText } from '../../../lib/refusal'
import { coreReason } from '../../../lib/refusal-params'

/**
 * « Refuser la pièce » (D0 v70 to v72, D3 v123 `BO-21-demandes-refus`): the kit's narrow panel,
 * no scrim, the page beside it live. A reason is required; picked, it fills the message, which
 * stays editable. `core` keeps one text and shows it to the sender: the reason and the message
 * (`refusalText`). « Autre » writes no message: the person must say why. Opened by the page's
 * address: closing goes back to the page without it.
 */
export function PieceRefusal({
  close,
  title,
  sub,
  submit,
  legend,
  messageLabel,
  help,
  compose,
  reasons,
  requirement,
  back,
  action,
  locale,
}: {
  close: string
  title: string
  sub: string
  submit: string
  legend: string
  messageLabel: string
  /** Under the message: « Prérempli par le motif, modifiable. ». */
  help: string
  /** How the reason and the message make one text for `core`: « {{reason}} : {{message}} ». */
  compose: string
  reasons: RefusalReason[]
  requirement: string
  back: string
  action: (form: FormData) => Promise<void>
  locale: Locale
}) {
  const router = useRouter()
  const form = useRef<HTMLFormElement>(null)
  const [value, setValue] = useState<string>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const picked = reasons.find((r) => r.value === value)
  // The message follows the reason until the person writes their own.
  const pick = (next: string) => {
    const was = reasons.find((r) => r.value === value)
    if (!message.trim() || message === was?.message)
      setMessage(reasons.find((r) => r.value === next)?.message ?? '')
    setValue(next)
  }
  const reason = picked ? refusalText(picked, message, compose) : ''
  const send = () => {
    if (busy) return
    const field = (selector: string) => form.current?.querySelector<HTMLElement>(selector)?.focus()
    // What is missing takes the focus: a reason, or the message « Autre » asks for.
    if (!picked) return field('input[type=radio]')
    if (!picked.message && !message.trim()) return field('textarea')
    setBusy(true)
    form.current?.requestSubmit()
  }
  const leave = () => router.push(close, { scroll: false })
  return (
    <FormPanel
      id="bo-piece-refusal"
      open
      onClose={leave}
      title={title}
      sub={sub}
      submit={{ label: submit, onClick: send, busy, danger: true }}
      unsaved={
        value || message
          ? {
              onSave: send,
              onDiscard: () => {
                setValue(undefined)
                setMessage('')
              },
            }
          : undefined
      }
      locale={locale}
    >
      <form ref={form} action={action} className="bo-stack">
        <input type="hidden" name="requirement" value={requirement} />
        <input type="hidden" name="action" value="reject" />
        <input type="hidden" name="back" value={back} />
        {/* The reason's code as `core` names it, and the words the sender reads (#689, #322). */}
        <input type="hidden" name="code" value={value ? coreReason(value) : ''} />
        <input type="hidden" name="reason" value={reason} />
        <RefusalReasons
          legend={legend}
          reasons={reasons}
          value={value}
          onChange={pick}
          message={{ value: message, onChange: setMessage }}
          messageLabel={messageLabel}
          messageHelp={help}
          locale={locale}
        />
      </form>
    </FormPanel>
  )
}

/** The link to a piece's refusal panel: the page keeps its scroll, the piece stays in view. */
export function StayLink(props: ComponentProps<typeof Link>) {
  return <Link scroll={false} {...props} />
}
