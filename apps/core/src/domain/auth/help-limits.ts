import type { DemoLimit } from '../demo/limit-value'

/**
 * The caps of « Écrire à 1vest » on « Aide à la connexion » (D0 v162-v163, #1242): no session
 * writes it, so it counts per address typed (its inbox, so that the variants of one share it)
 * and over all addresses together, per day from midnight in Paris. Proposals: the numbers are the
 * owner's, set in the CMS.
 */
export const SIGN_IN_HELP_PER_ADDRESS: DemoLimit = {
  parameter: 'demo.sign_in_help_per_day',
  fallback: 3,
}
export const SIGN_IN_HELP_CEILING: DemoLimit = {
  parameter: 'demo.sign_in_help_ceiling_per_day',
  fallback: 50,
}
