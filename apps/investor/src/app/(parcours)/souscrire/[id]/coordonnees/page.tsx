import { ContactStep } from '@/components/file/steps/contact-step'

/** INV-42 on the direct rail of an order (D1 `CoordonneesNonLue`). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ContactStep id={(await params).id} />
}
