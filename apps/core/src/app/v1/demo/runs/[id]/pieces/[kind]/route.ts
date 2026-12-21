import { database } from '../../../../../../../api/context'
import { json } from '../../../../../../../api/handler'
import { visitorRoute } from '../../../../../../../api/visitor'
import { NOTICE_TITLE, noticePdf } from '../../../../../../../domain/demo/notice-piece'
import {
  PIECE_TITLE,
  PIECES,
  type PieceKind,
  piecePdf,
} from '../../../../../../../domain/demo/pieces'
import { holderOfRun, pieceClientOf } from '../../../../../../../domain/demo/run-file'
import { listRuns } from '../../../../../../../domain/demo/runs'

export const dynamic = 'force-dynamic'
/** A portal's server only, with the browser's mark (guided journeys ADR): 404 otherwise. */
export const anonymous = ['GET'] as const

/**
 * « Déposer l'exemple » (D0 v120, `GuideCard-exemple`): a sample piece made for the run's client,
 * marked « Exemple de démonstration » on every page, for the guide to put in the page's file
 * field as the visitor would. It writes nothing of the file: the page's own upload files it. 404 for a run
 * the visitor does not hold, or with no file. J8's run, which has no file, gets its distribution's
 * notice (`notice`), for BO-82's « Déposer un document ».
 */
export const GET = visitorRoute(async (_request, visitor, params) => {
  if (params.kind === 'notice') {
    const run = (await listRuns(database(), visitor)).find((r) => r.id === params.id)
    if (run?.state !== 'started' || run.journey !== 'J8') return json(404, { error: 'not_found' })
    return pdfOf(await noticePdf(new Date()), NOTICE_TITLE)
  }
  const kind = (PIECES as readonly string[]).includes(params.kind ?? '')
    ? (params.kind as PieceKind)
    : null
  const run = (await listRuns(database(), visitor)).find((r) => r.id === params.id)
  if (!kind || run?.state !== 'started') return json(404, { error: 'not_found' })
  const holderId = await holderOfRun(database(), run)
  if (!holderId) return json(404, { error: 'not_found' })
  const client = await pieceClientOf(database(), { id: run.id, holderId })
  if (!client) return json(404, { error: 'not_found' })
  return pdfOf(await piecePdf(kind, client, new Date()), PIECE_TITLE[kind])
})

const pdfOf = (pdf: { bytes: Buffer }, title: string) =>
  new Response(new Uint8Array(pdf.bytes), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${encodeURIComponent(title)}.pdf"`,
      'cache-control': 'no-store',
    },
  })
