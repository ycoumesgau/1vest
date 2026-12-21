import { callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import { write } from './core'

/**
 * BO-32 « Fiche groupe client » and BO-34 « Modifier un accès » (D3 v174, v226 `BO-32-groupe-etats`,
 * `BO-34-acces-etats`): the shapes `core` serves the back office for a client group, its team and
 * its history, and the reads and writes the pages call, from the portal's server with the
 * caller's session. Pure helpers beside them, which the pages and their tests share.
 */

export type GrantRole = 'viewer' | 'preparer' | 'signatory' | 'team_admin'
export type ScopeKind = 'client_group' | 'holder' | 'subscription'
type By = { kind: 'onevest' } | { kind: 'member'; name: string }

export type GroupRecord = {
  group: { id: string; name: string; createdAt: string; salesforceId: string | null }
  counts: { entities: number; people: number; withAccess: number }
  entities: {
    holderId: string
    name: string
    legalForm: string | null
    file: { status: string; approvedAt: string | null } | null
    subscriptions: { open: number; done: number }
    funds: number
  }[]
  admins: string[]
  owner: { name: string; email: string; phone: string | null } | null
  /** The 1vest contact the client sees: the account owner's, or a correction (D3 v226 3). */
  contact: GroupContact | null
  /** The account owner's values, beside a correction, for « Reprendre les valeurs ». */
  fromSalesforce: ContactValues | null
  mayCorrect: boolean
  salesforce: {
    state: 'none' | 'synced' | 'failed'
    lastAt: string | null
    lastSuccessAt: string | null
    opportunities: {
      subscriptionId: string
      salesforceId: string
      reference: string
      fund: string
      amount: number | null
      currency: string
      status: string
    }[]
  }
}

export type ContactValues = {
  name: string
  position: string | null
  email: string
  phone: string | null
}
export type GroupContact = ContactValues & {
  source: 'salesforce' | 'house' | 'corrected'
  at: string | null
  by: string | null
  /** When the account's values were last taken, under a correction too; null without one. */
  syncedAt: string | null
}

export type GroupLine = { id: string; name: string; entities: number; people: number }

export type Signing = {
  state: 'accepted' | 'pending' | 'refused'
  holderId: string
  at: string | null
  document: string | null
  reason: string | null
}

export type TeamMember = {
  grantId: string
  user: { id: string; name: string; email: string | null; personId: string | null }
  position: string | null
  role: GrantRole
  scope: {
    kind: ScopeKind
    id: string
    name: string
    holder: { id: string; name: string } | null
  }
  since: string
  grantedBy: By
  endsAt: string | null
  outside: boolean
  reaches: { holderIds: string[]; subscriptionIds: string[] }
  manageable: boolean
  changed: { at: string; by: By } | null
  powers: {
    holderId: string
    type: 'legal_representative' | 'authorised_signatory'
    validatedAt: string | null
    documentId: string | null
  }[]
  signing?: Signing[]
}

export type TeamInvitation = {
  id: string
  name: string | null
  position: string | null
  email: string
  role: GrantRole | null
  scope: { kind: ScopeKind; id: string }
  outside: boolean
  endsOn: string | null
  state: 'open' | 'expired'
  sentAt: string
  expiresAt: string
  invitedBy: By | null
}

export type PastAccess = {
  kind: 'grant_revoked' | 'invitation_revoked'
  id: string
  name: string | null
  email: string | null
  role: GrantRole | null
  scope: { kind: ScopeKind; id: string }
  since: string
  at: string
  by: By
  reason: string | null
}

export type TeamEntity = {
  holderId: string
  name: string
  subscriptions: { id: string; fund: string; status: string }[]
  people: { personId: string; name: string; email: string | null; powersAccepted: boolean }[]
}

export type Team = {
  group: { id: string; name: string }
  reader: { managesGroup: boolean; managesHolders: string[] }
  members: TeamMember[]
  ended: TeamMember[]
  invitations: TeamInvitation[]
  entities: TeamEntity[]
  past?: PastAccess[]
}

export type HistoryLine = {
  id: string
  action: string
  at: string
  actorName: string | null
  actorSide: 'investor' | 'staff' | 'partner' | null
  service: string | null
  source: string
  reason: string | null
  family: 'access' | 'powers' | 'entities' | 'salesforce' | 'subscriptions'
  person: string | null
  role: GrantRole | null
  scope: { kind: ScopeKind; name: string } | null
  subscription: { id: string; reference: string; fund: string; amount: number | null } | null
  before: { role: string | null; scope: string | null } | null
  onRequest: boolean
}

export type RequestProposal = {
  action: 'invite' | 'change' | 'revoke' | null
  grantId: string | null
  invitationId: string | null
  name: string | null
  email: string | null
  jobTitle: string | null
  external: boolean | null
  role: GrantRole | null
  scope: { kind: ScopeKind; id: string } | null
  endsOn: string | null
  reason: string | null
  signer: string | null
  signerTitle: string | null
  signedOn: string | null
  page: number | null
  filled: number
  missing: ('person' | 'role' | 'scope' | 'reason')[]
}

async function read<T>(path: string): Promise<T | null> {
  const who = await caller()
  const response = await callCore(`backoffice/${path}`, who)
  if (response.status !== 200) return null
  try {
    return (await response.json()) as T
  } catch {
    return null
  }
}

const g = (id: string) => `client-groups/${encodeURIComponent(id)}`

/** BO-32's head (`GET client-groups/{id}`); null when refused or unknown. */
export const groupRecordOf = cache((id: string) => read<GroupRecord>(g(id)))
/** The group's team as 1vest reads it (`GET client-groups/{id}/team`). */
export const teamOf = cache((id: string) => read<Team>(`${g(id)}/team`))
/** « Historique » (`GET client-groups/{id}/history`). */
export const historyOf = cache((id: string) =>
  read<{ items: HistoryLine[]; createdAt: string }>(`${g(id)}/history`),
)
/** BO-30's group lines (`GET client-groups`). */
export const groupLines = cache(
  async () => (await read<{ items: GroupLine[] }>('client-groups'))?.items ?? null,
)

/** The writes of BO-34, as `core` answers them. */
export const groupWrites = {
  prepareRequest: (id: string, file: { mimeType: string; sizeBytes: number }) =>
    write<{ key?: string; url?: string }>(`${g(id)}/team/request-uploads`, file),
  readRequest: (id: string, uploaded: { key: string; mimeType: string }) =>
    write<Partial<RequestProposal>>(`${g(id)}/team/request-reading`, uploaded),
  fileRequest: (
    id: string,
    body: { key: string; mimeType: string; title: string; holderId?: string | null },
  ) => write<{ documentId?: string }>(`${g(id)}/team/requests`, body),
  invite: (body: Record<string, unknown>) => write('invitations', body),
  change: (grantId: string, body: Record<string, unknown>) =>
    write(`grants/${encodeURIComponent(grantId)}/actions/change`, body),
  end: (grantId: string, body: Record<string, unknown>) =>
    write(`grants/${encodeURIComponent(grantId)}/actions/end`, body),
  contact: (id: string, body: Record<string, unknown>) =>
    write<{ contact?: GroupContact }>(`${g(id)}/contact`, body, 'PUT'),
  resetContact: (id: string) => write<{ contact?: GroupContact }>(`${g(id)}/contact`, {}, 'DELETE'),
  invitation: (invitationId: string, action: 'resend' | 'revoke', reason?: string) =>
    write(
      `invitations/${encodeURIComponent(invitationId)}/actions/${action}`,
      reason ? { reason } : {},
    ),
}

export * from './group-rules'
