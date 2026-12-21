import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { json } from '../../../../../api/handler'
import { exportGroup, getGroup } from '../../../../../domain/institutional/group'
import { getGroupRecord } from '../../../../../domain/institutional/group-record'

export const dynamic = 'force-dynamic'

/**
 * INV-70 « Vue du groupe », INV-24 « Engagements »: the client group as the session reads it,
 * its entities and their figures by fund, filtered by `holder` and `fund`. `format=xlsx` answers
 * the spreadsheet of « Exporter les chiffres », `locale=en` in English. For the back office,
 * BO-32's head: the group's counts, its team's administrators, its contact and Salesforce link.
 */
export const GET = route(async ({ rights, params, query }) => {
  const id = params.id as string
  if (rights.audience === 'backoffice') return answer(await getGroupRecord(database(), rights, id))
  const filters = { holder: query.get('holder'), fund: query.get('fund') }
  const format = query.get('format')
  if (format === null) return answer(await getGroup(database(), rights, id, filters))
  if (format !== 'xlsx') return json(400, { error: 'invalid', fields: { format: 'invalid' } })
  const locale = query.get('locale') === 'en' ? 'en' : 'fr'
  const outcome = await exportGroup(database(), rights, id, filters, locale)
  if (!outcome.ok) return answer(outcome)
  const { bytes, filename, type } = outcome.value
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'content-type': type,
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'no-store',
    },
  })
})
