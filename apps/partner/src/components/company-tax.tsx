'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { saidFor } from '@1vest/portal/refusal'
import {
  fill,
  type JourneyStep,
  KeyValue,
  Mark,
  RadioCard,
  RadioCards,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { type ReactNode, useActionState, useState } from 'react'
import { saveCompanyTax, type TaxState } from '../app/(parcours)/clients/[id]/societe/actions'
import type { TaxProposal } from '../lib/company-tax'
import { TAX_STATUSES, type TaxStatus, type YesNo } from '../lib/company-terms'
import { CompanyShell } from './company-shell'

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

/** What the shell needs, as the page computed it. */
type Frame = {
  steps: JourneyStep[]
  railTitle: string
  title: string
  savedAt: string | null
  backHref: string
  nextHref?: string
  update: { href: string; label: string; heading: ReactNode } | null
  /** A file sent or with 1vest (D2 v215 10 b): read only, said why. */
  closed?: { text: string; clientHref: string } | null
}

/** The proposal's words (« Proposé pour une holding patrimoniale »). */
function proposedText(proposal: NonNullable<TaxProposal>, locale: Locale): string {
  return proposal.from === 'accounts'
    ? say('partner.company.tax.proposed.accounts', locale, { year: String(proposal.year) })
    : t(`partner.company.tax.proposed.kind.${proposal.kind}` as MessageKey, locale)
}

function taxError(state: TaxState, locale: Locale): string | null {
  const error = state?.error
  if (!error || error === 'us_entity') return null
  if (error === 'status' || error === 'closed' || error === 'failed') {
    return t(`partner.company.tax.error.${error}`, locale)
  }
  return saidFor(error, t('partner.company.tax.error.failed', locale), locale)
}

/**
 * PAR-22 step 4 « Auto-certification fiscale » (D2 v198 `PAR-22-societe-etats` 3): the register's
 * country and number, « Entité américaine ? », the status proposed then confirmed by the adviser
 * (« confirmé par vous » once « Continuer » saved it), and who controls a passive entity.
 */
export function CompanyTaxStep({
  clientId,
  companyId,
  frame,
  country,
  countryHelp,
  tin,
  tinHelp,
  us: savedUs,
  status: savedStatus,
  giin: savedGiin,
  confirmed,
  proposal,
  controlling,
  editable,
  locale,
}: {
  clientId: string
  companyId: string
  frame: Frame
  /** The register's country, named; read only. */
  country: string
  countryHelp: string
  /** The register's number (the SIREN), or the one the representative gave; read only. */
  tin: string
  tinHelp: string
  us: YesNo
  /** The status the answers lead to, else the proposal's. */
  status: TaxStatus | null
  giin: string
  /** The status confirmed as it stands, and by whom (null: by the adviser). */
  confirmed: { status: TaxStatus; by: string | null } | null
  proposal: TaxProposal
  /** « Personne qui contrôle la société », for a passive entity. */
  controlling: string[]
  /** The section takes changes: the file open to the firm, not accepted by 1vest. */
  editable: boolean
  locale: Locale
}) {
  const [state, save, saving] = useActionState<TaxState, FormData>(saveCompanyTax, null)
  const [us, setUs] = useState<YesNo>(savedUs)
  const [status, setStatus] = useState<TaxStatus | null>(savedStatus)
  const [giin, setGiin] = useState(savedGiin)
  const error = taxError(state, locale)
  const american = us === 'yes'
  const giinError = state?.fields?.giin
    ? t(`partner.company.tax.giin.${state.fields.giin}`, locale)
    : undefined
  // The proposed card says it was proposed, and confirmed by the adviser once saved as it is.
  const cardNote = (s: TaxStatus): string | null => {
    const held = confirmed?.status === s
    if (proposal?.status === s) {
      const proposed = proposedText(proposal, locale)
      return held && !confirmed?.by
        ? say('partner.company.tax.proposed.confirmed', locale, { proposed })
        : say('partner.company.tax.proposed.open', locale, { proposed })
    }
    if (!held) return null
    return confirmed?.by
      ? say('partner.company.tax.confirmed.other', locale, { name: confirmed.by })
      : t('partner.company.tax.confirmed', locale)
  }
  const usReason = 'company-tax-us'
  return (
    <form action={save}>
      <input type="hidden" name="clientId" value={clientId} />
      <input type="hidden" name="companyId" value={companyId} />
      {frame.update && <input type="hidden" name="retour" value={frame.update.href} />}
      <CompanyShell
        steps={frame.steps}
        railTitle={frame.railTitle}
        title={frame.title}
        savedAt={frame.savedAt}
        back={{ label: t('partner.company.back', locale), href: frame.backHref }}
        closed={frame.closed ?? null}
        next={
          editable
            ? {
                label: t('partner.company.continue', locale),
                type: 'submit',
                busy: saving,
                disabled: american || !status,
                describedBy: american ? usReason : undefined,
              }
            : {
                label: t('partner.company.continue', locale),
                href: frame.update?.href ?? frame.nextHref,
              }
        }
        update={frame.update}
        locale={locale}
      >
        <div className="iv-vstack par-company__main">
          <p className="iv-t-body iv-muted">{t('partner.company.tax.lead', locale)}</p>
          {error && (
            <StatusBanner tone="error" wide>
              {error}
            </StatusBanner>
          )}
          {!editable && !frame.closed && (
            <StatusBanner tone="info" wide>
              {t('partner.company.tax.readonly', locale)}
            </StatusBanner>
          )}
          <div className="iv-fieldgrid">
            <TextField
              label={t('partner.company.tax.country', locale)}
              value={country}
              readOnly
              help={<Mark icon="document" text={countryHelp} />}
              locale={locale}
            />
            <TextField
              label={t('partner.company.tax.tin', locale)}
              value={tin}
              readOnly
              help={tinHelp}
              locale={locale}
            />
          </div>
          <RadioCards legend={t('partner.company.tax.us', locale)} row className="par-company__two">
            {(['yes', 'no'] as const).map((v) => (
              <RadioCard
                key={v}
                name="us"
                value={v}
                label={t(`partner.company.tax.${v}`, locale)}
                checked={us === v}
                disabled={!editable}
                onChange={() => setUs(v)}
              />
            ))}
          </RadioCards>
          {american ? (
            <div id={usReason}>
              <StatusBanner tone="warning" wide title={t('partner.company.tax.us.title', locale)}>
                {t('partner.company.tax.us.body', locale)}
              </StatusBanner>
            </div>
          ) : (
            <>
              <RadioCards
                legend={t('partner.company.tax.status', locale)}
                error={
                  state?.error === 'status'
                    ? t('partner.company.tax.error.status', locale)
                    : undefined
                }
                more={
                  status === 'financial_institution' ? (
                    <TextField
                      name="giin"
                      label={t('partner.company.tax.giin', locale)}
                      value={giin}
                      onChange={(e) => setGiin(e.target.value)}
                      readOnly={!editable}
                      maxLength={40}
                      autoComplete="off"
                      help={t('partner.company.tax.giin.help', locale)}
                      error={giinError}
                      locale={locale}
                    />
                  ) : null
                }
              >
                {TAX_STATUSES.map((s) => (
                  <RadioCard
                    key={s}
                    name="status"
                    value={s}
                    label={t(`partner.company.tax.status.${s}`, locale)}
                    description={[t(`partner.company.tax.status.${s}.desc`, locale), cardNote(s)]}
                    checked={status === s}
                    disabled={!editable}
                    onChange={() => setStatus(s)}
                  />
                ))}
              </RadioCards>
              {status === 'passive_nfe' && controlling.length > 0 && (
                <KeyValue
                  items={[
                    {
                      label: t(
                        controlling.length === 1
                          ? 'partner.company.tax.controlling'
                          : 'partner.company.tax.controlling.many',
                        locale,
                      ),
                      value:
                        controlling.length === 1 ? (
                          controlling[0]
                        ) : (
                          <ul className="iv-flat">
                            {controlling.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        ),
                    },
                  ]}
                />
              )}
            </>
          )}
        </div>
      </CompanyShell>
    </form>
  )
}
