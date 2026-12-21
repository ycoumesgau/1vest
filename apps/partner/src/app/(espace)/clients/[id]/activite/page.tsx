import { notFound } from 'next/navigation'
import { ClientActivityTab } from '../../../../../components/client-tab/activite'
import { EndedRequestPanel } from '../../../../../components/redemption-ended/panel'
import { clientRecord } from '../../../../../lib/client'

/**
 * PAR-21 « Activité » (state 1): who did what, on behalf of whom, when; an ended redemption
 * request's panel over it, from its reference (`?rachat=…`, D2 v182 `PAR-21-rachat-fin`).
 */
export default async function ClientActivity({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  if (!(await clientRecord(id))) notFound()
  return (
    <>
      <ClientActivityTab id={id} />
      <EndedRequestPanel
        requestId={(await searchParams).rachat}
        holderIds={[id]}
        close={`/clients/${encodeURIComponent(id)}/activite`}
      />
    </>
  )
}
