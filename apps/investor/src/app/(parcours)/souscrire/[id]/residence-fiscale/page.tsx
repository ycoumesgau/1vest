import { TaxStep } from '@/components/file/steps/tax-step'

/** INV-44 on the direct rail of an order (D1 `ResidenceFiscale`). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TaxStep id={(await params).id} />
}
