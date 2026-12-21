import { TaxView } from '@/app/(tunnel)/engagement/[id]/dossier/fiscalite/view'
import { entityFrame, returnOf } from '@/lib/dossier-frame'
import { sayer } from '@/lib/text'

type Props = {
  params: Promise<{ holderId: string }>
  searchParams: Promise<{ retour?: string | string[] }>
}

/** INV-65 outside any order (INV-71 « Entités », #1176); `?retour=mise-a-jour` leads back to the update. */
export default async function Page({ params, searchParams }: Props) {
  const [{ holderId }, { retour }] = await Promise.all([params, searchParams])
  return TaxView({ frame: await entityFrame(holderId, await sayer(), returnOf(retour)) })
}
