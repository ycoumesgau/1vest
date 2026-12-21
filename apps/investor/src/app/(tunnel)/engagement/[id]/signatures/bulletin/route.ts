import { NextResponse } from 'next/server'
import { api } from '@/lib/core'

/**
 * The commitment form before its signature (#68, INV-68; as INV-54's): the PDF `core` builds from the order,
 * read with the session, shown in the viewer and downloaded from it. Not stored until signed.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const pdf = await api.form(id)
  if (!pdf) return new NextResponse(null, { status: 404 })
  return new NextResponse(pdf, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'inline; filename="bulletin.pdf"',
      'cache-control': 'private, no-store',
      // Served as the PDF it is from the portal's origin, never sniffed into a page.
      'x-content-type-options': 'nosniff',
    },
  })
}
