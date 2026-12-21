import { database } from '../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import { changePreferences } from '../../../../../../domain/suitability/service'

export const dynamic = 'force-dynamic'

const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
// Passed whole: an item that is not one of the choices is refused by the check, never dropped.
const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : undefined)

/**
 * « Enregistrer mes préférences » (#1110, D1 (suite) v37 `DurabiliteSuite`): the holder answers
 * 13 and 13 bis again from her file. Her ELTIF orders still at their test take them, their
 * statement issued again.
 */
export const PUT = route(
  async ({ body, params, writer }) => {
    try {
      return answer(
        await changePreferences(
          database(),
          writer(),
          params.id as string,
          {
            S1: str(body.S1) as 'yes' | 'no' | undefined,
            S2: list(body.S2) as never,
            S2_taxonomy: str(body.S2_taxonomy) as never,
            S2_sfdr: str(body.S2_sfdr) as never,
            S2_pai: list(body.S2_pai) as never,
          },
          documentStorage(),
        ),
      )
    } catch (e) {
      if (e instanceof StorageUnavailable) return storageUnavailable()
      throw e
    }
  },
  { body: true },
)
