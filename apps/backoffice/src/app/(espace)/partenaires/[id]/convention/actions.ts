'use server'

import { locale as localeOf, PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { AgreementProposal } from '../../../../../lib/agreement-version'
import { write } from '../../../../../lib/core'
import { formatsOf } from '../../../../../lib/formats'

/**
 * BO-51 « Enregistrer une nouvelle version » (D3 v176 `BO-51-nouvelle-version`): the signed
 * agreement sent to `core`'s signed URL and read, then the version saved. `core` decides every
 * right (the middle office's `retrocession.run`) and every rule (a rate above its maximum, a day
 * not after the version followed).
 */
const seg = (id: string) => encodeURIComponent(id)

/** Step 1: `core`'s signed URL for the signed agreement, counted among the day's uploads (#160). */
export async function prepareAgreement(
  firmId: string,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  const upload = await write<{ key?: string; url?: string }>(
    `firms/${seg(firmId)}/agreements/uploads`,
    { mimeType: file.mimeType, sizeBytes: file.sizeBytes },
  )
  if (upload.status === 401) redirect(PATHS.signIn)
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) return { error: 'content' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

/**
 * Step 2: the automatic reading of the agreement dropped, matched by `core` with the classes of
 * the version it follows. Nothing is filed before « Enregistrer la version ».
 */
export async function readAgreementAction(
  firmId: string,
  uploaded: { key: string; mimeType: string },
): Promise<
  AgreementProposal | { error: 'unavailable' | 'daily_cap' | 'content'; pageCount?: number | null }
> {
  const read = await write<Partial<AgreementProposal> & { error?: string }>(
    `firms/${seg(firmId)}/agreements/reading`,
    { key: uploaded.key, mimeType: uploaded.mimeType },
  )
  if (read.status === 401) redirect(PATHS.signIn)
  // The file's pages come with a reading refused or unavailable (D3 v187, states 3 and 12).
  const pageCount = typeof read.body.pageCount === 'number' ? read.body.pageCount : null
  if (read.status === 429 && read.body.error === 'daily_cap')
    return { error: 'daily_cap', pageCount }
  if (read.status === 400) return { error: 'content' }
  if (read.status !== 200) return { error: 'unavailable', pageCount }
  return read.body as AgreementProposal
}

/**
 * What the drawer posts: the file, its two days, each class's rates in basis points, and a first
 * agreement's terms (D3 v187 `BO-51-premiere-convention`).
 */
export type VersionEntry = {
  key: string
  title: string
  /** ISO days, from what was typed. */
  signedOn: string
  startsOn: string
  rates: { shareClassId: string; entryFeeCapBp: number | null; retrocessionBp: number | null }[]
  terms: {
    model: 'retrocession' | 'no_retrocession'
    frequency: 'quarterly'
    minimumAmount: number | null
    invoicingMode: 'self_billing' | 'firm_invoice'
  } | null
}

/**
 * « Enregistrer la version N », « Enregistrer la convention »: the version in `core`, then the
 * page with « Version N enregistrée »; a refusal comes back to the drawer: each field's code,
 * which the drawer says under it with the version's days and the class's maximum, and the rest
 * in words.
 */
export async function saveVersionAction(
  firmId: string,
  entry: VersionEntry,
): Promise<{ fields: Record<string, string>; error: string | null } | undefined> {
  const answer = await write<{
    version?: number
    error?: string
    current?: string
    fields?: Record<string, string>
  }>(`firms/${seg(firmId)}/agreements`, {
    key: entry.key,
    title: entry.title.replace(/\.pdf$/i, '').slice(0, 200),
    signedOn: entry.signedOn,
    startsOn: entry.startsOn,
    rates: entry.rates,
    ...(entry.terms ? { terms: entry.terms } : {}),
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status !== 201 || typeof answer.body.version !== 'number') {
    const { say } = formatsOf(await localeOf('backoffice'))
    const said = (code: string) => say(`bo.firm.version.error.${code}`)
    if (answer.status === 400 && answer.body.fields)
      return { fields: answer.body.fields, error: null }
    const code =
      answer.status === 409
        ? `conflict.${answer.body.current ?? 'other'}`
        : answer.status === 429
          ? 'daily_cap'
          : answer.status === 403 || answer.status === 404
            ? 'forbidden'
            : 'failed'
    return { fields: {}, error: said(code) || say('bo.firm.version.error.failed') }
  }
  const page = `/partenaires/${seg(firmId)}/convention`
  revalidatePath(page)
  redirect(`${page}?version=${answer.body.version}`)
}
