import type { BadgeTone } from '@1vest/ui'

/**
 * The state of a block of the client's file in PAR-20 and PAR-21 « Dossier investisseur »: up to
 * date, to complete, awaiting 1vest's validation once she confirmed it (#709: it read « À mettre
 * à jour » then), or to update.
 */
export function blockStateKey(status: string) {
  switch (status) {
    case 'up_to_date':
      return 'partner.client.block.up_to_date' as const
    case 'missing':
      return 'partner.client.block.missing' as const
    case 'pending_validation':
      return 'partner.client.block.pending_validation' as const
    default:
      return 'partner.client.block.to_update' as const
  }
}

/** Its badge's tone. */
export function blockStateTone(status: string): BadgeTone {
  if (status === 'up_to_date') return 'success'
  if (status === 'pending_validation') return 'info'
  return 'warning'
}
