'use server'

import { revalidatePath } from 'next/cache'
import { ID, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'
import type { FundsAnswers } from '@/lib/entity-funds'
import { dossierPath, fileAt } from '@/lib/file-key'

export type { Done }

/**
 * INV-66's writes (D1 v269 `OrigineFonds`, (suite) v29 22 to 25, v46), each one call of `core`
 * with the session, which decides whether the reader may and checks every answer: its refusal
 * comes back as it is. The pieces are filed on their items by `../piece-actions.ts`.
 */

const refused = { ok: false, status: 400 } as const
const FIELDS = ['iban', 'accountHolder'] as const
type Field = (typeof FIELDS)[number]

const dossier = (id: string) => revalidatePath(dossierPath(id), 'layout')

/** The answers whole, as the page holds them (`core` replaces the previous ones). */
export async function saveFunds(id: string, answers: FundsAnswers): Promise<Done> {
  if (typeof answers !== 'object' || answers === null || Array.isArray(answers)) return refused
  const answer = await write(fileAt(id)`/funds`, { answers }, 'PUT')
  dossier(id)
  return done(answer)
}

/** The RIB just filed on its item: the account's, then read (« Pièce d'abord »). */
export async function readRib(id: string, documentId: string): Promise<Done> {
  if (typeof documentId !== 'string' || !ID.test(documentId)) return refused
  const answer = await write(fileAt(id)`/funds/rib`, { documentId })
  dossier(id)
  return done(answer)
}

/** « Accepter » a field read, or « Annuler » it. */
export async function acceptAccount(id: string, field: Field, accept: boolean): Promise<Done> {
  if (!(FIELDS as readonly string[]).includes(field)) return refused
  const answer = await write(
    fileAt(id)`/funds/account`,
    accept ? { accept: field } : { cancel: field },
    'PUT',
  )
  dossier(id)
  return done(answer)
}

/** The RIB not read (23 a): the IBAN and the holder typed as on it. */
export async function typeAccount(
  id: string,
  account: { iban: string; accountHolder: string },
): Promise<Done> {
  if (typeof account?.iban !== 'string' || typeof account.accountHolder !== 'string') return refused
  const answer = await write(
    fileAt(id)`/funds/account`,
    { iban: account.iban, accountHolder: account.accountHolder },
    'PUT',
  )
  dossier(id)
  return done(answer)
}

/** « Retirer » the evidence or the RIB, while 1vest has not accepted it (v29 25 b, c). */
export async function withdrawPiece(id: string, piece: 'evidence' | 'rib'): Promise<Done> {
  if (piece !== 'evidence' && piece !== 'rib') return refused
  const answer = await write(fileAt(id)`/funds/withdraw`, { piece })
  dossier(id)
  return done(answer)
}

/** « Demander un rappel », for an account outside the EU and the EEA (23 b, INV-105's request). */
export async function askCallback(id: string): Promise<Done> {
  const answer = await write(fileAt(id)`/funds/callback`, {})
  dossier(id)
  return done(answer)
}

/** « Envoyer pour revue »: the section goes to 1vest; `core` refuses it with its reason. */
export async function sendFunds(id: string): Promise<Done> {
  const answer = await write(fileAt(id)`/sections/funds_and_account/review`, {})
  dossier(id)
  return done(answer)
}
