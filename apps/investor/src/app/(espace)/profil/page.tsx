import { COUNTRIES, countryOf } from '@1vest/places'
import { SIGNOUT_HREF, SWITCH_HREF } from '@1vest/portal/server'
import { Avatar, ButtonLink, Icon, KeyValue, List, ListItem, PageColumns } from '@1vest/ui'
import type { ReactNode } from 'react'
import { CompaniesSection } from '@/components/company-lines'
import { ContactChange } from '@/components/contact-change'
import { EmailAccount, EmailCard, EmailChanged } from '@/components/email-change'
import { readMyCompanies } from '@/lib/company-file-read'
import { api, holderId, holderRole } from '@/lib/core'
import { dossierOf, heldByOnevest } from '@/lib/dossier'
import { arrivingOf, offersContactChange } from '@/lib/dossier-edits'
import { dataOf } from '@/lib/file-step'
import { type ProfileCard, profileOf } from '@/lib/profile'
import { updatesHerself } from '@/lib/sign-suspended'
import { sayer } from '@/lib/text'
import { askEmailCode, confirmEmail } from './actions'
import { declareChange, savePhone } from './dossier/mise-a-jour/actions'

/** Today in Paris, as `YYYY-MM-DD`: the day a piece is said to expire soon, or an address changed. */
const todayInParis = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())

/**
 * A read-only card of the profile (D1 v219 `Profil`): its lines, a sentence and one action; or,
 * while 1vest holds the file, the sentence that says when it changes, and no action (`held`, D1
 * suite v12 `DossierRevueAppels`).
 */
function Card({
  id,
  title,
  card,
  foot,
  action,
  held,
}: {
  id: string
  title: string
  card: ProfileCard
  foot: string
  action: ReactNode
  held?: string | undefined
}) {
  return (
    <section className="iv-box iv-confirm" aria-labelledby={id}>
      <div className="iv-box__head">
        <h3 className="iv-box__title" id={id}>
          {title}
        </h3>
        <span className={`iv-badge iv-badge--${card.status.tone}`}>{card.status.label}</span>
      </div>
      <KeyValue items={card.items} />
      <div className="iv-box__foot">
        {held ? (
          <p className="iv-confirm__done inv-foot-text">
            <Icon name="hourglass" />
            {held}
          </p>
        ) : (
          <>
            <p className="iv-t-footnote iv-muted inv-foot-text">{foot}</p>
            {action}
          </>
        )}
      </div>
    </section>
  )
}

/**
 * INV-100 « Profil » (D1 v219 `Profil`, `MProfil`; v222 the change of e-mail; v224 `ProfilDemo`):
 * who she is, read on her file, her contact details, the address she signs in with, and the
 * pages of her space. Her identity changes with a new piece, her address with a code sent to the
 * new one. Her contact details change by « Modifier vos coordonnées » (D1 v228
 * `ProfilCoordonnees`) once her file is approved: a new address or country opens INV-106, the
 * phone alone is saved there; an update already open is reached by its own page.
 */
export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  // From INV-101's « Modifier » on the address or the country (#920 lot 5): the change, open.
  const arriving = arrivingOf(await searchParams)
  const x = await sayer()
  const [holder, me, preferences, companies] = await Promise.all([
    holderId(),
    api.me(),
    api.preferences(),
    readMyCompanies(),
  ])
  const [owner, file] = holder ? await Promise.all([api.holder(holder), api.file(holder)]) : []
  const documents = holder && file ? await api.documents(holder) : []
  const today = todayInParis()
  const dossier = file ? dossierOf(file, documents, x, today, null, me?.user.id ?? null) : null
  const p = profileOf(owner ?? null, me?.user.displayName ?? '', file ?? null, dossier, x)
  const email = owner?.person?.email ?? ''
  const demo = preferences?.demoProfile ?? false

  // « Modifier vos coordonnées »: a file approved, with no update open (one open has its page), to
  // the holder in person, as `core` takes a declaration (#920 lot 5).
  const herself = updatesHerself(owner, await holderRole())
  const contact = dataOf(file?.blocks, 'contact')
  const home = (contact.address as { country?: unknown } | undefined)?.country
  const names = x.l === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  const countries = COUNTRIES.map((c) => ({
    value: c.iso2,
    label: names?.of(c.iso2) ?? countryOf(c.iso2)?.name ?? c.iso2,
  }))
  // 1vest holds the file: her contact details wait for the end of the review, which a sentence
  // says in place of « Modifier » (D1 suite v12 `DossierRevueAppels`, #963). Refused, the file no
  // longer changes (v12 `DossierEnRevue`).
  const held = file ? heldByOnevest(file) : null
  const contactHeld = !file
    ? undefined
    : held === 'rejected'
      ? x.say('inv.profile.contact.held.rejected')
      : held && file.submittedAt
        ? x.say('inv.profile.contact.held', { date: x.day(file.submittedAt) })
        : held
          ? x.say('inv.profile.contact.held.undated')
          : undefined
  const contactAction =
    file && offersContactChange(file, herself) ? (
      <ContactChange
        current={typeof home === 'string' ? home : null}
        phone={typeof contact.phone === 'string' ? contact.phone : ''}
        countries={countries}
        declare={declareChange.bind(null, file.id)}
        savePhone={savePhone.bind(null, file.id)}
        update="/profil/dossier/mise-a-jour"
        openOnArrival={arriving}
        texts={{
          edit: x.say('ui.edit'),
          title: x.say('inv.change.title'),
          legend: x.say('inv.change.legend'),
          address: x.say('inv.change.address'),
          addressDesc: x.say('inv.change.address.desc'),
          country: x.say('inv.change.country'),
          countryDesc: x.say('inv.change.country.desc'),
          where: x.say('inv.change.where'),
          whereHelp: x.say('inv.change.where.help'),
          whereSame: x.say('inv.change.where.same'),
          wherePick: x.say('inv.change.where.pick'),
          phone: x.say('inv.change.phone'),
          phoneDesc: x.say('inv.change.phone.desc'),
          phoneField: x.say('inv.change.phone.field'),
          phoneInvalid: x.say('inv.change.phone.invalid'),
          note: x.say('inv.change.note'),
          cancel: x.say('ui.cancel'),
          next: x.say('inv.change.continue'),
          failed: x.say('inv.change.failed'),
          phoneDone: x.say('inv.change.phone.done'),
        }}
        locale={x.l}
      />
    ) : (
      <ButtonLink
        href={file?.update ? '/profil/dossier/mise-a-jour' : '/profil/dossier'}
        variant="tertiary"
        size="sm"
      >
        {x.say('ui.edit')}
      </ButtonLink>
    )

  const space = (
    <List>
      {/* No file of her own (an LP team's member): no line to a page that would be a 404. */}
      {file && (
        <ListItem
          href="/profil/dossier"
          icon="id-card"
          title={x.say('inv.profile.space.dossier')}
          meta={p.space.dossier || undefined}
        />
      )}
      <ListItem
        href="/profil/conseiller"
        icon="person"
        title={x.say('inv.profile.space.adviser')}
        meta={p.space.adviser}
      />
      <ListItem
        href="/profil/securite"
        icon="shield-check"
        title={x.say('inv.profile.space.security')}
        meta={x.say('inv.profile.space.security.value')}
      />
      <ListItem
        href="/profil/informations-legales"
        icon="gavel"
        title={x.say('inv.profile.space.legal')}
        meta={x.say('inv.profile.space.legal.value')}
      />
      <ListItem
        href="/profil/aide"
        icon="help"
        title={x.say('inv.help.row')}
        meta={x.say('inv.help.row.value')}
      />
    </List>
  )

  const cards = (
    <section className="inv-stack inv-gap16" aria-labelledby="h-info">
      <h2 className="iv-t-title-3 inv-profile__h" id="h-info">
        {x.say('inv.profile.info')}
      </h2>
      {p.identity && (
        <Card
          id="c-identity"
          title={x.say('inv.profile.identity')}
          card={p.identity}
          foot={p.identity.foot}
          action={
            // Straight to the identity card of INV-101, whose « Remplacer la pièce » is one click.
            <ButtonLink href="/profil/dossier#c-identity" variant="tertiary" size="sm">
              {x.say('inv.profile.identity.see')}
            </ButtonLink>
          }
        />
      )}
      {p.contact && (
        <Card
          id="c-contact"
          title={x.say('inv.profile.contact')}
          card={p.contact}
          foot={x.say('inv.profile.contact.foot')}
          action={contactAction}
          held={contactHeld}
        />
      )}
      {email && (
        <EmailCard
          demo={demo}
          texts={{
            title: x.say('inv.profile.login'),
            label: x.say('inv.profile.login.email'),
            mark: x.say('inv.profile.login.mark'),
            changedOn: x.say('inv.profile.login.changed', { date: x.day(today) }),
            foot: x.say('inv.profile.login.foot'),
            change: x.say('inv.profile.login.change'),
            demo: {
              mark: x.say('inv.profile.login.demo'),
              note: x.say('inv.profile.login.demo.note'),
            },
            dialog: {
              title: x.say('inv.email.title'),
              current: x.say('inv.email.current'),
              field: x.say('inv.email.field'),
              help: x.say('inv.email.field.help'),
              note: x.say('inv.email.note'),
              ask: x.say('inv.email.ask'),
              cancel: x.say('ui.cancel'),
              sent: x.say('inv.email.sent'),
              edit: x.say('inv.email.edit'),
              code: x.say('inv.email.code'),
              hint: x.say('inv.email.code.hint'),
              resend: x.say('inv.recap.code.resend'),
              spam: x.say('inv.email.spam'),
              confirm: x.say('inv.email.confirm'),
              back: x.say('inv.email.back'),
              errors: {
                invalid: x.say('inv.email.error.invalid'),
                same: x.say('inv.email.error.same'),
                taken: x.say('inv.email.error.taken'),
              },
              limits: {
                hour: {
                  title: x.say('inv.email.limit.hour.title'),
                  body: x.say('inv.email.limit.hour'),
                },
                today: {
                  title: x.say('inv.email.limit.today.title'),
                  body: x.say('inv.email.limit.today'),
                },
              },
              wrong: {
                one: x.say('inv.recap.code.wrong.one'),
                other: x.say('inv.recap.code.wrong.other'),
              },
              attempts: {
                title: x.say('inv.recap.code.attempts.title'),
                body: x.say('inv.email.attempts'),
              },
              expired: {
                title: x.say('inv.recap.code.expired.title'),
                body: x.say('inv.recap.code.expired'),
              },
              failed: x.say('inv.email.failed'),
              confirmFailed: x.say('inv.email.confirm.failed'),
            },
            done: {
              title: x.say('inv.email.done.title'),
              body: x.say('inv.email.done.body'),
            },
          }}
          actions={{ ask: askEmailCode, confirm: confirmEmail }}
          locale={x.l}
        />
      )}
    </section>
  )

  return (
    <EmailAccount email={email}>
      <div className="inv-stack inv-gap24 inv-profile">
        <EmailChanged
          texts={{ title: x.say('inv.email.done.title'), body: x.say('inv.email.done.body') }}
          locale={x.l}
        />
        <div className="inv-profile__who">
          <Avatar name={p.name} size="lg" decorative />
          <span className="inv-profile__name">
            <span className="iv-t-title-3">{p.name}</span>
            {p.subtitle && <span className="iv-t-footnote iv-muted">{p.subtitle}</span>}
          </span>
        </div>
        {/* At 390 px the list comes first, then the cards, then the profile and the exit (MProfil). */}
        <CompaniesSection companies={companies} x={x} where="narrow" />
        <div className="inv-narrow-only">{space}</div>
        <PageColumns
          sideWidth="360px"
          stay
          main={cards}
          side={
            <div className="inv-stack inv-gap24">
              {/* « Vos sociétés », above « Votre espace » (D1 (suite) v64 1 b). */}
              <CompaniesSection companies={companies} x={x} where="wide" />
              <section className="inv-stack inv-gap12 inv-wide-only" aria-labelledby="h-space">
                <h2 className="iv-t-title-3" id="h-space">
                  {x.say('inv.profile.space')}
                </h2>
                {space}
              </section>
            </div>
          }
        />
        <div className="inv-narrow-only">
          <List>
            <ListItem
              href={SWITCH_HREF}
              icon="swap"
              title={x.say('inv.profile.switch')}
              meta={x.say('inv.profile.switch.value')}
            />
            <ListItem
              href={SIGNOUT_HREF}
              icon="logout"
              title={x.say('inv.profile.signout')}
              trail={false}
            />
          </List>
        </div>
      </div>
    </EmailAccount>
  )
}
