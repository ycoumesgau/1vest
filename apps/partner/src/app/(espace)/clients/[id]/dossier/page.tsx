import { notFound } from 'next/navigation'
import { ClientFileTab } from '../../../../../components/client-tab/dossier'
import { clientRecord } from '../../../../../lib/client'

/**
 * PAR-21 « Dossier »: the investor file's sections and their state, read only. Helping the
 * client update it is PAR-24, a later ticket.
 */
export default async function ClientFile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await clientRecord(id))) notFound()
  return <ClientFileTab id={id} />
}
