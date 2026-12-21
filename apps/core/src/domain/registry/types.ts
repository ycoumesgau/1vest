import type { Address } from '../db/schema'

/**
 * An officer's role: INV-60's codes (`inv.vehicle.role.*`: `president`, `chief_executive`,
 * `manager`), or `other`, which INV-60 has no key for: a consumer prints `title` then.
 */
export type OfficerRole = 'president' | 'chief_executive' | 'manager' | 'other'

export type RegistryOfficer = {
  /** As the register prints it, first names first; a company's name for a corporate officer. */
  name: string
  role: OfficerRole
  /**
   * The register's own words (« Directeur général délégué ») for a real company; for a company
   * of the demo, the role's code as its identity block holds it.
   */
  title: string
  kind: 'person' | 'company'
  /** The demo's person, for a company of the demo; null for a real company's officer. */
  personId: string | null
  civility: string | null
}

/** What the company register holds of a company (foundations 8.2). */
export type RegistryCompany = {
  /** The SIREN's nine digits; null for a company of the demo stored with none. */
  registrationNumber: string | null
  legalName: string
  /**
   * The form's name as the demo's data holds it, for a company of the demo; null for a real one,
   * whose form is `legalFormCode`, INSEE's level III code, named on screen by `registry.form.*`.
   */
  legalForm: string | null
  legalFormCode: string | null
  registeredOn: string | null
  /** NAF rev. 2, « 64.20Z ». */
  activityCode: string | null
  address: Address | null
  officers: RegistryOfficer[]
  /** In cents; null when the source does not publish it (the open API gives none). */
  shareCapital: number | null
  /** False for a company the register says has ceased. */
  active: boolean
}

/**
 * One company found: a company of the demo, fictitious, answered by the demo's own data (and
 * which may be chosen), or a real company read from the public register, read only: no company
 * of the demo is ever created from it (foundations, open point 20 (e); rule 9).
 */
export type RegistryAnswer =
  | { origin: 'demo'; organisationId: string; holderId: string | null; company: RegistryCompany }
  | { origin: 'register'; company: RegistryCompany }
