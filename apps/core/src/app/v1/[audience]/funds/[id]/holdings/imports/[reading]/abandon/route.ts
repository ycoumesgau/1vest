import { database } from '../../../../../../../../../api/context'
import { answer, route } from '../../../../../../../../../api/domain'
import { abandonImport } from '../../../../../../../../../domain/holdings/import'

export const dynamic = 'force-dynamic'

/** BO-63 « Abandonner l'import » (D3 v151): the lines read are dropped; 204. */
export const POST = route(
  async ({ params, writer }) => {
    const abandoned = await abandonImport(
      database(),
      writer(),
      params.id as string,
      params.reading as string,
    )
    return abandoned.ok ? new Response(null, { status: 204 }) : answer(abandoned)
  },
  { ids: ['id', 'reading'] },
)
