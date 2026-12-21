'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../lib/answers'
import { write } from '../../../../lib/core'
import { eventAudience, eventPreview } from '../../../../lib/event-reads'
import {
  amountOfInput,
  dayOfInput,
  type EventKind,
  KINDS,
  type Preview,
} from '../../../../lib/events'

/**
 * BO-82's writes (D3 v145 `BO-82-*`, lot 7, #439): announce, deposit a notice, confirm, pay,
 * hold, cancel. `core` decides every right and every rule; the page says what happened
 * (`?fait=`) or what `core` refused (`?erreur=`, or the code beside the form).
 */
const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}
const isId = (v: string) => /^[0-9a-f-]{36}$/i.test(v)
const LIST = '/operations/echeances'
const detail = (id: string) => `${LIST}/${encodeURIComponent(id)}`
const kindOf = (v: string): EventKind | null =>
  (KINDS as readonly string[]).includes(v) ? (v as EventKind) : null

export type Refused = { error: string } | null

/** « Qui verra cette échéance »: the holders, advisers and firms an event would reach. */
export async function audienceOf(fundId: string, shareClassId: string, kind: string) {
  const k = kindOf(kind)
  if (!isId(fundId) || !k || (shareClassId && !isId(shareClassId))) return null
  const query: Record<string, string> = { fundId, kind: k }
  if (shareClassId && k !== 'capital_call') query.shareClassId = shareClassId
  return eventAudience(query)
}

/** Step 1 of a notice: `core` gives a signed URL under the fund's key, for the browser. */
export async function prepareNotice(
  fundId: string,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  if (!isId(fundId)) return { error: 'unavailable' }
  const upload = await write<{ key?: string; url?: string }>('fund-events/notice-uploads', {
    fundId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) return { error: 'content' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

/** Step 2: the bytes are there; `core` files the notice among the fund's documents. */
export async function fileNotice(
  fundId: string,
  shareClassId: string,
  key: string,
  title: string,
): Promise<{ id: string; title: string } | { error: string }> {
  if (!isId(fundId)) return { error: 'unavailable' }
  const filed = await write<{ id?: string; title?: string }>('fund-events/notices', {
    fundId,
    ...(shareClassId && isId(shareClassId) ? { shareClassId } : {}),
    key,
    title,
  })
  if (filed.status === 401) redirect(PATHS.signIn)
  if (filed.status !== 201 || !filed.body.id) return { error: 'content' }
  return { id: filed.body.id, title: filed.body.title ?? title }
}

/** BO-82 « Annoncer »: the event as the person entered it; then its page. */
export async function announce(_: Refused, form: FormData): Promise<Refused> {
  const kind = kindOf(text(form, 'kind'))
  const fundId = text(form, 'fund')
  const shareClassId = text(form, 'class')
  const dueDate = dayOfInput(text(form, 'due'))
  if (!kind) return { error: 'invalid' }
  if (!dueDate) return { error: 'invalid.dueDate.invalid' }
  const typed = text(form, 'amount')
  const amount = typed ? amountOfInput(kind, typed) : null
  if (typed && !amount)
    return {
      error:
        kind === 'capital_call'
          ? 'invalid.amount.commitmentShareBp.invalid'
          : 'invalid.amount.perUnit.invalid',
    }
  const notice = text(form, 'notice')
  const answer = await write<{ id?: string }>('fund-events', {
    fundId,
    ...(shareClassId && kind !== 'capital_call' ? { shareClassId } : {}),
    kind,
    dueDate,
    ...(amount ? { amount } : {}),
    ...(notice ? { noticeDocumentId: notice } : {}),
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  if (error || !answer.body.id) return { error: error ?? 'failed' }
  revalidatePath('/', 'layout')
  redirect(withParam(detail(answer.body.id), 'fait', 'event.announced'))
}

/** BO-82 « Confirmer », its preview: each holder's amount, nothing written. */
export async function previewOf(
  id: string,
  kind: string,
  typed: string,
): Promise<Preview | { error: string }> {
  const k = kindOf(kind)
  if (!isId(id) || !k) return { error: 'invalid' }
  const amount = amountOfInput(k, typed)
  if (!amount) return { error: 'amount' }
  const query: Record<string, string> =
    amount.basis === 'per_unit'
      ? { perUnit: amount.perUnit }
      : { commitmentShareBp: String(amount.commitmentShareBp) }
  const answer = await eventPreview(id, query)
  if (answer.status === 200) return answer.body as Preview
  return { error: outcome(answer.status, answer.body as never) ?? 'failed' }
}

/** BO-82 « Confirmer la distribution », « Confirmer l'appel de fonds ». */
export async function confirm(_: Refused, form: FormData): Promise<Refused> {
  const id = text(form, 'event')
  const kind = kindOf(text(form, 'kind'))
  if (!isId(id) || !kind) return { error: 'invalid' }
  const amount = amountOfInput(kind, text(form, 'amount'))
  if (!amount) return { error: 'invalid.amount.required' }
  const notice = text(form, 'notice')
  const answer = await write(`fund-events/${encodeURIComponent(id)}/confirm`, {
    amount,
    ...(notice ? { noticeDocumentId: notice } : {}),
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  if (error) return { error }
  revalidatePath('/', 'layout')
  redirect(withParam(detail(id), 'fait', 'event.confirmed'))
}

/** A write on one event from its page (« Payer », « Marquer comme tenue », « Annuler »). */
async function onEvent(form: FormData, path: string, done: string, body = {}) {
  const id = text(form, 'event')
  if (!isId(id)) redirect(LIST)
  const answer = await write(`fund-events/${encodeURIComponent(id)}/${path}`, body)
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  revalidatePath('/', 'layout')
  redirect(withParam(detail(id), error ? 'erreur' : 'fait', error ?? done))
}

export async function payEvent(form: FormData) {
  await onEvent(form, 'pay', 'event.paid')
}

export async function holdEvent(form: FormData) {
  await onEvent(form, 'hold', 'event.held')
}

export async function cancelEvent(form: FormData) {
  await onEvent(form, 'cancel', 'event.cancelled', { reason: text(form, 'reason') })
}
