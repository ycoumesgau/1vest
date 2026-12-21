'use server'

import { faceIdConfirmation } from '@1vest/portal/native/server'
import { revalidatePath } from 'next/cache'
import { api, at, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'

/**
 * INV-54 « Signer avec Face ID » in the app (MOB-04): the order signed with the phone's proof
 * over `core`'s challenge for it, in place of the code by e-mail. As with the code, the portal
 * refuses first while a document is unread; `core` checks the proof, the challenge and the
 * readings again.
 */
export async function signWithFaceId(id: string, message: string, proof: string): Promise<Done> {
  const how = await faceIdConfirmation({ purpose: 'sign', subscriptionId: id }, message, proof)
  if (!how) return { ok: false, status: 400 }
  const readings = await api.readings(id)
  if (!readings || readings.length === 0 || readings.some((r) => !r.readAt))
    return { ok: false, status: 409 }
  const answer = await write(at`subscriptions/${id}/actions/sign`, how)
  revalidatePath(`/souscrire/${id}`, 'layout')
  revalidatePath(`/souscriptions/${id}`)
  return done(answer)
}
