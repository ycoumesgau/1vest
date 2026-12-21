import { database } from '../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../api/domain'
import { fileOf } from '../../../../../../../../api/file-of'
import { reportRegistryError } from '../../../../../../../../domain/institutional/entity-identity'

export const dynamic = 'force-dynamic'

/** INV-62 « Signaler une erreur du registre »: `{ lines, text, documentId? }`. */
export const POST = route(
  async ({ body, params, path, writer }) =>
    answer(
      await reportRegistryError(
        database(),
        writer(),
        fileOf({ params, path }),
        (body as Record<string, unknown> | null) ?? {},
      ),
    ),
  { body: true },
)
