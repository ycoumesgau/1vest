import { type Locale, t } from '@1vest/i18n'
import { callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import { api, ID } from '@/lib/core'

/**
 * A client group as its team reads it (`GET /v1/investor/client-groups/{id}`, ADR
 * `2026-12-02-group-reads.md`): INV-70 « Vue du groupe », INV-24 « Engagements » and INV-10's
 * « Portefeuille du groupe » (D1 v236 `Groupe`, `Engagements`, `AccueilInstit`). Every figure is
 * `core`'s, in cents; the pages write them and compute nothing but the group's sums of what is
 * still to sign.
 */
export type GroupFigures = {
  committed: number
  called: number
  uncalled: number
  paidIn: number
  distributed: number
  /**
   * Null while no fund of the level has communicated a value (« Non communiquée », D1 v257
   * `GroupeSansValeur`); else the sum of those that have, `unvalued` naming the others.
   */
  value: number | null
  unvalued: { id: string; name: string }[]
  dpi: number | null
  rvpi: number | null
  tvpi: number | null
  /** Net IRR to date in basis points; null under twelve months (« Trop récent »). */
  yearlyReturnBp: number | null
}

export type GroupLine = GroupFigures & {
  holderId: string
  fund: { id: string; name: string; shortName: string | null }
  figuresAt: string | null
  /** Taken at a simulated NAV (rule 9): marked on screen. */
  simulated: boolean
  /** The calls counted in « Appelé », and the distributions in « Distribué » (D1 v257). */
  calls: number
  distributions: number
  /** The day its latest commitment was confirmed; null without one (D1 v260). */
  confirmedAt: string | null
}

export type PendingCommitment = {
  subscriptionId: string
  fund: { id: string; name: string }
  /** Null while not yet set (« montant à confirmer », D1 v258): nothing is written or counted. */
  amount: number | null
  currency: string
  /** `to_complete` before the signatures open (D1 v257 `GroupeEngagementEtats`, #644). */
  state: 'to_complete' | 'to_sign' | 'to_accept'
  /** What a commitment `to_complete` lacks; null otherwise. */
  missing: {
    documents: number
    declarations: number
    shareClass: boolean
    amount: boolean
    /** 1vest's amount to confirm (#721 point 26): said as « montant à confirmer ». */
    amountConfirmation?: boolean
  } | null
  signatures: {
    needed: number
    done: number
    yoursAt: string | null
    /** The reader is a signatory still to sign. */
    youLeft: boolean
    /** The other signatories still to sign, the reader aside. */
    left: string[]
    lastAt: string | null
    /** Who gave the last signature; null for none or on paper. */
    lastBy: { name: string; you: boolean } | null
  }
}

export type GroupEntity = {
  holderId: string
  name: string
  legalForm: string | null
  registration: { number: string; siren: boolean } | null
  city: string | null
  file: { status: string; approvedAt: string | null; nextReviewAt: string | null } | null
  committed: number
  pending: PendingCommitment[]
  value: number
  unitsHeld: boolean
  people: number
}

export type GroupView = {
  group: { id: string; name: string }
  reader: { groupRole: 'team_admin' | 'signatory' | 'preparer' | 'viewer' | null }
  figuresAt: { from: string; to: string } | null
  /** The day of the read: a line with no value has its sums taken to it. */
  today: string
  entities: GroupEntity[]
  lines: GroupLine[]
  byEntity: (GroupFigures & { holderId: string })[]
  total: GroupFigures
  simulated: boolean
  contact: {
    name: string
    role: 'investor_relations'
    position?: string | null
    email: string
    phone: string | null
  } | null
  /**
   * The units' value and the amounts paid net of distributions received, in cents, at each
   * quarter end and the latest, for the read's filters (D1 v286, asked on #721 point 23).
   */
  history?: { date: string; value: number; paidNet: number }[]
}

export type GroupQuery = { holder?: string; fund?: string }

const queryOf = (q: GroupQuery) =>
  Object.fromEntries(
    Object.entries(q).filter(
      (e): e is [string, string] => typeof e[1] === 'string' && ID.test(e[1]),
    ),
  )

/**
 * The session's client group: the one its grant on a group names (an LP team's administrator or
 * member), else null. A right on one entity only does not open the group's screens (the
 * institutional mode appears from a grant on a group, `lib/calendar.ts`).
 */
export const groupId = cache(async (): Promise<string | null> => {
  const grant = ((await api.me())?.grants ?? []).find((g) => g.scope === 'client_group')
  return grant && ID.test(grant.targetId) ? grant.targetId : null
})

/** The group as the session reads it, or null when `core` refuses it; a failure is thrown. */
export const readGroup = cache(async (id: string, q: GroupQuery = {}) => {
  if (!ID.test(id)) return null
  const response = await callCore(`investor/client-groups/${id}`, {
    ...(await caller()),
    query: queryOf(q),
  })
  if (response.status >= 500) throw new Error(`core answered ${response.status} to a read`)
  return response.status === 200 ? ((await response.json()) as GroupView) : null
})

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** « Exporter les chiffres »: the spreadsheet `core` builds with the same filters, or null. */
export async function groupExport(id: string, q: GroupQuery, locale: Locale) {
  if (!ID.test(id)) return null
  const response = await callCore(`investor/client-groups/${id}`, {
    ...(await caller()),
    query: { ...queryOf(q), format: 'xlsx', locale },
  })
  if (response.status !== 200 || !response.headers.get('content-type')?.startsWith(XLSX))
    return null
  const disposition = response.headers.get('content-disposition') ?? ''
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    type: XLSX,
    name: /filename="([^"]+)"/.exec(disposition)?.[1] ?? `${t('group.figures.file', locale)}.xlsx`,
  }
}

/**
 * The group's commitments not yet confirmed, entity by entity, in each state (D1 v257
 * `GroupeEngagementEtats`, #644): « dont 5 000 000,00 € à compléter avant signature », « à
 * signer », « en attente d'acceptation par 1vest ».
 */
export const unconfirmed = (entities: GroupEntity[]) =>
  entities
    .flatMap((e) => e.pending.map((p) => ({ entity: e, pending: p })))
    // Those waiting on the reader's action first (D1 v258: « ceux qui attendent une action de la
    // personne en premier »): to complete, or to sign where the reader's signature is still
    // awaited; then those waiting on the other signatories; then those waiting on 1vest.
    .sort((a, b) => rank(a.pending) - rank(b.pending))

const rank = (p: PendingCommitment) =>
  p.state === 'to_complete' || (p.state === 'to_sign' && p.signatures.youLeft)
    ? 0
    : p.state === 'to_sign'
      ? 1
      : 2

/** `core`'s answer for an access to a client group that ended (D1 v257 `GroupeSansEntite`). */
export type EndedAccess = {
  group: { id: string; name: string }
  endedAt: string
  revoked: boolean
  endsAt: string | null
  setBy: string | null
  revokedBy: string | null
  admins: string[]
}

/**
 * The client group whose access ended, for a session that holds no grant in force (`GET
 * client-groups/ended`), else null. A failure is null too: the space then shows as for anyone
 * with nothing open, and nothing of the group.
 */
export const endedAccess = cache(async (): Promise<EndedAccess | null> => {
  const me = await api.me().catch(() => null)
  if (!me || me.grants.length > 0) return null
  try {
    const response = await callCore('investor/client-groups/ended', await caller())
    return response.status === 200 ? ((await response.json()) as EndedAccess) : null
  } catch {
    return null
  }
})

/**
 * « Voir cette entité » (D1 frames.md 6.227): the signatures page of its commitment not yet
 * confirmed, whatever its state (v269 `GroupeEngagementEtats`), the one that waits on the team
 * first (`rank`); once everything is confirmed, its detail in « Portefeuille » with the filter
 * « Entité » set on it (v290 `EngagementsEntite`); null for an entity with no commitment, which
 * has no such button.
 */
export function seeHref(entity: GroupEntity): string | null {
  const first = [...entity.pending].sort((a, b) => rank(a) - rank(b))[0]
  if (first) return `/engagement/${first.subscriptionId}/signatures`
  return entity.committed > 0 ? `/engagements?entite=${entity.holderId}` : null
}

/**
 * « Dossier de l'entité » (D1 v275 `Groupe`): the entity's file by its holder, outside any
 * order (#1231); null while the entity has no file yet.
 */
export const dossierHref = (entity: GroupEntity): string | null =>
  entity.file ? `/entites/${entity.holderId}/dossier` : null

/** `core`'s answer for an access to one subscription that ends within 30 days (D1 suite v52 9 b). */
export type EndingAccess = {
  endsAt: string
  fund: string
  entity: string | null
  admins: string[]
}

/**
 * The reminder of an access that ends soon, for a session with an access to one subscription
 * (`GET client-groups/ending`), else null. A failure is null too: the home shows without it.
 */
export async function endingAccess(grants: { scope: string }[]): Promise<EndingAccess | null> {
  if (!grants.some((g) => g.scope === 'subscription')) return null
  try {
    const response = await callCore('investor/client-groups/ending', await caller())
    return response.status === 200 ? ((await response.json()) as EndingAccess) : null
  } catch {
    return null
  }
}
