import { orderFrame } from '@/lib/dossier-frame'
import { sayer } from '@/lib/text'
import { OwnershipView } from './view'

/** INV-63 inside an order's tunnel (`view.tsx`); outside one, `/entites/{holderId}/dossier/detention`. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return OwnershipView({ frame: await orderFrame(id, await sayer()) })
}
