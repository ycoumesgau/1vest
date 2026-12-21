// A document goes from the browser to `core`'s signed URL (#185), never through the portal's
// function (Vercel refuses a body above 4.5 MB); the server files it by its key. Shared by the
// partner portal and the back office.

/** A document the browser sent to `core`'s signed URL: its key, its type, its name. */
export type Uploaded = { key: string; mimeType: string; title: string }

/** Puts the bytes at the URL: `ok`, or why not. */
export type Put = (
  url: string,
  file: File,
  mimeType: string,
  on: { progress: (pct: number) => void; signal?: AbortSignal },
) => Promise<'ok' | 'failed' | 'cancelled'>

/**
 * The browser's PUT, with its progress (the row's bar, as INV-56 draws it). No time limit: on a
 * slow line 20 MB may take minutes, and the row's cancel stops it.
 */
export const xhrPut: Put = (url, file, mimeType, on) =>
  new Promise((done) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('content-type', mimeType)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) on.progress((event.loaded / event.total) * 100)
    }
    xhr.onload = () => done(xhr.status >= 200 && xhr.status < 300 ? 'ok' : 'failed')
    xhr.onerror = () => done('failed')
    xhr.onabort = () => done('cancelled')
    on.signal?.addEventListener('abort', () => xhr.abort())
    xhr.send(file)
  })

/**
 * Sends a document from the browser to `core`'s signed URL (#185), for every portal:
 * `core` gives the URL, the bytes go there, the form then carries the key. A file sent once is
 * not sent again when the form is refused before its filing: `sent` keeps it, by the file, until
 * the server tried to file it (`forget`).
 */
export async function sendToCore<P>(
  file: File,
  place: P,
  prepare: (
    place: P,
    file: { mimeType: string; sizeBytes: number },
  ) => Promise<{ key: string; url: string } | { error: string }>,
  sent: { current: { file: File; uploaded: Uploaded } | null },
  on: { progress: (pct: number) => void; signal?: AbortSignal; put?: Put } = {
    progress: () => undefined,
  },
): Promise<Uploaded | { error: string }> {
  if (sent.current?.file === file) return sent.current.uploaded
  const mimeType = file.type || 'application/pdf'
  const ready = await prepare(place, { mimeType, sizeBytes: file.size }).catch(() => null)
  if (!ready) return { error: 'unavailable' }
  if ('error' in ready) return ready
  if (on.signal?.aborted) return { error: 'cancelled' }
  const put = await (on.put ?? xhrPut)(ready.url, file, mimeType, on)
  if (put === 'cancelled') return { error: 'cancelled' }
  if (put !== 'ok') return { error: 'unavailable' }
  const uploaded = { key: ready.key, mimeType, title: file.name }
  sent.current = { file, uploaded }
  return uploaded
}
