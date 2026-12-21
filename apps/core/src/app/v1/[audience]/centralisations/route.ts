import { database } from '../../../../api/context'
import {
  answer,
  documentStorage,
  page,
  route,
  storageUnavailable,
  str,
} from '../../../../api/domain'
import { StorageUnavailable } from '../../../../domain/documents/storage'
import { centralise } from '../../../../domain/payments/centralisation'
import { listCentralisations } from '../../../../domain/reads/backoffice'

export const dynamic = 'force-dynamic'

/** BO-81 « Lancements passés »: the runs, newest first, with their author and totals. */
export const GET = route(async ({ rights, query }) =>
  answer(await listCentralisations(database(), rights, page(query))),
)

/**
 * Centralisation of a share class at a cut-off date: units issued at its NAV. Each order issued
 * gets its notice in the store: 503 `storage_unavailable` without it, nothing issued.
 */
export const POST = route(
  async ({ body, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await centralise(database(), writer(), storage, {
          shareClassId: str(body, 'shareClassId') ?? '',
          cutOffDate: str(body, 'cutOffDate') ?? '',
        }),
        201,
      )
    } catch (e) {
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)
