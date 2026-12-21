import { NextResponse } from 'next/server'
import { api } from '@/lib/core'

/**
 * A stored document's bytes, from the portal's own origin, for the viewer to draw its pages
 * (#692): `core` checks the session's right to read it and logs the read, as for « Télécharger »,
 * then the portal reads its address of 300 seconds and passes the PDF through.
 */
/** A store whose answer has not begun by then is a 502, not a function held to its limit. */
const STORE_TIMEOUT_MS = 30_000

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const link = await api.download(id)
  if (!link?.url) return new NextResponse(null, { status: 404 })
  // The limit is on the store's answer, not on the transfer, which may be long on a slow line.
  const ask = new AbortController()
  const late = setTimeout(() => ask.abort(), STORE_TIMEOUT_MS)
  const file = await fetch(link.url, { cache: 'no-store', signal: ask.signal }).catch(() => null)
  clearTimeout(late)
  if (!file?.ok || !file.body) return new NextResponse(null, { status: 502 })
  // A piece photographed is a JPEG or a PNG, said as such (the piece's preview draws it); the
  // rest is the PDF the documents are.
  const stored = (file.headers.get('content-type') ?? '').split(';')[0]?.trim()
  const type = stored === 'image/jpeg' || stored === 'image/png' ? stored : 'application/pdf'
  return new NextResponse(file.body, {
    headers: {
      'content-type': type,
      'content-disposition': 'inline',
      'cache-control': 'private, no-store',
      // Served as the PDF it is from the portal's origin, never sniffed into a page.
      'x-content-type-options': 'nosniff',
    },
  })
}
