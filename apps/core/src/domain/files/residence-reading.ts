import { countryOf } from '@1vest/places'
import type { Database } from '../db/client'
import type { Storage } from '../documents/storage'
import { type Outcome, ok } from '../outcome'
import type { Scan } from '../subscriptions/paper-reading'
import type { record } from '../write'
import { readPiece } from './address-reading'
import { isDay } from './fields'

/**
 * The automatic reading of the proof of a new tax residence (« Pièce d'abord »; D2 v184
 * `PAR-26-aide` 19 a): the piece the adviser drops in « Aider le client » on a declared change,
 * read by the engine of the paper form, its fields proposed; the adviser checks them before the
 * piece joins the file (foundations 11.1, point 3). Each reading counts in the day's share.
 * Nothing read is kept here: what the adviser joins is kept with the piece's line.
 */
/** The category the proof of a new residence is filed under. */
export const RESIDENCE_CATEGORY = 'residence_proof'

/**
 * Its kinds, as the drop zone names them (D2 v173 `PAR-26-suite` state 4: « Avis d'imposition,
 * attestation de résidence ou contrat de bail »).
 */
export const RESIDENCE_PROOF_TYPES = ['tax_notice', 'residence_certificate', 'lease'] as const

export type ResidenceRead = {
  /** `tax_notice`, `residence_certificate` or `lease`. */
  type: string | null
  /** The country of the residence it proves, ISO 3166-1 alpha-2. */
  country: string | null
  /** The person it is made out to, as written (« Au nom de »). */
  name: string | null
  /** The document's date, `YYYY-MM-DD`. */
  date: string | null
}
export type ResidenceEngine = { residence(scan: Scan): Promise<ResidenceRead> }

export const RESIDENCE_FIELDS = ['type', 'country', 'name', 'date'] as const

/** What a reading proposes: a known type, a real country and day, a name of a sensible length. */
export const proposedResidence = (read: ResidenceRead): ResidenceRead => {
  const country = read.country?.trim().toUpperCase() ?? null
  return {
    type:
      read.type && (RESIDENCE_PROOF_TYPES as readonly string[]).includes(read.type)
        ? read.type
        : null,
    country: country && countryOf(country) ? country : null,
    name: read.name?.trim().slice(0, 200) || null,
    date: read.date && isDay(read.date) ? read.date : null,
  }
}

/**
 * `POST /v1/{audience}/files/{id}/residence-reading` `{ documentId }`: what the engine read on the
 * proof dropped, proposed, and how many fields it gives.
 */
export async function readResidence(
  db: Database,
  w: Parameters<typeof record>[1],
  storage: Storage,
  engine: ResidenceEngine | null,
  fileId: string,
  input: { documentId?: unknown },
): Promise<Outcome<ResidenceRead & { documentId: string; read: number }>> {
  const outcome = await readPiece(
    db,
    w,
    storage,
    fileId,
    input,
    RESIDENCE_CATEGORY,
    engine ? (scan) => engine.residence(scan) : null,
  )
  if (!outcome.ok) return outcome
  const read = proposedResidence(outcome.value.read)
  return ok({
    documentId: outcome.value.documentId,
    ...read,
    read: RESIDENCE_FIELDS.filter((f) => read[f]).length,
  })
}
