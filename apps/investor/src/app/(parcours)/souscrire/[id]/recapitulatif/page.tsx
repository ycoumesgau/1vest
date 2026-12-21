import { RecapStep } from '@/components/file/steps/recap-step'

/** INV-48 on the direct rail of an order (D1 `RecapDossier`, step 9). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <RecapStep id={(await params).id} />
}
