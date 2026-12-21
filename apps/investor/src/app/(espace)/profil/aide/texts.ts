import type { MessageKey } from '@1vest/i18n'
import type { Texts } from '@/lib/text'
import type { ContactTexts } from './contact-form'

/** v239 `AideContact`: a retail investor's subjects; `AideContactInstit`: an LP team's. */
const RETAIL = ['investor_file', 'subscription', 'portfolio_documents', 'space_access', 'other']
const LP = [
  'capital_call_or_distribution',
  'meeting_or_vote',
  'team_rights',
  'entity_file',
  'other',
]

/**
 * The subject chosen on arrival (`?sujet=`), when it is one of the form's: « Écrire à 1vest »
 * from INV-101 opens it on « Mon dossier » (D1 suite v11 `DossierEnRevue`, #938), for everyone,
 * LP teams included (v12): a team's file is an entity's, its own subject « Le dossier d'une
 * entité » (`AideContactInstit` lists no other).
 */
export const subjectOf = (sujet: unknown, lp: boolean): string | undefined => {
  const asked = lp && sujet === 'investor_file' ? 'entity_file' : sujet
  return typeof asked === 'string' && (lp ? LP : RETAIL).includes(asked) ? asked : undefined
}

/**
 * The form's texts. `only`: a reader of one entity, named under the title (D1 v280); `contact`:
 * the team's 1vest contact, named once the request is sent; `forwarded` false: an account born of
 * the sign-up, whose request is kept and reaches no one (D1 v281, #803 point 9).
 */
export function textsOf(
  x: Texts,
  lp: boolean,
  only: string | null,
  contact: string | null,
  forwarded: boolean,
): ContactTexts {
  return {
    title: x.say('inv.help.write.title'),
    lead: !forwarded
      ? x.say('inv.help.write.lead.trial')
      : only
        ? x.say('inv.help.write.lead.one', { name: only })
        : x.say(lp ? 'inv.help.write.lead.lp' : 'inv.help.write.lead'),
    onBehalf: x.say('inv.help.on_behalf'),
    groupDesc: x.say('inv.help.group.desc'),
    subject: x.say('inv.help.subject'),
    subjects: (lp ? LP : RETAIL).map((key) => ({
      key,
      label: x.say(`inv.help.subject.${key}` as MessageKey),
    })),
    message: x.say('inv.help.message'),
    placeholder: x.say('inv.help.message.placeholder'),
    attachment: x.say('inv.help.attachment'),
    attachmentSent: x.say('inv.help.attachment.sent'),
    none: x.say('inv.help.sent.none'),
    dropTitle: x.say('inv.help.drop.title'),
    dropHint: x.say('inv.help.drop.hint'),
    tooHeavy: x.say('inv.help.drop.too_heavy'),
    refused: x.say('inv.help.drop.refused'),
    nameTooLong: x.say('inv.help.drop.name_too_long'),
    chooseAnother: x.say('ui.file.choose_another'),
    size: x.say('inv.help.size'),
    progress: x.say('inv.help.drop.progress'),
    replace: x.say('inv.help.file.replace'),
    remove: x.say('inv.help.file.remove'),
    note: x.say(lp ? 'inv.help.note.lp' : 'inv.help.note'),
    send: x.say('inv.help.send'),
    sending: x.say('inv.help.sending'),
    retry: x.say('inv.help.retry'),
    sentTitle: x.say(forwarded ? 'inv.help.sent.title' : 'inv.help.sent.title.trial'),
    sentBody: !forwarded
      ? x.say('inv.help.sent.body.trial')
      : !lp
        ? x.say('inv.help.sent.body')
        : contact
          ? x.say('inv.help.sent.body.lp', { name: contact })
          : x.say('inv.help.sent.body.lp_unnamed'),
    reference: x.say('inv.help.sent.reference'),
    fictive: x.say('inv.help.sent.fictive'),
    sentOn: x.say(forwarded ? 'inv.help.sent.on' : 'inv.help.sent.on.trial'),
    sentAt: x.say('inv.help.sent.at'),
    again: x.say('inv.help.again'),
    downTitle: x.say('inv.help.down.title'),
    downBody: x.say('inv.help.down.body'),
    cappedBody: x.say('inv.help.capped.body'),
    errorSubject: x.say('inv.help.error.subject'),
    errorMessage: x.say('inv.help.error.message'),
    errorOnBehalf: x.say('inv.help.error.on_behalf'),
    tooLong: x.say('inv.help.error.too_long'),
    counter: x.say('inv.help.counter'),
  }
}

/**
 * The demonstration's caption under the form; none for an account born of the sign-up, whose
 * request reaches no follow-up tool (D1 v281, #803 point 9).
 */
export const demoOf = (x: Texts, forwarded: boolean) => (forwarded ? x.say('inv.help.demo') : null)
