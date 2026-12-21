'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { write } from '../../../lib/core'
import {
  attachmentOf,
  type LibraryAudience,
  type LibraryEntry,
  type LibraryProposal,
} from '../../../lib/library'

/**
 * BO-70 « Déposer un document » (D3 v160): the file sent to `core`'s signed URL and read, « Qui
 * verra ce document » for the fields as they stand, then the publication. `core` decides every
 * right (the house's `fund.manage` for a fund's document, `document.upload` on the holder for a
 * holder's) and every rule (a category of the other class, a subscription not the holder's).
 */

/** Step 1: `core`'s signed URL, counted among the day's uploads (#160). */
export async function prepareDocument(
  _place: null,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  const upload = await write<{ key?: string; url?: string }>('documents/library/uploads', {
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  if (upload.status === 401) redirect(PATHS.signIn)
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) return { error: 'content' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

/** Step 2: the automatic reading, matched by `core` with the funds, the holders and the orders. */
export async function readDocument(
  key: string,
): Promise<LibraryProposal | { error: 'unavailable' | 'daily_cap' | 'content' | 'locked' }> {
  const read = await write<Partial<LibraryProposal> & { fields?: Record<string, string> }>(
    'documents/library/readings',
    { key },
  )
  if (read.status === 401) redirect(PATHS.signIn)
  if (read.status === 429 && read.body.error === 'daily_cap') return { error: 'daily_cap' }
  // A PDF that needs its password is seen at the upload (D3 v203 state 1): refused the same way.
  if (read.status === 400)
    return { error: read.body.fields?.file === 'locked' ? 'locked' : 'content' }
  if (read.status !== 200) return { error: 'unavailable' }
  return read.body as LibraryProposal
}

/**
 * « Qui verra ce document » for the fields as they stand; the fields `core` refuses, each with its
 * code (a class in draft, a holder this session may not file for); `null` when it could not count.
 */
export async function audienceOf(
  entry: Omit<LibraryEntry, 'key' | 'fileName' | 'title' | 'periodEnd' | 'language'>,
): Promise<{ audience: LibraryAudience } | { fields: Record<string, string> } | null> {
  const answer = await write<LibraryAudience & { fields?: Record<string, string> }>(
    'documents/library/audience',
    attachmentOf(entry),
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status === 400 && answer.body.fields) return { fields: answer.body.fields }
  return answer.status === 200 ? { audience: answer.body as LibraryAudience } : null
}

/**
 * « Publier le document »: the document in `core`, then the list with the toast and « Nouveau »
 * (D3 v160 state 4); a refusal comes back to the panel, each field's code under it and the rest
 * as one code above the form.
 */
export async function publishDocument(
  entry: LibraryEntry,
): Promise<{ fields: Record<string, string>; error: string | null } | undefined> {
  const answer = await write<{
    document?: { id: string }
    holders?: number
    current?: string
  }>('documents/library', { ...entry })
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status !== 201 || !answer.body.document) {
    if (answer.status === 400 && answer.body.fields) {
      const { key, file, ...fields } = answer.body.fields
      return { fields, error: key || file ? 'key' : null }
    }
    const code =
      answer.status === 409
        ? 'published'
        : answer.status === 429
          ? 'daily_cap'
          : answer.status === 403 || answer.status === 404
            ? 'forbidden'
            : 'failed'
    return { fields: {}, error: code }
  }
  revalidatePath('/documents')
  const n = typeof answer.body.holders === 'number' ? `&porteurs=${answer.body.holders}` : ''
  redirect(`/documents?publie=${encodeURIComponent(answer.body.document.id)}${n}`)
}

/**
 * « Retirer le document » (D3 v202 #865): `core` withdraws it with its reason and writes the line
 * of the audit log; the dialog says a refusal, the page then shows its toast.
 */
export async function withdrawDocument(
  id: string,
  reason: string,
): Promise<{ ok: true } | { error: 'required' | 'too_long' | 'right' | 'gone' | 'failed' }> {
  const answer = await write(`documents/${encodeURIComponent(id)}`, { reason }, 'DELETE')
  if (answer.status === 401) redirect(PATHS.signIn)
  if (answer.status === 400) {
    return { error: answer.body.fields?.reason === 'too_long' ? 'too_long' : 'required' }
  }
  if (answer.status === 403) return { error: 'right' }
  if (answer.status === 404) return { error: 'gone' }
  if (answer.status !== 200) return { error: 'failed' }
  revalidatePath('/documents')
  return { ok: true }
}
