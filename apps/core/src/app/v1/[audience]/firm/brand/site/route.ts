import { database } from '../../../../../../api/context'
import { answer, documentStorage, route, str } from '../../../../../../api/domain'
import { siteReader } from '../../../../../../api/site-reader'
import { readFirmSite } from '../../../../../../domain/firm/site'

export const dynamic = 'force-dynamic'
/** A page, two style sheets and a logo, each within its own time limit, then the model's choice. */
export const maxDuration = 60

/**
 * PAR-61 « Relire le site » `{ url }`: the logo and the colour read on the firm's site, for its
 * head; nothing is saved (`domain/firm/site.ts`).
 */
export const POST = route(
  async ({ body, writer }) =>
    answer(
      await readFirmSite(
        database(),
        writer(),
        documentStorage(),
        { firmId: str(body, 'firmId') ?? null, url: str(body, 'url') ?? '' },
        siteReader(),
      ),
    ),
  { body: true },
)
