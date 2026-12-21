import { NextResponse } from 'next/server'
import { api } from '@/lib/core'
import { ribFileName } from '@/lib/payment-files'

/**
 * « Télécharger le RIB » (D0 v34, v107 `RibPdf`, D1 `Reglement`): the PDF `core` builds from the
 * order's IBAN, read with the session, under the name `core` gives (« onevest-rib-souscription-
 * SOUS-… .pdf »). A refusal or a missing file sends back to the screen, which says so.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const pdf = await api.rib(id)
  if (!pdf)
    return NextResponse.redirect(new URL(`/souscriptions/${id}/reglement?rib=failed`, request.url))
  const filename = ribFileName(pdf.filename, id)
  return new NextResponse(pdf.bytes, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'private, no-store',
      // Served as the PDF it is from the portal's origin, never sniffed into a page.
      'x-content-type-options': 'nosniff',
    },
  })
}
