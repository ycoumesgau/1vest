import { GET as orderForm } from '@/app/(tunnel)/engagement/[id]/dossier/fiscalite/formulaire/route'
import { entityKey } from '@/lib/file-key'

/** INV-65's form before its signature, for an entity's own file (#1176): the order's route, by key. */
export async function GET(request: Request, { params }: { params: Promise<{ holderId: string }> }) {
  const { holderId } = await params
  return orderForm(request, { params: Promise.resolve({ id: entityKey(holderId) }) })
}
