import { database } from '../../../../api/context'
import { answer, route } from '../../../../api/domain'
import { getFileReviews } from '../../../../domain/reads/file-reviews'

export const dynamic = 'force-dynamic'

/** BO-45 « Revues et mises à jour », back-office audience: the files kept up to date. */
export const GET = route(async ({ rights }) => answer(await getFileReviews(database(), rights)))
