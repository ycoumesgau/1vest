import { orderFrame } from '@/lib/dossier-frame'
import { sayer } from '@/lib/text'
import { IdentityView } from './view'

/** INV-62 inside an order's tunnel (`view.tsx`); outside one, `/entites/{holderId}/dossier/identite`. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return IdentityView({ frame: await orderFrame(id, await sayer()) })
}
