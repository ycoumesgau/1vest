import { countryOf } from '@1vest/places'
import type { Database } from '../db/client'
import type { Storage } from '../documents/storage'
import { type Outcome, ok } from '../outcome'
import type { Scan } from '../subscriptions/paper-reading'
import type { record } from '../write'
import { readPiece } from './address-reading'
import { DOCUMENT_TYPES, isDay } from './fields'

/**
 * The automatic reading of a new identity piece (« Pièce d'abord »; D1 v228 `MiseAJourRevue`,
 * « Nous y lisons vos informations : vous n'avez plus qu'à les vérifier »): a face of the
 * piece the holder drops, read by the engine of the paper form, its fields proposed for the
 * block `identity`; she checks them before they are saved (foundations 11.1, point 3). Each
 * reading counts in the day's share. Nothing read is kept: the block keeps what she saves.
 */
/** The category an identity piece is filed under (INV-41). */
export const IDENTITY_CATEGORY = 'identity_document'

/** The faces an image of an identity piece shows (« recto et verso »). */
export const IDENTITY_SIDES = ['front', 'back', 'both'] as const

export type IdentityRead = {
  /** `identity_card`, `passport` or `residence_permit`. */
  type: string | null
  number: string | null
  /** `YYYY-MM-DD`. */
  issuedOn: string | null
  expiresOn: string | null
  /** ISO 3166-1 alpha-2. */
  issuingCountry: string | null
  /** `Mme` or `M.`, from the sex the piece writes. */
  civility: string | null
  lastName: string | null
  firstNames: string | null
  birthDate: string | null
  /** The place of birth as written (a commune, a city). */
  birthPlace: string | null
  /** ISO 3166-1 alpha-2. */
  birthCountry: string | null
  nationality: string | null
  /**
   * The face the image shows (`front`, `back` or `both`), when the engine says it: a back that
   * shows the front again is refused where two faces are asked (D2 v176 `PAR-24-verso`).
   */
  sides?: string | null
}
export type IdentityEngine = { identity(scan: Scan): Promise<IdentityRead> }

const FIELDS = [
  'type',
  'number',
  'issuedOn',
  'expiresOn',
  'issuingCountry',
  'civility',
  'lastName',
  'firstNames',
  'birthDate',
  'birthPlace',
  'birthCountry',
  'nationality',
] as const

const line = (v: string | null, max: number) => v?.trim().slice(0, max) || null
/** A day that exists in the calendar (`2036-02-30` is none). */
const dayOf = (v: string | null) => (v && isDay(v) ? v : null)
const countryIn = (v: string | null) => {
  const iso = v?.trim().toUpperCase() ?? null
  return iso && countryOf(iso) ? iso : null
}

/** What a reading proposes, as the block holds it: a known type and civility, real days, real countries. */
export const proposedIdentity = (read: IdentityRead): IdentityRead => ({
  type: read.type && (DOCUMENT_TYPES as readonly string[]).includes(read.type) ? read.type : null,
  number: line(read.number, 40),
  issuedOn: dayOf(read.issuedOn),
  expiresOn: dayOf(read.expiresOn),
  issuingCountry: countryIn(read.issuingCountry),
  civility: read.civility === 'Mme' || read.civility === 'M.' ? read.civility : null,
  lastName: line(read.lastName, 100),
  firstNames: line(read.firstNames, 200),
  birthDate: dayOf(read.birthDate),
  birthPlace: line(read.birthPlace, 100),
  birthCountry: countryIn(read.birthCountry),
  nationality: countryIn(read.nationality),
  sides:
    read.sides && (IDENTITY_SIDES as readonly string[]).includes(read.sides) ? read.sides : null,
})

/**
 * `POST /v1/{audience}/files/{id}/identity-reading` `{ documentId }`: what the engine read on the
 * face dropped, proposed for the block, the face it shows, and how many fields it gives.
 */
export async function readIdentity(
  db: Database,
  w: Parameters<typeof record>[1],
  storage: Storage,
  engine: IdentityEngine | null,
  fileId: string,
  input: { documentId?: unknown },
): Promise<Outcome<IdentityRead & { documentId: string; read: number }>> {
  const outcome = await readPiece(
    db,
    w,
    storage,
    fileId,
    input,
    IDENTITY_CATEGORY,
    engine ? (scan) => engine.identity(scan) : null,
  )
  if (!outcome.ok) return outcome
  const read = proposedIdentity(outcome.value.read)
  return ok({
    documentId: outcome.value.documentId,
    ...read,
    read: FIELDS.filter((f) => read[f]).length,
  })
}
