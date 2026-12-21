import { database } from '../../../../api/context'
import { answer, route, str } from '../../../../api/domain'
import { type FirmChange, getFirm, updateFirm } from '../../../../domain/firm/service'

export const dynamic = 'force-dynamic'

/** PAR-60 « Cabinet »: the session's firm (`?firm=` when it belongs to more than one). */
export const GET = route(async ({ rights, query }) =>
  answer(await getFirm(database(), rights, query.get('firm'))),
)

const TEXT = [
  'regulatoryStatus',
  'regulatoryNumber',
  'professionalAssociation',
  'address',
  'phone',
  'website',
] as const

/**
 * The firm head's fields: regulatory mentions and contact details (an empty text clears one), and
 * the VAT regime of « Facturation ».
 */
export const PATCH = route(
  async ({ body, writer }) => {
    const change: FirmChange = { firmId: str(body, 'firmId') ?? null }
    for (const key of TEXT) {
      if (key in body) change[key] = body[key] as string | null
    }
    if ('vatRegime' in body) change.vatRegime = body.vatRegime as FirmChange['vatRegime']
    return answer(await updateFirm(database(), writer(), change))
  },
  { body: true },
)
