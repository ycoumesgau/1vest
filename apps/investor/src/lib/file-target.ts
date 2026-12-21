import type { InvestorFile } from './core'
import { fileHome } from './file-home'

/** INV-106 « Mise à jour de vos informations ». */
const UPDATE = '/profil/dossier/mise-a-jour'
/** INV-101 « Mon dossier investisseur ». */
const FILE = '/profil/dossier'

/** `core`'s two file targets: `/file` (N1, N2, N3, N4, N14, N16) and `/file/update` (N11, N12). */
export type FilePath = 'file' | 'update'

/**
 * What the session reads before a file notice opens (#920): its holder's file, or none (no
 * holder, or `core` does not let it read the file, as a reader of the holder); `group`, whether
 * it has a grant on a client group (an LP team account, INV-70).
 */
export type FileSeen = { file: InvestorFile | null; group: boolean }

/**
 * Where a file notice opens, one click from its action (#920):
 * - a file still to complete (draft: started, or sent by the adviser to confirm, N1) at its first
 *   step not done, as the home's « Reprendre » (D1 v206);
 * - a file with an update open, INV-106, where the update is written and sent (an update sent
 *   to confirm, N1; a change entered by the adviser that asks for a proof, N16; N11, N12);
 * - `/file/update` with no update open: an identity document that ends on an approved file, its
 *   card on INV-101 (`#c-identity`), whose « Remplacer la pièce » opens the update (#921); an
 *   identity document that ended on a file in 1vest's hands, the file (INV-101);
 * - `/file` otherwise the file (INV-101);
 * - an account with no file of its own: its group (INV-70, each entity's file status), else
 *   the profile.
 */
export function fileTarget(path: FilePath, { file, group }: FileSeen): string {
  if (!file) return group ? '/groupe' : '/profil'
  const home = fileHome(file)
  if (home?.state === 'todo') return `/dossier/${home.at}`
  if (file.update) return UPDATE
  return path === 'update' && file.status === 'approved' ? `${FILE}#c-identity` : FILE
}

/** Where a notice opens when `core` cannot be read: the page, which then says so itself. */
export const fallbackOf = (path: FilePath) => (path === 'update' ? UPDATE : FILE)

/**
 * Where a file notice about an entity other than the session's own holder opens (#920, INV-A3b),
 * as `fileTarget` does for her own: the entity's update (INV-71) when one is open that the session
 * may fill, whichever of the two targets the notice names, else the entity's file (INV-61 outside
 * a subscription, `/entites/{holderId}/dossier`). `path` is kept for the day the two differ.
 */
export function entityTarget(_path: FilePath, holderId: string, updateOpen: boolean): string {
  const id = encodeURIComponent(holderId)
  return updateOpen ? `/entites/${id}/mise-a-jour` : `/entites/${id}/dossier`
}
