import { redirect } from 'next/navigation'
import { StartStep } from '../../../../../components/start-step'
import { orderOf } from '../../../../../lib/order'

/**
 * PAR-31 step 1 of a draft (D2 PAR-31 « Modifier le client ou le fonds », and « Précédent » from
 * step 2): its client and class, either one to change. Past the draft, the order's tracking.
 */
export default async function DraftStart({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const query = await searchParams
  const { sub } = await orderOf(id)
  if (sub.status !== 'draft') redirect(`/souscriptions/${id}`)
  return StartStep({
    wanted: query.client ?? sub.holderId,
    by: query.souscripteur ?? null,
    part: query.part ?? sub.shareClassId,
    order: id,
    sheet: query.fiche === '1',
  })
}
