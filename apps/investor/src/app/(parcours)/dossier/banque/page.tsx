import { BankStep } from '@/components/file/steps/bank-step'
import { stepBack } from '@/lib/dossier-edits'

/**
 * INV-45 of the file made on its own (D1 v201, rail « dossier », step 6). « Modifier » on INV-106
 * (#974) brings her back there once saved, and only there.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ retour?: string | string[] }>
}) {
  const { retour } = await searchParams
  return <BankStep back={stepBack(retour)} />
}
