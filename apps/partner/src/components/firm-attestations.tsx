'use client'

import type { Locale } from '@1vest/i18n'
import { DocumentOpen } from '@1vest/portal/documents'
import {
  Badge,
  Button,
  ButtonLink,
  Dialog,
  EmptyState,
  List,
  ListItem,
  Scope,
  StatusBanner,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { abandonCorrection, correctAttestation } from '../app/(parcours)/attestation/actions'
import type { AttestationList, AttestationVersion } from '../lib/core'
import { counted, day, say } from '../lib/format'
import { CorrectionReason } from './correction-reason'

type Year = AttestationList['years'][number]

const TONE = { sent: 'success', read: 'success', replaced: 'plain' } as const

/**
 * PAR-60 « Attestations annuelles » (D2 v147 PAR-60; v148 `PAR-62-suite` states 1, 2 and 6,
 * `PAR-60-etats` state 4): the year to begin or to continue, then every version sent, with its
 * list. The firm head's only. « Corriger » is on the version in force alone, and prepares the
 * next one; while it is prepared, it is continued or abandoned.
 */
export function FirmAttestations({
  list,
  agreementSince,
  locale,
}: {
  list: AttestationList
  /** The agreement's first day: « Votre convention date du … ». */
  agreementSince: string | null
  locale: Locale
}) {
  const router = useRouter()
  const [correcting, setCorrecting] = useState<Year | null>(null)
  const [abandoning, setAbandoning] = useState<Year | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const first =
    agreementSince && list.years.length > 0
      ? Number(agreementSince.slice(0, 4)) === Math.max(...list.years.map((y) => y.year))
      : false
  const icon = <Scope icon="document" />
  const abandon = async () => {
    if (!abandoning) return
    setBusy(true)
    const answer = await abandonCorrection(abandoning.year).catch(() => null)
    setBusy(false)
    // A failure keeps the dialog open and says so: the draft is still there.
    if (!answer?.ok) {
      setFailed(true)
      return
    }
    setFailed(false)
    setAbandoning(null)
    router.refresh()
  }
  return (
    <section className="iv-box iv-vstack par-firm__attest" aria-labelledby="par-firm-attest">
      <div className="iv-box__head">
        <h2 id="par-firm-attest" className="iv-box__title">
          {say('partner.firm.attest.title', locale)}
        </h2>
        {list.toSend !== null && (
          <Badge tone="warning">
            {say('partner.firm.attest.badge', locale, { year: list.toSend })}
          </Badge>
        )}
      </div>
      {list.years.length > 0 && (
        <p className="iv-t-footnote iv-muted">{say('partner.firm.attest.text', locale)}</p>
      )}
      {/* No year to attest yet (D2 v149 `PAR-62-suite` state 12). */}
      {list.years.length === 0 && (
        <EmptyState
          icon="document"
          headingLevel="h3"
          title={say('partner.firm.attest.empty.title', locale)}
        >
          {say('partner.firm.attest.empty.text', locale)}
        </EmptyState>
      )}
      {/* No year to show yet: the sentences alone, never an empty list. */}
      {list.years.length > 0 && (
        <List>
          {list.years.flatMap((y) => [
            ...(y.toStart
              ? [
                  <ListItem
                    key={`${y.year}-start`}
                    lead={icon}
                    title={say('partner.firm.attest.item', locale, { year: y.year })}
                    meta={say('partner.firm.attest.tostart.meta', locale, {
                      households: counted(
                        'partner.attest.households',
                        y.toStart.households,
                        locale,
                      ),
                      reviewed:
                        y.toStart.reviewed === 0
                          ? say('partner.firm.attest.reviewed.zero', locale)
                          : counted('partner.firm.attest.reviewed', y.toStart.reviewed, locale),
                    })}
                    trail={
                      <ButtonLink
                        variant="primary"
                        size="sm"
                        href={`/attestation/${y.year}`}
                        as={NextLink}
                        className="par-firm__nowrap"
                      >
                        {say('partner.firm.attest.start', locale)}
                      </ButtonLink>
                    }
                  />,
                ]
              : []),
            ...(y.draft && y.draft.version === 1
              ? [
                  <ListItem
                    key={`${y.year}-draft`}
                    lead={icon}
                    href={`/attestation/${y.year}`}
                    linkAs={NextLink}
                    title={say('partner.firm.attest.item', locale, { year: y.year })}
                    meta={say('partner.firm.attest.started', locale, {
                      date: day(y.draft.startedOn, locale),
                      households: counted('partner.attest.households', y.draft.households, locale),
                      none: counted('partner.firm.attest.none', y.draft.none, locale),
                    })}
                    trail={
                      <span className="iv-button iv-button--primary iv-button--sm par-firm__nowrap">
                        {say('partner.firm.attest.continue', locale)}
                      </span>
                    }
                  />,
                ]
              : []),
            ...(y.draft && y.draft.version > 1
              ? [
                  <ListItem
                    key={`${y.year}-correction`}
                    lead={icon}
                    title={say('partner.firm.attest.version', locale, {
                      year: y.year,
                      version: y.draft.version,
                    })}
                    meta={say('partner.firm.attest.correcting', locale, {
                      date: day(y.draft.startedOn, locale),
                      reason: y.draft.correctionReason ?? '',
                    })}
                    trail={
                      <>
                        <Button variant="tertiary" size="sm" onClick={() => setAbandoning(y)}>
                          {say('partner.firm.attest.abandon', locale)}
                        </Button>
                        <ButtonLink
                          variant="primary"
                          size="sm"
                          href={`/attestation/${y.year}`}
                          as={NextLink}
                        >
                          {say('partner.firm.attest.continue', locale)}
                        </ButtonLink>
                      </>
                    }
                  />,
                ]
              : []),
            ...y.versions.map((v) => (
              <ListItem
                key={v.id}
                lead={icon}
                title={say('partner.firm.attest.version', locale, {
                  year: y.year,
                  version: v.version,
                })}
                meta={versionMeta(y, v, locale)}
                trail={
                  <>
                    <Badge tone={TONE[v.status]}>
                      {say(`partner.firm.attest.status.${v.status}`, locale)}
                    </Badge>
                    <DocumentOpen
                      className="iv-button iv-button--secondary iv-button--sm"
                      href={`/attestation/${y.year}/pdf?version=${v.version}`}
                      title={say('partner.firm.attest.version', locale, {
                        year: y.year,
                        version: v.version,
                      })}
                      label={`${say('partner.firm.attest.see', locale)} ${say('partner.firm.attest.version', locale, { year: y.year, version: v.version })}`}
                      made
                      locale={locale}
                    >
                      {say('partner.firm.attest.see', locale)}
                    </DocumentOpen>
                    {v.status !== 'replaced' && !y.draft && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="edit"
                        onClick={() => setCorrecting(y)}
                      >
                        {say('partner.firm.attest.correct', locale)}
                      </Button>
                    )}
                  </>
                }
              />
            )),
          ])}
        </List>
      )}
      <p className="iv-t-footnote iv-muted">
        {list.years.length === 0
          ? agreementSince
            ? say('partner.firm.attest.empty.foot', locale, { date: day(agreementSince, locale) })
            : null
          : first && agreementSince
            ? say('partner.firm.attest.first', locale, {
                date: day(agreementSince, locale),
                year: agreementSince.slice(0, 4),
              })
            : say('partner.firm.attest.kept', locale)}
      </p>
      {correcting && (
        <CorrectionReason
          open
          onClose={() => setCorrecting(null)}
          year={correcting.year}
          title={say('partner.firm.attest.correct.title', locale, { year: correcting.year })}
          submit={say('partner.firm.attest.correct.submit', locale, {
            version: Math.max(...correcting.versions.map((v) => v.version)) + 1,
          })}
          text={say('partner.firm.attest.correct.text', locale, {
            version: Math.max(...correcting.versions.map((v) => v.version)),
            next: Math.max(...correcting.versions.map((v) => v.version)) + 1,
          })}
          send={correctAttestation}
          onDone={() => router.push(`/attestation/${correcting.year}`)}
          locale={locale}
        />
      )}
      {abandoning?.draft && (
        <Dialog
          open
          role="alertdialog"
          onClose={() => {
            setFailed(false)
            setAbandoning(null)
          }}
          title={say('partner.firm.attest.abandon.title', locale)}
          locale={locale}
          actions={
            <>
              <Button variant="tertiary" onClick={() => setAbandoning(null)}>
                {say('partner.firm.attest.abandon.keep', locale)}
              </Button>
              <Button variant="danger" onClick={abandon} busy={busy}>
                {say('partner.firm.attest.abandon.confirm', locale)}
              </Button>
            </>
          }
        >
          <p>
            {say('partner.firm.attest.abandon.text', locale, {
              version: abandoning.draft.version,
              current: abandoning.draft.version - 1,
              year: abandoning.year,
            })}
          </p>
          <p>{say('partner.firm.attest.abandon.reviews', locale)}</p>
          {failed && (
            <StatusBanner tone="error" locale={locale}>
              {say('partner.firm.attest.abandon.failed', locale)}
            </StatusBanner>
          )}
        </Dialog>
      )}
    </section>
  )
}

/**
 * « Signée par Nadia Ferrand le 28/11/2026 · 12 foyers, 15 souscripteurs »; « Lue par 1vest le
 * … · corrigée le … : … »; « … · remplacée par la version 2 »; « … · en vigueur jusqu'à l'envoi de
 * la version 2 ».
 */
function versionMeta(y: Year, v: AttestationVersion, locale: Locale) {
  const parts = [
    v.readOn
      ? say('partner.firm.attest.read', locale, { date: day(v.readOn, locale) })
      : say('partner.firm.attest.signed', locale, {
          name: v.signedBy,
          date: day(v.signedOn, locale),
        }),
  ]
  if (v.version > 1 && v.correctionReason)
    parts.push(
      say('partner.firm.attest.corrected', locale, {
        date: day(v.signedOn, locale),
        reason: v.correctionReason,
      }),
    )
  const next = y.versions.find((x) => x.version === v.version + 1)
  if (v.status === 'replaced' && next)
    parts.push(say('partner.firm.attest.replaced', locale, { version: next.version }))
  else if (y.draft && y.draft.version > v.version)
    parts.push(say('partner.firm.attest.inforce', locale, { version: y.draft.version }))
  else if (v.version === 1)
    parts.push(
      say('partner.firm.attest.summary', locale, {
        households: counted('partner.attest.households', v.households, locale),
        subscribers: counted('partner.firm.attest.subscribers', v.subscribers, locale),
      }),
    )
  return parts.join(' · ')
}
