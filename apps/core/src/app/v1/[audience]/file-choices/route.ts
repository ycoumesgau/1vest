import { database } from '../../../../api/context'
import { route } from '../../../../api/domain'
import { json } from '../../../../api/handler'
import { fileChoices } from '../../../../domain/files/parameters'

export const dynamic = 'force-dynamic'

/** The lists of a person's file as BO-94 holds them: bands, sectors, proof types (#212). */
export const GET = route(async () => json(200, await fileChoices(database())))
