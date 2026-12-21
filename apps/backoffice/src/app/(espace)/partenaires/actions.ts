'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../lib/answers'
import { write } from '../../../lib/core'

/**
 * BO-84's writes (D3 v143, v144): « Approuver », « Payer », « Refuser la facture » on a statement,
 * « Valider le compte » and « Refuser le compte » on its firm's new billing account. Each comes
 * back to the statement with what happened (`?fait=retro.…`, said by a toast) or what `core`
 * refused (`?erreur=`). `core` decides every right and every rule.
 */
const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

const statementPath = (id: string) => `/partenaires/retrocessions/${encodeURIComponent(id)}`

function settle(
  answer: { status: number; body: Parameters<typeof outcome>[1] },
  id: string,
  ok: string,
) {
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  revalidatePath('/', 'layout')
  redirect(withParam(statementPath(id), error ? 'erreur' : 'fait', error ?? ok))
}

export async function approveRetro(form: FormData) {
  const id = text(form, 'statement')
  const answer = await write<{ approvals?: number; needed?: number }>(
    `retro-statements/${encodeURIComponent(id)}/actions/approve`,
  )
  const { approvals, needed } = answer.body
  // One approval of two: « Première approbation enregistrée »; the second: « … après deux ».
  const ok =
    needed === 2 ? (approvals === 1 ? 'retro.first' : 'retro.approved_second') : 'retro.approved'
  settle(answer, id, ok)
}

export async function payRetro(form: FormData) {
  const id = text(form, 'statement')
  settle(await write(`retro-statements/${encodeURIComponent(id)}/actions/pay`), id, 'retro.paid')
}

export async function refuseRetroInvoice(form: FormData) {
  const id = text(form, 'statement')
  const answer = await write(`retro-statements/${encodeURIComponent(id)}/actions/refuse-invoice`, {
    reason: text(form, 'reason'),
  })
  settle(answer, id, 'retro.invoice_refused')
}

export async function verifyRetroAccount(form: FormData) {
  const id = text(form, 'statement')
  const answer = await write(
    `firms/${encodeURIComponent(text(form, 'firm'))}/billing/actions/verify`,
    { iban: text(form, 'iban') },
  )
  settle(answer, id, 'retro.verified')
}

export async function refuseRetroAccount(form: FormData) {
  const id = text(form, 'statement')
  const answer = await write(
    `firms/${encodeURIComponent(text(form, 'firm'))}/billing/actions/refuse`,
    { reason: text(form, 'reason'), iban: text(form, 'iban') },
  )
  settle(answer, id, 'retro.account_refused')
}

/**
 * « Émettre les relevés » (BO-84 « Lancer un trimestre », step 3): `core` issues one statement
 * per firm and tells each firm. Done, back to the list with a toast; refused, back to the
 * preview with what `core` said.
 */
export async function issueRetroRun(form: FormData) {
  const fundIds = form
    .getAll('fundIds')
    .filter((v): v is string => typeof v === 'string' && v !== '')
  const answer = await write('retro-runs', {
    start: text(form, 'start'),
    end: text(form, 'end'),
    fundIds,
  })
  if (answer.status === 401) redirect(PATHS.signIn)
  const refused = outcome(answer.status, answer.body)
  // A period already issued: the run's own sentence, not a statement's (step 4 says another).
  const error = refused?.startsWith('conflict.wrong_status') ? 'conflict.run_issued' : refused
  revalidatePath('/', 'layout')
  const back = text(form, 'back')
  const preview = back.startsWith('/partenaires/retrocessions/lancer')
    ? back
    : '/partenaires/retrocessions/lancer'
  redirect(
    error
      ? withParam(preview, 'erreur', error)
      : withParam('/partenaires/retrocessions', 'fait', 'retro.run_issued'),
  )
}
