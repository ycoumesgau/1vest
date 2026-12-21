import { database } from '../../../../api/context'
import { answer, obj, page, route, str } from '../../../../api/domain'
import { listFundEvents } from '../../../../domain/events/reads'
import { type AnnounceInput, announceEvent } from '../../../../domain/events/service'

export const dynamic = 'force-dynamic'

/**
 * BO-82 « Échéances des fonds »: `?when=coming` (default) or `?when=past`, `?fundId=`, `?kind=`
 * (`capital_call`, `distribution`, `assembly`), `?status=` (one of the `when`'s), `?late=true`,
 * paged.
 */
export const GET = route(async ({ rights, query }) =>
  answer(
    await listFundEvents(database(), rights, {
      ...page(query),
      when: query.get('when'),
      fundId: query.get('fundId'),
      kind: query.get('kind'),
      status: query.get('status'),
      late: query.get('late'),
    }),
  ),
)

/**
 * BO-82 « Annoncer »: `fundId`, `shareClassId` (one class, or absent for all), `kind`, `dueDate`
 * (YYYY-MM-DD, today or later), `amount` when known (`{ basis: 'per_unit', perUnit: '50.00' }`
 * for a distribution, `{ basis: 'commitment_share', commitmentShareBp: 1000 }` for a call) and
 * `noticeDocumentId`, a document of the fund.
 */
export const POST = route(
  async ({ body, writer }) =>
    answer(
      await announceEvent(database(), writer(), {
        fundId: str(body, 'fundId') ?? '',
        shareClassId: str(body, 'shareClassId') ?? null,
        kind: (str(body, 'kind') ?? '') as AnnounceInput['kind'],
        dueDate: str(body, 'dueDate') ?? '',
        amount: (obj(body, 'amount') ?? null) as AnnounceInput['amount'],
        noticeDocumentId: str(body, 'noticeDocumentId') ?? null,
      }),
      201,
    ),
  { body: true },
)
