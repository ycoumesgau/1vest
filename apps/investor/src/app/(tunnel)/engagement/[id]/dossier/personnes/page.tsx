import { orderFrame } from '@/lib/dossier-frame'
import { sayer } from '@/lib/text'
import { PeopleView } from './view'

/** INV-64 inside an order's tunnel (`view.tsx`); outside one, under `/entites/{holderId}/dossier`. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return PeopleView({ frame: await orderFrame(id, await sayer()) })
}
