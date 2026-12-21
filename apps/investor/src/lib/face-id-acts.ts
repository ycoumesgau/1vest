'use server'

// Face ID in the app (MOB-04, D1 v239 #455) for two more acts: INV-57's mandate and INV-48's
// file. Each one sends `core` the phone's proof over `core`'s challenge for this act, in place of
// the code by e-mail; `core` checks the proof, the challenge and the act again.
import { faceIdConfirmation } from '@1vest/portal/native/server'
import { revalidatePath } from 'next/cache'
import { api, at, ID, type Subscription, write } from '@/lib/core'
import { longDay } from '@/lib/dealing'
import { type Done, done } from '@/lib/done'
import { sayer } from '@/lib/text'

/** What the sheet says once the mandate is signed: its reference and the day of the debit. */
export type MandateSigned = Done & { reference?: string; debitOn?: string }

/**
 * INV-57 « Signer avec Face ID » (D1 v239 `MReglementMandatFaceId`): the mandate, and only the
 * mandate, signed with the phone's proof; the order turns to a debit as with the code.
 */
export async function payByDebitWithFaceId(
  id: string,
  message: string,
  proof: string,
): Promise<MandateSigned> {
  const how = await faceIdConfirmation({ purpose: 'mandate', subscriptionId: id }, message, proof)
  if (!how) return { ok: false, status: 400 }
  const answer = await write<Partial<Subscription>>(at`subscriptions/${id}/payment-method`, {
    method: 'direct_debit',
    signedWith: 'face_id',
    deviceId: how.deviceId,
    challenge: how.challenge,
    proof: how.proof,
  })
  revalidatePath(`/souscriptions/${id}`, 'layout')
  revalidatePath('/')
  const result = done(answer)
  if (!result.ok) return result
  const reference = answer.body?.paymentMethod?.mandate?.reference
  // The mandate is signed: a read that fails now only leaves the day out, never says it failed.
  try {
    const x = await sayer()
    const debit = (await api.payments(id))?.find(
      (p) => p.method === 'direct_debit' && p.status === 'expected',
    )
    return {
      ok: true,
      reference,
      debitOn: debit?.plannedOn ? longDay(debit.plannedOn, x) : undefined,
    }
  } catch {
    return { ok: true, reference }
  }
}

/**
 * INV-48 « Confirmer avec Face ID » (D1 v239 `MRecapDossierFaceId`): the file confirmed with the
 * phone's proof, which `core` submits as with the code.
 */
export async function confirmFileWithFaceId(
  fileId: string,
  message: string,
  proof: string,
): Promise<Done> {
  if (!ID.test(fileId)) return { ok: false, status: 400 }
  const how = await faceIdConfirmation({ purpose: 'file', investorFileId: fileId }, message, proof)
  if (!how) return { ok: false, status: 400 }
  return done(await write(`files/${fileId}/actions/confirm`, how))
}
