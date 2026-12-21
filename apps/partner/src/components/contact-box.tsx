import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { ButtonLink, Icon, KeyValue } from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import type { ClientContact } from '../lib/core'
import { clock, day, say } from '../lib/format'
import { invitationTexts } from '../lib/invite-texts'
import { ofName } from '../lib/updates'
import { ResendInvitation } from './contact-resend'
import { ContactClient, type ContactTexts, InviteClient, RemindFeedback } from './updates'
import './contact-box.css'

/**
 * The title a legal representative holds by the company's legal form (Code de commerce: an SAS's
 * président, L227-6; a SARL's gérant, L223-18; an SA's directeur général, L225-56); none for a
 * form not listed.
 */
const TITLES: Record<string, 'president' | 'manager' | 'ceo'> = {
  SAS: 'president',
  SASU: 'president',
  SARL: 'manager',
  EURL: 'manager',
  SNC: 'manager',
  SC: 'manager',
  SCI: 'manager',
  SA: 'ceo',
}

/**
 * An address breaks after its « @ » when the short column cannot hold it whole, never at a hyphen
 * of its domain: each part keeps together while it fits (D2 v178 15 a draws it on one line).
 */
function Address({ email }: { email: string }) {
  const at = email.lastIndexOf('@')
  if (at <= 0) return email
  return (
    <>
      <span className="par-contact__part">{email.slice(0, at + 1)}</span>
      <wbr />
      <span className="par-contact__part">{email.slice(at + 1)}</span>
    </>
  )
}

/**
 * PAR-21's « Contact » block (D2 v177 `PAR-26-suite` state 14, v178 state 15): the client's e-mail,
 * phone and client space, or for a company those of its legal representative, named first with a
 * link to their file. While nobody signs in, the adviser adds or corrects them (« Modifier »,
 * « Ajouter » beside « Aucun »: the dialog of state 13) and sends the invitation again by PAR-26's
 * 48 hours; once someone does, the block is read only, the lock line says why. A company with no
 * validated representative says so, and who its file designates.
 */
export function ContactBox({
  holderId,
  contact,
  female,
  company,
  adviser,
  locale,
}: {
  holderId: string
  contact: ClientContact
  /** The client in person's gender; a company's representative's is read from the contact. */
  female: boolean
  /** A company's file: its legal representative's details (v178 15 c, 15 d). */
  company: boolean
  /** Who signs the invitation's proposed message (« Inviter … », 16 b). */
  adviser: string
  locale: Locale
}) {
  const person = contact.person
  const name = person?.name ?? ''
  // The person reached: their civility genders the block, the holder's when none is read.
  const her = person?.civility ? person.civility === 'Mme' : female
  // The dialogs of state 16 (D2 v179): « Modifier » the two fields (16 a), « Ajouter » on the
  // E-mail row the e-mail alone (state 13), on the Téléphone row the phone alone (16 c).
  const errors = {
    format: t('partner.updates.contact.error.format', locale),
    taken: t('partner.updates.contact.error.taken', locale),
    unusable: t('partner.updates.contact.error.unusable', locale),
    phone: t('partner.updates.contact.error.phone', locale),
    required: t('partner.updates.contact.error.required', locale),
    own: t('partner.updates.contact.error.own', locale),
    changed: t('partner.updates.contact.error.changed', locale),
    failed: t('partner.updates.contact.error.failed', locale),
  }
  const of = { name, of: ofName(name) }
  // « Inviter » after an e-mail saved, whatever the file asks (16 b, 17 a).
  const invite = contact.invite ? t('partner.updates.contact.invite', locale) : null
  // An invitation sent: a new address cancels it, the banner says so first (16 a, 16 b).
  const invited =
    contact.space === 'invited' && contact.invitedAt && person?.email
      ? {
          title: say('partner.client.contact.cancels.title', locale, {
            date: day(contact.invitedAt, locale),
          }),
          text: say('partner.client.contact.cancels', locale, { email: person.email }),
          email: person.email,
          saved: say('partner.client.contact.saved.cancelled', locale, {
            date: day(contact.invitedAt, locale),
          }),
        }
      : undefined
  const email = {
    label: t('partner.updates.contact.email', locale),
    help: t('partner.updates.contact.email.help', locale),
  }
  const phone = { label: t('partner.updates.contact.phone', locale) }
  // « Modifier » draws no help under the e-mail (16 a); « Ajouter » keeps state 13's.
  const common = {
    cancel: t('partner.updates.contact.cancel', locale),
    invite,
    confirmPhone: true,
    errors,
  }
  const dialogs: Record<'edit' | 'email' | 'phone', ContactTexts> = {
    edit: {
      ...common,
      label: t('partner.client.contact.edit', locale),
      title: say('partner.client.contact.edit.title', locale, of),
      intro: t(
        her ? 'partner.client.contact.edit.intro.f' : 'partner.client.contact.edit.intro',
        locale,
      ),
      email: { label: email.label },
      phone,
      save: t('partner.updates.contact.save.both', locale),
      saved: say('partner.updates.contact.saved.both', locale, of),
      ...(invited ? { invited } : {}),
      empty: {
        email: t('partner.client.contact.error.empty.email', locale),
        phone: t('partner.client.contact.error.empty.phone', locale),
      },
    },
    email: {
      ...common,
      label: t('partner.client.contact.add', locale),
      title: say('partner.updates.contact.title.email', locale, of),
      intro: t(her ? 'partner.updates.contact.intro.f' : 'partner.updates.contact.intro', locale),
      email,
      phone: null,
      save: t('partner.updates.contact.save.email', locale),
      saved: say('partner.updates.contact.saved.email', locale, of),
    },
    phone: {
      ...common,
      label: t('partner.client.contact.add', locale),
      title: say('partner.client.contact.phone.title', locale, of),
      intro: t('partner.client.contact.phone.intro', locale),
      email: null,
      phone,
      save: t('partner.client.contact.phone.save', locale),
      missing: t('partner.client.contact.phone.missing', locale),
      saved: say('partner.client.contact.phone.saved', locale, of),
    },
  }
  const editable = contact.editable && !!person
  const initial = { email: person?.email ?? null, phone: person?.phone ?? null }
  const none = <span className="iv-muted">{t('partner.client.contact.none', locale)}</span>
  const missing = (fields: 'email' | 'phone'): ReactNode =>
    editable ? (
      <>
        {none}
        {' · '}
        <ContactClient
          holderId={holderId}
          trigger="link"
          initial={initial}
          texts={dialogs[fields]}
          locale={locale}
        />
      </>
    ) : (
      none
    )
  const space =
    contact.space === 'active'
      ? contact.lastSignInAt
        ? say('partner.client.contact.space.active.since', locale, {
            date: day(contact.lastSignInAt, locale),
          })
        : t('partner.client.contact.space.active', locale)
      : contact.space === 'invited' && contact.invitedAt
        ? say(
            her ? 'partner.client.contact.space.invited.f' : 'partner.client.contact.space.invited',
            locale,
            { date: day(contact.invitedAt, locale) },
          )
        : t(
            her
              ? 'partner.client.contact.space.not_invited.f'
              : 'partner.client.contact.space.not_invited',
            locale,
          )
  // « Olivier Santerre, président »: the title its legal form gives a legal representative.
  const title =
    contact.for?.role === 'legal_representative' && contact.for.legalForm
      ? TITLES[contact.for.legalForm.toUpperCase()]
      : undefined
  const named = person ? (
    <>
      {person.holderId ? (
        <NextLink className="iv-link" href={`/clients/${person.holderId}`}>
          {name}
        </NextLink>
      ) : (
        name
      )}
      {title &&
        `, ${t(`partner.client.contact.title.${title}${her ? '.f' : ''}` as MessageKey, locale)}`}
    </>
  ) : null
  const subtitle =
    company || contact.for
      ? t(
          contact.for?.role === 'authorised_signatory'
            ? 'partner.client.contact.of.signatory'
            : 'partner.client.contact.of.rep',
          locale,
        )
      : null
  return (
    // Its toasts (« Nouvel e-mail enregistré. … », « Inviter ») and the invitation's banner.
    <RemindFeedback locale={locale}>
      <section className="iv-box par-contact" aria-labelledby="contact">
        <div className="iv-box__head">
          <div className="par-contact__head">
            <h2 id="contact" className="iv-box__title">
              {t('partner.client.contact', locale)}
            </h2>
            {subtitle && <span className="iv-t-footnote iv-muted">{subtitle}</span>}
          </div>
          {editable && (
            <ContactClient
              holderId={holderId}
              trigger="edit"
              initial={initial}
              texts={dialogs.edit}
              locale={locale}
            />
          )}
        </div>
        {!person ? (
          contact.pending ? (
            // Designated and not yet validated: no details, no button (v178 15 d).
            <p className="iv-t-body">
              {say(
                contact.pending.civility === 'Mme'
                  ? 'partner.client.contact.pending.f'
                  : 'partner.client.contact.pending',
                locale,
                {
                  name: contact.pending.name,
                  date: day(contact.pending.designatedOn, locale),
                },
              )}
            </p>
          ) : (
            <>
              <p className="iv-t-body">{t('partner.client.contact.nobody', locale)}</p>
              <p className="iv-t-footnote iv-muted par-contact__nobody">
                {t('partner.client.contact.nobody.help', locale)}
              </p>
              <ButtonLink
                variant="secondary"
                size="sm"
                href={`/clients/${holderId}/dossier`}
                as={NextLink}
              >
                {t('partner.client.contact.complete', locale)}
              </ButtonLink>
            </>
          )
        ) : (
          <>
            <KeyValue
              items={[
                ...(contact.for
                  ? [{ key: 'name', label: t('partner.client.contact.name', locale), value: named }]
                  : []),
                {
                  key: 'email',
                  label: t('partner.client.contact.email', locale),
                  value: person.email ? <Address email={person.email} /> : missing('email'),
                },
                {
                  key: 'phone',
                  label: t('partner.client.contact.phone', locale),
                  value: person.phone ? (
                    // A link at 390 px only (15 e); the text at 1280 (15 a).
                    <>
                      <span className="par-contact__phone">{person.phone}</span>
                      <a
                        className="iv-link par-contact__tel"
                        href={`tel:${person.phone.replace(/\s/g, '')}`}
                      >
                        {person.phone}
                      </a>
                    </>
                  ) : (
                    missing('phone')
                  ),
                },
                { key: 'space', label: t('partner.client.contact.space', locale), value: space },
              ]}
            />
            {contact.space === 'invited' && editable && (
              <ResendInvitation
                holderId={holderId}
                texts={{
                  label: t('partner.client.contact.resend', locale),
                  held: contact.resendAt
                    ? say('partner.updates.remind.from', locale, {
                        date: day(contact.resendAt, locale),
                        time: clock(contact.resendAt, locale),
                      })
                    : null,
                  sent: t('partner.client.contact.resend.sent', locale),
                  failed: t('partner.client.contact.resend.failed', locale),
                }}
                locale={locale}
              />
            )}
            {/* « Inviter … » in place of « Renvoyer » once a new address cancelled the invitation,
              or for a client never invited, whether anything is due or not (D2 v179 16 b, v181
              17 a); the dialog of PAR-26's states 10 and 14, its text by the file (17 b, 17 c),
              which the toast's « Inviter » opens too. */}
            {contact.space === 'not_invited' && editable && person.email && contact.invite && (
              <div className="par-contact__resend">
                <InviteClient
                  holderId={holderId}
                  icon="send"
                  texts={invitationTexts({
                    name,
                    female: her,
                    email: person.email,
                    lastName: person.lastName,
                    firm: contact.firm,
                    rep: contact.for
                      ? { company: contact.for.company ?? '', role: contact.for.role }
                      : null,
                    adviser,
                    errors,
                    locale,
                    about: contact.invite,
                  })}
                  locale={locale}
                />
              </div>
            )}
            {/* The lock line once the person signs in (v178 rules); an adviser who may not fill
              the file reads the block without it. */}
            {!contact.editable && contact.account && (
              <p className="iv-t-footnote iv-muted par-contact__lock">
                <Icon name="lock" size="sm" />
                <span>
                  {contact.for
                    ? say('partner.client.contact.readonly.rep', locale, { name })
                    : t(
                        her
                          ? 'partner.client.contact.readonly.f'
                          : 'partner.client.contact.readonly',
                        locale,
                      )}
                </span>
              </p>
            )}
          </>
        )}
      </section>
    </RemindFeedback>
  )
}
