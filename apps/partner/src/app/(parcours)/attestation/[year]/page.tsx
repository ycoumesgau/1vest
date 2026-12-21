import '../attestation.css'

import { t } from '@1vest/i18n'
import { core } from '@1vest/portal/server'
import { Badge, ButtonLink, EmptyState, Scope, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { Attestation, type Gender } from '../../../../components/attestation'
import { SpotAttestationBanner } from '../../../../components/spot-requests'
import { partner } from '../../../../lib/core'
import { say } from '../../../../lib/format'
import { quarterName } from '../../../../lib/pay'
import { session } from '../../../../lib/session'

/**
 * PAR-62 « Attestation annuelle » (D2 v147, v148): the firm's head goes through its three steps.
 * Opened without a draft, the attestation begins (`PAR-62-suite` state 3, « Commencée le … »);
 * once sent, its page is state 8. `?etape=` chooses the step, never past a household with no
 * review.
 */
export default async function AttestationPage({
  params,
  searchParams,
}: {
  params: Promise<{ year: string }>
  searchParams: Promise<{ etape?: string }>
}) {
  const { year: raw } = await params
  const { etape } = await searchParams
  const { me, locale } = await session()
  const year = Number(raw)
  if (!/^\d{4}$/.test(raw)) notFound()
  let answer = await partner.attestation(year)
  if (answer.status === 403) {
    // An adviser (D2 v149 `PAR-62-suite` state 13): the journey does not open; who signs it.
    const [firm, profiles] = await Promise.all([partner.firm(), core.profiles('partner')])
    const head = firm?.team.find((m) => m.role === 'firm_admin') ?? null
    const female =
      (profiles.body.items ?? []).find((p) => p.userId === head?.userId)?.civility === 'Mme'
    return (
      <section className="iv-box iv-vstack par-attest__adviser" aria-labelledby="par62-adviser">
        <EmptyState
          icon="lock"
          title={
            <span id="par62-adviser">
              {head
                ? say(female ? 'partner.attest.adviser.f' : 'partner.attest.adviser.m', locale, {
                    name: head.name,
                  })
                : t('partner.attest.adviser', locale)}
            </span>
          }
        >
          {t('partner.attest.adviser.text', locale)}
        </EmptyState>
        <div className="iv-hstack par-attest__adviser-actions">
          <ButtonLink variant="primary" href="/cabinet" as={NextLink}>
            {t('partner.attest.adviser.back', locale)}
          </ButtonLink>
          <ButtonLink variant="secondary" href="/clients" as={NextLink}>
            {t('partner.attest.adviser.clients', locale)}
          </ButtonLink>
        </div>
      </section>
    )
  }
  if (answer.status !== 200) notFound()
  const current = answer.body.versions.find((v) => v.status !== 'replaced')
  if (!answer.body.draft && !current) {
    // « Commencer » (PAR-60) and « Préparer l'attestation » (PAR-52, PAR-53) open the journey:
    // the attestation is begun as it opens.
    // A year to come, or one with no household, is not begun (`core` answers 409).
    const begun = await partner.saveAttestation(year, { step: 1 })
    if (begun.status !== 200) notFound()
    answer = await partner.attestation(year)
    if (answer.status !== 200) notFound()
  }
  const view = answer.body
  const [profiles, pay, spot] = await Promise.all([
    core.profiles('partner'),
    view.draft ? null : partner.remuneration(),
    partner.spotRequests(),
  ])
  const genders: Record<string, Gender> = Object.fromEntries(
    (profiles.body.items ?? []).map((p) => [p.userId, p.civility === 'Mme' ? 'f' : 'm']),
  )
  const gender: Gender = genders[me.user.id] ?? 'm'
  const asked = Number(etape)
  // A household with no review keeps the journey on step 1 (« Continuer » is inactive there).
  const step = (
    view.counts.none > 0 ? 1 : [1, 2, 3].includes(asked) ? asked : (view.draft?.step ?? 1)
  ) as 1 | 2 | 3
  const sent =
    !view.draft && current
      ? {
          on: current.signedOn,
          version: current.version,
          quarters:
            pay?.status === 200
              ? pay.body.statements
                  .filter((s) => s.period.year === year && s.status !== 'paid')
                  .map((s) => quarterName(s.period, locale))
              : [],
        }
      : null
  const clientHref = Object.fromEntries(
    view.households.map((h) => [h.id, `/clients/${encodeURIComponent(h.holderId)}`]),
  )
  return (
    <>
      <section
        className="iv-box par-banner par-banner--firm"
        aria-label={t('partner.attest.banner', locale)}
      >
        <div className="par-banner__who">
          <Scope icon="entity" />
          <div className="iv-vstack par-head__text">
            <p className="iv-t-footnote iv-muted">{t('partner.attest.banner', locale)}</p>
            <p className="par-banner__name">
              <b className="iv-t-title-3">{view.firm.name}</b>
              <Badge>{t('partner.attest.banner.badge', locale)}</Badge>
            </p>
          </div>
        </div>
        <dl className="par-banner__facts">
          <div>
            <dt className="iv-t-footnote iv-muted">{t('partner.attest.banner.year', locale)}</dt>
            <dd>{say('partner.attest.year.value', locale, { year })}</dd>
          </div>
          <div>
            <dt className="iv-t-footnote iv-muted">
              {t('partner.attest.banner.signatory', locale)}
            </dt>
            <dd>
              {say(`partner.attest.banner.signatory.${gender}`, locale, {
                name: view.signatory.name,
              })}
            </dd>
          </div>
          <div>
            <dt className="iv-t-footnote iv-muted">
              {t('partner.attest.banner.recipient', locale)}
            </dt>
            <dd>{t('partner.attest.banner.recipient.value', locale)}</dd>
          </div>
        </dl>
      </section>
      <SpotAttestationBanner list={spot} year={year} locale={locale} />
      <Attestation
        view={view}
        step={step}
        gender={gender}
        genders={genders}
        clientHref={clientHref}
        sent={sent}
        locale={locale}
      />
    </>
  )
}
