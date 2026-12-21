import { callCore, caller } from '@1vest/portal/server'
import { cache } from 'react'
import { ID } from '@/lib/core'

/**
 * INV-71 « Entités » and « Mettre à jour » (D1 v249 `Entites`, `EntitesMiseAJour`; D1 suite v52
 * `EntitesEtats`, `MEntites`): what `core` says of each entity's file beside the group's read
 * (`GET client-groups/{id}/entity-files`), and the cards of an entity's open update (`GET
 * holders/{id}/entity-file/update`). `core` decides what the session sees and may do; the
 * screens write it.
 */

export type FileStatus =
  | 'draft'
  | 'submitted'
  | 'in_review'
  | 'info_requested'
  | 'approved'
  | 'update_due'
  | 'restricted'
  | 'rejected'

export type EntityFileState = {
  holderId: string
  status: FileStatus
  sentAt: string | null
  /** Sent by the team's update (12 e: « Mise à jour envoyée le … »). */
  sentAsUpdate: boolean
  returned: { at: string; subject: string; message: string | null } | null
  rejectedAt: string | null
  sectionsLeft: number | null
  mayAct: boolean
  updateOpen: boolean
}

export type UpdateCardKey = 'identity' | 'ownership' | 'people' | 'tax' | 'funds_and_account'

export type OwedItem =
  | { kind: 'item'; id: string; itemKind: string; status: string; expiresOn: string | null }
  | { kind: 'person_id_document'; personId: string; name: string; expiresOn: string }

export type CardSummary =
  | {
      card: 'identity'
      legalName: string | null
      address: { line1?: string; postalCode?: string; city?: string; country?: string } | null
      purpose: string | null
    }
  | { card: 'ownership'; owners: { name: string; shareBp: number | null; basis: string }[] | null }
  | { card: 'people'; persons: number }
  | { card: 'tax'; country: string | null; crs: string | null; fatca: string | null }
  | { card: 'funds_and_account'; iban: string | null }

/** What changed in a card's section since « Modifier » opened it (`core`'s `EditChange`). */
export type EditChange =
  | { kind: 'field'; block: string; field: string; readOnNew: boolean }
  | { kind: 'block_piece'; block: string }
  | { kind: 'item'; itemKind: string }
  | { kind: 'person'; how: 'added' | 'removed' | 'changed' | 'piece'; name: string }
  | { kind: 'powers'; name: string }
  | { kind: 'link'; how: 'added' | 'removed' | 'changed' | 'piece'; name: string }
  | { kind: 'rule' }

export type UpdateCard = {
  key: UpdateCardKey
  state: 'to_confirm' | 'confirmed' | 'changed' | 'in_progress'
  at: string | null
  byYou: boolean
  owed: OwedItem[]
  renewed: {
    at: string
    byYou: boolean
    what: { kind: 'item'; itemKind: string } | { kind: 'person_piece'; name: string }
  }[]
  /** The card's section opened from the update, not yet saved nor cancelled (D1 (suite) v61 4). */
  edit: { startedAt: string; byYou: boolean; changes: EditChange[] } | null
  summary: CardSummary
}

export type EntityUpdate = {
  holderId: string
  fileId: string
  name: string
  status: FileStatus
  openedAt: string
  mayAct: boolean
  cards: UpdateCard[]
  canSend: boolean
}

/** Each readable entity's file, or null when `core` refuses the group; a failure is thrown. */
export const readEntityFiles = cache(async (groupId: string) => {
  if (!ID.test(groupId)) return null
  const response = await callCore(`investor/client-groups/${groupId}/entity-files`, await caller())
  if (response.status >= 500) throw new Error(`core answered ${response.status} to a read`)
  return response.status === 200 ? ((await response.json()) as EntityFileState[]) : null
})

/**
 * The entity's open update, or null when `core` answers none: not the session's entity (404) or
 * no update open (409, sent or never opened); a failure is thrown.
 */
export const readEntityUpdate = cache(async (holderId: string) => {
  if (!ID.test(holderId)) return null
  const response = await callCore(`investor/holders/${holderId}/entity-file/update`, await caller())
  if (response.status >= 500) throw new Error(`core answered ${response.status} to a read`)
  return response.status === 200 ? ((await response.json()) as EntityUpdate) : null
})

/**
 * The badge of an entity's card (D1 v249, v52 11 a-e): « Revue à faire » once the review date is
 * past or an update is open, « À jour » for an approved file within its date.
 */
export type EntityBadge =
  | 'to_complete'
  | 'in_review'
  | 'to_correct'
  | 'rejected'
  | 'review_due'
  | 'up_to_date'

export function badgeOf(status: FileStatus, nextReviewAt: string | null, today: string) {
  switch (status) {
    case 'draft':
      return 'to_complete'
    case 'submitted':
    case 'in_review':
      return 'in_review'
    case 'info_requested':
      return 'to_correct'
    case 'rejected':
      return 'rejected'
    case 'update_due':
    case 'restricted':
      return 'review_due'
    case 'approved':
      return reviewPast(nextReviewAt, today) ? 'review_due' : 'up_to_date'
  }
}

/** A day as Paris counts it: « 2026-12-14 ». */
const parisDay = (at: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(at)
    ? at
    : new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(at))

/** The review date is past: its day, in Paris, is before today's. */
export const reviewPast = (nextReviewAt: string | null, today: string) =>
  !!nextReviewAt && parisDay(nextReviewAt) < parisDay(today)
