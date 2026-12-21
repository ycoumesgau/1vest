'use server'

import { type Refusal, refusedAs } from '@1vest/portal/refusal'
import { phoneNumberOf, phoneProblem, phoneValueOf } from '@1vest/ui'
import { redirect } from 'next/navigation'
import { stepHref } from '../../../lib/client-file'
import { partner } from '../../../lib/core'
import { holderName } from '../../../lib/format'
import { subscriptionBack } from '../../../lib/start'

/**
 * What PAR-22 shows back: the fields `core` refused, by name; the client of the firm that has the
 * same e-mail (rule 3); a person 1vest knows elsewhere, never named (principle 5); or a failure.
 */
export type NewClientState = {
  error?: 'failed' | Refusal
  fields?: Record<string, string>
  duplicate?: { id: string; name: string; referent: string | null; fileStatus: string | null }
  elsewhere?: true
} | null

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** The fields PAR-22 shows a refusal under. */
const FORM_FIELDS = [
  'civility',
  'lastName',
  'firstNames',
  'email',
  'mobilePhone',
  'referentAdviserId',
  'message',
] as const

/** A phone typed with spaces, dots or dashes, as `core` reads it: « + » and the digits. */
const compactPhone = (value: string) => value.replace(/[\s.()-]/g, '')

/**
 * PAR-22 « Commencer le dossier » or « Envoyer l'invitation »: the client is created in the
 * adviser's firm; typed, the adviser fills the file on the client's behalf (PAR-24); invited, the
 * client receives E2 and the adviser follows from the client's page.
 */
export async function createClient(_: NewClientState, form: FormData): Promise<NewClientState> {
  const mode = text(form, 'mode') === 'invite' ? 'invite' : 'type'
  const firm = text(form, 'firm')
  const household = text(form, 'household')
  // The kit's check before `core`'s: a mobile of the country the number names (France's when
  // it is written with no code), sent as `core` takes it.
  const typedPhone = phoneValueOf(compactPhone(text(form, 'mobilePhone')))
  if (phoneProblem(typedPhone) !== null) return { fields: { mobilePhone: 'international_format' } }
  const mobilePhone = phoneNumberOf(typedPhone)
  const answer = await partner.createClient({
    entryMode: mode,
    civility: text(form, 'civility'),
    firstNames: text(form, 'firstNames'),
    lastName: text(form, 'lastName'),
    email: text(form, 'email'),
    mobilePhone,
    referentAdviserId: text(form, 'referent'),
    ...(firm ? { adviserFirmId: firm } : {}),
    locale: text(form, 'locale') === 'en' ? 'en' : 'fr',
    ...(mode === 'invite' ? { message: text(form, 'message') } : {}),
    ...(household ? { householdId: household } : {}),
  })
  const { status, body } = answer
  if (status === 201 && body.holderId) {
    // From step 1 of a new subscription: back to it, the client chosen (D2 v211 PAR-31-revue 4).
    const back = subscriptionBack(text(form, 'back') === '1', text(form, 'part'), body.holderId)
    if (back) redirect(back)
    // Typed: the file on the client's behalf (PAR-24); invited: the client's page (PAR-21).
    redirect(mode === 'type' ? stepHref(body.holderId, 'identity') : `/clients/${body.holderId}`)
  }
  const fields = body.fields ?? {}
  if (status === 400 && fields.email === 'client_exists' && fields.holderId) {
    const holder = await partner.holder(fields.holderId)
    if (holder) {
      return {
        duplicate: {
          id: holder.id,
          name: holderName(holder),
          referent: holder.referent?.name ?? null,
          fileStatus: holder.file?.status ?? null,
        },
      }
    }
    return { fields: { email: 'client_exists' } }
  }
  if (status === 400 && fields.client === 'cannot_create_here') return { elsewhere: true }
  if (status === 400 && Object.keys(fields).length > 0) {
    // A refusal on a field the form does not hold (the firm, the entry mode) is said as a
    // failure: shown under no field, it would leave the adviser with a silent click.
    const shown = Object.keys(fields).every((k) => (FORM_FIELDS as readonly string[]).includes(k))
    return shown ? { fields } : { fields, error: 'failed' }
  }
  return { error: refusedAs(status) }
}
