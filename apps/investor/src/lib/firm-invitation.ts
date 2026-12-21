import type { AdviserRequest, FirmInvitation } from './core'

/**
 * INV-03 « Un conseiller vous invite » (#253; D1 v236 `InvitationCabinet` and its states): the
 * invitation her page shows, out of her requests « Être mis en relation ».
 */
export type Shown = { request: AdviserRequest; invitation: FirmInvitation }

/**
 * The invitation to show: an open one first (the newest), else the one she accepted (accepting
 * one firm withdraws her other requests' invitations), else the newest that ended, so that she
 * reads how it ended (declined, expired, withdrawn). None: she has no invitation.
 */
export function shownInvitation(requests: AdviserRequest[]): Shown | null {
  const all = requests
    .filter((r) => r.lastInvitation)
    .map((request) => ({ request, invitation: request.lastInvitation as FirmInvitation }))
    .sort((a, b) => Date.parse(b.invitation.sentAt) - Date.parse(a.invitation.sentAt))
  return (
    all.find((s) => s.invitation.status === 'pending') ??
    all.find((s) => s.invitation.status === 'accepted') ??
    all[0] ??
    null
  )
}

/** The open invitation the home page announces until she answers (`InvitationCabinetArrivee`). */
export function openInvitation(requests: AdviserRequest[]): Shown | null {
  const shown = shownInvitation(requests)
  return shown?.invitation.status === 'pending' ? shown : null
}

/** `.f` or `.m` for the adviser's words (« Il vous invite », « Elle vous invite »). */
export const adviserGender = (invitation: FirmInvitation) =>
  invitation.adviser.gender === 'female' ? 'f' : 'm'

// « du Cabinet … », « d’Hélianthe … », shared with the e-mail `core` sends (`packages/i18n`).
export { ofFirmKey, partnerKey } from '@1vest/i18n'

/** The adviser's message, by paragraph, as typed (PAR-20-relation). */
export const paragraphs = (message: string | null) =>
  (message ?? '')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
