import { ContactStep } from '@/components/file/steps/contact-step'
import { stepBack } from '@/lib/dossier-edits'

/**
 * INV-42 of the file made on its own (D1 v201, rail « dossier », step 3). « Corriger mon adresse »
 * on an item asked (#934) comes back to its answer page, and « Modifier » on INV-106 (#974) to the
 * update; only there.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ retour?: string | string[] }>
}) {
  const { retour } = await searchParams
  return <ContactStep back={stepBack(retour, true)} />
}
