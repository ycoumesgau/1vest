// PAR-24: what a step's save does with `core`'s paths and answers.

export const valueAt = (data: Record<string, unknown>, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (at, key) =>
        at && typeof at === 'object' ? (at as Record<string, unknown>)[key] : undefined,
      data,
    )

/** Removes the value at a dotted path, if there is one. */
export function dropAt(data: Record<string, unknown>, path: string) {
  const keys = path.split('.')
  const last = keys.pop() as string
  const at = valueAt(data, keys.join('.'))
  if (keys.length === 0) delete data[last]
  else if (Array.isArray(at)) at.splice(Number(last), 1)
  else if (at && typeof at === 'object') delete (at as Record<string, unknown>)[last]
}

/** `core`'s paths (`fields.ts`) to the names of the step's fields. */
const FORM_NAMES: Record<string, string> = {
  'idDocument.type': 'docType',
  'idDocument.number': 'docNumber',
  'idDocument.issuingCountry': 'docCountry',
  'idDocument.issuedOn': 'issuedOn',
  'idDocument.expiresOn': 'expiresOn',
  'idDocument.documentId': 'document',
  'idDocument.backDocumentId': 'back',
  'idDocument.receivedOn': 'document.receivedOn',
  'idDocument.source': 'document.source',
  'nationalities.0': 'nationality',
  'nationalities.1': 'otherNationality',
  nationalities: 'nationality',
  'address.line1': 'line1',
  'address.line2': 'line2',
  'address.postalCode': 'postalCode',
  'address.city': 'city',
  'address.country': 'country',
  'proof.type': 'proofType',
  'proof.date': 'proofDate',
  'proof.documentId': 'document',
  'proof.receivedOn': 'document.receivedOn',
  'proof.source': 'document.source',
  'host.proofDate': 'hostProofDate',
  'host.attestationDocumentId': 'hostAttestation',
  'host.idDocumentId': 'hostIdentity',
  'host.proofDocumentId': 'hostProof',
  'host.receivedOn': 'hostAttestation.receivedOn',
  'host.source': 'hostAttestation.source',
  'residences.0.country': 'taxCountry',
  'residences.0.tin': 'tin',
  'taxAddress.line1': 'taxLine1',
  'taxAddress.postalCode': 'taxPostalCode',
  'taxAddress.city': 'taxCity',
  'taxAddress.country': 'taxCountry',
  documentId: 'document',
  receivedOn: 'document.receivedOn',
  source: 'document.source',
}

/**
 * `core`'s refusals by the step's field names; `unmatched` when one names no field of the form,
 * so the screen says the save failed instead of showing nothing (#212, review).
 */
export function refusalsOf(
  given: Record<string, string>,
  form: FormData,
): { fields: Record<string, string>; unmatched: boolean } {
  const fields: Record<string, string> = {}
  let unmatched = false
  for (const [path, code] of Object.entries(given)) {
    const name = FORM_NAMES[path] ?? path
    const base = name.split('.')[0] as string
    if (form.has(name) || form.has(base) || form.has(`${base}Key`) || form.has(`${base}.kept`)) {
      fields[name] = code
    } else unmatched = true
  }
  return { fields, unmatched }
}

/** Empty texts as `null`, so a cleared field is cleared in the block. */
export function nulled(value: unknown): unknown {
  if (value === '') return null
  if (Array.isArray(value)) return value.map(nulled)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nulled(v)]))
  }
  return value
}
