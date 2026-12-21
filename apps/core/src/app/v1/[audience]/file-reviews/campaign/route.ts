import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { launchCampaign } from '../../../../../domain/files/campaign'

export const dynamic = 'force-dynamic'

/** BO-45 « Lancer une campagne pour la sélection »: `{ fileIds }`, compliance only. */
export const POST = route(
  async ({ writer, body }) => answer(await launchCampaign(database(), writer(), body.fileIds)),
  { body: true },
)
