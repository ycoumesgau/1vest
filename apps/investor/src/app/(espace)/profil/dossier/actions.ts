'use server'

import { holderId, ID, write } from '@/lib/core'

/**
 * INV-101's writes (D1 v219 `DossierCompte`, `DossierCompteCode`; `core`'s PR H), each one call
 * of `core` with the session: `core` decides who may change the account of which file, and
 * keeps the code, its attempts and its time.
 */

/** What `core` read on a RIB: a field it is not sure of is null; `read` counts the others. */
export type BankReading = {
  iban: string | null
  bic: string | null
  accountHolder: string | null
  read: number
}

/** « IBAN et titulaire lus sur votre document »: the RIB just filed, read by `core`. */
export async function readBankDocument(
  fileId: string,
  documentId: string,
): Promise<{ ok: true; reading: BankReading } | { ok: false }> {
  if (!ID.test(fileId) || typeof documentId !== 'string' || !ID.test(documentId))
    return { ok: false }
  const answer = await write<Partial<BankReading>>(`files/${fileId}/bank-reading`, { documentId })
  if (answer.status !== 200) return { ok: false }
  const text = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : null)
  return {
    ok: true,
    reading: {
      iban: text(answer.body.iban),
      bic: text(answer.body.bic),
      accountHolder: text(answer.body.accountHolder),
      read: typeof answer.body.read === 'number' ? answer.body.read : 0,
    },
  }
}

/** « Recevoir le code par e-mail »: `core` sends it, to the address it masks. Again: resent. */
export async function askBankCode(
  fileId: string,
): Promise<{ ok: true; to: string } | { ok: false }> {
  if (!ID.test(fileId)) return { ok: false }
  const answer = await write<{ to?: string }>(`files/${fileId}/bank-account-code`, {})
  return answer.status === 201 && typeof answer.body.to === 'string'
    ? { ok: true, to: answer.body.to }
    : { ok: false }
}

export type BankChange = {
  iban: string
  bic: string
  accountHolder: string
  documentId: string
  code: string
}

/** The orders whose debit the change suspends (`core`: `suspended`). */
export type Suspended = { subscriptionId: string; reference: string; fundName: string }

/**
 * « Confirmer le changement »: the new account with its RIB and the code. A refused code says
 * why (`invalid`, `attempts`, `expired`); anything else is a failure the card states.
 */
export async function changeBankAccount(
  fileId: string,
  change: BankChange,
): Promise<{ ok: true; suspended: Suspended[] } | { ok: false; code?: string }> {
  if (!ID.test(fileId) || !change || typeof change !== 'object') return { ok: false }
  const { iban, bic, accountHolder, documentId, code } = change
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return { ok: false, code: 'invalid' }
  if (
    typeof iban !== 'string' ||
    typeof bic !== 'string' ||
    typeof accountHolder !== 'string' ||
    typeof documentId !== 'string' ||
    !ID.test(documentId)
  )
    return { ok: false }
  const answer = await write<{
    suspended?: Suspended[]
    fields?: Record<string, string>
  }>(
    `files/${fileId}/bank-account`,
    {
      iban: iban.replace(/\s+/g, '').toUpperCase(),
      bic: bic.replace(/\s+/g, '').toUpperCase(),
      accountHolder: accountHolder.trim(),
      documentId,
      code,
    },
    'PUT',
  )
  if (answer.status === 200 || answer.status === 201)
    return {
      ok: true,
      suspended: Array.isArray(answer.body.suspended) ? answer.body.suspended : [],
    }
  return { ok: false, code: answer.body?.fields?.code }
}

/**
 * « Tout est exact » (D1 v219 `Dossier`): every current block of an approved file confirmed
 * again by its holder, at today's date; the file's status does not change.
 */
export async function confirmUnchanged(fileId: string): Promise<{ ok: boolean }> {
  if (!ID.test(fileId)) return { ok: false }
  const answer = await write(`files/${fileId}/actions/confirm_unchanged`, {})
  return { ok: answer.status === 200 }
}

/**
 * #345 « Confirmer le nouveau compte » (D1 v233 `DossierCompteSaisiCode`): the account the back
 * office entered, confirmed with the code of `askBankCode` (`core`: `POST blocks/{id}/confirm`
 * `{ code }`). A refused code says why (`invalid`, `attempts`, `expired`); an account `core` refuses
 * on its blocking points is `refused`.
 */
export async function confirmEnteredAccount(
  blockId: string,
  code: string,
): Promise<{ ok: true } | { ok: false; code?: string; refused?: true }> {
  if (typeof blockId !== 'string' || !ID.test(blockId)) return { ok: false }
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return { ok: false, code: 'invalid' }
  const answer = await write<{ fields?: Record<string, string> }>(`blocks/${blockId}/confirm`, {
    code,
  })
  if (answer.status === 200) return { ok: true }
  const fields = answer.body?.fields ?? {}
  // The account's own blocking points (`fields.iban`…), before any code is counted: refused for
  // good (D1 v235 `DossierCompteSaisiRefus`).
  if (answer.status === 400 && Object.keys(fields).some((k) => k !== 'code'))
    return { ok: false, refused: true }
  return { ok: false, code: fields.code }
}

/** Her answers to 13 and 13 bis as the dialog sends them (#1110). */
export type PreferenceAnswers = {
  S1: 'yes' | 'no'
  S2?: string[]
  S2_taxonomy?: string
  S2_sfdr?: string
  S2_pai?: string[]
}

/**
 * « Enregistrer mes préférences » (#1110, D1 (suite) v37 `DurabiliteSuite`): `core` records them
 * for her own holder, or answers the fields it refuses, by their codes.
 */
export async function savePreferences(
  answers: PreferenceAnswers,
): Promise<{ ok: true } | { ok: false; fields?: Record<string, string> }> {
  const holder = await holderId()
  if (!holder || !ID.test(holder)) return { ok: false }
  const answer = await write<{ fields?: Record<string, string> }>(
    `holders/${holder}/sustainability-preferences`,
    answers,
    'PUT',
  )
  if (answer.status === 200) return { ok: true }
  return answer.status === 400 && answer.body.fields
    ? { ok: false, fields: answer.body.fields }
    : { ok: false }
}
