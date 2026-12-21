'use server'

import { refusedAs } from '@1vest/portal/refusal'
import { revalidatePath } from 'next/cache'
import { RedirectType, redirect } from 'next/navigation'
import { partner } from '../../../lib/core'
import { fileDocument, uploadedIn } from '../../../lib/documents'
import { mayAttestNow } from '../../../lib/guards'
import { afterAmount, parseEuros, parsePercent } from '../../../lib/journey'
import { changeAsked } from '../../../lib/lines'
import { moveOn } from '../../../lib/move-on'
import { startFields } from '../../../lib/refusal'
import { OWN } from '../../../lib/start'
import type { Uploaded } from '../../../lib/upload'

/** What a step's form shows back: the fields `core` refused, by name, or a general error. */
export type StepState = {
  error?: string
  fields?: Record<string, string>
  /** The document's key was offered to `core` to file: a new try sends the bytes again. */
  spent?: boolean
} | null

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : null
}

/** Step 1 (PAR-31): the draft, for the client and the class chosen; then step 2. */
export async function startOrder(_: StepState, form: FormData): Promise<StepState> {
  // A company of the client subscribes in its own name (D2 v211 `PAR-31-etats`): its card's
  // value; `core` decides whether the firm may order for it.
  const by = text(form, 'subscriber')
  const client = text(form, 'client')
  const holderId = client && by && by !== OWN ? by : client
  const shareClassId = text(form, 'shareClass')
  const fields: Record<string, string> = {}
  if (!holderId) fields.client = 'required'
  if (!shareClassId) fields.shareClass = 'required'
  if (!holderId || !shareClassId) return { fields }
  const before = text(form, 'order')
  if (before) return changeStart(before, holderId, shareClassId)
  const answer = await partner.createDraft({
    holderId,
    shareClassId,
    amount: null,
    entryFeeBp: null,
  })
  if (answer.status !== 201 || !answer.body.id) {
    const refused = answer.body.fields
    if (!refused) return { error: refusedAs(answer.status) }
    return { fields: startFields(refused) }
  }
  onward(answer.body.id)
}

/**
 * The draft's step 1 in the browser's history in place of « Nouvelle souscription », then step 2:
 * « Précédent » comes back to this draft's step 1, never to a new order made twice (the owner,
 * 15 December 2026). Step 1 sends on to step 2 itself (`JourneyOnward`).
 */
function onward(id: string): never {
  revalidatePath(`/souscriptions/${id}`, 'layout')
  redirect(`/souscriptions/${id}/client?suite=1`, RedirectType.replace)
}

/**
 * Step 1 of a draft again (« Modifier le client ou le fonds », D2 PAR-31): the same client and
 * class go on to step 2. Another one makes a new draft, which `core` only makes for a client and a
 * class: what was entered goes with it when it still holds (the amount and the fee, the payment
 * method, the tax question), and the first draft is deleted. If it cannot be, the new one is, and
 * nothing changed.
 */
async function changeStart(id: string, holderId: string, shareClassId: string) {
  const sub = await partner.subscription(id)
  if (!sub) return { error: refusedAs(404) }
  if (sub.status !== 'draft') return { error: refusedAs(409) }
  if (sub.holderId === holderId && sub.shareClassId === shareClassId) {
    moveOn(`/souscriptions/${id}/montant`, `/souscriptions/${id}`)
  }
  const kept = { amount: sub.amount, entryFeeBp: sub.entryFeeBp }
  let made = await partner.createDraft({ holderId, shareClassId, ...kept })
  // The amount or the fee does not hold for the new class: step 2 asks for them again.
  if (made.status !== 201 && made.body.fields && (kept.amount !== null || kept.entryFeeBp !== null))
    made = await partner.createDraft({ holderId, shareClassId, amount: null, entryFeeBp: null })
  if (made.status !== 201 || !made.body.id) {
    const refused = made.body.fields
    return refused ? { fields: startFields(refused) } : { error: refusedAs(made.status) }
  }
  const next = made.body.id
  const answers: Record<string, unknown> = {}
  if (sub.answers.paymentMethod === 'direct_debit' || sub.answers.paymentMethod === 'transfer')
    answers.paymentMethod = sub.answers.paymentMethod
  if (sub.answers.taxToDiscuss === true) answers.taxToDiscuss = true
  // What does not hold any more is asked again at step 2; nothing else depends on it.
  if (Object.keys(answers).length > 0) await partner.fill(next, { answers })
  const gone = await partner.deleteDraft(id)
  if (gone.status !== 200) {
    await partner.deleteDraft(next)
    return { error: refusedAs(gone.status) }
  }
  revalidatePath(`/souscriptions/${id}`, 'layout')
  onward(next)
}

/**
 * Step 2 (PAR-31): amount, entry fees, payment method and the tax question; then step 3, or the
 * attestation of an order back with the adviser.
 */
export async function saveAmount(_: StepState, form: FormData): Promise<StepState> {
  const id = text(form, 'id') ?? ''
  const amount = parseEuros(text(form, 'amount'))
  const entryFeeBp = parsePercent(text(form, 'entryFee'))
  const fields: Record<string, string> = {}
  if (amount === null) fields.amount = 'missing'
  else if (Number.isNaN(amount) || amount <= 0) fields.amount = 'invalid'
  if (entryFeeBp !== null && Number.isNaN(entryFeeBp)) fields.entryFeeBp = 'invalid'
  if (Object.keys(fields).length > 0) return { fields }
  const method = text(form, 'paymentMethod')
  const answer = await partner.fill(id, {
    amount,
    entryFeeBp,
    answers: {
      ...(method === 'direct_debit' || method === 'transfer' ? { paymentMethod: method } : {}),
      taxToDiscuss: form.get('taxToDiscuss') === 'on',
    },
  })
  if (answer.status !== 200) {
    return answer.body.fields ? { fields: answer.body.fields } : { error: refusedAs(answer.status) }
  }
  moveOn(afterAmount(id, answer.body.status), `/souscriptions/${id}`)
}

/** Step 3 (PAR-31): the order goes to the client (N1); then its tracking (PAR-33). */
export async function sendToClient(_: StepState, form: FormData): Promise<StepState> {
  const id = text(form, 'id') ?? ''
  const answer = await partner.act(id, 'send_to_client')
  if (answer.status !== 200) return { error: refusedAs(answer.status) }
  moveOn(`/souscriptions/${id}`, `/souscriptions/${id}`)
}

/** PAR-32 drawn again: locked while the client's change is open (state 5). */
const locked = (id: string) => `/souscriptions/${encodeURIComponent(id)}/attestation`

/**
 * PAR-32: the suitability statement is filed, the answers kept on the order (the date of the
 * assessment, the solicitation, which the client's declarations take up), then « attest ».
 */
export async function attestOrder(_: StepState, form: FormData): Promise<StepState> {
  const id = text(form, 'id') ?? ''
  const holderId = text(form, 'holderId') ?? ''
  const fields: Record<string, string> = {}
  const statements = ['assessed', 'suitable', 'delivered'].every((k) => form.get(k) === 'on')
  if (!statements) fields.statements = 'missing'
  const solicitation = text(form, 'solicitation')
  if (solicitation !== 'yes' && solicitation !== 'no') fields.solicitation = 'missing'
  // The statement was sent from the browser to `core`'s signed URL (#185): the form carries its key.
  const report = uploadedIn(form, 'report')
  if (!report) fields.report = 'missing'
  if (Object.keys(fields).length > 0) return { fields }
  const current = await partner.subscription(id)
  const lines = current ? await partner.timelineRead(id) : null
  // A change the client asked and not answered since the page was drawn (another tab) is refused
  // here too: the page is drawn again, locked as D2 v116 draws it (PAR-32 state 5).
  if (current && lines && changeAsked(current.status, lines)) redirect(locked(id))
  // The order moved since the page was drawn: said as such, not « try again » (#897 lot E).
  if (!mayAttestNow(current, lines)) return { error: current && lines ? 'changed' : 'failed' }
  const filled = await partner.fill(id, {
    answers: {
      solicitation: solicitation === 'yes',
      suitabilityAssessedOn: text(form, 'assessedOn'),
    },
  })
  if (filled.status !== 200) return { error: refusedAs(filled.status) }
  const stored = await fileDocument(report as Uploaded, {
    holderId,
    subscriptionId: id,
    category: 'suitability_report',
  })
  if ('error' in stored) return { fields: { report: stored.error }, spent: true }
  const answer = await partner.act(id, 'attest', { reportDocumentId: stored.id })
  // `core` holds the same lock (#203): asked between the read above and the attestation. The
  // statement was filed: the form lets its key go, then draws the page again, locked (state 5).
  if (answer.body.gate === 'change_asked') return { error: 'change_asked', spent: true }
  if (answer.status !== 200) return { error: refusedAs(answer.status), spent: true }
  moveOn(`/souscriptions/${id}?attestee=1`, `/souscriptions/${id}`)
}

/** PAR-32 state 2: back to the client with a comment (`send_back`, its reason required). */
export async function sendBack(_: StepState, form: FormData): Promise<StepState> {
  const id = text(form, 'id') ?? ''
  const reason = text(form, 'reason')?.trim()
  if (!reason) return { fields: { reason: 'missing' } }
  const answer = await partner.act(id, 'send_back', { reason })
  if (answer.status !== 200) return { error: refusedAs(answer.status) }
  moveOn(`/souscriptions/${id}`, `/souscriptions/${id}`)
}
