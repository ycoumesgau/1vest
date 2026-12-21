import { NextResponse } from 'next/server'
import { api, holderId } from '@/lib/core'
import { paramsOf, queryOf } from '@/lib/operations'
import { sayer } from '@/lib/text'

const FORMATS = { xlsx: 'xlsx', pdf: 'pdf' } as const
const FALLBACK = { xlsx: 'operations.xlsx', pdf: 'operations.pdf' } as const

/**
 * INV-23's exports (D1 v218 `Operations`): the spreadsheet or the PDF statement `core` builds
 * from the same filters as the list, read with the session, in her language. A refusal or a
 * failure sends back to the list with its filters, which shows the banner of D1 v221
 * `OperationsExportEchec` for that format.
 */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const params = Object.fromEntries(url.searchParams)
  const asked = url.searchParams.get('format')
  const format = asked === 'pdf' || asked === 'xlsx' ? FORMATS[asked] : null
  const query = queryOf(params)
  // A failure of `core` (5xx, unreachable) is a failed export too: the banner, never a raw 500.
  const file = await (async () => {
    if (!format) return null
    const holder = await holderId()
    return holder ? await api.operationsExport(holder, query, format, (await sayer()).l) : null
  })().catch(() => null)
  if (!format || !file) {
    const back = new URLSearchParams(paramsOf(query))
    back.set('export', 'failed')
    if (format) back.set('format', format)
    return NextResponse.redirect(new URL(`/portefeuille/operations?${back}`, request.url))
  }
  return new NextResponse(file.bytes, {
    headers: {
      'content-type': file.type,
      'content-disposition': `attachment; filename="${file.name ?? FALLBACK[format]}"`,
      'cache-control': 'private, no-store',
      // Served as the file it is from the portal's origin, never sniffed into a page.
      'x-content-type-options': 'nosniff',
    },
  })
}
