import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { runChoices } from '../../../../../domain/remuneration/run'

export const dynamic = 'force-dynamic'

/** BO-84 « Choisir »: the quarters, each open, issued or not ended, and the funds of a run. */
export const GET = route(async ({ rights }) => answer(await runChoices(database(), rights)))
