import { type MessageKey, t } from '@1vest/i18n'
import { ContactForm, type ContactTexts } from '@1vest/portal/contact-form'
import { ContactCard, PageColumns } from '@1vest/ui'
import { HelpLexicon } from '../../../components/help-lexicon'
import { partner, type Subscription } from '../../../lib/core'
import { say } from '../../../lib/format'
import { classLine, fundIndex } from '../../../lib/lines'
import { session } from '../../../lib/session'
import { prepareAttachment, sendRequest } from './actions'

/** D2 PAR-80-aide: the subjects, in the frame's order. */
const SUBJECTS = [
  'subscription',
  'client',
  'fund',
  'agreement_and_remuneration',
  'partner_space',
  'other',
] as const

/** « Souvent consultés » (D2 PAR-80-aide), by the lexicon's slugs. */
const OFTEN = [
  'retrocession',
  'adequation',
  'date-de-prise-en-compte',
  'valeur-liquidative',
  'frais-d-entree',
  'convention-de-distribution',
] as const

/**
 * The team that answers when no one is named for the firm (D2 PAR-80-aide-etats 8): a visibly
 * fictitious address and number, as every contact of the demonstration.
 */
const PARTNER_RELATIONS = {
  email: 'relations.partenaires@exemple.fr',
  phone: '01 00 00 00 40',
} as const

/** « 01 00 00 00 17 » → « +33100000017 ». */
const telOf = (phone: string) => `+33${phone.replace(/\D/g, '').slice(1)}`

/**
 * PAR-80 « Aide » (D2 `PAR-80-aide`, `PAR-80-aide-etats`; #1241, the owner on 15/12: what is
 * drawn is built): « Écrire à 1vest », a request `core` keeps with its number and that the
 * Salesforce connector makes a case of, with the subscription or client it names; « Votre
 * contact 1vest », the firm's (BO-51), else the partner relations team; the lexicon, its search
 * and its panel.
 */
export default async function HelpPage() {
  const { locale, firmAdmin } = await session()
  const scope = firmAdmin ? 'firm' : 'mine'
  const [channel, subscriptions, funds, clients] = await Promise.all([
    partner.contactChannel(),
    partner.subscriptions(),
    partner.funds(),
    partner.holders({ scope }),
  ])
  // Unknown (core unreachable): the common case, an account whose request reaches 1vest.
  const forwarded = channel?.forwarded !== false
  const contact = channel?.contact ?? null

  const index = fundIndex(funds)
  // A fund closed to subscriptions is not in the catalogue: read on its own, for its name.
  const unknown = [...new Set(subscriptions.map((s) => s.fundId).filter((id) => !index.has(id)))]
  for (const fund of await Promise.all(unknown.map((id) => partner.fund(id)))) {
    if (fund) index.set(fund.id, fundIndex([fund]).get(fund.id) as never)
  }
  const mine = new Set((clients?.items ?? []).map((c) => c.id))
  // « Les souscriptions que vous suivez »: the firm's for its head, else her clients'.
  const followed = subscriptions.filter((s) => s.holderId && (firmAdmin || mine.has(s.holderId)))
  const subscriptionLabel = (s: Subscription) =>
    [s.holderName, classLine(s.fundId, s.shareClassId, index, locale), s.reference]
      .filter(Boolean)
      .join(' · ')

  const say_ = (key: MessageKey, values?: Record<string, string>) => say(key, locale, values)
  const texts: ContactTexts = {
    title: t('partner.help.write.title', locale),
    lead: !forwarded
      ? t('partner.help.write.lead.trial', locale)
      : contact
        ? say_('partner.help.write.lead', { name: contact.name })
        : t('partner.help.write.lead.team', locale),
    onBehalf: '',
    groupDesc: '',
    subject: t('partner.help.subject', locale),
    subjects: SUBJECTS.map((key) => ({
      key,
      label: t(`partner.help.subject.${key}`, locale),
    })),
    message: t('partner.help.message', locale),
    placeholder: t('partner.help.message.placeholder', locale),
    messageHelp: t('partner.help.message.help', locale),
    attachment: t('partner.help.attachment', locale),
    attachmentSent: t('partner.help.attachment.sent', locale),
    none: t('inv.help.sent.none', locale),
    dropTitle: t('partner.help.drop.title', locale),
    dropHint: t('partner.help.drop.hint', locale),
    tooHeavy: t('inv.help.drop.too_heavy', locale),
    refused: t('partner.help.drop.refused', locale),
    nameTooLong: t('inv.help.drop.name_too_long', locale),
    chooseAnother: t('ui.file.choose_another', locale),
    size: t('inv.help.size', locale),
    progress: t('inv.help.drop.progress', locale),
    replace: t('inv.help.file.replace', locale),
    remove: t('inv.help.file.remove', locale),
    footNote: t('partner.help.foot', locale),
    fieldsNote: false,
    send: t('partner.help.send', locale),
    sending: t('inv.help.sending', locale),
    retry: t('inv.help.retry', locale),
    sentInline: true,
    sentTitle: t(forwarded ? 'partner.help.sent.title' : 'partner.help.sent.title.trial', locale),
    sentBody: !forwarded
      ? t('partner.help.sent.body.trial', locale)
      : contact
        ? // The name now, the number and the time when the request comes back.
          t('partner.help.sent.body', locale).replace('{{name}}', contact.name)
        : t('partner.help.sent.body.team', locale),
    reference: t('inv.help.sent.reference', locale),
    fictive: t('inv.help.sent.fictive', locale),
    sentOn: t('inv.help.sent.on', locale),
    sentAt: t('inv.help.sent.at', locale),
    again: t('partner.help.again', locale),
    downTitle: t('partner.help.down.title', locale),
    downBody: t('partner.help.down.body', locale),
    cappedBody: t('partner.help.capped.body', locale),
    errorSubject: t('partner.help.error.subject', locale),
    errorMessage: t('partner.help.error.message', locale),
    errorOnBehalf: '',
    tooLong: t('inv.help.error.too_long', locale),
    counter: t('inv.help.counter', locale),
  }

  const card = contact
    ? {
        name: contact.name,
        role: t('partner.help.contact.role', locale),
        email: contact.email,
        phone: contact.phone ?? '',
        tel: contact.phone ? telOf(contact.phone) : '',
      }
    : {
        name: t('partner.help.contact.team', locale),
        role: t('partner.help.contact.team.role', locale),
        email: PARTNER_RELATIONS.email,
        phone: PARTNER_RELATIONS.phone,
        tel: telOf(PARTNER_RELATIONS.phone),
      }

  return (
    <div className="par-help">
      <p className="iv-t-body iv-muted par-help__lead">{t('partner.help.lead', locale)}</p>
      <PageColumns
        sideWidth="380px"
        stay
        main={
          <ContactForm
            texts={texts}
            about={{
              subscription: {
                label: t('partner.help.about.subscription', locale),
                help: t('partner.help.about.subscription.help', locale),
                placeholder: t('partner.help.about.subscription.placeholder', locale),
                gone: t('partner.help.about.subscription.gone', locale),
                entries: followed.map((s) => ({ value: s.id, label: subscriptionLabel(s) })),
              },
              client: {
                label: t('partner.help.about.client', locale),
                help: t('partner.help.about.client.help', locale),
                placeholder: t('partner.help.about.client.placeholder', locale),
                gone: t('partner.help.about.client.gone', locale),
                entries: (clients?.items ?? []).map((c) => ({ value: c.id, label: c.name })),
              },
            }}
            prepare={prepareAttachment}
            send={sendRequest}
            locale={locale}
          />
        }
        side={
          <>
            <ContactCard contact={card} locale={locale} />
            <HelpLexicon
              often={OFTEN}
              texts={{
                title: t('partner.help.lexicon.title', locale),
                lead: t('partner.help.lexicon.lead', locale),
                search: t('ui.glossary.search', locale),
                often: t('partner.help.lexicon.often', locale),
                all: {
                  one: t('partner.help.lexicon.all.one', locale),
                  many: t('partner.help.lexicon.all.many', locale),
                },
                count: {
                  one: t('partner.help.lexicon.count.one', locale),
                  many: t('partner.help.lexicon.count.many', locale),
                },
              }}
              locale={locale}
            />
          </>
        }
      />
    </div>
  )
}
