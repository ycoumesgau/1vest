import { SituationStep } from '@/components/file/steps/situation-step'

/** INV-43 on the direct rail of an order (D1 `Situation`). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <SituationStep id={(await params).id} />
}
