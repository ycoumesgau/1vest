import { BankStep } from '@/components/file/steps/bank-step'

/** INV-45 on the direct rail of an order (D1 `BanqueNonLue`). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <BankStep id={(await params).id} />
}
