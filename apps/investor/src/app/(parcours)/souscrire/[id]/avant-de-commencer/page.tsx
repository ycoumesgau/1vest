import { StartStep } from '@/components/file/steps/start-step'

/** INV-40 on the direct rail of an order (D1 `AvantDeCommencer`). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <StartStep id={(await params).id} />
}
