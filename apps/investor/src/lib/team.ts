import { callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import { ID } from '@/lib/core'

/**
 * An LP's team as `core` reads it (`GET /v1/investor/client-groups/{id}/team`): INV-72 « Équipe et
 * droits » (D1 v269 `Equipe`, D1 suite v52 `EquipeActions`, `EquipeEtats`, `MEquipe`). Dates come
 * as ISO strings. A reader who does not manage the team gets no address, no powers and no reach
 * but her own; only a manager gets the invitations, the ended rights, the review and the people.
 */
export type TeamRole = 'viewer' | 'preparer' | 'signatory' | 'team_admin'
export type TeamScope = 'client_group' | 'holder' | 'subscription'

export type TeamMemberRow = {
  grantId: string
  user: { id: string; name: string; email: string | null; personId: string | null }
  position: string | null
  role: TeamRole
  scope: { kind: TeamScope; id: string; name: string; holder: { id: string; name: string } | null }
  since: string
  grantedBy: { kind: 'onevest' } | { kind: 'member'; name: string }
  /** The last change of this right, read by a manager only (« Modifié le … par … »). */
  changed: { at: string; by: { kind: 'onevest' } | { kind: 'member'; name: string } } | null
  endsAt: string | null
  outside: boolean
  reaches: { holderIds: string[]; subscriptionIds: string[] }
  manageable: boolean
  powers: { holderId: string; type: string }[]
}

export type TeamInvitationRow = {
  id: string
  name: string | null
  email: string
  role: TeamRole | null
  scope: { kind: TeamScope; id: string }
  outside: boolean
  endsOn: string | null
  state: 'open' | 'expired'
  sentAt: string
  expiresAt: string
  invitedBy: { kind: 'onevest' } | { kind: 'member'; name: string } | null
}

export type TeamEntityRow = {
  holderId: string
  name: string
  subscriptions: { id: string; fund: string; status: string }[]
  people: { personId: string; name: string; email: string | null; powersAccepted: boolean }[]
}

export type Team = {
  group: { id: string; name: string }
  reader: { managesGroup: boolean; managesHolders: string[] }
  members: TeamMemberRow[]
  ended: TeamMemberRow[]
  invitations: TeamInvitationRow[]
  entities: TeamEntityRow[]
  review: {
    holderId: string
    holderName: string
    fileApprovedAt: string | null
    /** The entity's update sent by the team (INV-71), when it asks the review (D1 suite v52 12 d). */
    updateSentAt: string | null
    changes: number
  } | null
  lastReview: { at: string; by: string; holderName: string } | null
}

/** The team, or null when `core` refuses it (not the session's); a failure is thrown. */
export const readTeam = cache(async (groupId: string): Promise<Team | null> => {
  if (!ID.test(groupId)) return null
  const response = await callCore(`investor/client-groups/${groupId}/team`, await caller())
  if (response.status >= 500) throw new Error(`core answered ${response.status} to a read`)
  return response.status === 200 ? ((await response.json()) as Team) : null
})
