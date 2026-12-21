import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

/**
 * After a write, the next page; and the pages of what was written are read again. Without it,
 * the browser's « Précédent » shows a step as the router kept it, before the write: its fields
 * empty though `core` holds them (the owner, 15 December 2026). Any `revalidatePath` in the
 * action drops the router's kept pages; the path names what changed.
 */
export function moveOn(to: string, changed: string): never {
  revalidatePath(changed, 'layout')
  redirect(to)
}
