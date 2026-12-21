'use server'

import { type Refusal, refusalOf, refusedAs } from '@1vest/portal/refusal'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { AID_PARAM, FAILED_PARAM, SENT_PARAM } from '../../../../lib/aid'
import { companyDraftOf } from '../../../../lib/company-extract'
import { partner, type ReminderEmail } from '../../../../lib/core'

const ID = /^[0-9a-f-]{36}$/i

export type RemindAnswer =
  | { ok: true; resent: boolean; nextAt: string; email: ReminderEmail | null }
  /** Reminded within 48 hours, by anyone: when the next one may go (PAR-26). */
  | { ok: false; error: 'later'; nextAt: string }
  /** `core`'s refusal by its class (#897: never « Réessayez » for a 403, 404, 409 or 429). */
  | { ok: false; error: Refusal | 'failed' }

/**
 * « Relancer … » and « Renvoyer l'invitation à … » (D2 v173 `PAR-26`, `PAR-26-suite`): `core`
 * reminds the client, or sends their open invitation again, at most once in 48 hours per person,
 * and says from when the next one may go. The list is read again.
 */
export async function remindClient(holderId: string): Promise<RemindAnswer> {
  if (typeof holderId !== 'string' || !ID.test(holderId)) return { ok: false, error: 'failed' }
  const answer = await partner.remindFile(holderId)
  if (answer.status !== 200) return { ok: false, error: refusedAs(answer.status) }
  if (!answer.body.nextAt) return { ok: false, error: 'failed' }
  revalidatePath('/clients/mises-a-jour')
  if (!answer.body.sent) return { ok: false, error: 'later', nextAt: answer.body.nextAt }
  return {
    ok: true,
    resent: answer.body.resent === true,
    nextAt: answer.body.nextAt,
    // The e-mail the client reads, for the preview under the banner (`PAR-26-etats` state 1).
    email: answer.body.email ?? null,
  }
}

/**
 * Why an address or a phone was not saved, or an invitation not sent (D2 v177 state 13): the
 * field it concerns and what to say; `taken` names the client of the firm who holds the address.
 */
export type ContactError = {
  field: 'email' | 'phone' | 'form'
  code:
    | 'format'
    | 'taken'
    | 'unusable'
    | 'phone'
    | 'required'
    | 'changed'
    | 'own'
    | 'failed'
    /** `core`'s 403, 404 or 429, said by its class (#897). */
    | Exclude<Refusal, 'changed'>
  name?: string
}

function contactError(answer: {
  status: number
  body: { error?: string; status?: string; fields?: Record<string, string> }
}): ContactError {
  const fields = answer.body.fields ?? {}
  if (answer.status === 409 && answer.body.error === 'taken') {
    return { field: 'email', code: 'taken', name: fields.email }
  }
  // A company's representative who signs in in their own right changes their address in their
  // space (INV-100). An account opened by the client meanwhile is a line that changed.
  if (answer.status === 409 && answer.body.status === 'own_account') {
    return { field: 'email', code: 'own' }
  }
  if (answer.status === 409) return { field: 'form', code: 'changed' }
  if (answer.status === 400) {
    if (fields.email === 'format') return { field: 'email', code: 'format' }
    if (fields.email === 'required') return { field: 'form', code: 'required' }
    if (fields.email) return { field: 'email', code: 'unusable' }
    if (fields.phone) return { field: 'phone', code: 'phone' }
  }
  const refusal = refusalOf(answer.status)
  return { field: 'form', code: refusal && refusal !== 'changed' ? refusal : 'failed' }
}

/**
 * « Enregistrer l'e-mail » (D2 v177 `PAR-26-suite` state 13): `core` saves the e-mail, and the
 * mobile phone, of a client with no account; the list is read again and the line moves to state
 * 10, « Inviter … ».
 */
export async function saveContact(
  holderId: string,
  input: { email?: string; phone?: string },
): Promise<{ ok: true } | { ok: false; error: ContactError }> {
  if (typeof holderId !== 'string' || !ID.test(holderId)) {
    return { ok: false, error: { field: 'form', code: 'failed' } }
  }
  const body = {
    ...(typeof input.email === 'string' && input.email.trim() ? { email: input.email } : {}),
    ...(typeof input.phone === 'string' && input.phone.trim() ? { phone: input.phone } : {}),
  }
  const answer = await partner.updateContact(holderId, body)
  revalidatePath('/clients/mises-a-jour')
  if (answer.status === 200) return { ok: true }
  return { ok: false, error: contactError(answer) }
}

export type InviteAnswer = { ok: true } | { ok: false; error: ContactError }

/**
 * « Envoyer l'invitation » (D2 v175, v177 `PAR-26-suite` state 10, PAR-22 · États state 2): `core`
 * invites a client the adviser entered and never invited, with the adviser's message, at the
 * address of the dialog (saved to the file when corrected there). The list is read again: the line
 * moves to « Invitation jamais ouverte », or says what changed meanwhile.
 */
export async function inviteClient(
  holderId: string,
  message: string,
  locale: 'fr' | 'en',
  email?: string,
): Promise<InviteAnswer> {
  if (typeof holderId !== 'string' || !ID.test(holderId) || typeof message !== 'string') {
    return { ok: false, error: { field: 'form', code: 'failed' } }
  }
  const answer = await partner.inviteForUpdate(holderId, {
    message,
    locale,
    ...(typeof email === 'string' && email.trim() ? { email } : {}),
  })
  revalidatePath('/clients/mises-a-jour')
  if (answer.status === 200) return { ok: true }
  return { ok: false, error: contactError(answer) }
}

/** The list the drawer lies over, with its filters: never another page. */
const LIST = '/clients/mises-a-jour'
const listOf = (back: unknown) => {
  if (typeof back !== 'string') return new URL(LIST, 'http://list')
  const url = new URL(back, 'http://list')
  return url.origin === 'http://list' && url.pathname === LIST ? url : new URL(LIST, 'http://list')
}
const field = (form: FormData, name: string) => {
  const v = form.get(name)
  return typeof v === 'string' ? v : ''
}

/**
 * « Envoyer à … pour confirmation » (D2 v173 `PAR-26-suite` states 1 and 3): `core` sends the
 * file to the client, who reviews it block by block and signs (PAR-24's sending, in the update).
 * The list comes back without the drawer, the line « À confirmer par le client » with « Envoyé
 * à l'instant » and the toast; refused, the drawer stays open and says so.
 */
export async function sendForConfirmation(form: FormData): Promise<void> {
  const holderId = field(form, 'holderId')
  const fileId = field(form, 'fileId')
  const list = listOf(form.get('back'))
  list.searchParams.delete(AID_PARAM)
  list.searchParams.delete(SENT_PARAM)
  list.searchParams.delete(FAILED_PARAM)
  // A company's drawer (20 b): the new extract its adviser kept as a draft goes with the
  // sending, saved on the identity block only now; its piece reaches the representative with it.
  // Only a 404 means no draft: an unread draft never lets the sending go without it, since the
  // sending spends the draft and withdraws its piece (`unreadable` refuses as `failed`).
  const draft =
    ID.test(fileId) && field(form, 'company') === '1'
      ? await partner
          .aidDraft(fileId, 'identity')
          .then((d) =>
            d.status === 404
              ? null
              : d.status === 200
                ? d.body.savedBy?.me === true
                  ? companyDraftOf(d.body.data)
                  : null
                : 'unreadable',
          )
          .catch(() => 'unreadable' as const)
      : null
  const answer =
    draft !== 'unreadable' && ID.test(holderId) && ID.test(fileId)
      ? await partner.fileAction(fileId, 'send_to_holder', {
          locale: field(form, 'locale') === 'en' ? 'en' : 'fr',
          ...(draft
            ? {
                block: {
                  kind: 'identity',
                  data: { registryExtract: draft.extract },
                  ...(draft.readingOf ? { readingOf: draft.readingOf } : {}),
                },
              }
            : {}),
        })
      : null
  revalidatePath(LIST)
  if (answer && (answer.status === 200 || answer.status === 201)) {
    list.searchParams.set(SENT_PARAM, holderId)
  } else {
    list.searchParams.set(AID_PARAM, holderId)
    // A new value at each refusal: the drawer is drawn anew, its button no longer busy. It leads
    // with why, which the drawer says (#897): the file no longer open to the adviser, or no longer
    // theirs to reach (`closed`, as the identity and residence drawers say it), `core`'s cap.
    // A company's: a new presidency not named at « Personnes » yet, another company's extract
    // (D2 v216 `PAR-26-kbis` 2 b, 1 b), which the drawer holds before; `core` refuses them too.
    const status = answer?.status
    const body = (answer?.body ?? {}) as { error?: unknown; gate?: unknown }
    const refusal =
      status === 409 && body.error === 'gate' && body.gate === 'presidency'
        ? 'presidency'
        : status === 422
          ? 'other_company'
          : status === 403 || status === 404 || status === 409
            ? 'closed'
            : status === 429
              ? 'limit'
              : 'failed'
    list.searchParams.set(FAILED_PARAM, `${refusal}.${Date.now().toString(36)}`)
  }
  redirect(`${list.pathname}${list.search}`)
}
