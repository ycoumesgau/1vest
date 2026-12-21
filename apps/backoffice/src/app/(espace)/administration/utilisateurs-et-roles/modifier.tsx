'use client'

import type { Locale } from '@1vest/i18n'
import { Check, FormPanel, Icon, StatusBanner, TextArea } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { ROLES, type StaffRole } from '../../../../lib/staff'

type Texts = {
  title: string
  sub: string
  legend: string
  legendHelp: string
  roles: Record<StaffRole, { label: string; can: string }>
  second: string
  secondHelp: string
  /** Under a locked « Administration » (states 1 and 2). */
  lock: string | null
  reason: string
  reasonHelp: string
  note: string
  submit: string
  noRole: string
  noReason: string
  /** One's own account (D3 v167 `BO-90-modifier-vous`): the line above the roles. */
  lead: string | null
  /** `core`'s refusal of the last « Enregistrer », above the roles. */
  refused: string | null
}

/**
 * BO-90 « Modifier » (D3 v167 `BO-90-modifier`, `-vous`, `-etats`): the kit's narrow panel, no
 * scrim and not modal, the table live beside it. Four roles, one or several; under a ticked
 * « Middle office », its second approval. « Administration » ticked and locked on one's own
 * account (`lock`): sent as held, `core` refuses its removal anyway. A reason on every change;
 * « Enregistrer » with nothing changed closes the panel and writes nothing. Opened by the page's
 * address: closing goes back to the table.
 */
export function RolesPanel({
  id,
  account,
  close,
  held,
  secondHeld,
  max,
  texts,
  action,
  locale,
}: {
  id: string
  /** The account changed. */
  account: string
  close: string
  held: StaffRole[]
  secondHeld: boolean
  max: number
  texts: Texts
  action: (form: FormData) => Promise<void>
  locale: Locale
}) {
  const router = useRouter()
  const form = useRef<HTMLFormElement>(null)
  const [roles, setRoles] = useState<StaffRole[]>(held)
  const [second, setSecond] = useState(secondHeld)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<{ roles?: string; reason?: string }>({})
  const middle = roles.includes('middle_office')
  const secondNow = middle && second
  const changed =
    ROLES.some((r) => roles.includes(r) !== held.includes(r)) || secondNow !== secondHeld
  const leave = () => router.push(close, { scroll: false })
  const toggle = (role: StaffRole, on: boolean) => {
    setRoles((now) => (on ? [...now, role] : now.filter((r) => r !== role)))
    if (on) setErrors((e) => ({ ...e, roles: undefined }))
  }
  const send = () => {
    if (busy) return
    if (!changed) return leave()
    const missing = {
      roles: roles.length === 0 ? texts.noRole : undefined,
      reason: reason.trim() ? undefined : texts.noReason,
    }
    setErrors(missing)
    const first = missing.roles ? 'input[type=checkbox]' : missing.reason ? 'textarea' : null
    if (first) {
      form.current?.querySelector<HTMLElement>(first)?.focus()
      return
    }
    setBusy(true)
    form.current?.requestSubmit()
  }
  const lockId = `${id}-lock`
  const helpId = `${id}-roles-help`
  const errorId = `${id}-roles-error`
  return (
    <FormPanel
      id={id}
      open
      onClose={leave}
      title={texts.title}
      sub={texts.sub}
      submit={{ label: texts.submit, onClick: send, busy }}
      unsaved={
        changed || reason.trim()
          ? {
              onSave: send,
              onDiscard: () => {
                setRoles(held)
                setSecond(secondHeld)
                setReason('')
              },
            }
          : undefined
      }
      locale={locale}
    >
      <form ref={form} action={action} className="bo-stack">
        <input type="hidden" name="id" value={account} />
        {roles.map((role) => (
          <input key={role} type="hidden" name="roles" value={role} />
        ))}
        <input type="hidden" name="secondApproval" value={secondNow ? '1' : ''} />
        <input type="hidden" name="reason" value={reason} />
        {texts.refused && (
          <StatusBanner tone="error" locale={locale}>
            {texts.refused}
          </StatusBanner>
        )}
        {texts.lead && <p className="bo-sub">{texts.lead}</p>}
        <fieldset
          className={`iv-field bo90-roles${errors.roles ? ' iv-field--error' : ''}`}
          aria-describedby={errors.roles ? `${errorId} ${helpId}` : helpId}
        >
          <legend className="iv-field__label">{texts.legend}</legend>
          {ROLES.map((role) => {
            const locked = role === 'admin' && texts.lock !== null
            return (
              <div key={role} className="bo90-role-check">
                <Check
                  label={texts.roles[role].label}
                  description={texts.roles[role].can}
                  checked={roles.includes(role)}
                  disabled={locked}
                  aria-describedby={locked ? lockId : undefined}
                  onChange={(event) => toggle(role, event.currentTarget.checked)}
                />
                {locked && (
                  <span className="iv-field__help bo90-lock" id={lockId}>
                    {texts.lock}
                  </span>
                )}
                {role === 'middle_office' && middle && (
                  <div className="bo90-second">
                    <Check
                      label={texts.second}
                      description={texts.secondHelp}
                      checked={second}
                      onChange={(event) => setSecond(event.currentTarget.checked)}
                    />
                  </div>
                )}
              </div>
            )
          })}
          <span className="iv-field__help" id={helpId}>
            {texts.legendHelp}
          </span>
          {errors.roles && (
            <span className="iv-field__error" id={errorId}>
              {errors.roles}
            </span>
          )}
        </fieldset>
        <TextArea
          className="bo-fill"
          label={texts.reason}
          value={reason}
          onChange={(value) => {
            setReason(value)
            if (value.trim()) setErrors((e) => ({ ...e, reason: undefined }))
          }}
          rows={3}
          maxLength={max}
          help={texts.reasonHelp}
          error={errors.reason}
          keepHelp
          locale={locale}
        />
        <p className="iv-note">
          <Icon name="info" />
          <span>{texts.note}</span>
        </p>
      </form>
    </FormPanel>
  )
}
