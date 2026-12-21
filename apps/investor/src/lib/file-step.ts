import type { Block } from './core'

/** The blocks of a person's file the holder writes from the journey (ADR file-fields). */
export const FILE_KINDS = [
  'identity',
  'contact',
  'wealth_and_source_of_funds',
  'tax_residence',
  'pep_status',
  'bank_details',
] as const
export type FileKind = (typeof FILE_KINDS)[number]
export const isFileKind = (kind: string): kind is FileKind =>
  (FILE_KINDS as readonly string[]).includes(kind)

/** One of the host's three pieces (INV-42, rule 4), by the key it takes in `contact.host`. */
export const HOST_PIECES = ['attestationDocumentId', 'idDocumentId', 'proofDocumentId'] as const
export type HostPiece = (typeof HOST_PIECES)[number]

/** A block's data as the file holds it, or an empty one. */
export const dataOf = (blocks: readonly Block[] | undefined, kind: FileKind) =>
  (blocks?.find((b) => b.kind === kind)?.data ?? {}) as Record<string, unknown>

// INV-43's bands and sectors in words: shared with the back office (« Saisir pour le compte de »).
export { bandLabel, sectorLabel } from '@1vest/i18n'

/**
 * The country INV-44 proposes (D1 `ResidenceFiscale`, « Proposé à partir de votre adresse
 * fiscale »): the tax address's when INV-42 gave one apart, else the home address's.
 */
export function proposedCountry(
  tax: Record<string, unknown>,
  contact: Record<string, unknown>,
): string | null {
  const country = (address: unknown) =>
    typeof (address as { country?: unknown } | undefined)?.country === 'string'
      ? ((address as { country: string }).country as string)
      : null
  return tax.sameAddress === false ? country(tax.taxAddress) : country(contact.address)
}
