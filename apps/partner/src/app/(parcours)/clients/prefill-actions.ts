'use server'

import { phoneNumberOf, phoneProblem, phoneValueOf } from '@1vest/ui'
import { redirect } from 'next/navigation'
import { stepHref } from '../../../lib/client-file'
import { partner } from '../../../lib/core'
import { holderName } from '../../../lib/format'
import {
  blocksOf,
  fromReading,
  type PrefillReading,
  type ReviewField,
  type SavedField,
} from '../../../lib/prefill'
import { subscriptionBack } from '../../../lib/start'
import type { NewClientState } from './actions'

/**
 * PAR-22 « Déposer un document existant » and PAR-23 (D2 v153): the document goes from the
 * browser to `core`'s signed URL, is read once, and is removed by `core` whatever happens; the
 * portal shows it from the adviser's own file, never from `core`. The values the adviser agreed
 * to create the client and fill its file, as the reading's proposal accepted.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Step 1 (#185): `core`'s signed URL under the firm's and the adviser's key. */
export async function preparePrefill(
  firm: string | null,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  const { status, body } = await partner.prefillUpload({
    ...file,
    ...(firm && UUID.test(firm) ? { adviserFirmId: firm } : {}),
  })
  if (status === 429 && body.error === 'daily_cap') return { error: 'daily_cap' }
  if (status === 400) return { error: 'content' }
  if (status !== 201 || !body.key || !body.url) return { error: 'unavailable' }
  return { key: body.key, url: body.url }
}

/** Why the reading gave nothing to review: what PAR-22 says under the document. */
export type PrefillRefusal = 'unreadable' | 'daily_cap' | 'unavailable'
export type PrefillAnswer =
  | { ok: true; reading: PrefillReading }
  | { ok: false; error: PrefillRefusal }

/** Step 2: the document read, then removed by `core` (PAR-23 · États, states 1 and 2). */
export async function readPrefill(key: string): Promise<PrefillAnswer> {
  if (typeof key !== 'string' || !key.startsWith('prefill/'))
    return { ok: false, error: 'unavailable' }
  const { status, body } = await partner.prefillReading({ key })
  if (status === 200 && body.readingId && body.fields && body.pages) {
    return {
      ok: true,
      reading: {
        readingId: body.readingId,
        pageCount: body.pageCount ?? null,
        pages: body.pages,
        fields: body.fields,
      },
    }
  }
  if (status === 429) return { ok: false, error: 'daily_cap' }
  // Nothing usable, or bytes that are not their type: « Ce document n'a pas pu être lu ».
  if (status === 400 && body.fields?.file) return { ok: false, error: 'unreadable' }
  return { ok: false, error: 'unavailable' }
}

/** A phone as `core` takes it, « + » and the digits, or null when it is not a mobile's. */
function phoneOf(text: string | undefined): string | null | undefined {
  if (!text) return undefined
  const value = phoneValueOf(text.replace(/[\s.()-]/g, ''))
  return phoneProblem(value) === null ? phoneNumberOf(value) : null
}

export type PrefillSave = {
  readingId: string
  values: Partial<Record<SavedField, string>>
  /** The fields accepted as read, unchanged (`asRead`): the rest is the adviser's. */
  asRead: ReviewField[]
  referent: string
  firm: string | null
  household: string | null
  locale: 'fr' | 'en'
  /** From step 1 of a new subscription (D2 v211): back to it, with this part if any. */
  back?: { part: string | null } | null
}

/**
 * « Enregistrer et ouvrir le dossier »: the client created with what the adviser agreed to, the
 * mobile left empty if it was (PAR-23 · États, state 3), then the blocks of its file, each with
 * the reading named; then the file (PAR-24). A refusal comes back under its field.
 */
export async function savePrefilled(input: PrefillSave): Promise<NewClientState> {
  if (!UUID.test(input.readingId)) return { error: 'failed' }
  const v = input.values
  const mobile = phoneOf(v.mobilePhone)
  if (mobile === null) return { fields: { mobilePhone: 'international_format' } }
  const values = { ...v, ...(mobile ? { mobilePhone: mobile } : {}) }
  const accepted = Array.isArray(input.asRead) ? input.asRead : []
  // The creation's line is the reading's proposal accepted only if every value it holds was
  // accepted as read; otherwise it is the adviser's (foundations 11.1, rule 3).
  const created: ReviewField[] = ['civility', 'firstNames', 'lastName', 'email']
  if (mobile) created.push('mobilePhone')
  if (v.birthDate) created.push('birthDate')
  const { status, body } = await partner.createClient({
    entryMode: 'upload',
    ...(fromReading(created, accepted) ? { readingOf: input.readingId } : {}),
    civility: v.civility ?? '',
    firstNames: v.firstNames ?? '',
    lastName: v.lastName ?? '',
    email: v.email ?? '',
    mobilePhone: mobile ?? '',
    ...(v.birthDate ? { birthDate: v.birthDate } : {}),
    referentAdviserId: input.referent,
    ...(input.firm && UUID.test(input.firm) ? { adviserFirmId: input.firm } : {}),
    ...(input.household && UUID.test(input.household) ? { householdId: input.household } : {}),
    locale: input.locale === 'en' ? 'en' : 'fr',
  })
  if (status === 201 && body.holderId) {
    if (body.fileId) {
      // The file's blocks, each the reading's proposal accepted when all its values were. A block
      // refused leaves the client created: PAR-24 asks for it again, as for any value the
      // document did not give.
      for (const block of blocksOf(values)) {
        // Some values only accepted as read: their names, so that PAR-24 marks each one (D2
        // v208 `PAR-23-situation-etats` state 3); the line stays the adviser's.
        const read = block.fields.filter((f) => accepted.includes(f))
        await partner.saveBlock(
          body.fileId,
          block.kind,
          block.data,
          read.length > 0 ? input.readingId : undefined,
          fromReading(block.fields, accepted) || read.length === 0 ? undefined : read,
        )
      }
    }
    redirect(
      subscriptionBack(Boolean(input.back), input.back?.part ?? null, body.holderId) ??
        stepHref(body.holderId, 'identity'),
    )
  }
  const fields = body.fields ?? {}
  if (status === 400 && fields.email === 'client_exists' && fields.holderId) {
    const holder = await partner.holder(fields.holderId)
    if (holder) {
      return {
        duplicate: {
          id: holder.id,
          name: holderName(holder),
          referent: holder.referent?.name ?? null,
          fileStatus: holder.file?.status ?? null,
        },
      }
    }
    return { fields: { email: 'client_exists' } }
  }
  if (status === 400 && fields.client === 'cannot_create_here') return { elsewhere: true }
  if (status === 400 && Object.keys(fields).length > 0) return { fields }
  return { error: 'failed' }
}
