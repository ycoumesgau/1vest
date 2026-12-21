'use client'

import type { Locale } from '@1vest/i18n'
import { isRefusal, type Refusal, saidFor } from '@1vest/portal/refusal'
import {
  Button,
  Dialog,
  FieldsNote,
  FileDrop,
  FileRow,
  Mark,
  Note,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { useRef, useState } from 'react'
import {
  confirmAccount,
  type FileRefusal,
  prepareFirmDocument,
  readRib,
  sendBillingCode,
} from '../app/(espace)/cabinet/billing-actions'
import { day, say } from '../lib/format'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES, type Uploaded } from '../lib/upload'
import { sendToCore } from './send-to-core'

/** An IBAN by groups of four, as it is read on paper. */
const grouped = (iban: string) =>
  iban
    .replace(/\s+/g, '')
    .replace(/(.{4})/g, '$1 ')
    .trim()

type Slot =
  | { state: 'empty' }
  | { state: 'sending'; name: string; progress: number }
  | { state: 'reading'; name: string }
  | { state: 'error'; name: string; error: FileRefusal | string }
  | { state: 'ok'; name: string; documentId: string }

type Failure = Refusal | 'iban' | 'code' | 'expired' | 'attempts' | 'too_many' | 'failed'

/**
 * PAR-60 « Changer de compte » (D2 v147, PAR-60 · États 3): the firm's RIB dropped and read (the
 * IBAN and the holder, « Lu sur le relevé d'identité bancaire »), then confirmed by the six-digit
 * code sent by e-mail to the head. The account reads « À vérifier » until 1vest checks it.
 */
export function ChangeAccount({
  onChanged,
  locale,
  refused,
}: {
  onChanged: () => void
  locale: Locale
  /**
   * The account 1vest refused (D2 v152, state 3): the trigger reads « Déposer un autre RIB », as
   * the primary action, and the dialog opens on the refusal and its reason.
   */
  refused?: { at: string; reason: string | null } | null
}) {
  const [open, setOpen] = useState(false)
  const [slot, setSlot] = useState<Slot>({ state: 'empty' })
  const [iban, setIban] = useState('')
  const [read, setRead] = useState(false)
  const [holder, setHolder] = useState<string | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [failure, setFailure] = useState<Failure | null>(null)
  const [busy, setBusy] = useState(false)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const current = useRef<File | null>(null)

  const reset = () => {
    setSlot({ state: 'empty' })
    setIban('')
    setRead(false)
    setHolder(null)
    setTo(null)
    setCode('')
    setFailure(null)
    sent.current = null
    current.current = null
  }
  const close = () => {
    reset()
    setOpen(false)
  }

  const choose = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    current.current = file
    setFailure(null)
    setSlot({ state: 'sending', name: file.name, progress: 0 })
    const uploaded = await sendToCore(file, null, prepareFirmDocument, sent, {
      progress: (pct) =>
        setSlot((s) =>
          s.state === 'sending' && current.current === file ? { ...s, progress: pct } : s,
        ),
    })
    if (current.current !== file) return
    if ('error' in uploaded) {
      setSlot(
        uploaded.error === 'cancelled'
          ? { state: 'empty' }
          : { state: 'error', name: file.name, error: uploaded.error },
      )
      return
    }
    setSlot({ state: 'reading', name: file.name })
    const reading = await readRib(uploaded).catch(() => null)
    sent.current = null
    if (current.current !== file) return
    if (!reading?.ok) {
      setSlot({ state: 'error', name: file.name, error: reading?.error ?? 'failed' })
      return
    }
    setIban(reading.iban ? grouped(reading.iban) : '')
    setRead(reading.iban !== null)
    setHolder(reading.accountHolder)
    setTo(reading.to)
    if (!reading.to) setFailure('failed')
    setSlot({ state: 'ok', name: file.name, documentId: reading.documentId })
  }

  const resend = async () => {
    setFailure(null)
    const answer = await sendBillingCode().catch(() => ({
      ok: false as const,
      error: 'failed' as const,
    }))
    if (answer.ok) {
      setTo(answer.to)
      setCode('')
    } else setFailure(answer.error)
  }

  const submit = async () => {
    if (slot.state !== 'ok') return
    if (!iban.trim()) return setFailure('iban')
    if (!/^\d{6}$/.test(code.trim())) return setFailure('code')
    setBusy(true)
    const answer = await confirmAccount({
      documentId: slot.documentId,
      iban: iban.replace(/\s+/g, ''),
      code: code.trim(),
    }).catch(() => ({ ok: false as const, error: 'failed' as const }))
    setBusy(false)
    if (answer.ok) {
      close()
      onChanged()
      return
    }
    setFailure(answer.error)
  }

  const fileMessage = (error: string) =>
    saidFor(
      error,
      say(
        error === 'daily_cap'
          ? 'partner.pay.file.daily_cap'
          : error === 'content' || error === 'type' || error === 'size'
            ? 'partner.pay.file.content'
            : 'partner.pay.file.unavailable',
        locale,
      ),
      locale,
    )
  const codeError =
    failure === 'code' || failure === 'expired' || failure === 'attempts' || failure === 'too_many'
      ? say(`partner.firm.account.error.${failure}`, locale)
      : undefined

  return (
    <>
      <Button
        variant={refused ? 'primary' : 'secondary'}
        className="par-firm__change"
        onClick={() => setOpen(true)}
      >
        {say(refused ? 'partner.refused.account.other' : 'partner.firm.billing.change', locale)}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={say('partner.firm.account.title', locale)}
        locale={locale}
        actions={
          <>
            <Button variant="tertiary" onClick={close}>
              {say('partner.firm.account.cancel', locale)}
            </Button>
            <Button
              variant="primary"
              onClick={submit}
              busy={busy}
              disabled={slot.state !== 'ok' || !to}
            >
              {say('partner.firm.account.confirm', locale)}
            </Button>
          </>
        }
      >
        <div className="iv-vstack par-dialog-body">
          {refused && (
            <Note>
              {refused.reason
                ? say('partner.refused.account.note', locale, {
                    date: day(refused.at, locale),
                    reason: refused.reason,
                  })
                : say('partner.refused.account.note.none', locale, {
                    date: day(refused.at, locale),
                  })}
            </Note>
          )}
          <p>{say('partner.firm.account.text', locale)}</p>
          <FieldsNote locale={locale} />
          {slot.state === 'empty' ? (
            <FileDrop
              title={say('partner.firm.account.drop', locale)}
              overTitle={say('partner.firm.account.over', locale)}
              hint={say('partner.pay.deposit.hint', locale)}
              accept={ACCEPTED_DOCUMENTS.join(',')}
              maxBytes={MAX_DOCUMENT_BYTES}
              onFiles={choose}
              locale={locale}
            />
          ) : (
            <FileRow
              name={slot.name}
              state={slot.state}
              progress={slot.state === 'sending' ? slot.progress : undefined}
              message={
                slot.state === 'error'
                  ? fileMessage(slot.error)
                  : slot.state === 'ok'
                    ? say('partner.firm.account.read', locale)
                    : undefined
              }
              onRemove={slot.state === 'ok' ? reset : undefined}
              onReplace={slot.state === 'error' ? reset : undefined}
              locale={locale}
            />
          )}
          {slot.state === 'ok' && (
            <>
              <TextField
                label={say('partner.firm.account.iban', locale)}
                value={iban}
                onChange={(e) => {
                  setIban(e.target.value)
                  setRead(false)
                  if (failure === 'iban') setFailure(null)
                }}
                help={
                  read ? (
                    <>
                      <Mark icon="document" text={say('partner.firm.account.mark', locale)} />
                      {holder && (
                        <> {say('partner.firm.account.holder', locale, { name: holder })}</>
                      )}
                    </>
                  ) : (
                    say('partner.firm.account.unread', locale)
                  )
                }
                error={
                  failure === 'iban' ? say('partner.firm.account.error.iban', locale) : undefined
                }
                autoComplete="off"
                spellCheck={false}
                locale={locale}
              />
              {to && (
                <TextField
                  label={say('partner.firm.account.code', locale, { to })}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value)
                    if (codeError) setFailure(null)
                  }}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder={say('partner.firm.account.code.placeholder', locale)}
                  help={say('partner.firm.account.code.help', locale)}
                  error={codeError}
                  locale={locale}
                />
              )}
              {(failure === 'expired' || failure === 'attempts' || !to) && (
                <Button variant="tertiary" size="sm" onClick={resend}>
                  {say('partner.firm.account.resend', locale)}
                </Button>
              )}
            </>
          )}
          {(failure === 'failed' || isRefusal(failure ?? undefined)) && (
            <StatusBanner
              tone="error"
              title={saidFor(
                failure ?? undefined,
                say('partner.firm.account.failed', locale),
                locale,
              )}
              locale={locale}
            />
          )}
        </div>
      </Dialog>
    </>
  )
}
