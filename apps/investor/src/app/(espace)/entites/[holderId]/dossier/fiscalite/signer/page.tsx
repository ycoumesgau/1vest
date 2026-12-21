import { SignerView } from '@/app/(tunnel)/engagement/[id]/dossier/fiscalite/signer/view'
import { entityFrame } from '@/lib/dossier-frame'
import { sayer } from '@/lib/text'

/** INV-65's signature for an entity's own file, outside any order (#1176). */
export default async function Page({ params }: { params: Promise<{ holderId: string }> }) {
  const { holderId } = await params
  const frame = await entityFrame(holderId, await sayer())
  return SignerView({ id: frame.key, entity: frame.name ?? '' })
}
