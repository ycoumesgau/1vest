import { type Locale, type MessageKey, t } from '@1vest/i18n'
import type { ContactErrorTexts, InviteTexts } from '../components/updates'
import type { InviteCase } from './core'
import { say } from './format'
import { ofName } from './updates'

/**
 * « Inviter … »'s dialog (D2 v175, v177 `PAR-26-suite` state 10, PAR-22 · États state 2): the
 * client's e-mail, editable, and a proposed message signed by the adviser and the firm; for a
 * company's representative (state 14), the company and their role. PAR-26's line and PAR-21's
 * « Contact » block (D2 v179 16 b) open the same dialog. Its proposed text follows the file (D2
 * v181 17): PAR-26's is always the update's (state 10, state 14); the block's, what the file asks.
 */
export function invitationTexts(client: {
  name: string
  female: boolean
  email: string
  lastName: string | null
  /** The client's firm, which signs the message; none, the adviser alone. */
  firm: string | null
  /** A company's representative, invited for it. */
  rep: { company: string; role: 'legal_representative' | 'authorised_signatory' } | null
  adviser: string
  errors: ContactErrorTexts
  locale: Locale
  /** The file the invitation is about; PAR-26's line, always an update. */
  about?: InviteCase
}): InviteTexts {
  const { name, rep, firm, locale } = client
  const company = rep?.company ?? ''
  const f = client.female ? '.f' : ''
  return {
    label: say('partner.updates.invite.first', locale, { name }),
    title: rep
      ? say('partner.updates.invite.title.rep', locale, { name, company })
      : say('partner.updates.invite.title', locale, { name }),
    ...(rep
      ? {
          about: [
            { label: t('partner.updates.invite.company', locale), value: company },
            {
              label: t('partner.updates.invite.role', locale),
              value: t(
                `partner.updates.invite.role.${rep.role === 'legal_representative' ? 'rep' : 'signatory'}${f}` as MessageKey,
                locale,
              ),
            },
          ],
        }
      : {}),
    email: rep
      ? {
          label: say('partner.updates.invite.email.rep', locale, { name, of: ofName(name) }),
          value: client.email,
          help: t('partner.updates.invite.email.rep.help', locale),
        }
      : {
          label: t('partner.updates.invite.email', locale),
          value: client.email,
          help: t(
            client.female
              ? 'partner.updates.invite.email.help.f'
              : 'partner.updates.invite.email.help',
            locale,
          ),
        },
    message: {
      label: t(
        rep ? 'partner.updates.invite.message.rep' : 'partner.updates.invite.message',
        locale,
      ),
      proposed: proposed(client),
      help: t(rep ? 'partner.updates.invite.help.rep' : 'partner.updates.invite.help', locale),
    },
    cancel: t('partner.updates.invite.cancel', locale),
    send: t('partner.updates.invite.send', locale),
    sent: say('partner.updates.invite.sent', locale, { name }),
    errors: client.errors,
  }
}

/** « Message au client »'s proposed text, by the file (D2 v181 17, its table of four). */
function proposed(client: Parameters<typeof invitationTexts>[0]): string {
  const { rep, firm, locale } = client
  const about = client.about ?? 'update'
  const company = rep?.company ?? ''
  const vars = {
    company,
    civility: t(client.female ? 'partner.new.civility.mrs' : 'partner.new.civility.mr', locale),
    lastName: client.lastName ?? client.name,
    adviser: client.adviser,
    firm: firm ?? '',
  }
  // An update keeps the texts of states 10 and 14, as drawn.
  if (about === 'update') {
    return say(
      rep
        ? firm
          ? 'partner.updates.invite.message.rep.default'
          : 'partner.updates.invite.message.rep.default.nofirm'
        : firm
          ? 'partner.updates.invite.message.default'
          : 'partner.updates.invite.message.default.nofirm',
      locale,
      vars,
    )
  }
  const as = rep
    ? t(
        `partner.updates.invite.as.${rep.role === 'legal_representative' ? 'rep' : 'signatory'}${client.female ? '.f' : ''}` as MessageKey,
        locale,
      )
    : ''
  const body = say(
    `partner.updates.invite.body.${rep ? 'rep.' : ''}${about}` as MessageKey,
    locale,
    { company, as },
  )
  return say(
    firm ? 'partner.updates.invite.frame' : 'partner.updates.invite.frame.nofirm',
    locale,
    { ...vars, body },
  )
}
