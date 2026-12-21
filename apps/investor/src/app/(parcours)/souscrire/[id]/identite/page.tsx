import { IdentityStep } from '@/components/file/steps/identity-step'

/** INV-41 on the direct rail of an order (D1 `IdentiteNonLue`). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <IdentityStep id={(await params).id} />
}
