import { callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import type { EntityPeople } from '@/lib/entity-people'
import { fileAt } from '@/lib/file-key'

// Apart from `entity-people.ts`, which the page's client component imports: this calls `core`
// from the server only.
/** INV-64's read; null when `core` refuses it, a failure of `core` thrown. */
export const readEntityPeople = cache(async (id: string) => {
  const path = fileAt(id)`/people`
  if (path.includes('!')) return null
  const response = await callCore(`investor/${path}`, await caller())
  if (response.status >= 500) throw new Error(`core answered ${response.status} to a read`)
  return response.status === 200 ? ((await response.json()) as EntityPeople) : null
})
