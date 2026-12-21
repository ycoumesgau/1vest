'use server'

import { faceIdConfirmation } from '@1vest/portal/native/server'
import { revalidatePath } from 'next/cache'
import { ID, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'
import type { TaxAnswers } from '@/lib/entity-tax'
import { dossierPath, fileAt } from '@/lib/file-key'

export type { Done }

/**
 * INV-65's writes (D1 v269 `Fiscalite`, (suite) v29, v31, v46), each one call of `core` with the
 * session, which decides whether the reader may and checks every answer: its refusal comes back
 * as it is. The answers leave whole, as the page holds them (`core` replaces the previous ones).
 */

const refused = { ok: false, status: 400 } as const
/** The code sent by e-mail: six digits. */
const CODE = /^\d{6}$/

const dossier = (id: string) => revalidatePath(dossierPath(id), 'layout')

export async function saveTax(id: string, answers: TaxAnswers): Promise<Done> {
  if (typeof answers !== 'object' || answers === null || Array.isArray(answers)) return refused
  const answer = await write(fileAt(id)`/tax`, { answers }, 'PUT')
  dossier(id)
  return done(answer)
}

/** « Confirmer ce statut »; « Modifier les réponses » takes the confirmation back. */
export async function confirmStatus(id: string, confirm: boolean): Promise<Done> {
  const answer = await write(
    fileAt(id)`/tax/status`,
    confirm ? {} : undefined,
    confirm ? 'POST' : 'DELETE',
  )
  dossier(id)
  return done(answer)
}

/**
 * « Envoyer à … pour signature », or « Inviter … et envoyer pour signature » with the address typed
 * for a legal representative with no access (#1152); « Annuler l'envoi », which withdraws it.
 */
export async function sendForm(id: string, send: boolean, email?: string): Promise<Done> {
  if (email !== undefined && typeof email !== 'string') return refused
  const answer = await write(
    fileAt(id)`/tax/form`,
    send ? (email === undefined ? {} : { email }) : undefined,
    send ? 'POST' : 'DELETE',
  )
  dossier(id)
  return done(answer)
}

/** « Renvoyer l'invitation »: a new link of 14 days, the expired one withdrawn (v51 3 b). */
export async function resendInvitation(id: string): Promise<Done> {
  const answer = await write(fileAt(id)`/tax/form/invitation`, {})
  dossier(id)
  return done(answer)
}

/** « Demander un rappel », for an American entity (INV-105's request, its message fixed). */
export async function askCallback(id: string): Promise<Done> {
  const answer = await write(fileAt(id)`/tax/callback`, {})
  dossier(id)
  return done(answer)
}

/** « Envoyer pour revue »: the section goes to 1vest; `core` refuses it with its reason. */
export async function sendTax(id: string): Promise<Done> {
  const answer = await write(fileAt(id)`/sections/tax/review`, {})
  dossier(id)
  return done(answer)
}

/** « Recevoir le code par e-mail », to sign the form: `core` sends it to the signer's address. */
export async function requestTaxCode(id: string): Promise<Done & { to?: string }> {
  const answer = await write<{ to?: string }>(fileAt(id)`/tax/form/code`, {})
  return { ...done(answer), to: answer.body?.to }
}

/** « Signer »: the form signed for the entity with the code received. */
export async function signTax(id: string, code: string): Promise<Done> {
  if (typeof code !== 'string' || !CODE.test(code)) return refused
  const answer = await write(fileAt(id)`/tax/form/sign`, {
    method: 'email_code',
    code,
  })
  dossier(id)
  return done(answer)
}

/** « Signer avec Face ID » in the app: the phone's proof over `core`'s challenge on the file. */
export async function signTaxWithFaceId(
  id: string,
  fileId: string,
  message: string,
  proof: string,
): Promise<Done> {
  if (typeof fileId !== 'string' || !ID.test(fileId)) return refused
  const how = await faceIdConfirmation({ purpose: 'file', investorFileId: fileId }, message, proof)
  if (!how) return refused
  const answer = await write(fileAt(id)`/tax/form/sign`, how)
  dossier(id)
  return done(answer)
}

/**
 * The form read in the viewer, page after page: `core` keeps no reading of it (its signature is
 * the entity's certification of its own answers, not a document 1vest gives to read), so the
 * page only follows the reader, as the viewer asks.
 */
export async function readForm(
  _id: string,
  _category: string,
  _version: string,
  _page: number,
  _done: boolean,
): Promise<Done> {
  return { ok: true }
}
