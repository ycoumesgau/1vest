import { database } from '../../../../api/context'
import { answer, route, str } from '../../../../api/domain'
import { searchAddresses } from '../../../../domain/files/addresses'

export const dynamic = 'force-dynamic'

/**
 * INV-42 and PAR-24 « Adresse » (investor PRD 1.10): the addresses in France that start with
 * `q` (3 characters at least), five at most, from the provider BO-94 sets. A POST, so that what
 * she types never sits in a URL, nor in the platform's request logs (security ADR, point 8).
 */
export const POST = route(
  async ({ rights, body }) =>
    answer(await searchAddresses(database(), rights, str(body, 'q') ?? null)),
  { body: true },
)
