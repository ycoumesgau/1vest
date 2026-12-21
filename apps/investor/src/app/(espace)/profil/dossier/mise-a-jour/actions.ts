'use server'

import { api, holderId, ID, write } from '@/lib/core'

/**
 * INV-100 and INV-106's writes (S-E; ADR file-update), each one call of `core` with the session:
 * `core` decides who may declare a change on which file, reads the proof, and holds the update.
 */

/** What the holder declares from her profile: another country, or another address in France. */
export type Declared = { change: 'country'; residenceCountry: string } | { change: 'address' }

/**
 * « Continuer » (D1 v228 `ProfilCoordonnees`): the change declared opens the update. A country
 * `core` does not know, or the one she lives in, comes back as its field's code.
 */
export async function declareChange(
  fileId: string,
  declared: Declared,
): Promise<{ ok: true } | { ok: false; field?: string }> {
  if (!ID.test(fileId) || !declared || typeof declared !== 'object') return { ok: false }
  const body =
    declared.change === 'address'
      ? { change: 'address' }
      : typeof declared.residenceCountry === 'string' &&
          /^[A-Z]{2}$/.test(declared.residenceCountry)
        ? { residenceCountry: declared.residenceCountry }
        : null
  if (!body) return { ok: false, field: 'unknown_country' }
  const answer = await write<{ fields?: Record<string, string> }>(
    `files/${fileId}/actions/declare_change`,
    body,
  )
  if (answer.status === 200) return { ok: true }
  return { ok: false, field: answer.body?.fields?.residenceCountry }
}

/**
 * « Mon numéro de téléphone seulement » (D1 v228 `ProfilCoordonnees`): the contact block saved
 * again as `core` keeps it, with the new number alone. `core` keeps the file's approval for a
 * phone, and refuses any other change of an approved file's contact details (`phone_only`).
 */
export async function savePhone(
  fileId: string,
  phone: string,
): Promise<{ ok: boolean; fields?: Record<string, string> }> {
  if (!ID.test(fileId) || typeof phone !== 'string' || !/^\+[0-9]{6,15}$/.test(phone))
    return { ok: false, fields: { phone: 'invalid' } }
  const holder = await holderId()
  const file = holder ? await api.file(holder) : null
  if (!file || file.id !== fileId) return { ok: false }
  const contact = file.blocks.find((b) => b.kind === 'contact')
  if (!contact) return { ok: false }
  const answer = await write<{ fields?: Record<string, string> }>(
    `files/${fileId}/blocks/contact`,
    { data: { ...contact.data, phone } },
    'PUT',
  )
  if (answer.status === 200 || answer.status === 201) return { ok: true }
  return { ok: false, fields: answer.body?.fields }
}

/** What `core` read on a proof of address: a field it is not sure of is null. */
export type AddressReading = {
  type: string | null
  date: string | null
  line1: string | null
  line2: string | null
  postalCode: string | null
  city: string | null
  country: string | null
  read: number
}

/**
 * « Nous y lisons votre nouvelle adresse » (D1 v228 `MiseAJour`): the proof just filed, read by
 * `core` within the day's share of readings. Null on any refusal: the fields stay hers to type.
 */
export async function readProof(
  fileId: string,
  documentId: string,
): Promise<{ ok: true; reading: AddressReading } | { ok: false }> {
  if (!ID.test(fileId) || typeof documentId !== 'string' || !ID.test(documentId))
    return { ok: false }
  const answer = await write<Partial<AddressReading>>(`files/${fileId}/address-reading`, {
    documentId,
  })
  if (answer.status !== 200) return { ok: false }
  const text = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
  const b = answer.body
  return {
    ok: true,
    reading: {
      type: text(b.type),
      date: text(b.date),
      line1: text(b.line1),
      line2: text(b.line2),
      postalCode: text(b.postalCode),
      city: text(b.city),
      country: text(b.country),
      read: typeof b.read === 'number' ? b.read : 0,
    },
  }
}

/** What `core` read on a new identity piece's front, as the block holds it. */
export type IdentityReading = {
  type: string | null
  number: string | null
  issuedOn: string | null
  expiresOn: string | null
  issuingCountry: string | null
  civility: string | null
  lastName: string | null
  firstNames: string | null
  birthDate: string | null
  birthPlace: string | null
  birthCountry: string | null
  nationality: string | null
  /** The faces the file shows (`core`'s reading): `both` stands for the back too. */
  sides?: 'front' | 'back' | 'both' | null
  read: number
}

const IDENTITY_FIELDS = [
  'type',
  'number',
  'issuedOn',
  'expiresOn',
  'issuingCountry',
  'civility',
  'lastName',
  'firstNames',
  'birthDate',
  'birthPlace',
  'birthCountry',
  'nationality',
] as const

/**
 * « Nous y lisons vos informations » (D1 v228 `MiseAJourRevue`): the new piece's front just filed,
 * read by `core` within the day's share of readings. Null on any refusal: the fields stay hers.
 */
export async function readIdentity(
  fileId: string,
  documentId: string,
): Promise<{ ok: true; reading: IdentityReading } | { ok: false }> {
  if (!ID.test(fileId) || typeof documentId !== 'string' || !ID.test(documentId))
    return { ok: false }
  const answer = await write<Record<string, unknown>>(`files/${fileId}/identity-reading`, {
    documentId,
  })
  if (answer.status !== 200) return { ok: false }
  const text = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
  const b = answer.body
  const reading = Object.fromEntries(IDENTITY_FIELDS.map((f) => [f, text(b[f])])) as Omit<
    IdentityReading,
    'read'
  >
  const sides = b.sides === 'front' || b.sides === 'back' || b.sides === 'both' ? b.sides : null
  return {
    ok: true,
    reading: { ...reading, sides, read: typeof b.read === 'number' ? b.read : 0 },
  }
}

/**
 * « Mettre à jour » and « Remplacer la pièce » of an identity document that ends (D1 v228
 * `MiseAJourRevue`): `core` opens the update of her approved file (`renew_identity`), so that
 * INV-106 asks the new piece. An update already open is answered as it is.
 */
export async function renewIdentity(fileId: string): Promise<{ ok: boolean }> {
  if (!ID.test(fileId)) return { ok: false }
  const answer = await write(`files/${fileId}/actions/renew_identity`, {})
  return { ok: answer.status === 200 }
}

/** The blocks « Modifier » opens the update for: her situation, her tax residence and PEP (#954). */
const EDITED: readonly string[] = ['wealth_and_source_of_funds', 'tax_residence']
type EditedBlock = 'wealth_and_source_of_funds' | 'tax_residence'

/**
 * « Modifier » on her situation, on a file « À jour » (#920 lot 5; the owner, 8 December 2026):
 * `core` opens the update for that block (`open_update`), so that INV-106 edits it in place. An
 * update already open is answered as it is; a refusal gives its status, said by its class.
 */
export async function openUpdate(
  fileId: string,
  block: EditedBlock,
): Promise<{ ok: boolean; status?: number }> {
  if (!ID.test(fileId) || !EDITED.includes(block)) return { ok: false }
  const answer = await write(`files/${fileId}/actions/open_update`, { block })
  return answer.status === 200 ? { ok: true } : { ok: false, status: answer.status }
}

/**
 * « Annuler la modification » (#974, D1 suite v16 `MiseAJourOuverte`): `core` puts back what was
 * changed since the update opened and closes it (`cancel_update`), sending nothing. A refusal
 * gives its status, said by its class in the dialog.
 */
export async function cancelUpdate(fileId: string): Promise<{ ok: boolean; status?: number }> {
  if (!ID.test(fileId)) return { ok: false }
  const answer = await write(`files/${fileId}/actions/cancel_update`, {})
  return answer.status === 200 ? { ok: true } : { ok: false, status: answer.status }
}

/**
 * « Annuler mes changements » (#974): the review date come during her update, the block she
 * opened it for goes back to its former version, to confirm as the rest (`discard_block`).
 */
export async function discardBlock(
  fileId: string,
  kind: EditedBlock,
): Promise<{ ok: boolean; status?: number }> {
  if (!ID.test(fileId) || !EDITED.includes(kind)) return { ok: false }
  const answer = await write(`files/${fileId}/actions/discard_block`, { kind })
  return answer.status === 200 ? { ok: true } : { ok: false, status: answer.status }
}
