import { callCore, callerOf } from '@1vest/portal/server'
import { headers } from 'next/headers'

/**
 * MOB-06's phone page (capture links ADR): the anonymous routes of `core` under
 * `/v1/capture/{token}`, from this portal's server only, which adds its key. The token is the
 * page's only key: no session is read or opened, and nothing of the file but its kind is answered.
 */

/** A capture token as `core` makes it: 32 random bytes in base64url. Anything else is never sent. */
export const CAPTURE_TOKEN = /^[A-Za-z0-9_-]{43}$/

export type CaptureOpen = {
  category: string
  step: string | null
  photos: number
  expiresAt: string
}

async function capture<T>(
  token: string,
  rest: '' | '/uploads' | '/document' | '/done',
  body?: unknown,
): Promise<{ status: number; body: T }> {
  if (!CAPTURE_TOKEN.test(token)) return { status: 404, body: {} as T }
  const response = await callCore(`capture/${token}${rest}`, {
    ...callerOf({ headers: await headers() }),
    ...(body === undefined ? {} : { method: 'POST', body }),
  })
  const text = await response.text()
  let parsed: unknown = {}
  try {
    parsed = text ? JSON.parse(text) : {}
  } catch {
    parsed = {}
  }
  return { status: response.status, body: parsed as T }
}

/** The kind of document asked; null for a link spent, expired or unknown (one answer for all). */
export async function openCapture(token: string): Promise<CaptureOpen | null> {
  const answer = await capture<CaptureOpen>(token, '')
  if (answer.status >= 500) throw new Error(`core answered ${answer.status} to a capture link`)
  return answer.status === 200 ? answer.body : null
}

/** Where the next photo goes: a signed URL; `replaces`, a photo of this link taken again. */
export function prepareCapturePhoto(
  token: string,
  photo: { mimeType: string; sizeBytes: number; replaces?: string },
) {
  return capture<{ url?: string }>(token, '/uploads', photo)
}

/** The photo uploaded, filed in the investor's file. */
export function sendCapturePhoto(token: string, replaces?: string) {
  return capture<{ documentId?: string; photos?: number }>(
    token,
    '/document',
    replaces ? { replaces } : {},
  )
}

/** « Terminer »: the link serves no more. */
export function finishCapture(token: string) {
  return capture<{ photos?: number }>(token, '/done', {})
}
