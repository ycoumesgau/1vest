'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../../lib/answers'
import { write } from '../../../../../lib/core'
import { isoDay } from '../../../../../lib/days'
import { reportBody } from './report-body'

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * BO-42 « Enregistrer » of block 5 (D3 v186 state 1): the regulated status first, when the block
 * asks for it, then the category retained. Each is its own decision in `core`; the first refused
 * stops the second.
 */
export async function categoryAction(form: FormData) {
  const id = text(form, 'file')
  const back = `/conformite/entites/${encodeURIComponent(id)}`
  const status = text(form, 'status')
  // « Modifier » on a decided status (v186 states 2 and 3): the status is sent again only when
  // the choice changed; the class alone may change.
  const current = text(form, 'current')
  const calls: [string, Record<string, unknown>][] = []
  const reason = text(form, 'reason')
  if (status === 'confirm' && current !== 'confirmed') {
    calls.push(['confirm_regulated_status', reason ? { reason } : {}])
  }
  if (status === 'set_aside' && current !== 'not_retained') {
    calls.push(['set_aside_regulated_status', { reason }])
  }
  // A refusal's reason, typed under « Non professionnel » where the team asked to be treated as
  // professional (D3 v223, #1133); the field is absent otherwise, and nothing is sent.
  const refusal = text(form, 'refusal')
  calls.push([
    'retain_category',
    { value: text(form, 'value'), ...(refusal ? { reason: refusal } : {}) },
  ])
  for (const [action, body] of calls) {
    const answer = await write(
      `files/${encodeURIComponent(id)}/actions/${encodeURIComponent(action)}`,
      body,
    )
    if (answer.status === 401) redirect(PATHS.signIn)
    const error = outcome(answer.status, answer.body)
    if (error) {
      revalidatePath('/', 'layout')
      redirect(withParam(`${back}?categorie=modifier`, 'erreur', error))
    }
  }
  revalidatePath('/', 'layout')
  redirect(withParam(back, 'fait', 'file.retain_category'))
}

/** Blocks 1, 2 and 4's gestures (#889): the actions `core` serves on the file, and no other. */
const OWNERSHIP = [
  'validate_link',
  'correct_link',
  // INV-63 (D3 v224): a link the entity's team declared, accepted or refused with a reason.
  'accept_link',
  'refuse_link',
  // INV-63 (D3 v232, #1217): a proposal the team set aside, validated anyway with a reason; a
  // report of the team on a read link, closed by a correction, a removal, or kept with an answer.
  'validate_discarded_link',
  'correct_reported_link',
  'remove_reported_link',
  'keep_reported_link',
  // INV-63 (D3 v238, #1239): a link the team declared then reported, accepted as declared with an
  // answer, or refused with a reason taken up from the report.
  'accept_reported_link',
  'refuse_reported_link',
  'set_aside_link',
  'remove_link',
  'add_link',
  'confirm_beneficial_owner',
  'set_aside_beneficial_owner',
  'cancel_beneficial_owner',
  'add_other_means_control',
  // Block 4 (D3 v216, #1054): a power accepted, with a piece of the file when it has no document;
  // refused with a reason; a decision cancelled.
  'accept_power',
  'refuse_power',
  'cancel_power_decision',
  // INV-63 (D3 v232 4): the statuses the team declared on an entity it added, confirmed on a piece
  // or a public source, not retained with a reason, or a confirmation cancelled.
  'confirm_entity_status',
  'not_retain_entity_status',
  'cancel_entity_status',
] as const

/**
 * « 40 » or « 40,5 » as typed, in basis points; null when the field is empty, NaN when it is not
 * a number (`core` then names the field).
 */
export const basisPoints = async (typed: string) => {
  if (!typed) return null
  const n = Number(typed.replace(/\s/g, '').replace(',', '.').replace(/%$/, ''))
  return Number.isFinite(n) ? Math.round(n * 100) : Number.NaN
}

/**
 * BO-42 « 1. Détention et contrôle » and « 2. Bénéficiaires effectifs » (D3 v174): one gesture
 * of compliance, sent to `core` as the form names it. A refusal comes back to the page, its
 * panel open, with what `core` said.
 */
export async function ownershipAction(form: FormData) {
  const id = text(form, 'file')
  const action = text(form, 'action')
  const page = `/conformite/entites/${encodeURIComponent(id)}`
  // Back to this file's page only, its panel named by the query: never another address.
  const asked = text(form, 'back')
  const back = asked === page || asked.startsWith(`${page}?`) ? asked : page
  if (!(OWNERSHIP as readonly string[]).includes(action)) {
    redirect(withParam(back, 'erreur', 'invalid'))
  }
  const body: Record<string, unknown> = {}
  for (const name of [
    'linkId',
    'personId',
    'reason',
    'type',
    'from',
    'to',
    'sourceDocumentId',
    'documentId',
    'reportId',
    'answer',
    'organisationId',
    'sourceName',
  ]) {
    const value = text(form, name)
    if (value) body[name] = value
  }
  // « Sur quoi » (D3 v232 4 bis): a piece of the file, or a public source named with its day,
  // typed JJ/MM/AAAA; only the fields of the choice are sent.
  if (action === 'confirm_entity_status') {
    if (text(form, 'on') === 'document') {
      delete body.sourceName
    } else {
      delete body.documentId
      const typed = text(form, 'consultedOn')
      if (typed) body.consultedOn = isoDay(typed) ?? typed
    }
  }
  const percent = await basisPoints(text(form, 'percent'))
  if (percent !== null) body.percentBp = Number.isNaN(percent) ? text(form, 'percent') : percent
  // « Qui » (D3 v210 state 1): a node of the graph, a new person, a new entity; « Nouvelle
  // personne » of the other means is `personId=new`. Only the fields of the choice are sent.
  const who = text(form, 'who')
  if (body.personId === 'new') delete body.personId
  if (who === 'person' || who === 'entity') delete body.from
  const firstNames = text(form, 'firstNames')
  const lastName = text(form, 'lastName')
  if ((firstNames || lastName) && who !== 'graph' && who !== 'entity') {
    body.newPerson = { firstNames, lastName }
  }
  const legalName = text(form, 'legalName')
  if (legalName && (who === 'entity' || who === '')) {
    body.newOrganisation = {
      legalName,
      ...(text(form, 'legalForm') ? { legalForm: text(form, 'legalForm') } : {}),
      ...(text(form, 'country') ? { country: text(form, 'country') } : {}),
    }
  }
  // « Garder le lien » is `core`'s answer to any report (« Le registre fait foi »), said here as
  // block 1's gesture.
  const sent = action === 'keep_reported_link' ? 'retain_registry' : action
  const answer = await write(
    `files/${encodeURIComponent(id)}/actions/${encodeURIComponent(sent)}`,
    body,
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  revalidatePath('/', 'layout')
  const error = outcome(answer.status, answer.body)
  if (error) redirect(withParam(back, 'erreur', error))
  // « Lien accepté. » names the link (D3 v224 state 2): the page reads it by its id.
  if (action === 'accept_link') {
    redirect(`${page}?accepte=${encodeURIComponent(text(form, 'linkId'))}`)
  }
  redirect(withParam(page, 'fait', `file.${action}`))
}

/** BO-42 « 3. Registres », a report's gesture: back to the page, or to the panel with the error. */
export async function registryReportAction(form: FormData) {
  const id = text(form, 'file')
  const action = text(form, 'action')
  const back = `/conformite/entites/${encodeURIComponent(id)}`
  const body = reportBody(action, form)
  if (!body) redirect(withParam(back, 'erreur', 'invalid'))
  const answer = await write(
    `files/${encodeURIComponent(id)}/actions/${encodeURIComponent(action)}`,
    body,
  )
  if (answer.status === 401) redirect(PATHS.signIn)
  const error = outcome(answer.status, answer.body)
  revalidatePath('/', 'layout')
  if (error) {
    const gesture = action === 'retain_registry' ? 'registre' : 'corriger'
    redirect(
      withParam(
        `${back}?signalement=${encodeURIComponent(text(form, 'reportId'))}&geste=${gesture}`,
        'erreur',
        error,
      ),
    )
  }
  // A gesture on a person's card closes its point in block 3, said in a toast (D3 v225 8).
  if (action === 'correct_person_report' || text(form, 'person') === '1') {
    const toast =
      action === 'correct_person_report'
        ? 'corrected'
        : text(form, 'gesture') === 'empty'
          ? 'empty'
          : 'retained'
    redirect(`${back}?toast=${toast}&signalement=${encodeURIComponent(text(form, 'reportId'))}`)
  }
  // The correction's banner names the report, to say each value retained (v219 state 3).
  redirect(
    withParam(
      action === 'correct_registry_report'
        ? `${back}?signalement=${encodeURIComponent(text(form, 'reportId'))}`
        : back,
      'fait',
      `file.${action}`,
    ),
  )
}
