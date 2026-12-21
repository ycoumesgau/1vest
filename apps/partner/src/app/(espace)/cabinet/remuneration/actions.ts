'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { partner } from '../../../../lib/core'

const ID = /^[0-9a-f-]{36}$/i

export type ValidateState = { failed: true; status?: number } | null

/**
 * PAR-53 « Valider la facture »: the invoice 1vest drew up in the firm's name, accepted in one
 * click (D2 v145 « PAR-53 · États », state 1). `core` checks that the caller heads the firm.
 * D2 v147 (g): validated elsewhere, the page shows its new state with an info banner; refused
 * because the statement changed, the reason without the button; a failure, the button stays.
 */
export async function validateInvoice(
  _state: ValidateState,
  form: FormData,
): Promise<ValidateState> {
  const id = form.get('statement')
  if (typeof id !== 'string' || !ID.test(id)) return { failed: true }
  let answer: Awaited<ReturnType<typeof partner.validateInvoice>>
  try {
    answer = await partner.validateInvoice(id)
  } catch {
    return { failed: true }
  }
  const page = `/cabinet/remuneration/${id}`
  if (answer.status === 409) {
    revalidatePath('/cabinet/remuneration', 'layout')
    const body = answer.body
    if (body.error === 'wrong_status' && body.current === 'invoice_received')
      redirect(`${page}?validation=deja`)
    if (body.error === 'gate' && (body.gate === 'firm_invoice' || body.gate === 'billing_missing'))
      redirect(`${page}?validation=${body.gate === 'firm_invoice' ? 'deposee' : 'sans-tva'}`)
    redirect(`${page}?validation=close`)
  }
  if (answer.status !== 200) return { failed: true, status: answer.status }
  revalidatePath('/cabinet/remuneration', 'layout')
  return null
}
