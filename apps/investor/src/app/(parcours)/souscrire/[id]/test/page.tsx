import { TestStep } from '@/components/file/steps/test-step'

/** INV-46 and INV-47 on the direct rail of an order (D1 v199, v203, v209 `Test`). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TestStep id={(await params).id} />
}
