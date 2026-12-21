'use server'

import { partner } from './core'

/**
 * Step 1 of a document (#185): `core` gives a signed URL of its bucket for this holder's order,
 * which the browser sends the bytes to, so they never pass through the portal's function (Vercel
 * refuses a body above 4.5 MB). `core` checks the type and the size here, and the bytes when the
 * document is filed; it refuses the URL once the account's 20 uploads of the day are spent.
 */
export async function prepareDocument(
  place: { holderId: string; subscriptionId: string },
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  const upload = await partner.upload({
    holderId: place.holderId,
    subscriptionId: place.subscriptionId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  // The day's uploads of the account are spent (#216): said apart, it lasts until midnight in Paris.
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) {
    return { error: Object.values(upload.body.fields ?? {})[0] ?? 'content' }
  }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}

/** The same for a document of the client's file (PAR-24), filed on the file, not an order. */
export async function prepareFileDocument(
  place: { holderId: string; investorFileId: string },
  file: { mimeType: string; sizeBytes: number },
): Promise<{ key: string; url: string } | { error: string }> {
  const upload = await partner.upload({
    holderId: place.holderId,
    investorFileId: place.investorFileId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  if (upload.status === 429 && upload.body.error === 'daily_cap') return { error: 'daily_cap' }
  if (upload.status === 400) {
    return { error: Object.values(upload.body.fields ?? {})[0] ?? 'content' }
  }
  // The file no longer open to the adviser, or no longer theirs to reach, and `core`'s other caps:
  // a screen that knows them says why (#897); any other says its own words, as `unavailable`.
  if (upload.status === 403 || upload.status === 404 || upload.status === 409) {
    return { error: 'closed' }
  }
  if (upload.status === 429) return { error: 'limit' }
  if (upload.status !== 201 || !upload.body.key || !upload.body.url) return { error: 'unavailable' }
  return { key: upload.body.key, url: upload.body.url }
}
