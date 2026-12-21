'use server'

import { revalidatePath } from 'next/cache'
import { partner, type SpotAnswerKind } from '../lib/core'
import type { Uploaded } from '../lib/upload'

const ID = /^[0-9a-f-]{36}$/i
const KINDS: readonly SpotAnswerKind[] = ['recorded', 'document', 'message']

/**
 * « Envoyer à 1vest » (D2 v194 9 c, v195 9 c bis): one call of `core` with the session, which
 * checks that the caller is the firm's head or the household's adviser, and the request open.
 */
export async function answerSpotRequest(input: {
  requestId: string
  kind: SpotAnswerKind
  body: string
  document: Uploaded | null
  paths: string[]
}): Promise<{ ok: true } | { ok: false; status?: number }> {
  if (!input || typeof input.requestId !== 'string' || !ID.test(input.requestId)) {
    return { ok: false }
  }
  if (!KINDS.includes(input.kind) || typeof input.body !== 'string') return { ok: false }
  const document =
    input.kind === 'document' &&
    input.document &&
    typeof input.document.key === 'string' &&
    typeof input.document.mimeType === 'string' &&
    typeof input.document.title === 'string'
      ? {
          key: input.document.key,
          mimeType: input.document.mimeType,
          title: input.document.title,
        }
      : undefined
  const { status } = await partner.answerSpot(input.requestId, {
    kind: input.kind,
    body: input.body,
    ...(document ? { document } : {}),
  })
  if (status !== 200) return { ok: false, status }
  for (const path of Array.isArray(input.paths) ? input.paths : []) {
    if (typeof path === 'string' && path.startsWith('/clients/')) revalidatePath(path)
  }
  revalidatePath('/', 'layout')
  return { ok: true }
}
