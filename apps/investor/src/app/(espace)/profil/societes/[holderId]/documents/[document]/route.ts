import { NextResponse } from 'next/server'
import { readCompanyDocument } from '@/lib/company-file-read'

/**
 * A company's document to sign (D1 (suite) v64 3 a), as `core` builds it from the file, read with
 * the session and drawn in the viewer; signed, the stored piece. Saved as an attachment.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ holderId: string; document: string }> },
) {
  const { holderId, document } = await params
  const pdf = await readCompanyDocument(holderId, document)
  if (!pdf) return new NextResponse(null, { status: 404 })
  return new NextResponse(pdf.bytes, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${document.replace(/[^a-z_]/g, '')}.pdf"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}
