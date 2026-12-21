import { NextResponse } from 'next/server'
import { readTaxForm } from '@/lib/entity-tax-read'

/**
 * INV-65's form before its signature (« Voir le formulaire »): the PDF `core` builds from the
 * answers, read with the session and shown in the viewer (`?voir`), saved as an attachment. Not stored until signed.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const form = await readTaxForm(id)
  if (!form) return new NextResponse(null, { status: 404 })
  return new NextResponse(form.bytes, {
    headers: {
      'content-type': 'application/pdf',
      // Read in the viewer, saved by « Télécharger »: never a page of its own (D2 v213).
      'content-disposition': 'attachment; filename="auto-certification-fiscale.pdf"',
      'cache-control': 'private, no-store',
      // Served as the PDF it is from the portal's origin, never sniffed into a page.
      'x-content-type-options': 'nosniff',
    },
  })
}
