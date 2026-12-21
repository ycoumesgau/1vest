'use server'

import { type Done, redemptionCalls } from '@1vest/portal/redemptions/server'
import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../lib/answers'
import { ownPath } from '../../../../lib/paths'

/**
 * BO-83's writes (lot 7, #439): « Activer le plafond » with its « Motif », « Retirer le
 * plafond », « Centraliser les demandes », « Exécuter les rachats ». Each calls `core` with the
 * caller's session, which decides the right (the middle office's) and every rule, and comes
 * back to the run with what happened (`?fait=rach.…` or `?erreur=rach.…`).
 */
const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

const RUN = '/operations/rachats/centraliser'

async function done(write: () => Promise<Done<unknown>>, back: string, ok: string) {
  let answer: Done<unknown>
  try {
    answer = await write()
  } catch {
    // `core` out of reach or failing: said as a failure, never as a state.
    redirect(withParam(back, 'erreur', 'rach'))
  }
  if (!answer.ok && answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  if (!answer.ok) {
    const code = outcome(answer.status, {
      error: answer.error,
      status: answer.current,
      fields: answer.fields,
    })
    redirect(withParam(back, 'erreur', `rach.${code ?? 'failed'}`))
  }
  redirect(withParam(back, 'fait', ok))
}

export async function setRedemptionCap(form: FormData) {
  const back = ownPath(text(form, 'back'), RUN)
  const calls = redemptionCalls('backoffice')
  await done(
    () => calls.setCap(text(form, 'fund'), text(form, 'date'), text(form, 'reason')),
    back,
    'rach.cap.set',
  )
}

export async function removeRedemptionCap(form: FormData) {
  const back = ownPath(text(form, 'back'), RUN)
  const calls = redemptionCalls('backoffice')
  await done(
    () => calls.removeCap(text(form, 'fund'), text(form, 'date')),
    back,
    'rach.cap.removed',
  )
}

export async function centraliseRedemptions(form: FormData) {
  const back = ownPath(text(form, 'back'), RUN)
  const calls = redemptionCalls('backoffice')
  await done(
    () => calls.centralise(text(form, 'fund'), text(form, 'date')),
    back,
    'rach.centralised',
  )
}

export async function executeRedemptions(form: FormData) {
  const back = ownPath(text(form, 'back'), RUN)
  const calls = redemptionCalls('backoffice')
  // A guided journey's run carries the value entered for the demonstration (D3 v206).
  const demoNav = form.has('demoNav') ? text(form, 'demoNav') : undefined
  await done(() => calls.execute(text(form, 'run'), demoNav), back, 'rach.executed')
}
