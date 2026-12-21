'use client'

import type { Locale } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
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
  Toast,
  Toasts,
} from '@1vest/ui'
import { useRef, useState } from 'react'
import {
  depositInvoice,
  type FileRefusal,
  prepareFirmDocument,
  readInvoice,
} from '../app/(espace)/cabinet/billing-actions'
import { day, money, say } from '../lib/format'
import { parseEuros } from '../lib/journey'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES, type Uploaded } from '../lib/upload'
import { sendToCore } from './send-to-core'

/** Cents as the field shows them, without the currency: « 3 263,14 ». */
const plain = (cents: number, locale: Locale) =>
  new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100)

/**
 * The amount typed, in cents, as the reader writes it: « 3 263,14 » in French, « 3,263.14 » in
 * English (its comma groups thousands). NaN when it is not an amount; null when empty.
 */
export const amountIn = (text: string, locale: Locale) =>
  parseEuros(locale === 'en' ? text.replace(/,/g, '') : text)

type Slot =
  | { state: 'empty' }
  | { state: 'sending'; name: string; progress: number }
  | { state: 'reading'; name: string }
  | { state: 'error'; name: string; error: FileRefusal | string }
  | { state: 'ok'; name: string; documentId: string; read: boolean }

/**
 * PAR-53 « Déposer ma facture » (D2 v147, PAR-53 · États 2 and 3): the firm's own invoice in place
 * of the one 1vest drew up. The file is dropped and read; its number and amount are proposed
 * (« Lu sur la facture ») and the head checks them; an amount that is not the statement's, tax
 * included, is refused beside the field.
 */
export function DepositInvoice({
  statementId,
  amountWithTax,
  vat,
  locale,
  refused,
}: {
  statementId: string
  amountWithTax: number
  vat: number
  locale: Locale
  /**
   * The firm's invoice 1vest refused (D2 v153 `PAR-53-refus-etats`, state 3): the button and the
   * dialog read « Déposer une autre facture », the primary action, the refusal and its reason first.
   */
  refused?: { at: string; reason: string; number: string | null } | null
}) {
  const [open, setOpen] = useState(false)
  const [slot, setSlot] = useState<Slot>({ state: 'empty' })
  const [number, setNumber] = useState('')
  const [amount, setAmount] = useState('')
  const [readNumber, setReadNumber] = useState(false)
  const [readAmount, setReadAmount] = useState(false)
  const [errors, setErrors] = useState<{ number?: string; amount?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const current = useRef<File | null>(null)

  const reset = () => {
    setSlot({ state: 'empty' })
    setNumber('')
    setAmount('')
    setReadNumber(false)
    setReadAmount(false)
    setErrors({})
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
    setErrors({})
    setSlot({ state: 'sending', name: file.name, progress: 0 })
    const uploaded = await sendToCore(file, null, prepareFirmDocument, sent, {
      progress: (pct) =>
        setSlot((s) =>
          s.state === 'sending' && current.current === file ? { ...s, progress: pct } : s,
        ),
    })
    if (current.current !== file) return
    if ('error' in uploaded) {
      if (uploaded.error !== 'cancelled')
        setSlot({ state: 'error', name: file.name, error: uploaded.error })
      else setSlot({ state: 'empty' })
      return
    }
    setSlot({ state: 'reading', name: file.name })
    const reading = await readInvoice(statementId, uploaded).catch(() => null)
    // The key was offered to `core`: a new try sends the bytes again (#185).
    sent.current = null
    if (current.current !== file) return
    if (!reading?.ok) {
      setSlot({ state: 'error', name: file.name, error: reading?.error ?? 'failed' })
      return
    }
    setNumber(reading.number ?? '')
    setAmount(reading.amount === null ? '' : plain(reading.amount, locale))
    setReadNumber(reading.number !== null)
    setReadAmount(reading.amount !== null)
    if (reading.amount !== null && reading.amount !== amountWithTax) {
      setErrors({ amount: 'mismatch' })
    }
    setSlot({
      state: 'ok',
      name: file.name,
      documentId: reading.documentId,
      read: reading.number !== null || reading.amount !== null,
    })
  }

  const submit = async () => {
    if (slot.state !== 'ok') return
    const cents = amountIn(amount, locale)
    const next: typeof errors = {}
    if (!number.trim()) next.number = 'required'
    if (cents === null || Number.isNaN(cents)) next.amount = 'required'
    else if (cents !== amountWithTax) next.amount = 'mismatch'
    setErrors(next)
    if (next.number || next.amount || cents === null) return
    setBusy(true)
    const answer = await depositInvoice(statementId, {
      documentId: slot.documentId,
      number: number.trim(),
      amount: cents,
    }).catch(() => ({ ok: false as const, error: 'failed' as const }))
    setBusy(false)
    if (answer.ok) {
      close()
      setDone(true)
      return
    }
    if (answer.error === 'mismatch') setErrors({ amount: 'mismatch' })
    else if (answer.error === 'number_used') setErrors({ number: 'used' })
    else if (answer.error === 'number') setErrors({ number: 'required' })
    else if (answer.error === 'amount') setErrors({ amount: 'required' })
    else setErrors({ form: answer.error })
  }

  const statement = { amount: money(amountWithTax, locale), vat: money(vat, locale) }
  const fileMessage = (error: string) =>
    saidFor(
      error,
      say(
        error === 'daily_cap'
          ? 'partner.pay.file.daily_cap'
          : error === 'content' || error === 'type' || error === 'size'
            ? 'partner.pay.file.content'
            : error === 'closed'
              ? 'partner.pay.deposit.closed'
              : 'partner.pay.file.unavailable',
        locale,
      ),
      locale,
    )
  const mark = <Mark icon="document" text={say('partner.pay.deposit.mark', locale)} />
  const amountError =
    errors.amount === 'mismatch'
      ? say(
          readAmount ? 'partner.pay.deposit.mismatch' : 'partner.pay.deposit.differs',
          locale,
          statement,
        )
      : errors.amount
        ? say('partner.pay.deposit.required', locale)
        : undefined

  return (
    <>
      <Button variant={refused ? 'primary' : 'tertiary'} onClick={() => setOpen(true)}>
        {say(refused ? 'partner.refused.invoice.deposit' : 'partner.pay.deposit', locale)}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={say(refused ? 'partner.refused.invoice.deposit' : 'partner.pay.deposit', locale)}
        locale={locale}
        actions={
          <>
            <Button variant="tertiary" onClick={close}>
              {say('partner.pay.deposit.cancel', locale)}
            </Button>
            <Button variant="primary" onClick={submit} busy={busy} disabled={slot.state !== 'ok'}>
              {say('partner.pay.deposit.submit', locale)}
            </Button>
          </>
        }
      >
        <div className="iv-vstack par-dialog-body">
          {refused && (
            <Note>
              {refused.number
                ? say('partner.refused.invoice.note', locale, {
                    number: refused.number,
                    date: day(refused.at, locale),
                    reason: refused.reason,
                  })
                : say('partner.refused.invoice.note.nonumber', locale, {
                    date: day(refused.at, locale),
                    reason: refused.reason,
                  })}
            </Note>
          )}
          <p>{say('partner.pay.deposit.text', locale, { amount: statement.amount })}</p>
          <FieldsNote locale={locale} />
          {slot.state === 'empty' ? (
            <FileDrop
              title={say('partner.pay.deposit.drop', locale)}
              overTitle={say('partner.pay.deposit.over', locale)}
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
                slot.state === 'reading'
                  ? say('partner.pay.deposit.reading', locale)
                  : slot.state === 'error'
                    ? fileMessage(slot.error)
                    : slot.state === 'ok'
                      ? say(
                          slot.read ? 'partner.pay.deposit.read' : 'partner.pay.deposit.unread',
                          locale,
                        )
                      : undefined
              }
              onRemove={slot.state === 'ok' ? reset : undefined}
              onReplace={slot.state === 'error' ? reset : undefined}
              locale={locale}
            />
          )}
          {slot.state === 'ok' && (
            <div className="iv-fieldgrid">
              <TextField
                label={say('partner.pay.deposit.number', locale)}
                value={number}
                onChange={(e) => {
                  setNumber(e.target.value)
                  setReadNumber(false)
                }}
                help={readNumber ? mark : undefined}
                error={
                  errors.number === 'used'
                    ? say('partner.refused.invoice.number_used', locale)
                    : errors.number
                      ? say('partner.pay.deposit.required', locale)
                      : undefined
                }
                autoComplete="off"
                locale={locale}
              />
              <TextField
                label={say('partner.pay.deposit.amount', locale)}
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value)
                  setReadAmount(false)
                  setErrors((x) => ({ ...x, amount: undefined }))
                }}
                inputMode="decimal"
                suffix="€"
                help={readAmount && !amountError ? mark : undefined}
                error={amountError}
                autoComplete="off"
                locale={locale}
              />
            </div>
          )}
          {errors.form && (
            <StatusBanner
              tone="error"
              title={
                errors.form === 'closed'
                  ? say('partner.pay.deposit.closed', locale)
                  : saidFor(errors.form, say('partner.pay.deposit.failed', locale), locale)
              }
              locale={locale}
            />
          )}
        </div>
      </Dialog>
      {done && (
        <Toasts>
          <Toast icon="check-circle" onClose={() => setDone(false)} locale={locale}>
            {say('partner.pay.deposit.done', locale)}
          </Toast>
        </Toasts>
      )}
    </>
  )
}
