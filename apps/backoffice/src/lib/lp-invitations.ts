/**
 * BO-23 « Inviter un investisseur institutionnel » (D3 v152 `BO-23-nouvelle`, v226
 * `BO-23-invitation-etats` and `-390`): `core`'s `lp-invitations`, as the page reads it, and what
 * the page computes from it.
 */

export type LpContact = {
  name: string
  email: string
  position: string | null
  accessSince: string | null
}

export type LpInvitationRow = {
  subscriptionId: string
  reference: string
  group: { id: string; name: string }
  fund: { id: string; name: string }
  amount: number | null
  state: 'to_invite' | 'sent' | 'accepted' | 'expired' | 'revoked'
  status: string
  fromSalesforce: boolean
  createdAt: string
  invitation: {
    id: string
    contact: string | null
    hasAccess: boolean
    sentAt: string
    resentAt: string | null
    acceptedAt: string | null
    expiresAt: string
    revokedAt: string | null
    revokedBy: string | null
  } | null
}

export type LpInvitations = {
  asOf: string
  groups: { id: string; name: string; contacts: LpContact[] }[]
  funds: { id: string; name: string }[]
  rows: LpInvitationRow[]
}

/** The page of the form and of « Invitations envoyées ». */
export const INVITE_PAGE = '/souscriptions/inviter'

/**
 * « Montant envisagé », typed in euros (« 2 000 000 », « 2 000 000,50 »), in minor units; null
 * when nothing is typed, `false` when what is typed is no amount.
 */
export function amountOfEuros(typed: string): number | null | false {
  const plain = typed.replace(/[\s  ]/g, '').replace(/€$/, '')
  if (!plain) return null
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(plain)) return false
  const [units = '0', cents = ''] = plain.split(/[.,]/)
  const minor = Number(units) * 100 + Number(cents.padEnd(2, '0'))
  return Number.isSafeInteger(minor) && minor > 0 ? minor : false
}

/**
 * An « À inviter » row's amount as « Inviter » types it in the form: what `amountOfEuros` reads
 * back. French groups by spaces; English is written ungrouped, its comma being no decimal mark.
 */
export function typedOfMinor(minor: number, locale: 'fr' | 'en'): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: 2,
    useGrouping: locale !== 'en',
  }).format(minor / 100)
}

/** The badge of a row's state (D3 v226 frame 6): its tone. */
export const STATE_TONE: Record<LpInvitationRow['state'], 'plain' | 'warning' | 'success'> = {
  to_invite: 'plain',
  sent: 'warning',
  accepted: 'success',
  expired: 'plain',
  revoked: 'plain',
}

/** The gestures of a row (frame 6): « Inviter », « Renvoyer » and « Révoquer », or « Ouvrir ». */
export function gesturesOf(row: LpInvitationRow): ('invite' | 'resend' | 'revoke' | 'open')[] {
  switch (row.state) {
    case 'to_invite':
      return ['invite']
    case 'sent':
      return ['resend', 'revoke']
    case 'expired':
      return ['resend']
    case 'accepted':
      return ['open']
    default:
      return []
  }
}
