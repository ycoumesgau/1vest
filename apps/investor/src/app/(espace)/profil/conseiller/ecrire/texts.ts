import type { MessageKey } from '@1vest/i18n'
import type { ContactTexts } from '@1vest/portal/contact-form'
import type { Texts } from '@/lib/text'
import { textsOf as helpTexts } from '../../aide/texts'

/** D1 suite v66 `EcrireConseiller`: the subjects, in the frame's order (`core`'s ADVISER_SUBJECTS). */
export const SUBJECTS = ['investor_file', 'subscription', 'other'] as const

/** The subject asked on arrival (`?sujet=`), when it is one of the form's. */
export const subjectOf = (sujet: unknown): string | undefined =>
  typeof sujet === 'string' && (SUBJECTS as readonly string[]).includes(sujet) ? sujet : undefined

/** « d'Hélianthe Patrimoine », « de Cabinet Morel »: the elision before a vowel or a mute h. */
export const elided = (firm: string) => /^[aeiouyhàâäéèêëîïôöûüù]/i.test(firm)

/**
 * The form's texts: INV-105's, with the adviser named (« Envoyer à Julien Abadie »), the sent
 * summary's « À » and « Voir mes messages », and the states of 4 a, the day of the refused send
 * said (`today`).
 */
export function textsOf(
  x: Texts,
  adviser: {
    name: string
    firm: string
    team?: boolean
    /** One entity alone: no « Au nom de » to choose, the sentence names it (D1 v280). */
    only?: string
  },
  today: string,
): ContactTexts {
  const help = helpTexts(x, false, null, null, true)
  const name = adviser.name
  return {
    ...help,
    title: x.say('inv.adv.msg.title'),
    // D1 v66 3 c: « … qui conseille l'entité choisie. Vos collègues de l'équipe le voient. »
    lead: x.say(
      adviser.team && adviser.only
        ? elided(adviser.firm)
          ? 'inv.adv.msg.lead.one.vowel'
          : 'inv.adv.msg.lead.one'
        : adviser.team
          ? elided(adviser.firm)
            ? 'inv.adv.msg.lead.entity.vowel'
            : 'inv.adv.msg.lead.entity'
          : elided(adviser.firm)
            ? 'inv.adv.msg.lead.vowel'
            : 'inv.adv.msg.lead',
      {
        name,
        firm: adviser.firm,
        entity: adviser.only ?? '',
      },
    ),
    subject: x.say('inv.adv.msg.subject'),
    subjects: SUBJECTS.map((key) => ({
      key,
      label: x.say(`adviser_message.subject.${key}` as MessageKey),
    })),
    placeholder: x.say('inv.adv.msg.placeholder'),
    // D1 suite v66 draws no « Tous les champs sont obligatoires… » line.
    fieldsNote: false,
    sendTo: x.say('inv.adv.msg.send'),
    downTitle: x.say('inv.adv.msg.down.title'),
    cappedBody: x.say('inv.adv.msg.capped.body'),
    cappedReason: x.say('inv.adv.msg.capped.reason'),
    errorSubject: x.say('inv.adv.msg.error.subject'),
    sentTitle: x.say('inv.adv.msg.sent.title'),
    // The adviser the form names when it is sent, a new one after « changed » (4 a).
    sentBody: x.say('inv.adv.msg.sent.body'),
    sentOn: x.say('inv.adv.msg.sent.on'),
    to: x.say('inv.adv.msg.to'),
    seeAll: { label: x.say('inv.adv.msg.see_all'), href: '/profil/conseiller' },
    again: x.say('inv.adv.msg.again'),
    goneTitle: x.say('inv.adv.msg.gone.title', { name }),
    goneBody: x.say('inv.adv.msg.gone.body', { date: today }),
    goneAction: { label: x.say('inv.adv.msg.gone.action'), href: '/profil/aide' },
    goneReason: x.say('inv.adv.msg.gone.reason', { name }),
    changedTitle: x.say('inv.adv.msg.changed.title'),
    changedTitleFirm: x.say('inv.adv.msg.changed.title.firm'),
    changedTitleFirmVowel: x.say('inv.adv.msg.changed.title.firm.vowel'),
    changedBody: x.say('inv.adv.msg.changed.body'),
  }
}
