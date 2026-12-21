import { clientTarget } from '../../../load'
import { NewPack } from '../../new-pack'

export const dynamic = 'force-dynamic'

/** PAR-71's state 1 for a client, from « Préparer un rendez-vous » on PAR-21. */
export default async function NewClientPackPage({ params }: { params: Promise<{ id: string }> }) {
  return <NewPack target={await clientTarget((await params).id)} />
}
