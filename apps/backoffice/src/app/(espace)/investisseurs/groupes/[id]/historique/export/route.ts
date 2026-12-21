import { PATHS } from '@1vest/portal/server'
import { csvCell as cell } from '../../../../../../../lib/group-rules'
import { historyOf } from '../../../../../../../lib/groups'
import { words } from '../../../../../../../lib/say'
import { lineText } from '../../tabs'

export const dynamic = 'force-dynamic'

/**
 * BO-32 « Historique » → « Exporter » (D3 v174 `BO-32-historique`): every line of the group, as
 * the tab words it, in a CSV file (UTF-8 with its mark, `;` as French spreadsheets read it). The
 * read is `core`'s, with the caller's session: a refusal gives the tab back.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const w = await words()
  if (!w.me) return Response.redirect(new URL(PATHS.signIn, request.url), 303)
  const history = await historyOf(id)
  const tab = new URL(`/investisseurs/groupes/${encodeURIComponent(id)}`, request.url)
  tab.searchParams.set('onglet', 'historique')
  if (!history) {
    tab.searchParams.set('erreur', 'grp.failed')
    return Response.redirect(tab, 303)
  }
  const { say } = w
  const head = ['at', 'event', 'by', 'source'].map((c) => say(`bo.grp.hist.col.${c}`))
  const rows = history.items.map((l) => {
    const t = lineText(l, w)
    return [
      w.dateTime(l.at),
      t.detail ? `${t.event}. ${t.detail}` : t.event,
      t.side ? `${t.by}, ${t.side}` : t.by,
      t.source,
    ]
  })
  const body = `﻿${[head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`
  const name = `${say('bo.grp.hist.csv.name', { name: id.slice(0, 8) })}.csv`
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}
