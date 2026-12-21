import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { getAttributions } from '../../../../domain/remuneration/attributions'

export const dynamic = 'force-dynamic'

/** BO-85 « Attributions »: to attribute, the changes of firm, the dialog's holdings and firms. */
export const GET = route(async ({ rights }) => answer(await getAttributions(database(), rights)))
