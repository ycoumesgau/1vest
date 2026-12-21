import { type Locale, t } from '@1vest/i18n'
import { Badge, Compare, ListItem, Mark, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { companies } from '../../lib/company-core'
import {
  blockViews,
  clientLine,
  fileBadge,
  fundsRows,
  identityRows,
  panelBanner,
  peopleRows,
  REPORT_PARAM,
  RESENT_PARAM,
  type ReportRow,
  reportHref,
  reportLine,
  resendState,
  resentWords,
} from '../../lib/company-reports'
import { type CompanyReviewSection, type CompanyReviewView, partner } from '../../lib/core'
import { day, say } from '../../lib/format'
import { AidSentToast } from '../aid-toast'
import { UrlPanel } from '../redemption-ended/url-panel'
import { CorrectActions, RegisterActions, ResendButtons } from './parts'
import '../aid.css'
import './company-report.css'

/**
 * #1247 on the adviser's side (D2 v212 `PAR-societe-signalement`): the file of each company this
 * page holds, as its adviser answers its representative's reports. A company with no file sent,
 * or out of reach, is left out; never the page.
 */
export async function companyReviews(ids: string[]): Promise<CompanyReviewView[]> {
  const read = await Promise.all(
    [...new Set(ids)].map((id) => partner.companyReview(id).catch(() => null)),
  )
  return read.filter((r): r is CompanyReviewView => r !== null)
}

/**
 * « Ce qui est attendu » (D2 v212 1, 3 b): « Erreur signalée par … » first, the reader's to
 * act on (« Voir et corriger » opens the panel; at 390 px the whole line does); and the client's
 * line, « Confirmer et signer le dossier de … », what he confirmed, his office.
 */
export function companyExpected(
  reviews: CompanyReviewView[],
  page: string,
  locale: Locale,
): { first: ReactNode[]; client: ReactNode[] } {
  const first = reviews.flatMap((r) => {
    const line = reportLine(r, locale)
    return line
      ? [
          <ListItem
            key={`cr-${r.holderId}`}
            href={reportHref(page, r.holderId)}
            linkAs={NextLink}
            icon="warning"
            title={line.title}
            meta={line.meta}
            trail={
              <>
                <span className="iv-button iv-button--secondary iv-button--sm">
                  {t('partner.cr.expected.open', locale)}
                </span>
                <span className="iv-owner iv-owner--me">
                  <span className="iv-sr">{t('partner.client.expected.owner', locale)}</span>
                  {t('partner.cr.expected.owner', locale)}
                </span>
              </>
            }
          />,
        ]
      : []
  })
  const client = reviews.flatMap((r) => {
    const line = clientLine(r, locale)
    return line
      ? [
          <ListItem
            key={`cr-client-${r.holderId}`}
            icon="signature"
            title={line.title}
            meta={line.meta}
            trail={
              <span className="iv-owner">
                <span className="iv-sr">{t('partner.client.expected.owner', locale)}</span>
                {t('partner.client.owner.client', locale)}
              </span>
            }
          />,
        ]
      : []
  })
  return { first, client }
}

/** The company's badge in « Souscripteurs » (D2 v212 1, 3 b), while its file is with the client. */
export function ReportBadge({
  review,
  locale,
}: {
  review: CompanyReviewView | undefined
  locale: Locale
}) {
  const badge = fileBadge(review)
  if (!badge) return null
  return (
    <>
      <br />
      <Badge tone={badge.tone}>{t(badge.key, locale)}</Badge>
    </>
  )
}

export type ReportRows = Partial<Record<CompanyReviewSection, ReportRow[]>>

/**
 * The rows of the reported blocks as the client was shown them, read for the panel asked for
 * (`?signalement=`) only; none asked, nothing read.
 */
export async function reportRows(
  reviews: CompanyReviewView[],
  asked: Record<string, string | string[] | undefined>,
  me: string,
  locale: Locale,
): Promise<ReportRows> {
  const wanted = typeof asked[REPORT_PARAM] === 'string' ? asked[REPORT_PARAM] : null
  const r = wanted ? reviews.find((x) => x.holderId === wanted) : undefined
  return r ? rowsOf(r, me, locale) : {}
}

async function rowsOf(r: CompanyReviewView, me: string, locale: Locale) {
  const keys = new Set(r.sections.filter((s) => s.state === 'reported').map((s) => s.key))
  const need = (k: CompanyReviewSection) => keys.has(k)
  const [file, identity, funds, people] = await Promise.all([
    need('funds_and_account') ? partner.file(r.fileId).catch(() => null) : null,
    need('identity') ? companies.identity(r.holderId).catch(() => null) : null,
    need('funds_and_account') ? companies.funds(r.holderId).catch(() => null) : null,
    need('people') || need('ownership') ? companies.people(r.holderId).catch(() => null) : null,
  ])
  const rows: ReportRows = {
    identity: identityRows(identity, r.extract?.on ?? null, locale),
    funds_and_account: fundsRows(file, funds, me, locale),
    people: peopleRows(people, 'people', locale),
    ownership: peopleRows(people, 'ownership', locale),
  }
  return rows
}

function RowList({ rows }: { rows: ReportRow[] }) {
  if (rows.length === 0) return null
  return (
    <dl className="iv-kv par-cr__rows">
      {rows.map((row) => (
        <div key={row.key} className="par-cr__row">
          <dt>{row.label}</dt>
          <dd>
            {row.value}
            {row.mark && <Mark icon={row.mark.icon} text={row.mark.text} />}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * The panel « Aider … » on a company (D2 v212 2 to 5, 6 b at 390 px), at `?signalement=`: the
 * banner, the reported blocks first with the client's sentence, the others with their state on
 * his side; « Fermer » and « Renvoyer à … » at its foot. And, once sent back, the toast.
 */
export function CompanyReportPanel({
  reviews,
  rows,
  page,
  asked,
  me,
  locale,
}: {
  reviews: CompanyReviewView[]
  /** `reportRows`, read by the page. */
  rows: ReportRows
  page: string
  asked: Record<string, string | string[] | undefined>
  me: string
  locale: Locale
}) {
  const resent = typeof asked[RESENT_PARAM] === 'string' ? asked[RESENT_PARAM] : null
  const sent = resent ? reviews.find((r) => r.holderId === resent) : undefined
  // « Renvoyé à … : » then what left, in the history's words (D2 v220 4).
  const what = sent?.resentWhat
    ? resentWords(sent.resentWhat.corrected, sent.resentWhat.answered, locale)
    : ''
  const toast = sent?.signer ? (
    <AidSentToast
      text={
        what
          ? say('partner.cr.resend.done', locale, { name: sent.signer.name, what })
          : say('partner.cr.resend.done.plain', locale, { name: sent.signer.name })
      }
      param={RESENT_PARAM}
      locale={locale}
    />
  ) : null
  const wanted = typeof asked[REPORT_PARAM] === 'string' ? asked[REPORT_PARAM] : null
  if (!wanted) return toast
  const r = reviews.find((x) => x.holderId === wanted)
  if (!r) {
    // Asked for and not read (`core` out of reach, or no file sent): the panel says so.
    return (
      <UrlPanel
        close={page}
        title={t('partner.cr.failed', locale)}
        size="wide"
        failed
        locale={locale}
      />
    )
  }
  const name = r.signer?.name ?? ''
  const back = reportHref(page, r.holderId)
  const blocks = blockViews(r, { rows, back, me, locale })
  const banner = panelBanner(r, me, locale)
  const resend = resendState(r, locale)
  const where = { company: r.holderId, page }
  return (
    <>
      {toast}
      <UrlPanel
        close={page}
        title={say('partner.cr.panel.title', locale, { name })}
        sub={
          r.sentAt
            ? say('partner.cr.panel.sub', locale, {
                company: r.company,
                date: day(r.sentAt, locale),
              })
            : r.company
        }
        size="wide"
        foot={resend?.why ? <span id="cr-why">{resend.why}</span> : undefined}
        buttons={
          <ResendButtons
            where={where}
            label={resend?.label ?? null}
            why={resend?.why ?? null}
            close={page}
            locale={locale}
          />
        }
        locale={locale}
      >
        <div className="iv-vstack par-aid par-cr">
          {banner && (
            <StatusBanner tone={banner.tone} wide locale={locale}>
              {banner.text}
            </StatusBanner>
          )}
          {blocks.map((b) => (
            <section
              key={b.key}
              className={`iv-box par-aid__card${b.quote ? ' par-cr__card--reported' : ''}`}
              aria-labelledby={`cr-${b.key}`}
            >
              <div className="par-aid__head">
                <div className="iv-vstack par-aid__title">
                  <h3 id={`cr-${b.key}`} className="iv-t-headline">
                    {b.title}
                  </h3>
                  {b.sub && <p className="iv-t-footnote iv-muted">{b.sub}</p>}
                </div>
                <div className="par-aid__tools">
                  <Badge tone={b.badge.tone}>{b.badge.label}</Badge>
                </div>
              </div>
              {b.quote && (
                <div className="iv-vstack par-cr__quote">
                  <p className="iv-t-footnote iv-muted">{b.quote.by}</p>
                  <blockquote className="par-cr__said">
                    {say('inv.ei.registry.retained.answer', locale, { text: b.quote.text })}
                  </blockquote>
                  {b.quote.documentId && (
                    <p className="iv-t-footnote">
                      {t('partner.cr.quote.proof', locale)}
                      {' · '}
                      <NextLink
                        className="iv-link"
                        href={`/telecharger/${b.quote.documentId}`}
                        target="_blank"
                      >
                        {t('partner.cr.quote.open', locale)}
                      </NextLink>
                    </p>
                  )}
                </div>
              )}
              {b.kept && (
                // The answer kept until « Renvoyer » (D2 v219 1), under the client's sentence.
                <div className="iv-vstack par-cr__quote par-cr__quote--kept">
                  <p className="iv-t-footnote iv-muted">{b.kept.source}</p>
                  <blockquote className="par-cr__said">
                    {say('inv.ei.registry.retained.answer', locale, { text: b.kept.text })}
                  </blockquote>
                </div>
              )}
              {b.compare ? (
                <>
                  <Compare
                    sides={[
                      {
                        icon: 'person',
                        source: b.compare.before.source,
                        value: b.compare.before.value,
                      },
                      {
                        icon: 'edit',
                        source: b.compare.after.source,
                        value: (
                          <>
                            {b.compare.after.marked[0]}
                            {b.compare.after.marked[1] && <mark>{b.compare.after.marked[1]}</mark>}
                            {b.compare.after.marked[2]}
                          </>
                        ),
                      },
                    ]}
                  />
                  <p className="iv-t-footnote iv-muted">{b.compare.rest}</p>
                </>
              ) : (
                <RowList rows={b.rows} />
              )}
              {b.kept && <p className="iv-t-footnote iv-muted">{b.kept.note}</p>}
              {b.register && (
                <>
                  <RegisterActions
                    where={{ ...where, section: b.key }}
                    extract={b.register.extract}
                    lines={b.register.lines}
                    text={b.register.text}
                    documentId={b.register.documentId}
                    locale={locale}
                  />
                  <p className="iv-t-footnote iv-muted">{t('partner.cr.register.note', locale)}</p>
                </>
              )}
              {!b.register && (b.correct || b.correctBlocked || b.answer) && (
                <CorrectActions
                  where={{ ...where, section: b.key }}
                  correct={b.correct}
                  correctBlocked={b.correctBlocked}
                  confirmCorrect={b.confirmCorrect}
                  answer={b.answer}
                  name={name}
                  block={b.title}
                  locale={locale}
                />
              )}
              {b.checking && <p className="iv-t-footnote iv-muted">{b.checking}</p>}
            </section>
          ))}
        </div>
      </UrlPanel>
    </>
  )
}
