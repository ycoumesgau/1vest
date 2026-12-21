'use server'

import { type Refusal, refusedAs } from '@1vest/portal/refusal'
import { revalidatePath } from 'next/cache'
import { type FirmHouseholds, type FirmRole, partner, type VatRegime } from '../../../lib/core'

/**
 * PAR-60's writes (D2 v144 « PAR-60 », « PAR-60 · États », v145 « PAR-60 · Équipe, états »),
 * each one call of `core` with the session, which checks that the caller heads the firm.
 */

const ID = /^[0-9a-f-]{36}$/i
const FIELDS = [
  'regulatoryStatus',
  'regulatoryNumber',
  'professionalAssociation',
  'address',
  'phone',
  'website',
] as const
export type FirmField = (typeof FIELDS)[number]

export type FieldAnswer = { ok: true } | { ok: false; error?: string; status?: number }

/** One field of « Statut réglementaire » or « Coordonnées », saved as it is left. */
export async function saveFirmField(field: FirmField, value: string): Promise<FieldAnswer> {
  if (!FIELDS.includes(field) || typeof value !== 'string' || value.length > 400)
    return { ok: false }
  const { status, body } = await partner.updateFirm({ [field]: value })
  if (status === 200) {
    revalidatePath('/', 'layout')
    return { ok: true }
  }
  // An unchanged value is no failure.
  const fields = (body as { fields?: Record<string, string> }).fields ?? {}
  if (status === 400 && fields.body === 'nothing_to_change') return { ok: true }
  return { ok: false, error: fields[field], status }
}

/** « Facturation », « Régime de TVA »: saved as it is chosen. */
export async function saveVatRegime(regime: VatRegime): Promise<FieldAnswer> {
  if (regime !== 'standard' && regime !== 'franchise') return { ok: false }
  const { status } = await partner.updateFirm({ vatRegime: regime })
  if (status !== 200) return { ok: false, status }
  revalidatePath('/cabinet', 'layout')
  return { ok: true }
}

export type InviteAnswer =
  | { ok: true }
  | {
      ok: false
      error:
        | 'name'
        | 'email'
        | 'outside'
        | 'yourself'
        | 'member'
        | 'closed'
        | 'invited'
        | Refusal
        | 'failed'
    }

/** « Inviter un conseiller »: E4 to the partner portal. */
export async function inviteAdviser(
  name: string,
  email: string,
  role: FirmRole,
  locale: 'fr' | 'en',
): Promise<InviteAnswer> {
  if (typeof name !== 'string' || !name.trim()) return { ok: false, error: 'name' }
  if (typeof email !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()))
    return { ok: false, error: 'email' }
  if (role !== 'adviser' && role !== 'firm_admin') return { ok: false, error: 'failed' }
  const { status, body } = await partner.inviteAdviser({
    name: name.trim(),
    email: email.trim(),
    role,
    locale: locale === 'en' ? 'en' : 'fr',
  })
  if (status === 201) {
    revalidatePath('/cabinet')
    return { ok: true }
  }
  const fields = body.fields ?? {}
  if (status === 400 && fields.name) return { ok: false, error: 'name' }
  if (status === 400 && fields.email === 'outside_demo_mailbox')
    return { ok: false, error: 'outside' }
  if (status === 400 && fields.email === 'yourself') return { ok: false, error: 'yourself' }
  if (status === 400 && fields.email === 'already_member') return { ok: false, error: 'member' }
  if (status === 400 && fields.email === 'unavailable') return { ok: false, error: 'closed' }
  if (status === 400 && fields.email === 'already_invited') return { ok: false, error: 'invited' }
  if (status === 400 && fields.email) return { ok: false, error: 'email' }
  return { ok: false, error: refusedAs(status) }
}

/** « Renvoyer » or « Annuler l'invitation » of an adviser's invitation. */
export async function manageInvitation(
  id: string,
  action: 'resend' | 'revoke',
): Promise<{ ok: boolean; status?: number }> {
  if (typeof id !== 'string' || !ID.test(id)) return { ok: false }
  if (action !== 'resend' && action !== 'revoke') return { ok: false }
  const { status } = await partner.manageInvitation(id, action)
  revalidatePath('/cabinet')
  return status === 200 ? { ok: true } : { ok: false, status }
}

/** The clients of a member who leaves, or the firm's with no referent (`null`). */
export async function householdsOf(userId: string | null): Promise<FirmHouseholds | null> {
  if (userId !== null && (typeof userId !== 'string' || !ID.test(userId))) return null
  return userId === null ? partner.unassigned() : partner.memberHouseholds(userId)
}

const referentsOk = (referents: Record<string, string>) =>
  typeof referents === 'object' &&
  referents !== null &&
  Object.entries(referents).every(([k, v]) => ID.test(k) && typeof v === 'string' && ID.test(v))

export type RemoveAnswer = { ok: true } | { ok: false; error: 'last_head' | Refusal | 'failed' }

/** « Retirer du cabinet »: every client reassigned first. */
export async function removeMember(
  userId: string,
  referents: Record<string, string>,
): Promise<RemoveAnswer> {
  if (typeof userId !== 'string' || !ID.test(userId) || !referentsOk(referents))
    return { ok: false, error: 'failed' }
  const { status, body } = await partner.removeMember(userId, referents)
  if (status === 200) {
    revalidatePath('/cabinet')
    return { ok: true }
  }
  if (status === 409 && body.current === 'last_firm_head') return { ok: false, error: 'last_head' }
  return { ok: false, error: refusedAs(status) }
}

/** « Choisir son conseiller »: a referent for each client of the firm that has none. */
export async function assignReferents(
  referents: Record<string, string>,
): Promise<{ ok: boolean; status?: number }> {
  if (!referentsOk(referents) || Object.keys(referents).length === 0) return { ok: false }
  const { status } = await partner.assignReferents(referents)
  if (status === 200) revalidatePath('/cabinet')
  return status === 200 ? { ok: true } : { ok: false, status }
}
