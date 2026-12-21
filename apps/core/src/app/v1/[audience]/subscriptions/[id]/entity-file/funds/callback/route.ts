import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { requestFundsCallback } from '../../../../../../../../domain/institutional/entity-funds'

export const dynamic = 'force-dynamic'

/** INV-66 « Demander un rappel », for an account outside the EU and the EEA (INV-105's request). */
export const POST = route(async ({ params, path, writer }) =>
  answer(await requestFundsCallback(database(), writer(), fileOf({ params, path })), 201),
)
