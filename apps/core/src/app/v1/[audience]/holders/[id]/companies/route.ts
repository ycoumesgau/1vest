import { database } from '../../../../../../api/context'
import { answer, route } from '../../../../../../api/domain'
import {
  addFirmCompany,
  searchFirmCompanies,
} from '../../../../../../domain/clients/firm-companies'

export const dynamic = 'force-dynamic'

/**
 * PAR-22 « Ajouter une société » (#1245 point a): the companies a name or a SIREN finds for a
 * client of the firm, each with whether it may be added.
 */
export const GET = route(async ({ params, query, writer }) =>
  answer(
    await searchFirmCompanies(
      database(),
      writer(),
      params.id as string,
      query.get('q') ?? undefined,
    ),
  ),
)

/** PAR-22 step 1 « Continuer »: the company added, followed by the firm (#1245 point a). */
export const POST = route(
  async ({ params, body, writer }) =>
    answer(
      await addFirmCompany(
        database(),
        writer(),
        params.id as string,
        (body ?? {}) as { company?: unknown; entityKind?: unknown },
      ),
    ),
  { body: true },
)
