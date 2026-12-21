'use server'

import { type Refusal, refusalOf as refusalClass, refusedAs } from '@1vest/portal/refusal'
import { revalidatePath } from 'next/cache'
import { partner } from '../../../lib/core'
import type { Uploaded } from '../../../lib/upload'

/**
 * The firm head's own files (D2 v147): « Déposer ma facture » (PAR-53, states 2 and 3) and
 * « Changer de compte » (PAR-60, state 3). Each is one call of `core` with the session, which
 * checks that the caller heads the firm.
 */

const ID = /^[0-9a-f-]{36}$/i
export type FileRefusal = Refusal | 'unavailable' | 'daily_cap' | 'content' | 'closed' | 'failed'

/** Why `core` refused a file: what the dialog says. */
function refusalOf(status: number, body: { error?: string; fields?: Record<string, string> }) {
  if (status === 429 && body.error === 'daily_cap') return 'daily_cap' as const
  if (status === 503) return 'unavailable' as const
  if (status === 409) return 'closed' as const
  if (status === 400 && body.fields?.file) return 'content' as const
  return refusalClass(status) ?? ('failed' as const)
}

/** Step 1 of a firm's file (#185): `core`'s signed URL under the firm's key. */
export async function prepareFirmDocument(
  _place: null,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  const upload = await partner.firmUpload(file)
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) return { error: 'content' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

export type InvoiceReading =
  | { ok: true; documentId: string; number: string | null; amount: number | null }
  | { ok: false; error: FileRefusal }

/** « Déposer ma facture »: the invoice filed and read. */
export async function readInvoice(
  statementId: string,
  uploaded: Uploaded,
): Promise<InvoiceReading> {
  if (!ID.test(statementId)) return { ok: false, error: 'failed' }
  const { status, body } = await partner.readFirmInvoice(statementId, uploaded)
  if (status !== 200 || !body.documentId) return { ok: false, error: refusalOf(status, body) }
  return {
    ok: true,
    documentId: body.documentId,
    number: body.number ?? null,
    amount: typeof body.amount === 'number' ? body.amount : null,
  }
}

export type DepositAnswer =
  | { ok: true }
  | {
      ok: false
      error: Refusal | 'mismatch' | 'number' | 'number_used' | 'amount' | 'closed' | 'failed'
    }

/** « Déposer »: the firm's invoice in place of 1vest's, its amount the statement's. */
export async function depositInvoice(
  statementId: string,
  input: { documentId: string; number: string; amount: number },
): Promise<DepositAnswer> {
  if (!ID.test(statementId) || !ID.test(input.documentId)) return { ok: false, error: 'failed' }
  const { status, body } = await partner.depositInvoice(statementId, input)
  if (status === 200) {
    revalidatePath('/cabinet/remuneration', 'layout')
    return { ok: true }
  }
  if (status === 409) {
    revalidatePath('/cabinet/remuneration', 'layout')
    return { ok: false, error: 'closed' }
  }
  const fields = body.fields ?? {}
  if (status === 400 && fields.amount === 'mismatch') return { ok: false, error: 'mismatch' }
  if (status === 400 && fields.number === 'already_used') return { ok: false, error: 'number_used' }
  if (status === 400 && fields.number) return { ok: false, error: 'number' }
  if (status === 400 && fields.amount) return { ok: false, error: 'amount' }
  return { ok: false, error: refusedAs(status) }
}

export type RibReading =
  | {
      ok: true
      documentId: string
      iban: string | null
      accountHolder: string | null
      /** Where the code went, masked; null when it could not be sent. */
      to: string | null
    }
  | { ok: false; error: FileRefusal }

/** « Changer de compte »: the RIB filed and read, then the code sent by e-mail. */
export async function readRib(uploaded: Uploaded): Promise<RibReading> {
  const { status, body } = await partner.readFirmRib(uploaded)
  if (status !== 200 || !body.documentId) return { ok: false, error: refusalOf(status, body) }
  const sent = await sendBillingCode()
  return {
    ok: true,
    documentId: body.documentId,
    iban: body.iban ?? null,
    accountHolder: body.accountHolder ?? null,
    to: sent.ok ? sent.to : null,
  }
}

export type CodeAnswer = { ok: true; to: string } | { ok: false; error: 'too_many' | 'failed' }

/** « Renvoyer le code ». */
export async function sendBillingCode(): Promise<CodeAnswer> {
  const { status, body } = await partner.billingCode()
  if (status === 201 && body.to) return { ok: true, to: body.to }
  return { ok: false, error: status === 429 ? 'too_many' : 'failed' }
}

export type AccountAnswer =
  | { ok: true }
  | { ok: false; error: Refusal | 'iban' | 'code' | 'expired' | 'attempts' | 'failed' }

/** « Confirmer »: the new account, once the code is checked. */
export async function confirmAccount(input: {
  documentId: string
  iban: string
  code: string
}): Promise<AccountAnswer> {
  if (!ID.test(input.documentId)) return { ok: false, error: 'failed' }
  const { status, body } = await partner.changeBillingAccount(input)
  if (status === 200) {
    revalidatePath('/cabinet', 'layout')
    return { ok: true }
  }
  const fields = body.fields ?? {}
  if (status === 400 && fields.iban) return { ok: false, error: 'iban' }
  if (status === 400 && fields.code === 'expired') return { ok: false, error: 'expired' }
  if (status === 400 && fields.code === 'attempts') return { ok: false, error: 'attempts' }
  if (status === 400 && fields.code) return { ok: false, error: 'code' }
  return { ok: false, error: refusedAs(status) }
}
