import { redirect } from 'next/navigation'
import { ConsultationScreen } from '@/components/consultation-screen'
import { institutional } from '@/lib/calendar'
import '../assemblies.css'

/** INV-28 « Consultation des investisseurs », under Engagements › Assemblées et votes (D1 v269). */
export default async function ConsultationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await institutional())) redirect('/portefeuille')
  return <ConsultationScreen id={id} />
}
