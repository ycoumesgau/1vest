import { notFound } from 'next/navigation'
import { readTunnel } from '@/lib/tunnel'
import { SignerView } from './view'

/** INV-65's signature inside an order (`view.tsx`); outside one, under `/entites/{holderId}`. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const tunnel = await readTunnel(id)
  if (!tunnel) notFound()
  return SignerView({ id, entity: tunnel.entity?.name ?? '' })
}
