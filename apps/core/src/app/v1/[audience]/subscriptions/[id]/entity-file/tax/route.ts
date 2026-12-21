import { database, invitationConfig } from '../../../../../../../api/context'
import { answer, route } from '../../../../../../../api/domain'
import { fileOf } from '../../../../../../../api/file-of'
import { getEntityTax, saveEntityTax } from '../../../../../../../domain/institutional/entity-tax'

export const dynamic = 'force-dynamic'

/** INV-65 « Auto-certification fiscale »: the answers, the status, the persons, the form. */
export const GET = route(async ({ rights, params, path }) =>
  answer(
    await getEntityTax(
      database(),
      rights,
      fileOf({ params, path }),
      undefined,
      invitationConfig().mailbox,
    ),
  ),
)

/** INV-65: the answers saved as typed (`{ answers }`, whole); the register's country stays. */
export const PUT = route(
  async ({ body, params, path, writer }) =>
    answer(
      await saveEntityTax(
        database(),
        writer(),
        fileOf({ params, path }),
        (body as Record<string, unknown> | null)?.answers,
      ),
    ),
  { body: true },
)
