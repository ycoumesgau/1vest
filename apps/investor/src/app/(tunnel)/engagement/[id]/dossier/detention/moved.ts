import type { Done } from '@/lib/done'

/**
 * A link that changed meanwhile, another member's gesture before this one: 409, 404, or `core`'s
 * 400 on `linkId` (no longer proposed, declared, refused or set aside). The page says it moved and
 * reads it again, never « Réessayez ».
 */
export const movedOf = (r: Done) =>
  !r.ok && (r.status === 409 || r.status === 404 || (r.status === 400 && !!r.fields?.linkId))
