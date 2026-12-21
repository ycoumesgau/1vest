/**
 * The categories of the library, apart from `library.ts`, so that `service.ts` reads them
 * without its imports.
 */

/**
 * The categories of the library (foundations 10). A catalogue document is read by whoever can see
 * the fund, with no notice (D3 v160 state 5); a report by the fund's holders and their advisers;
 * a personal one by the holder's users and, read only, its firm. The codes are the portals' own
 * (`inv.doc.cat.*`) where they have one.
 */
export const CATALOGUE_CATEGORIES = ['kid', 'regulation', 'brochure', 'tax_note', 'sfdr'] as const
export const REPORT_CATEGORIES = ['annual_report', 'periodic_report'] as const
export const PERSONAL_CATEGORIES = [
  'tax',
  'signed_form',
  'transaction_confirmation',
  'statement',
  'capital_call_notice',
  'distribution_notice',
] as const
export const GENERIC_CATEGORIES = [...CATALOGUE_CATEGORIES, ...REPORT_CATEGORIES] as const
export const LIBRARY_CATEGORIES = [...GENERIC_CATEGORIES, ...PERSONAL_CATEGORIES] as const
export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number]

/**
 * The codes other flows file for a library category: the form signed at the signature
 * (`signing/service.ts`) is a « Bulletin de souscription signé », a redemption's notice
 * (`redemptions/notice.ts`) an « Avis d'opéré ». The list shows them under the library's code,
 * and its filter finds them there; no other category is listed, so that no line shows a code.
 */
export const CATEGORY_ALIASES: Readonly<Partial<Record<LibraryCategory, readonly string[]>>> = {
  signed_form: ['subscription_form'],
  transaction_confirmation: ['contract_note'],
}
export const LISTED_CATEGORIES: readonly string[] = [
  ...LIBRARY_CATEGORIES,
  ...Object.values(CATEGORY_ALIASES).flat(),
]
