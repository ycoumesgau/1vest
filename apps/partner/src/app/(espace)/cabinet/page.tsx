import './cabinet.css'
import type { Locale, MessageKey } from '@1vest/i18n'
import { core } from '@1vest/portal/server'
import { Badge, KeyValue, Note } from '@1vest/ui'
import { notFound } from 'next/navigation'
import { FirmFields, FirmTabs, type Gender, Team } from '../../../components/firm'
import { Agreement } from '../../../components/firm-agreement'
import { FirmAttestations } from '../../../components/firm-attestations'
import { Billing } from '../../../components/firm-billing'
import { type FirmView, partner } from '../../../lib/core'
import { say } from '../../../lib/format'
import { session } from '../../../lib/session'

/**
 * PAR-60 « Cabinet » (D2 v144 « PAR-60 », « PAR-60 · États »; v145 « PAR-60 · Équipe, états »,
 * « PAR-60-conseiller »): the firm as its head keeps it (its mentions and contact details saved
 * as each field is left, its team, the invitations, a member's removal), or, for an adviser,
 * the same read only. « Facturation » and « Attestations annuelles » (lot 8, #148) are the
 * head's.
 */
export default async function Firm() {
  const { locale } = await session()
  const [firm, profiles, attestations] = await Promise.all([
    partner.firm(),
    core.profiles('partner'),
    partner.attestations(),
  ])
  if (!firm) notFound()
  // The civility of the demonstration's advisers words their role; another account is « m ».
  const genders: Record<string, Gender> = Object.fromEntries(
    (profiles.body.items ?? []).map((p) => [p.userId, p.civility === 'Mme' ? 'f' : 'm']),
  )
  const head = firm.role === 'firm_admin'
  const me = firm.team.find((m) => m.me)
  const g = (me && genders[me.userId]) ?? 'm'

  return (
    <div className="iv-vstack par-page par-firm">
      <div className="par-head">
        <p className="iv-t-body iv-muted">
          {say(`partner.firm.lead.${firm.role}.${g}` as MessageKey, locale, {
            firm: firm.legalName,
          })}
        </p>
      </div>
      {head ? (
        <FirmTabs locale={locale} />
      ) : (
        <HeldBy firm={firm} genders={genders} locale={locale} />
      )}
      <div className="par-firm__grid">
        <Identity firm={firm} locale={locale} />
        <Agreement firm={firm} head={head} genders={genders} locale={locale} />
        {head ? (
          <>
            <FirmFields
              id="par-firm-regulatory"
              title="partner.firm.regulatory"
              note="partner.firm.regulatory.note"
              fields={[
                {
                  field: 'regulatoryStatus',
                  label: 'partner.firm.regulatory.status',
                  value: firm.regulatory.status,
                },
                {
                  field: 'regulatoryNumber',
                  label: 'partner.firm.regulatory.number',
                  value: firm.regulatory.number,
                  fictitious: true,
                },
                {
                  field: 'professionalAssociation',
                  label: 'partner.firm.regulatory.association',
                  value: firm.regulatory.association,
                  placeholder: 'partner.firm.regulatory.association.placeholder',
                },
              ]}
              locale={locale}
            />
            <FirmFields
              id="par-firm-contact"
              title="partner.firm.contact"
              fields={[
                {
                  field: 'address',
                  label: 'partner.firm.contact.address',
                  value: firm.contact.address,
                },
                {
                  field: 'phone',
                  label: 'partner.firm.contact.phone',
                  value: firm.contact.phone,
                  type: 'tel',
                },
                {
                  field: 'website',
                  label: 'partner.firm.contact.website',
                  value: firm.contact.website,
                  type: 'url',
                },
              ]}
              locale={locale}
            />
          </>
        ) : (
          <>
            <ReadBox
              id="par-firm-regulatory"
              title="partner.firm.regulatory"
              items={[
                ['partner.firm.regulatory.status', firm.regulatory.status],
                [
                  'partner.firm.regulatory.number',
                  firm.regulatory.number &&
                    say('partner.firm.fictitious', locale, { value: firm.regulatory.number }),
                ],
                [
                  'partner.firm.regulatory.association',
                  firm.regulatory.association ??
                    say('partner.firm.regulatory.association.placeholder', locale),
                ],
              ]}
              locale={locale}
            />
            <ReadBox
              id="par-firm-contact"
              title="partner.firm.contact"
              items={[
                ['partner.firm.contact.address', firm.contact.address],
                ['partner.firm.contact.phone', firm.contact.phone],
                ['partner.firm.contact.website', firm.contact.website],
              ]}
              locale={locale}
            />
          </>
        )}
      </div>
      {(firm.billing || attestations) && (
        <div className="par-firm__grid">
          {firm.billing && <Billing billing={firm.billing} locale={locale} />}
          {attestations && (
            <FirmAttestations
              list={attestations}
              agreementSince={firm.agreement?.signedOn ?? null}
              locale={locale}
            />
          )}
        </div>
      )}
      <Team firm={firm} genders={genders} locale={locale} />
      {/* D2 v145 state 1: beside a member invited during the demonstration, who may leave. */}
      {head &&
        firm.team.some((m) => m.demoProfile) &&
        firm.team.some((m) => !m.demoProfile && !m.me) && (
          <Note>{say('partner.firm.team.demo_note', locale)}</Note>
        )}
    </div>
  )
}

/** « Les informations du cabinet sont tenues par Nadia Ferrand, dirigeante du cabinet. » */
function HeldBy({
  firm,
  genders,
  locale,
}: {
  firm: FirmView
  genders: Record<string, Gender>
  locale: Locale
}) {
  const head = firm.team.find((m) => m.role === 'firm_admin')
  if (!head) return null
  const g = genders[head.userId] ?? 'm'
  const role = say(`partner.firm.role.firm_admin.${g}` as MessageKey, locale)
  return (
    <Note>
      {say('partner.firm.held', locale, {
        head: head.name,
        role: locale === 'fr' ? role.charAt(0).toLowerCase() + role.slice(1) : role.toLowerCase(),
        pronoun: say(`partner.firm.held.pronoun.${g}` as MessageKey, locale),
      })}
    </Note>
  )
}

function Identity({ firm, locale }: { firm: FirmView; locale: Locale }) {
  return (
    <section className="iv-box" aria-labelledby="par-firm-identity">
      <div className="iv-box__head">
        <h2 id="par-firm-identity" className="iv-box__title">
          {say('partner.firm.identity', locale)}
        </h2>
        <Badge tone="plain">{say('partner.firm.identity.badge', locale)}</Badge>
      </div>
      <KeyValue
        items={[
          { label: say('partner.firm.legal_name', locale), value: firm.legalName },
          ...(firm.registrationNumber
            ? [
                {
                  label: say('partner.firm.siren', locale),
                  value: say('partner.firm.fictitious', locale, {
                    value: firm.registrationNumber,
                  }),
                },
              ]
            : []),
        ]}
      />
    </section>
  )
}

function ReadBox({
  id,
  title,
  items,
  locale,
}: {
  id: string
  title: MessageKey
  items: [MessageKey, string | null][]
  locale: Locale
}) {
  return (
    <section className="iv-box" aria-labelledby={id}>
      <div className="iv-box__head">
        <h2 id={id} className="iv-box__title">
          {say(title, locale)}
        </h2>
      </div>
      <KeyValue
        items={items.map(([label, value]) => ({
          label: say(label, locale),
          value: value ?? say('partner.firm.empty', locale),
        }))}
      />
    </section>
  )
}
