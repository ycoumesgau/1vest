import { database } from '../../../../../../api/context'
import { answer, documentStorage, route, storageUnavailable } from '../../../../../../api/domain'
import { StorageUnavailable } from '../../../../../../domain/documents/storage'
import {
  nextAgreementVersion,
  saveAgreementVersion,
} from '../../../../../../domain/remuneration/agreement-version'

export const dynamic = 'force-dynamic'

/**
 * BO-51 « Nouvelle version de la convention », as the drawer opens: the version it would save,
 * the one it follows, and that version's classes and rates.
 */
export const GET = route(async ({ params, rights }) =>
  answer(await nextAgreementVersion(database(), rights, params.id as string)),
)

/**
 * BO-51 « Enregistrer la version N »: `{ key, title, signedOn, startsOn, rates }`, the next
 * version of the firm's agreement, from its first day; « Enregistrer la convention » adds a first
 * agreement's `terms`.
 */
export const POST = route(
  async ({ body, params, writer }) => {
    const storage = documentStorage()
    if (!storage) return storageUnavailable()
    try {
      return answer(
        await saveAgreementVersion(database(), writer(), storage, params.id as string, {
          key: body.key,
          title: body.title,
          signedOn: body.signedOn,
          startsOn: body.startsOn,
          rates: body.rates,
          terms: body.terms,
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
