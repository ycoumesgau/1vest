import { NextResponse } from 'next/server'
import { ID } from '@/lib/core'
import { groupExport, groupId } from '@/lib/group'
import { sayer } from '@/lib/text'

/**
 * « Exporter les chiffres dans un fichier de tableur » (D1 v236 `Groupe`, `Engagements`): the
 * spreadsheet `core` builds with the same filters (`entite`, `fonds`), in her language. A refusal
 * or a failure (5xx, unreachable) sends back to the page it came from with its filters, which
 * shows the banner of D1 v221 `OperationsExportEchec` (INV-23's, the same export), never a 500.
 */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const holder = url.searchParams.get('entite') ?? undefined
  const fund = url.searchParams.get('fonds') ?? undefined
  const depuis = url.searchParams.get('depuis')
  // INV-21 of one entity's line (D1 v257 `PositionInstit`) goes back to it; its address is built
  // from the two ids only once each is one.
  const line = depuis === 'position' && holder && fund && ID.test(holder) && ID.test(fund)
  const from = line
    ? `/engagements/${holder}/${fund}`
    : depuis === 'engagements'
      ? '/engagements'
      : '/groupe'
  const file = await (async () => {
    const id = await groupId()
    return id ? await groupExport(id, { holder, fund }, (await sayer()).l) : null
  })().catch(() => null)
  if (!file) {
    const back = new URLSearchParams()
    if (holder && !line) back.set('entite', holder)
    if (fund && !line) back.set('fonds', fund)
    back.set('export', 'failed')
    return NextResponse.redirect(new URL(`${from}?${back}`, request.url))
  }
  return new NextResponse(file.bytes, {
    headers: {
      'content-type': file.type,
      'content-disposition': `attachment; filename="${file.name}"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}
