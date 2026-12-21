import { FUNDS_ORIGINS, type FundsOrigin } from './company-terms'

/**
 * PAR-22-societe step 5 (D2 v198 `PAR-22-societe-etats` 4, #1245): the company's origin of funds
 * on its file, in the entity's block `wealth_and_source_of_funds` (`sourceOfFunds`, a list of
 * codes, and `sourceOfFundsDetail`), which the adviser's order form and compliance read. Pure,
 * apart from the core client, so the page and the action read it the same way.
 */
export type FileOrigin = { origin: FundsOrigin | null; explanation: string | null }

const known = (v: unknown): v is FundsOrigin =>
  typeof v === 'string' && (FUNDS_ORIGINS as readonly string[]).includes(v)

/** What the block holds, as step 5 shows it: its first origin the card checked. */
export function originOf(data: Record<string, unknown> | null | undefined): FileOrigin {
  const list = Array.isArray(data?.sourceOfFunds) ? data.sourceOfFunds : []
  const detail = data?.sourceOfFundsDetail
  return {
    origin: list.find(known) ?? null,
    explanation: typeof detail === 'string' && detail.trim() ? detail : null,
  }
}

/**
 * The block's next data for what step 5's form holds, or null when nothing changes: an origin
 * unchanged keeps every origin the block lists; an empty form over no block writes nothing.
 */
export function nextOriginBlock(
  data: Record<string, unknown> | null | undefined,
  form: { origin: string; explanation: string },
): Record<string, unknown> | null {
  const was = originOf(data)
  const origin = known(form.origin) ? form.origin : null
  const explanation = form.explanation.trim() || null
  if (origin === was.origin && explanation === was.explanation) return null
  if (!data && !origin && !explanation) return null
  const list = Array.isArray(data?.sourceOfFunds) ? (data.sourceOfFunds as unknown[]) : []
  return {
    ...(data ?? {}),
    sourceOfFunds: origin === was.origin ? list : origin ? [origin] : [],
    sourceOfFundsDetail: explanation ?? '',
  }
}
