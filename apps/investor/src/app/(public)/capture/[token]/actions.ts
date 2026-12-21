'use server'

import { CAPTURE_TOKEN, finishCapture, prepareCapturePhoto, sendCapturePhoto } from '@/lib/capture'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PHOTO_TYPES = ['image/jpeg', 'image/png']

/** The answer of a step of the phone page: `gone` when the link no longer serves (404). */
export type CaptureStep<T> = ({ ok: true } & T) | { ok: false; gone: boolean }

const retake = (replaces: unknown) =>
  typeof replaces === 'string' && UUID.test(replaces) ? replaces : undefined

/** Step 1 of a photo: `core` signs its upload, under the investor's day's cap (#160). */
export async function preparePhoto(
  token: string,
  photo: { mimeType: string; sizeBytes: number; replaces?: string },
): Promise<CaptureStep<{ url: string }>> {
  if (
    !CAPTURE_TOKEN.test(token) ||
    !PHOTO_TYPES.includes(photo?.mimeType) ||
    !Number.isFinite(photo?.sizeBytes)
  )
    return { ok: false, gone: false }
  const answer = await prepareCapturePhoto(token, {
    mimeType: photo.mimeType,
    sizeBytes: photo.sizeBytes,
    ...(retake(photo.replaces) ? { replaces: retake(photo.replaces) } : {}),
  })
  if ((answer.status === 201 || answer.status === 200) && typeof answer.body.url === 'string')
    return { ok: true, url: answer.body.url }
  return { ok: false, gone: answer.status === 404 }
}

/** Step 2: the bytes are in the bucket; `core` checks them and files them as the investor's. */
export async function sendPhoto(
  token: string,
  replaces?: string,
): Promise<CaptureStep<{ documentId: string; photos: number }>> {
  if (!CAPTURE_TOKEN.test(token)) return { ok: false, gone: true }
  const answer = await sendCapturePhoto(token, retake(replaces))
  const { documentId, photos } = answer.body
  if ((answer.status === 201 || answer.status === 200) && typeof documentId === 'string')
    return { ok: true, documentId, photos: typeof photos === 'number' ? photos : 0 }
  return { ok: false, gone: answer.status === 404 }
}

/** « Terminer ». */
export async function finishPhotos(token: string): Promise<CaptureStep<object>> {
  if (!CAPTURE_TOKEN.test(token)) return { ok: false, gone: true }
  const answer = await finishCapture(token)
  return answer.status === 200 ? { ok: true } : { ok: false, gone: answer.status === 404 }
}
