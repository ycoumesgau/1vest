import type { MessageKey } from '@1vest/i18n'
import { type ContactCase, requestContact } from '@/components/contact-actions'
import type { ContactTexts } from '@/components/contact-request'
import type { StepContactProps } from '@/components/file/step-contact'
import type { FileStep } from './file-context'
import { dataOf } from './file-step'
import { masked, maskedPhone } from './mask'
import type { Texts } from './text'

/**
 * The texts every « Demander à être contactée » shares (D1 v211 `ContactEtats`): the form, the
 * request sent or still open; `.m` or `.f` by her civility. The title, the lead, the placeholder
 * and the caption are the screen's own.
 */
export function contactTexts(
  x: Texts,
  g: 'm' | 'f',
): Omit<ContactTexts, 'title' | 'lead' | 'placeholder' | 'caption'> {
  const say = (key: string) => x.say(key as MessageKey)
  return {
    message: x.say('inv.contact.message'),
    how: say(`inv.contact.how.${g}`),
    email: x.say('inv.contact.email'),
    phone: x.say('inv.contact.phone'),
    ask: say(`inv.contact.ask.${g}`),
    kept: x.say('inv.contact.kept'),
    sent: x.say('inv.contact.sent'),
    open: x.say('inv.contact.open'),
    when: x.say('inv.contact.when'),
    reaches: x.say('inv.contact.reaches'),
    willReach: say(`inv.contact.will_reach.${g}`),
    by: { email: x.say('inv.contact.by.email'), phone: x.say('inv.contact.by.phone') },
    to: { email: x.say('inv.contact.to.email'), phone: x.say('inv.contact.to.phone') },
    again: x.say('inv.contact.again'),
    failed: x.say('inv.contact.failed'),
    noPhone: x.say('inv.contact.no_phone'),
  }
}

/**
 * Her request from a step of the file, for one case (D1 v212 `ResidenceFiscaleEtatsUnisContact`,
 * v214 `IdentiteMineure`, `IdentiteEtatsUnis`, `BanqueHorsUe`): her masked address and phone, the
 * request still open, and the form « Être contactée ». None without the holder's record.
 */
export function stepContact(
  x: Texts,
  g: 'm' | 'f',
  { owner, holder, file }: Pick<FileStep, 'owner' | 'holder' | 'file'>,
  kind: ContactCase,
): StepContactProps | undefined {
  if (!owner) return undefined
  const say = (key: string) => x.say(key as MessageKey)
  const phone =
    (dataOf(file.blocks, 'contact').phone as string | undefined) ?? owner.person?.phone ?? null
  return {
    email: owner.person?.email ? masked(owner.person.email) : '',
    phone: phone ? maskedPhone(phone) || null : null,
    open: owner.contactRequest ?? null,
    ask: requestContact.bind(null, holder, kind),
    texts: {
      ...contactTexts(x, g),
      title: say(`inv.contact.us.title.${g}`),
      placeholder: x.say('inv.assist.placeholder'),
      caption: x.say('inv.contact.us.caption'),
    },
  }
}
