import { t } from '@1vest/i18n'

type Locale = 'fr' | 'en'

/** The outbox template of an adviser's reminder of a file (N12, not E9; D2 v173 `PAR-26-etats` 1). */
export const FILE_REMINDER = 'file.reminder'

/** What the client reads, as PAR-26's preview shows it: no amount, no holding, no document. */
export type FileReminderText = {
  from: string
  subject: string
  /** The greeting, then the body's paragraphs. */
  body: string[]
  action: string
  footer: string[]
}

const paragraphsOf = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)

/**
 * The adviser's reminder of a file (D2 v173 `PAR-26-etats` state 1, « E-mail envoyé au client »):
 * the client greeted by civility and name, the adviser who asks named, then the notices' button
 * and footer. From the code's texts, which the builders edit as texts (`email.file_reminder.*`).
 */
export function fileReminderText(
  locale: Locale,
  params: Record<string, string | undefined>,
): FileReminderText {
  const lastName = params.lastName ?? ''
  const gender = params.civility === 'Mme' ? 'f' : params.civility === 'M.' ? 'm' : null
  const hello =
    gender && lastName
      ? t(`email.file_reminder.hello.${gender}`, locale).replace('{{lastName}}', () => lastName)
      : t('email.file_reminder.hello', locale)
  const body = t('email.file_reminder.body', locale).replace(
    '{{adviser}}',
    () => params.adviser ?? '',
  )
  return {
    from: t('email.sender.investor', locale),
    subject: t('email.file_reminder.subject', locale),
    body: [hello, ...paragraphsOf(body)],
    action: t('email.notice.action', locale),
    footer: paragraphsOf(t('email.notice.footer', locale)),
  }
}
