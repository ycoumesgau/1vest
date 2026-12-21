import type { BadgeTone } from '@1vest/ui'
import type { DashboardLine } from './core'

export type Scope = 'mine' | 'firm'

/** The scope in the address (PAR-10, PAR-30): `?perimetre=cabinet`. */
export const SCOPE_PARAM = 'perimetre'
export const scopeWord: Record<Scope, string> = { mine: 'mes-clients', firm: 'cabinet' }

/** The order of « Souscriptions » (PAR-10): the statuses of the retail path, in turn. */
export const PIPELINE_ORDER = [
  'draft',
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
  'units_issued',
] as const

/** The scope in the address, else the firm for its head, else the adviser's own clients. */
export const scopeOf = (word: string | undefined, firmAdmin: boolean): Scope =>
  word === scopeWord.firm ? 'firm' : word === scopeWord.mine ? 'mine' : firmAdmin ? 'firm' : 'mine'

/** Where a line of « Ce qui attend de vous » leads. */
export function hrefOf(line: DashboardLine): string {
  if (line.kind === 'introduction_proposed') {
    return line.introductionId ? `/clients/relations/${line.introductionId}` : '/clients'
  }
  if (line.kind === 'spot_check_request') {
    // The client's sheet for a household of one, else the household's (D2 v194 9 a).
    return line.holderId
      ? `/clients/${line.holderId}#demandes-onevest`
      : `/clients/foyers/${line.householdId}#demandes-onevest`
  }
  if (line.kind === 'request_from_onevest') {
    return line.subscriptionId
      ? `/souscriptions/${line.subscriptionId}#demande-${line.requestId}`
      : `/clients/${line.holderId}`
  }
  if (line.kind === 'subscription_to_act' && line.status === 'awaiting_adviser') {
    return `/souscriptions/${line.subscriptionId}/attestation`
  }
  return `/souscriptions/${line.subscriptionId}`
}

/** Where an order opens (PAR-30): a draft in its journey, one to attest at the attestation. */
export function orderHref(sub: { id: string; status: string }): string {
  if (sub.status === 'draft') return `/souscriptions/${sub.id}/montant`
  if (sub.status === 'awaiting_adviser') return `/souscriptions/${sub.id}/attestation`
  return `/souscriptions/${sub.id}`
}

/** The statuses of a finished order: shown on PAR-30 with « Afficher les terminées » only. */
export const FINISHED = ['units_issued', 'rejected', 'cancelled']

/** The tone of an order's status badge (PAR-30's list, PAR-21's « Souscriptions »). */
export const STATUS_TONE: Record<string, BadgeTone> = {
  draft: 'plain',
  awaiting_adviser: 'info',
  info_requested: 'warning',
  approved: 'success',
  funded: 'success',
  units_issued: 'success',
  rejected: 'error',
  cancelled: 'neutral',
}
