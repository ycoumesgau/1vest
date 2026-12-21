import { orderFrame } from '@/lib/dossier-frame'
import { sayer } from '@/lib/text'
import { EntityFileView } from './view'

/** INV-61 inside an order's tunnel (`view.tsx`); outside one, `/entites/{holderId}/dossier`. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return EntityFileView({ frame: await orderFrame(id, await sayer()) })
}
