import { householdTarget } from '../../../load'
import { NewPack } from '../../new-pack'

export const dynamic = 'force-dynamic'

/** PAR-71's state 1 for a household, from « Préparer un rendez-vous » on PAR-21-foyer. */
export default async function NewHouseholdPackPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  return <NewPack target={await householdTarget((await params).id)} />
}
