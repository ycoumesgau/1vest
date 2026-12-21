import { type MessageKey, ofFirmKey, t } from '@1vest/i18n'

type Locale = 'fr' | 'en'

/** The e-mails of a request « Être mis en relation » (#253) to the client. */
export const INTRODUCTION_TEMPLATES = [
  'introduction.proposed',
  'introduction.invited',
  'introduction.closed',
] as const
export type IntroductionTemplate = (typeof INTRODUCTION_TEMPLATES)[number]

/**
 * What the client reads (D3 v97 to v99): sales's own message when an adviser is proposed, with
 * the adviser's and the firm's names and no amount or fund name; the house's words when the
 * request is closed, with neither the reason nor the fund. The back office shows the same text
 * (`BO-25-relation-proposee`, `BO-25-relation-close`). When the firm invites her (D1 v236
 * `InvitationCabinetArrivee`): the adviser and the firm by name, her answer waiting in her space;
 * neither the adviser's message nor an amount or a fund.
 */
export function introductionText(
  template: IntroductionTemplate,
  locale: Locale,
  params: Record<string, string | undefined>,
): { subject: string; message: string } {
  const subject = t(`email.${template}.subject` as MessageKey, locale)
  if (template === 'introduction.proposed') return { subject, message: params.message ?? '' }
  if (template === 'introduction.invited') {
    const lastName = params.lastName ?? ''
    const gender = params.civility === 'Mme' ? 'f' : params.civility === 'M.' ? 'm' : null
    const hello =
      gender && lastName
        ? t(`email.introduction.invited.hello.${gender}`, locale).replace('{{lastName}}', lastName)
        : t('email.introduction.invited.hello', locale)
    const firm = params.firm ?? ''
    const ofFirm = t(ofFirmKey(firm), locale).replace('{{firm}}', firm)
    const body = t('email.introduction.invited.body', locale)
      .replace('{{adviser}}', params.adviser ?? '')
      .replace('{{ofFirm}}', ofFirm)
    return { subject, message: `${hello}\n\n${body}` }
  }
  const message = t('email.introduction.closed.body', locale).replace(
    '{{firstName}}',
    params.firstName ?? '',
  )
  return { subject, message }
}
