import { TaxStep } from '@/components/file/steps/tax-step'
import { stepBack } from '@/lib/dossier-edits'

/**
 * INV-44 of the file made on its own (D1 v201, rail « dossier », step 5). « Modifier » on INV-106
 * (#974) brings her back there once saved, and only there.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ retour?: string | string[] }>
}) {
  const { retour } = await searchParams
  return <TaxStep back={stepBack(retour)} />
}
