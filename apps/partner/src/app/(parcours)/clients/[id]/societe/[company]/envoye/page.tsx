import { t } from '@1vest/i18n'
import { ButtonLink, Outcome, StatusTimeline } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { CompanyBanner } from '../../../../../../../components/company-banner'
import { CompanySentShell } from '../../../../../../../components/company-sent-shell'
import { companies } from '../../../../../../../lib/company-core'
import { companyStepHref, companySteps } from '../../../../../../../lib/company-file'
import { mayServe } from '../../../../../../../lib/company-guard'
import { representativeOf } from '../../../../../../../lib/company-lines'
import { partner } from '../../../../../../../lib/core'
import { clock, day, feminine, holderName, say } from '../../../../../../../lib/format'
import { session } from '../../../../../../../lib/session'
import '../../../../client-file.css'
import '../../company.css'

/**
 * PAR-22 « Envoyé » (D2 v198 `PAR-22-societe-etats` 6): the company's file is with its legal
 * representative; what follows, and the company's subscription, which can be prepared now.
 */
export default async function CompanySent({
  params,
}: {
  params: Promise<{ id: string; company: string }>
}) {
  const { id, company: companyId } = await params
  const { locale } = await session()
  const [client, holder, entity, people, identity] = await Promise.all([
    partner.holder(id),
    partner.holder(companyId),
    companies.file(companyId),
    companies.people(companyId),
    companies.identity(companyId),
  ])
  // The step pages' guard: the firm's company whose people include this client.
  if (!client?.person || !entity?.fileId || !mayServe(client, holder, people)) notFound()
  if (!holder) notFound()
  const [file, clientFile] = await Promise.all([
    partner.file(entity.fileId),
    client.file ? partner.file(client.file.id) : Promise.resolve(null),
  ])
  // Not sent yet: the sending is step 6.
  if (!file?.sentToHolderAt) redirect(companyStepHref(id, companyId, 'send'))
  const clientName = holderName(client)
  // Whom it went to: the representative `core` sent it to (step 6's « Envoyer à … »).
  const rep = representativeOf(
    people,
    identity,
    { personId: client.personId ?? null, female: feminine(client) },
    locale,
  )
  const name = rep?.name ?? clientName
  const female = rep?.female ?? feminine(client)
  const company = holder.organisation?.legalName ?? holderName(holder)
  const at = (iso: string) => `${day(iso, locale)}, ${clock(iso, locale)}`
  const prepared = entity.savedAt ?? file.sentToHolderAt
  // Where the file stands, as `core` keeps it: confirmed and signed by the representative, then
  // validated by 1vest's compliance.
  const signed = ['submitted', 'in_review', 'info_requested', 'approved', 'update_due'].includes(
    file.status,
  )
  const validated = file.status === 'approved' || file.status === 'update_due'
  // The six steps, each « Terminée » (D2 v215 11): the rail, folded in « Les étapes » on a phone.
  const steps = companySteps('send', id, companyId, entity, locale, { closed: true }).map(
    (step) => ({ ...step, state: 'done' as const }),
  )
  return (
    <>
      <CompanyBanner client={client} file={clientFile} company={company} locale={locale} />
      <CompanySentShell
        railTitle={say('partner.company.rail', locale, { name: clientName })}
        steps={steps}
        locale={locale}
      >
        <div className="iv-vstack par-company__track">
          <h1 className="iv-sr">{say('partner.company.sent.title', locale, { company, name })}</h1>
          <Outcome
            state="resolved"
            title={say('partner.company.sent.title', locale, { company, name })}
          >
            {say(female ? 'partner.company.sent.body.f' : 'partner.company.sent.body', locale, {
              name,
              company,
            })}
          </Outcome>
          <section className="iv-box iv-vstack par-company__todo" aria-labelledby="company-track">
            <h2 className="iv-box__title" id="company-track">
              {t('partner.company.sent.track', locale)}
            </h2>
            <StatusTimeline
              flat
              steps={[
                {
                  label: t('partner.company.sent.prepared', locale),
                  state: 'done',
                  // Who prepared it is not kept apart from the file's saves: its client and day.
                  meta: say('partner.company.sent.prepared.plain', locale, {
                    name: clientName,
                    date: at(prepared),
                  }),
                },
                {
                  label: t('partner.company.sent.sent', locale),
                  state: 'done',
                  meta: say(
                    female ? 'partner.company.sent.sent.meta.f' : 'partner.company.sent.sent.meta',
                    locale,
                    { name, date: at(file.sentToHolderAt) },
                  ),
                },
                {
                  label: t('partner.company.sent.signed', locale),
                  state: signed ? 'done' : 'current',
                  meta: say('partner.company.sent.signed.meta', locale, { name }),
                },
                {
                  label: t('partner.company.sent.validated', locale),
                  state: validated ? 'done' : signed ? 'current' : 'todo',
                  meta: t('partner.company.sent.validated.meta', locale),
                },
                {
                  label: t('partner.company.sent.orders', locale),
                  state: validated ? 'current' : 'todo',
                  meta: say('partner.company.sent.orders.meta', locale, { name }),
                },
              ]}
              locale={locale}
            />
          </section>
          <div className="iv-hstack par-company__acts">
            <ButtonLink
              as={NextLink}
              variant="primary"
              href={`/souscriptions/nouvelle?client=${encodeURIComponent(id)}&souscripteur=${encodeURIComponent(companyId)}`}
            >
              {t('partner.company.sent.prepare', locale)}
            </ButtonLink>
            <ButtonLink as={NextLink} variant="secondary" href={`/clients/${id}`}>
              {t('partner.company.sent.client', locale)}
            </ButtonLink>
          </div>
        </div>
      </CompanySentShell>
    </>
  )
}
