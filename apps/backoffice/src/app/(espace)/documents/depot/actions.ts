'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { write } from '../../../../lib/core'
import type { Deposit, DepositFields, DepositFile } from '../../../../lib/deposit'

/**
 * BO-71 « Dépôt en masse » (D3 v145): the deposit's steps, each a call of `core`, which decides
 * every right, every check and every cap. A refusal comes back as its code, never `core`'s text.
 */

type Failed = { error: string }
const signedOut = (status: number) => {
  if (status === 401) redirect(PATHS.signIn)
}
const failure = (status: number, body: { error?: string; feature?: string }): Failed => ({
  error:
    status === 429 && body.error === 'daily_cap'
      ? 'daily_cap'
      : status === 503 && body.error === 'reading_unavailable'
        ? 'unavailable'
        : status === 409
          ? 'closed'
          : 'failed',
})

/** Opens the caller's deposit, or finds the one open. */
export async function openDeposit(): Promise<Deposit | Failed> {
  const answer = await write<{ deposit?: Deposit }>('documents/deposits')
  signedOut(answer.status)
  if (answer.status !== 201 || !answer.body.deposit) return failure(answer.status, answer.body)
  return answer.body.deposit
}

/** One file's signed URL, counted among the day's 200 files. */
export async function prepareFile(
  place: { depositId: string; fileName: string },
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string; file: DepositFile } | Failed> {
  const answer = await write<{ key?: string; url?: string; file?: DepositFile }>(
    `documents/deposits/${place.depositId}/files`,
    { fileName: place.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes },
  )
  signedOut(answer.status)
  if (answer.status === 400) {
    const f = answer.body.fields ?? {}
    return { error: f.files === 'too_many' ? 'too_many' : f.sizeBytes ? 'size' : 'type' }
  }
  if (answer.status !== 201 || !answer.body.key || !answer.body.url || !answer.body.file)
    return failure(answer.status, answer.body)
  return { key: answer.body.key, url: answer.body.url, file: answer.body.file }
}

/** The bytes sent, checked by `core`: the file, or why it was refused (`type`, `content`…). */
export async function fileSent(depositId: string, fileId: string): Promise<DepositFile | Failed> {
  const answer = await write<{ file?: DepositFile }>(
    `documents/deposits/${depositId}/files/${fileId}/sent`,
  )
  signedOut(answer.status)
  if (answer.status === 400) return { error: answer.body.fields?.file ?? 'content' }
  if (answer.status !== 200 || !answer.body.file) return failure(answer.status, answer.body)
  return answer.body.file
}

/** The file read: its proposal, or `unavailable` or `daily_cap` (the file then `unread`). */
export async function readFile(depositId: string, fileId: string): Promise<DepositFile | Failed> {
  const answer = await write<{ file?: DepositFile }>(
    `documents/deposits/${depositId}/files/${fileId}/reading`,
  )
  signedOut(answer.status)
  if (answer.status !== 200 || !answer.body.file) return failure(answer.status, answer.body)
  return answer.body.file
}

/** « Accepter », « Accepter la sélection »: the files accepted, and each refused with its codes. */
export async function acceptFiles(
  depositId: string,
  files: { id: string; fields: DepositFields }[],
): Promise<{ accepted: string[]; refused: Record<string, Record<string, string>> } | Failed> {
  const answer = await write<{
    accepted?: string[]
    refused?: Record<string, Record<string, string>>
  }>(`documents/deposits/${depositId}/accept`, { files })
  signedOut(answer.status)
  if (answer.status !== 200 || !answer.body.accepted) return failure(answer.status, answer.body)
  return { accepted: answer.body.accepted, refused: answer.body.refused ?? {} }
}

/** « Retirer » (`remove`) or « Corriger » after « Accepter » (`reopen`). */
export async function changeFile(
  depositId: string,
  fileId: string,
  change: 'remove' | 'reopen',
): Promise<DepositFile | Failed> {
  const answer = await write<{ file?: DepositFile }>(
    `documents/deposits/${depositId}/files/${fileId}`,
    change === 'remove' ? { remove: true } : { accepted: false },
    'PATCH',
  )
  signedOut(answer.status)
  if (answer.status !== 200 || !answer.body.file) return failure(answer.status, answer.body)
  return answer.body.file
}

/** « Annuler le dépôt »: back to « Documents » with its toast (D3 v202 `BO-71-etats` 7). */
export async function cancelDeposit(depositId: string): Promise<Failed | undefined> {
  const answer = await write<{ removed?: number }>(`documents/deposits/${depositId}/cancel`)
  signedOut(answer.status)
  if (answer.status !== 200) return failure(answer.status, answer.body)
  revalidatePath('/documents')
  redirect(`/documents?annule=${answer.body.removed ?? 0}`)
}

/** « Publier n documents »: back to « Documents » with its toast (D3 v202). */
export async function publishDeposit(depositId: string): Promise<Failed | undefined> {
  const answer = await write<{ documents?: number; holders?: number; status?: string }>(
    `documents/deposits/${depositId}/publish`,
  )
  signedOut(answer.status)
  // A file the check refused, or one changed under « Publier »: said as such; the rest is a failure.
  if (answer.status === 400 || (answer.status === 409 && answer.body.status === 'changed')) {
    return { error: 'refused' }
  }
  if (answer.status !== 201) return failure(answer.status, answer.body)
  revalidatePath('/documents')
  redirect(`/documents?publies=${answer.body.documents ?? 0}`)
}
