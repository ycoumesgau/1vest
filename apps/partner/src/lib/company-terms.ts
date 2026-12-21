/**
 * PAR-22's closed lists (#1245), apart from `company-core.ts` so that a client component can read
 * them: `company-core.ts` reaches `core` with the caller's session, a server's only.
 */

/** The natures the adviser chooses at step 1, as `core` keeps them (`entityKind`). */
export const ENTITY_KINDS = [
  'operating',
  'holding',
  'listed',
  'regulated',
  'investment_fund',
  'association',
  'other',
] as const
export type EntityKind = (typeof ENTITY_KINDS)[number]

/** INV-65's questions and the statuses they lead to (`entity-tax-rules.ts`). */
export type YesNo = 'no' | 'yes'
export const TAX_QUESTIONS = [
  'financialInstitution',
  'investmentIncome',
  'investmentAssets',
] as const
export type TaxQuestion = (typeof TAX_QUESTIONS)[number]
export type TaxStatus = 'financial_institution' | 'active_nfe' | 'passive_nfe'
export const TAX_STATUSES: readonly TaxStatus[] = [
  'active_nfe',
  'passive_nfe',
  'financial_institution',
]

/**
 * An entity's origins of funds as its file keeps them (`ENTITY_FUND_ORIGINS` in `core`'s
 * `files/fields.ts`, the block `wealth_and_source_of_funds`), in the order step 5 draws them (D2
 * v198 `PAR-22-societe-etats` 4).
 */
export const FUNDS_ORIGINS = [
  'operating_cash',
  'asset_sale',
  'subsidiary_dividends',
  'shareholder_contribution',
  'borrowing',
  'other',
] as const
export type FundsOrigin = (typeof FUNDS_ORIGINS)[number]

/** `core`'s bound of an entity's « Précisions » (`sourceOfFundsDetail`, `entityOrigins`). */
export const FUNDS_TEXT_MAX = 500
