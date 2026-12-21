import { database } from '../../../../../api/context'
import { answer, route } from '../../../../../api/domain'
import { listAttestations } from '../../../../../domain/households/attestation'

export const dynamic = 'force-dynamic'

/** PAR-60 « Attestations annuelles »: the year to send and every version sent, for the head. */
export const GET = route(async ({ writer }) => answer(await listAttestations(database(), writer())))
