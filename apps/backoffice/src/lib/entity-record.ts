import type { Ownership } from './ownership'

/**
 * The validated graph as `core` serves it to the file's readers: BO-42's shape, its sources,
 * deciders, reasons and reports left out (null or empty), each node with the holder it is.
 */
export type DrawnOwnership = Omit<Ownership, 'nodes'> & {
  nodes: (Ownership['nodes'][number] & { holderId: string | null })[]
}

/**
 * BO-33 « Fiche entité » as `core` serves it (`GET holders/{id}/entity-record`,
 * `domain/institutional/entity-record.ts`): an LP entity as every staff role reads it.
 */

export type Seat = { city: string; country: string }

export type EntityRecordFile = {
  id: string
  status: string
  /** Null to a role that does not read the file (sales, admin): its status alone. */
  since: string | null
  by: string | null
  nextReviewAt: string | null
  asked: number
}

export type EntityRecordScreening =
  | { state: 'never' }
  | { state: 'clear'; at: string }
  | { state: 'review'; at: string; hits: number | null; first: string | null }

export type EntityRecordPerson = {
  personId: string
  name: string
  civility: string | null
  functions: string[]
  position: string | null
  representative: boolean
  owner: { shareBp: number | null; via: string | null } | null
  access: {
    scope: 'client_group' | 'holder' | 'subscription'
    reference: string | null
    role: string
    endsAt: string | null
  }[]
  powers: { validatedAt: string | null; document: string | null } | null
}

export type EntityRecord = {
  holder: {
    id: string
    name: string
    legalForm: string | null
    seat: Seat | null
    channel: string
    group: { id: string; name: string } | null
    contact: { name: string } | null
    household: {
      id: string
      name: string | null
      firm: string | null
      adviser: string | null
      members: { holderId: string; name: string }[]
      companies: string[]
    } | null
    signature: { rule: string; limit: number | null; delegate: string | null } | null
    regulated: {
      value: string
      decision: 'confirmed' | 'to_confirm' | 'not_retained'
      by: string | null
      at: string | null
    } | null
    category: { value: string; at: string | null } | null
  }
  file: EntityRecordFile | null
  /** Null to a role that does not read the file. */
  screening: EntityRecordScreening | null
  identity: {
    source: 'register' | 'not_found' | 'declared'
    consultedAt: string | null
    registrationNumber: string | null
    legalName: string | null
    legalForm: string | null
    seat: Seat | null
    shareCapital: number | null
    officers: { personId: string; name: string; role: string; civility?: string | null }[]
    beneficialOwners: string[]
  }
  /** Hidden to a role that does not read the file: the ownership is the file's (BO-42). */
  ownership:
    | { state: 'hidden' }
    | { state: 'validated'; validatedAt: string | null; view: DrawnOwnership }
    | { state: 'pending'; proposed: number; declared: number }
    | { state: 'empty' }
  people: EntityRecordPerson[]
}
