import { inArray } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { bandBounds } from '../subscriptions/concentration'
import type { Tx } from '../write'
import { BANDS, PROOF_TYPES, SECTORS, SECTORS_AT_RISK } from './fields'
import { REFUSAL_REASONS, type RefusalReason } from './refusal'

/**
 * The house parameters of a person's file (investor PRD, section 7; BO-94): the bands of INV-43,
 * the sectors and those at risk (compliance's), the longest age of a proof of address, and the
 * extension rule of decree 2013-1188. The defaults are the PRD's and the canvases' (D1 v180,
 * D2 v120). A stored value its check refuses is never read: the default stands.
 */
export const BANDS_PARAMETER = 'file.bands'
export const SECTORS_PARAMETER = 'compliance.sectors'
export const PROOF_MONTHS_PARAMETER = 'file.proof_max_months'
export const CARD_EXTENSION_PARAMETER = 'file.id_card_extension'
/**
 * BO-94 « Validité des pièces » (D3 v189 `BO-94-validite`, v190 state 3): the months a home
 * insurance certificate and a company register extract stay valid after their date (the bills'
 * are `file.proof_max_months`), and the reason the reading proposes past each row's rule.
 */
export const VALIDITY_PARAMETER = 'file.piece_validity'
/** The rows of « Validité des pièces » that propose a reason; the bank details propose none. */
export const VALIDITY_ROWS = [
  'bills',
  'home_insurance',
  'tax_notice',
  'identity',
  'company_register_extract',
] as const
export type ValidityRow = (typeof VALIDITY_ROWS)[number]
export type Validity = {
  homeInsuranceMonths: number
  registerExtractMonths: number
  reasons: Record<ValidityRow, Exclude<RefusalReason, 'other'>>
}

export type BandKind = keyof typeof BANDS
export type FileSettings = {
  bands: Record<BandKind, readonly string[]>
  sectors: { codes: readonly string[]; atRisk: readonly string[] }
  proofMonths: number
  idCardExtension: boolean
  validity: Validity
}

export const FILE_DEFAULTS: FileSettings = {
  bands: BANDS,
  sectors: { codes: SECTORS, atRisk: SECTORS_AT_RISK },
  proofMonths: 3,
  idCardExtension: true,
  // As D3 v191 `BO-94-validite` draws them, with INV-42 rule 2: three months for a home insurance
  // certificate as for every proof of address, three for a register extract.
  validity: {
    homeInsuranceMonths: 3,
    registerExtractMonths: 3,
    reasons: {
      bills: 'too_old',
      home_insurance: 'too_old',
      tax_notice: 'too_old',
      identity: 'expired',
      company_register_extract: 'too_old',
    },
  },
}

const months = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 24
const proposable = (v: unknown) =>
  v !== 'other' && (REFUSAL_REASONS as readonly unknown[]).includes(v)

const CODE = /^[a-z0-9_]{1,40}$/
const codes = (v: unknown, min: number, max: number): v is string[] =>
  Array.isArray(v) &&
  v.length >= min &&
  v.length <= max &&
  v.every((c) => typeof c === 'string' && CODE.test(c)) &&
  new Set(v).size === v.length

/**
 * The checks of BO-94. A band's code must still tell its bounds (`300k_to_1m`, `under_50k`,
 * `over_1m`, or `none` for the loans), since the concentration alert reads them (INV-52).
 */
export const FILE_CHECKS: Record<string, (v: unknown) => Record<string, string> | null> = {
  [BANDS_PARAMETER]: (v) => {
    const o = v as Record<string, unknown>
    const ok =
      typeof o === 'object' &&
      o !== null &&
      (Object.keys(BANDS) as BandKind[]).every(
        (k) =>
          codes(o[k], 2, 12) &&
          (o[k] as string[]).every(
            (c) => bandBounds(c) !== null || (k === 'debtService' && c === 'none'),
          ),
      ) &&
      Object.keys(o).length === Object.keys(BANDS).length
    return ok ? null : { value: 'bands_by_kind' }
  },
  [SECTORS_PARAMETER]: (v) => {
    const o = v as Record<string, unknown>
    const ok =
      typeof o === 'object' &&
      o !== null &&
      codes(o.codes, 1, 60) &&
      codes(o.atRisk, 0, 60) &&
      (o.atRisk as string[]).every((c) => (o.codes as string[]).includes(c))
    return ok ? null : { value: 'codes_and_those_at_risk' }
  },
  [PROOF_MONTHS_PARAMETER]: (v) => (months(v) ? null : { value: 'months_1_to_24' }),
  [CARD_EXTENSION_PARAMETER]: (v) => (typeof v === 'boolean' ? null : { value: 'boolean' }),
  [VALIDITY_PARAMETER]: (v) => {
    const o = v as Record<string, unknown> | null
    const reasons = (o?.reasons ?? null) as Record<string, unknown> | null
    return typeof o === 'object' &&
      o !== null &&
      Object.keys(o).length === 3 &&
      months(o.homeInsuranceMonths) &&
      months(o.registerExtractMonths) &&
      typeof reasons === 'object' &&
      reasons !== null &&
      Object.keys(reasons).length === VALIDITY_ROWS.length &&
      VALIDITY_ROWS.every((r) => proposable(reasons[r]))
      ? null
      : { value: 'months_1_to_24_and_a_reason_per_row' }
  },
}

/** The file's parameters as stored, each checked, the default where none is valid. */
export async function fileSettings(db: Database | Tx): Promise<FileSettings> {
  const rows = await db
    .select({ key: t.parameter.key, value: t.parameter.value })
    .from(t.parameter)
    .where(inArray(t.parameter.key, Object.keys(FILE_CHECKS)))
  const valid = (key: string) => {
    const row = rows.find((r) => r.key === key)
    return row && FILE_CHECKS[key]?.(row.value) === null ? row.value : undefined
  }
  return {
    bands: (valid(BANDS_PARAMETER) as FileSettings['bands']) ?? FILE_DEFAULTS.bands,
    sectors: (valid(SECTORS_PARAMETER) as FileSettings['sectors']) ?? FILE_DEFAULTS.sectors,
    proofMonths: (valid(PROOF_MONTHS_PARAMETER) as number) ?? FILE_DEFAULTS.proofMonths,
    idCardExtension:
      (valid(CARD_EXTENSION_PARAMETER) as boolean | undefined) ?? FILE_DEFAULTS.idCardExtension,
    validity: (valid(VALIDITY_PARAMETER) as Validity | undefined) ?? FILE_DEFAULTS.validity,
  }
}

/**
 * GET …/file-choices: the lists a portal offers in INV-42, INV-43 and PAR-24, as BO-94 holds them
 * (asked by #212): the bands by kind, the sectors, the proof types and the longest age of a proof:
 * the bills' and a home insurance certificate's, each its row of « Validité des pièces ».
 * Which sectors are at risk stays compliance's: it is not in the answer.
 */
export async function fileChoices(db: Database) {
  const settings = await fileSettings(db)
  return {
    bands: settings.bands,
    sectors: settings.sectors.codes,
    proofTypes: PROOF_TYPES,
    proofMaxMonths: settings.proofMonths,
    homeInsuranceMonths: settings.validity.homeInsuranceMonths,
  }
}
