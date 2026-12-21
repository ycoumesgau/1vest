import { callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import type { EntityTax } from '@/lib/entity-tax'
import { fileAt } from '@/lib/file-key'

// Apart from `entity-tax.ts`, which the page's client component imports: this calls `core` from
// the server only.
/** INV-65's read; null when `core` refuses it, a failure of `core` thrown. */
export const readEntityTax = cache(async (id: string) => {
  const path = fileAt(id)`/tax`
  if (path.includes('!')) return null
  const response = await callCore(`investor/${path}`, await caller())
  if (response.status >= 500) throw new Error(`core answered ${response.status} to a read`)
  return response.status === 200 ? ((await response.json()) as EntityTax) : null
})

/** The form as the answers stand (« Voir le formulaire »), with its pages; null when refused. */
export async function readTaxForm(id: string) {
  const path = fileAt(id)`/tax/form/pdf`
  if (path.includes('!')) return null
  const response = await callCore(`investor/${path}`, await caller())
  if (response.status !== 200 || !response.headers.get('content-type')?.includes('pdf')) return null
  const pages = Number(response.headers.get('x-page-count'))
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    pages: Number.isSafeInteger(pages) && pages > 0 ? pages : null,
  }
}
