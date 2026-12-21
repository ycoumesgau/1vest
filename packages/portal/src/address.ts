/** An address `core` proposes, cut into the file's fields. */
export type FoundAddress = { label: string; line1: string; postalCode: string; city: string }

/**
 * `core`'s answer to `POST addresses` (investor PRD 1.10), five at most, one per label (the list
 * is keyed by it, and two same lines would be one choice); anything else is left out.
 */
export function foundAddresses(body: { addresses?: unknown } | null | undefined): FoundAddress[] {
  const list = Array.isArray(body?.addresses) ? (body.addresses as Record<string, unknown>[]) : []
  const seen = new Set<string>()
  return list
    .flatMap((a) =>
      typeof a?.label === 'string' &&
      typeof a.line === 'string' &&
      typeof a.postcode === 'string' &&
      typeof a.city === 'string' &&
      !seen.has(a.label) &&
      seen.add(a.label)
        ? [{ label: a.label, line1: a.line, postalCode: a.postcode, city: a.city }]
        : [],
    )
    .slice(0, 5)
}
