import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import type { Storage } from '../documents/storage'
import { REGISTRY_CATEGORY } from '../institutional/company-extract'
import { forbidden, notFound, type Outcome, ok } from '../outcome'
import { lookupCompany } from '../registry/companies'
import { sirenOf } from '../registry/siren'
import type { Scan } from '../subscriptions/paper-reading'
import type { record } from '../write'
import { readPiece } from './address-reading'
import { isDay } from './fields'
import {
  checkRegistry,
  fileFacts,
  type RegistryNote,
  sameName,
  samePerson,
  spaced,
} from './registry-check'

/**
 * The automatic reading of a company's register extract (« Pièce d'abord »; D2 v184
 * `PAR-26-aide` 20 a): the Kbis the adviser drops in « Aider le client » on a company's update,
 * read by the engine of the paper form, its fields proposed; the adviser checks them before the
 * piece joins the file (foundations 11.1, point 3). The fields read are compared with the
 * national register and with the file (« Concorde avec le registre national des entreprises et
 * avec le dossier »). Each reading counts in the day's share. Nothing read is kept here: what the
 * adviser saves is kept with the identity block, which names the piece.
 */

export { REGISTRY_CATEGORY }

export type RegistryRead = {
  /** The day the extract was issued (« à jour au »), `YYYY-MM-DD`. */
  date: string | null
  /** « Dénomination ». */
  legalName: string | null
  /** The SIREN, nine digits, as `000 000 081`. */
  registrationNumber: string | null
  /** The president, manager or chief executive the extract names: first names and last name. */
  president: string | null
}
export type RegistryEngine = { registry(scan: Scan): Promise<RegistryRead> }

export const REGISTRY_FIELDS = ['date', 'legalName', 'registrationNumber', 'president'] as const

/** What a reading proposes: a real day, a SIREN of nine digits, names of a sensible length. */
export const proposedRegistry = (read: RegistryRead): RegistryRead => {
  const siren = read.registrationNumber ? sirenOf(read.registrationNumber) : null
  return {
    date: read.date && isDay(read.date) ? read.date : null,
    legalName: read.legalName?.trim().slice(0, 200) || null,
    registrationNumber: siren ? spaced(siren) : null,
    president: read.president?.trim().slice(0, 200) || null,
  }
}

export { sameName, samePerson }

export type RegistryReading = RegistryRead & {
  documentId: string
  read: number
  /** How the values read compare with the register and the file (D2 v216 `PAR-26-kbis`). */
  note: RegistryNote
}

/**
 * `POST /v1/{audience}/files/{id}/registry-reading` `{ documentId }`: what the engine read on the
 * extract dropped, proposed, how many fields it gives, and how it compares with the register and
 * with the file. A company's file only (a person's has no extract: 404 as a file this reading
 * does not serve). The register is asked by the SIREN read, else the file's: a demo company's
 * fictitious number answers from the demo's own records, within the caller's reach (the company
 * of this file), never another tenant's.
 */
export async function readRegistry(
  db: Database,
  w: Parameters<typeof record>[1],
  storage: Storage,
  engine: RegistryEngine | null,
  fileId: string,
  input: { documentId?: unknown },
  lookup: typeof lookupCompany = lookupCompany,
): Promise<Outcome<RegistryReading>> {
  // The right first, then a company's file only, before anything is read or counted.
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const facts = await fileFacts(db, fileId, w.now)
  if (!facts || facts.type === 'person') return notFound()
  const outcome = await readPiece(
    db,
    w,
    storage,
    fileId,
    input,
    REGISTRY_CATEGORY,
    engine ? (scan) => engine.registry(scan) : null,
  )
  if (!outcome.ok) return outcome
  const read = proposedRegistry(outcome.value.read)
  return ok({
    documentId: outcome.value.documentId,
    ...read,
    read: REGISTRY_FIELDS.filter((f) => read[f]).length,
    note: await checkRegistry(db, facts, read, w.now, lookup),
  })
}
