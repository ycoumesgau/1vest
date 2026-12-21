import { notFound } from 'next/navigation'
import { ClientSubscriptionsTab } from '../../../../../components/client-tab/souscriptions'
import { clientRecord } from '../../../../../lib/client'

/**
 * PAR-21 « Souscriptions » (D2 v133): « Avec le cabinet », the orders the firm prepared, each
 * opening its tracking (PAR-33); then « Souscriptions faites seule », what she subscribed
 * alone, read only and shown only while she agrees (#253), or the sentence of PAR-20 · Mise en
 * relation, états, state 7, which never says whether she did.
 */
export default async function ClientSubscriptions({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await clientRecord(id))) notFound()
  return <ClientSubscriptionsTab id={id} />
}
