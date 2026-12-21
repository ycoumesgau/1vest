import { useId } from 'react'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import { initials } from '../helpers'

/**
 * ContactCard (D0 v46): « Votre contact 1vest », the account manager of a client group, for
 * the teams of an LP (INV-70, the institutional home, the help of the subscription journey) and
 * as a preview in the back office (BO-32). Not AdviserCard: no firm colour, no buttons; the
 * address and the number are written out, since a team copies them, each a link named in full
 * (« Écrire à … : »), the address breaking before « @ » only. No field, no photo. Without a
 * contact (`contact` left out) the card says, in the back office only, that the client does not
 * see it: a client screen leaves the card out. `plain` drops its ground and shadow, in a help
 * block or a panel; `level` follows the page (an `h4` under the title of a block). Invented
 * people only, visibly fictitious.
 */
export function ContactCard({
  contact,
  plain,
  level = 3,
  title,
  locale,
}: {
  contact?: {
    name: string
    /** « Relations investisseurs ». */
    role: string
    email: string
    /** As written: « 01 00 00 00 17 »; empty, no phone line. */
    phone: string
    /** For the link: « +33100000017 ». */
    tel: string
  }
  plain?: boolean
  level?: 3 | 4
  /** The block's own question in place of « Votre contact 1vest » (D1 v269 `AssembleesVotes`). */
  title?: string
} & WithLocale) {
  const id = useId()
  const Heading = level === 4 ? 'h4' : 'h3'
  const at = contact ? contact.email.indexOf('@') : -1
  return (
    <section className={cx('iv-contact', plain && 'iv-contact--plain')} aria-labelledby={id}>
      <Heading className="iv-contact__title" id={id}>
        {title ?? tx('ui.contact.title', locale)}
      </Heading>
      {contact ? (
        <>
          <div className="iv-contact__who">
            {/* Avatar's markup, decorative: this module stays a server one. */}
            <span className="iv-avatar" aria-hidden="true">
              {initials(contact.name)}
            </span>
            <span>
              <span className="iv-contact__name">{contact.name}</span>
              <span className="iv-contact__fn">{contact.role}</span>
            </span>
          </div>
          <ul className="iv-contact__lines">
            <li>
              <a href={`mailto:${contact.email}`}>
                <Icon name="mail" size="sm" />
                <span>
                  <span className="iv-sr">
                    {fill(tx('ui.contact.mail', locale), { name: contact.name })}
                  </span>
                  {at > 0 ? (
                    <>
                      {contact.email.slice(0, at)}
                      <wbr />
                      {contact.email.slice(at)}
                    </>
                  ) : (
                    contact.email
                  )}
                </span>
              </a>
            </li>
            {/* No phone, no line (D3 v240 `BO-32-contact-etats` 5). */}
            {contact.phone && (
              <li>
                <a href={`tel:${contact.tel}`}>
                  <Icon name="call" size="sm" />
                  <span>
                    <span className="iv-sr">
                      {fill(tx('ui.contact.call', locale), { name: contact.name })}
                    </span>
                    {contact.phone}
                  </span>
                </a>
              </li>
            )}
          </ul>
        </>
      ) : (
        <p className="iv-contact__none">{tx('ui.contact.none', locale)}</p>
      )}
    </section>
  )
}
