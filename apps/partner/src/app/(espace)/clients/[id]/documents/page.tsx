import { notFound } from 'next/navigation'
import { ClientDocumentsTab } from '../../../../../components/client-tab/documents'
import { clientRecord } from '../../../../../lib/client'

/** PAR-21 « Documents »: the client's documents the adviser reads, newest first. */
export default async function ClientDocuments({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await clientRecord(id))) notFound()
  return <ClientDocumentsTab id={id} />
}
