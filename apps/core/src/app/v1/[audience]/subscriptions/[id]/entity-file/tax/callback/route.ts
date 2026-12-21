import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { requestTaxCallback } from '../../../../../../../../domain/institutional/entity-tax'

export const dynamic = 'force-dynamic'

/** INV-65 « Demander un rappel », for an American entity (INV-105's request, a fixed message). */
export const POST = route(async ({ params, path, writer }) =>
  answer(await requestTaxCallback(database(), writer(), fileOf({ params, path })), 201),
)
