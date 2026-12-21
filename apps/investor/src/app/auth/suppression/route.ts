import { authRoutes } from '@1vest/portal/server'

/** INV-103 « Supprimer définitivement » (#1105): the erasure, then this browser forgets the account. */
export const POST = authRoutes('investor').accountErase
