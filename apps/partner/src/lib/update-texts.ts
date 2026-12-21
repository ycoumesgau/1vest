import { type Locale, t } from '@1vest/i18n'
import type { CallTexts, ContactErrorTexts, InviteTexts } from '../components/updates'
import type { UpdateDue } from './core'
import { day, say } from './format'
import { invitationTexts } from './invite-texts'
import { whatOf } from './updates'

/**
 * The texts of a line's « Appeler … » and « Inviter … », the same on PAR-26's list and on
 * PAR-21's « Ce qui est attendu » (D2 v193 `PAR-21-attendu`: the button follows PAR-26).
 */

/** The client a line names: the person reminded for a company, else the holder. */
export const nameOf = (line: UpdateDue) => line.client?.name ?? line.holderName ?? ''
const female = (line: UpdateDue) => line.civility === 'Mme'

/** « Appeler … » (`PAR-26-etats` state 4): the phone, the address, why nothing more leaves. */
export function callTexts(line: UpdateDue, locale: Locale): CallTexts {
  const name = nameOf(line)
  const call = line.remind?.call ?? null
  const undelivered = line.remind?.undeliveredAt ?? null
  const due = line.dueOn ? day(line.dueOn, locale) : null
  return {
    label: say('partner.updates.call', locale, { name }),
    title: name,
    badge: t('partner.updates.cannot', locale),
    what: {
      label: t('partner.updates.col.what', locale),
      value: due
        ? say('partner.updates.what.due', locale, { what: whatOf(line, locale), date: due })
        : whatOf(line, locale),
    },
    last: undelivered
      ? {
          label: t('partner.updates.cannot.last', locale),
          value: say('partner.updates.cannot.last.value', locale, {
            date: day(undelivered, locale),
          }),
        }
      : null,
    warning: say(
      undelivered
        ? female(line)
          ? 'partner.updates.cannot.text.f'
          : 'partner.updates.cannot.text'
        : female(line)
          ? 'partner.updates.cannot.noaccount.f'
          : 'partner.updates.cannot.noaccount',
      locale,
      { name },
    ),
    phone: {
      label: t('partner.updates.cannot.phone', locale),
      value: call?.phone ?? null,
      href: call?.phone ? `tel:${call.phone.replace(/\s/g, '')}` : null,
    },
    email: { label: t('partner.updates.cannot.email', locale), value: call?.email ?? null },
    after: t('partner.updates.cannot.after', locale),
    close: t('partner.updates.cannot.close', locale),
  }
}

/** Why an address was not saved or an invitation not sent; « Inviter … » says its own. */
export function contactErrors(invite: boolean, locale: Locale): ContactErrorTexts {
  return {
    format: t('partner.updates.contact.error.format', locale),
    taken: t('partner.updates.contact.error.taken', locale),
    unusable: t('partner.updates.contact.error.unusable', locale),
    phone: t('partner.updates.contact.error.phone', locale),
    required: t('partner.updates.contact.error.required', locale),
    own: t('partner.updates.contact.error.own', locale),
    changed: t(
      invite ? 'partner.updates.invite.changed' : 'partner.updates.contact.error.changed',
      locale,
    ),
    failed: t(
      invite ? 'partner.updates.invite.failed' : 'partner.updates.contact.error.failed',
      locale,
    ),
  }
}

/** « Inviter … » of a client never invited (D2 v177 states 10 and 14), signed by the adviser. */
export function inviteTexts(line: UpdateDue, adviser: string, locale: Locale): InviteTexts {
  return invitationTexts({
    name: nameOf(line),
    female: female(line),
    email: line.notInvited?.email ?? '',
    lastName: line.notInvited?.lastName ?? null,
    // The client's firm signs the message, as the invitation's page names it.
    firm: line.notInvited?.firm ?? null,
    // A company's representative, invited for it (D2 v177 state 14).
    rep: line.notInvited?.for
      ? { company: line.notInvited.for.company ?? '', role: line.notInvited.for.role }
      : null,
    adviser,
    errors: contactErrors(true, locale),
    locale,
  })
}
