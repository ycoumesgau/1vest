import { redirect } from 'next/navigation'
import { AssembliesScreen } from '@/components/assemblies-screen'
import { institutional } from '@/lib/calendar'
import './assemblies.css'

/**
 * INV-29 « Assemblées et votes », a tab of Engagements (D1 v269 `AssembleesVotes`; investor PRD
 * 9.3). An LP team's only: a retail investor holds no voting commitment, sent to Portefeuille.
 */
export default async function AssembliesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  if (!(await institutional())) redirect('/portefeuille')
  return <AssembliesScreen params={params} />
}
