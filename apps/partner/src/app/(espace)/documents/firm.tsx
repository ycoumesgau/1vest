import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { DocumentShelf } from '@1vest/portal/documents'
import { Badge, Icon, List } from '@1vest/ui'
import NextLink from 'next/link'
import type { FirmDocumentsView } from '../../../lib/core'
import { day, money, say } from '../../../lib/format'
import { quarterName } from '../../../lib/pay'
import { agreementHref } from './agreement-href'
import { AgreementRow } from './agreement-row'

type Agreement = FirmDocumentsView['agreements'][number]
type Statement = FirmDocumentsView['statements'][number]

/** « Convention de distribution », or « Avenant n° 1 à la convention de distribution ». */
const titleOf = (a: Agreement, locale: Locale) =>
  a.version > 1
    ? say('partner.docs.firm.agreement.amendment', locale, { n: a.version - 1 })
    : say('partner.docs.firm.agreement', locale)

/** Under 600 px: « Avenant n° 1 à la convention » (D2 v188 `PAR-51-a-venir`, 7 e). */
const shortTitleOf = (a: Agreement, locale: Locale) =>
  a.version > 1
    ? say('partner.docs.firm.agreement.amendment.short', locale, { n: a.version - 1 })
    : say('partner.docs.firm.agreement', locale)

/** The version that replaces it, while it is to come: « … remplacée par l'avenant n° 1 le 01/01/2027 ». */
const nextOf = (a: Agreement, all: readonly Agreement[]) =>
  a.replacedBy
    ? (all.find((b) => b.version === a.replacedBy?.version && b.status === 'upcoming') ?? null)
    : null

/**
 * « Signée le 15/01/2026 par Nadia Ferrand et 1vest · valable jusqu'au 14/01/2029 », and for a
 * version replaced, its period: « en vigueur jusqu'au 01/03/2027, remplacée par l'avenant n° 1 »,
 * « … le 01/01/2027 » while that one is to come; a version to come, « en vigueur à partir du
 * 01/01/2027, valable jusqu'au 14/01/2029 » (D2 v188 `PAR-51-a-venir`, 7 a).
 */
function metaOf(a: Agreement, all: readonly Agreement[], locale: Locale) {
  const amendment = a.version > 1 ? '.amendment' : ''
  const signed = say(
    `partner.docs.firm.agreement${amendment}.signed${a.signedBy ? '.by' : ''}` as MessageKey,
    locale,
    { date: day(a.signedOn, locale), name: a.signedBy ?? '' },
  )
  const next = nextOf(a, all)
  const period =
    a.status === 'upcoming'
      ? a.endsOn
        ? say('partner.docs.firm.agreement.from.until', locale, {
            date: day(a.startsOn, locale),
            until: day(a.endsOn, locale),
          })
        : say('partner.docs.firm.agreement.from', locale, { date: day(a.startsOn, locale) })
      : a.replacedBy
        ? say(
            `partner.docs.firm.agreement${amendment}.replaced${next ? '.on' : ''}` as MessageKey,
            locale,
            {
              date: day(a.endsOn ?? a.replacedBy.startsOn, locale),
              n: a.replacedBy.version - 1,
              starts: day(a.replacedBy.startsOn, locale),
            },
          )
        : a.status === 'ended' && a.endsOn
          ? say('partner.docs.firm.agreement.ended', locale, { date: day(a.endsOn, locale) })
          : a.endsOn
            ? a.version > 1
              ? // An amendment in force says since when (D2 v188 `PAR-51-a-venir`, 7 c).
                say('partner.docs.firm.agreement.since.until', locale, {
                  date: day(a.startsOn, locale),
                  until: day(a.endsOn, locale),
                })
              : say('partner.docs.firm.agreement.until', locale, { date: day(a.endsOn, locale) })
            : say('partner.docs.firm.agreement.current', locale)
  return `${signed} · ${period}`
}

/**
 * Under 600 px, the status opens the line (D2 v172 `PAR-51`, 6; D2 v188 `PAR-51-a-venir`, 7 e):
 * « En vigueur · signée le 15/01/2026, jusqu'au 31/12/2026 », « À venir · signé le 20/11/2026,
 * en vigueur à partir du 01/01/2027 ».
 */
function narrowMetaOf(a: Agreement, locale: Locale) {
  const amendment = a.version > 1 ? '.amendment' : ''
  const signed = say(
    `partner.docs.firm.agreement${amendment}.narrow.signed` as MessageKey,
    locale,
    {
      date: day(a.signedOn, locale),
    },
  )
  const period =
    a.status === 'upcoming'
      ? say('partner.docs.firm.agreement.from', locale, { date: day(a.startsOn, locale) })
      : a.replacedBy && a.status === 'ended'
        ? // Replaced, as the wide row says, never « échue » (D2 v188 `PAR-51-a-venir`, 7 c).
          say(`partner.docs.firm.agreement${amendment}.narrow.replaced` as MessageKey, locale, {
            date: day(a.endsOn ?? a.replacedBy.startsOn, locale),
            n: a.replacedBy.version - 1,
          })
        : a.status === 'ended' && a.endsOn
          ? say('partner.docs.firm.agreement.ended', locale, { date: day(a.endsOn, locale) })
          : a.endsOn
            ? say('partner.docs.firm.agreement.narrow.until', locale, {
                date: day(a.endsOn, locale),
              })
            : null
  const line = period ? `${signed}, ${period}` : signed
  const status = statusWord(a, locale)
  return status ? `${status} · ${line}` : `${line.charAt(0).toUpperCase()}${line.slice(1)}`
}

const statusWord = (a: Agreement, locale: Locale) =>
  a.status === 'in_force'
    ? say('partner.docs.firm.agreement.in_force', locale)
    : a.status === 'upcoming'
      ? say('partner.docs.firm.agreement.upcoming', locale)
      : null

/** « la convention du 15/01/2026 », « l'avenant n° 1 du 20/11/2026 ». */
const theOf = (a: Agreement, locale: Locale) =>
  a.version > 1
    ? say('partner.docs.firm.agreement.amendment.the', locale, {
        n: a.version - 1,
        date: day(a.signedOn, locale),
      })
    : say('partner.docs.firm.agreement.the', locale, { date: day(a.signedOn, locale) })

/** The statement's PDF, and its invoice once validated: 1vest's, or the one the firm deposited. */
const statementHref = (s: Statement) => `/cabinet/remuneration/${encodeURIComponent(s.id)}/pdf`
const invoiceHref = (s: Statement) =>
  s.invoice?.issuer === 'firm' && s.invoice.documentId
    ? `/telecharger/${encodeURIComponent(s.invoice.documentId)}`
    : `${statementHref(s)}?facture`
const payment = (s: Statement, locale: Locale) =>
  s.status === 'paid' && s.paidOn ? (
    <Badge tone="success">
      {say('partner.docs.firm.paid', locale, { date: day(s.paidOn, locale) })}
    </Badge>
  ) : (
    <Badge tone="warning">{say('partner.docs.firm.waiting', locale)}</Badge>
  )

/** A download link: its icon, its word, and, for a screen reader, which quarter. */
function Download({ href, word, of }: { href: string; word: string; of: string }) {
  return (
    <a className="iv-link" href={href}>
      <Icon name="download" size="sm" /> {word}
      <span className="iv-sr">{of}</span>
    </a>
  )
}

/** The invoice's cell: its download, or « À valider dans Rémunération » while it waits. */
function Invoice({ s, short, locale }: { s: Statement; short?: boolean; locale: Locale }) {
  const of = say('partner.docs.firm.of', locale, { quarter: quarterName(s.period, locale) })
  if (!s.invoice)
    return (
      <NextLink className="iv-link" href={`/cabinet/remuneration/${encodeURIComponent(s.id)}`}>
        {say(
          short ? 'partner.docs.firm.invoice.validate.short' : 'partner.docs.firm.invoice.validate',
          locale,
        )}
        <span className="iv-sr">{of}</span>
      </NextLink>
    )
  return <Download href={invoiceHref(s)} word={say('partner.docs.firm.invoice', locale)} of={of} />
}

/**
 * Under the versions: while a version is to come, what applies until then (D2 v188
 * `PAR-51-a-venir`, 7 a, 7 d, 7 e); otherwise, a single version says that none came before.
 */
function AgreementNote({
  agreements,
  locale,
}: {
  agreements: readonly Agreement[]
  locale: Locale
}) {
  const current = agreements.find((a) => a.status === 'in_force' && nextOf(a, agreements))
  const next = current ? nextOf(current, agreements) : null
  if (current && next && current.endsOn) {
    const values = {
      date: day(current.endsOn, locale),
      current: theOf(current, locale),
      next: say('partner.docs.firm.agreement.next', locale, { n: next.version - 1 }),
      starts: day(next.startsOn, locale),
    }
    return (
      <>
        <p className="iv-note par-docs__firm-after par-docs__wide">
          <Icon name="info" />
          <span>{say('partner.docs.firm.agreement.next.note', locale, values)}</span>
        </p>
        <p className="iv-t-footnote iv-muted par-docs__firm-after par-docs__narrow">
          {say('partner.docs.firm.agreement.next.note.short', locale, values)}
        </p>
      </>
    )
  }
  const first = agreements.length > 0 && agreements.every((a) => a.status === 'upcoming')
  if (first) {
    const starts = agreements.map((a) => a.startsOn).sort()[0] as string
    return (
      <p className="iv-note par-docs__firm-after">
        <Icon name="info" />
        <span>
          {say('partner.docs.firm.agreement.first.note', locale, { date: day(starts, locale) })}
        </span>
      </p>
    )
  }
  if (agreements.length !== 1) return null
  return (
    <p className="iv-t-footnote iv-muted par-docs__firm-after">
      {say('partner.docs.firm.agreement.one', locale)}
    </p>
  )
}

/**
 * PAR-51 « Documents du cabinet » (D2 v172, board `PAR-51`), in PAR-50 under the funds' and the
 * clients' documents, for the firm head only: the agreement's versions, the most recent first, then
 * the statements and self-billed invoices issued, the most recent quarter first. Under 600 px the
 * table becomes a list by quarter (state 6). The documents as issued: the work on a statement
 * stays in « Rémunération » (PAR-52, PAR-53).
 */
export function FirmDocumentsSection({
  view,
  gender,
  locale,
}: {
  view: FirmDocumentsView
  gender: 'f' | 'm'
  locale: Locale
}) {
  const note = t('partner.docs.firm.note', locale).split('{{link}}')
  return (
    <section className="iv-box" aria-labelledby="h-docs-firm">
      <div className="iv-box__head">
        <h2 id="h-docs-firm" className="iv-box__title">
          {say('partner.docs.firm', locale)}
        </h2>
        {/* Not on a phone (D2 v172 `PAR-51` at 390 px, D2 v188 `PAR-51-a-venir`, 7 e). */}
        <span className="par-docs__wide">
          <Badge tone="plain">{say(`partner.docs.firm.head.${gender}`, locale)}</Badge>
        </span>
      </div>
      <h3 className="iv-t-footnote iv-muted par-docs__firm-group">
        {say('partner.docs.firm.agreement', locale)}
      </h3>
      {view.agreements.length === 0 ? (
        <p className="iv-t-body">{say('partner.docs.firm.agreement.none', locale)}</p>
      ) : (
        <DocumentShelf
          documents={view.agreements.map((a) => ({
            href: agreementHref(a.id),
            title: titleOf(a, locale),
            meta: narrowMetaOf(a, locale),
            made: true,
          }))}
          locale={locale}
        >
          <List>
            {view.agreements.map((a) => {
              const word = statusWord(a, locale)
              return (
                <AgreementRow
                  key={a.id}
                  id={a.id}
                  title={titleOf(a, locale)}
                  shortTitle={shortTitleOf(a, locale)}
                  meta={
                    <>
                      <span className="par-docs__wide">{metaOf(a, view.agreements, locale)}</span>
                      <span className="par-docs__narrow">{narrowMetaOf(a, locale)}</span>
                    </>
                  }
                  downloadLabel={
                    a.version > 1
                      ? say('partner.docs.firm.agreement.amendment.download', locale, {
                          n: a.version - 1,
                        })
                      : view.agreements.length > 1
                        ? say('partner.docs.firm.agreement.download.of', locale, {
                            date: day(a.signedOn, locale),
                          })
                        : say('partner.docs.firm.agreement.download', locale)
                  }
                  status={
                    word ? (
                      <span className="par-docs__wide">
                        <Badge tone={a.status === 'upcoming' ? 'info' : 'success'}>{word}</Badge>
                      </span>
                    ) : undefined
                  }
                  locale={locale}
                />
              )
            })}
          </List>
          <AgreementNote agreements={view.agreements} locale={locale} />
        </DocumentShelf>
      )}
      <h3 className="iv-t-footnote iv-muted par-docs__firm-group">
        <span className="par-docs__wide">{say('partner.docs.firm.statements', locale)}</span>
        <span className="par-docs__narrow">
          {say('partner.docs.firm.statements.short', locale)}
        </span>
      </h3>
      {view.statements.length === 0 ? (
        <p className="iv-t-body par-docs__firm-none">
          {say(
            view.agreements.length > 0 && view.agreements.every((a) => a.status === 'upcoming')
              ? 'partner.docs.firm.none.first'
              : 'partner.docs.firm.none',
            locale,
            { date: day(view.nextIssuedOn, locale) },
          )}
        </p>
      ) : (
        <>
          <div className="iv-datatable-wrap par-docs__wide">
            <table className="iv-datatable">
              <caption className="iv-sr">
                {say('partner.docs.firm.statements.caption', locale)}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{say('partner.docs.firm.col.quarter', locale)}</th>
                  <th scope="col">{say('partner.docs.firm.col.issued', locale)}</th>
                  <th scope="col" className="is-num">
                    {say('partner.docs.firm.col.amount', locale)}
                  </th>
                  <th scope="col">{say('partner.docs.firm.col.statement', locale)}</th>
                  <th scope="col">{say('partner.docs.firm.col.invoice', locale)}</th>
                  <th scope="col">{say('partner.docs.firm.col.payment', locale)}</th>
                </tr>
              </thead>
              <tbody>
                {view.statements.map((s) => {
                  const of = say('partner.docs.firm.of', locale, {
                    quarter: quarterName(s.period, locale),
                  })
                  return (
                    <tr key={s.id}>
                      <td>
                        <b>{quarterName(s.period, locale)}</b>
                      </td>
                      <td>{day(s.issuedOn, locale)}</td>
                      <td className="is-num">{money(s.amountBeforeTax, locale)}</td>
                      <td>
                        <Download
                          href={statementHref(s)}
                          word={say('partner.docs.firm.statement', locale)}
                          of={of}
                        />
                      </td>
                      <td>
                        <Invoice s={s} locale={locale} />
                      </td>
                      <td>{payment(s, locale)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <ul className="par-docs__narrow par-docs__quarters">
            {view.statements.map((s) => (
              <li key={s.id}>
                <p className="iv-t-body par-docs__quarter">
                  <b>{quarterName(s.period, locale)}</b>
                </p>
                <p className="iv-t-footnote iv-muted par-docs__quarter-meta">
                  {say('partner.docs.firm.issued', locale, {
                    date: day(s.issuedOn, locale),
                    amount: money(s.amountBeforeTax, locale),
                  })}
                </p>
                <div className="iv-hstack par-docs__quarter-acts">
                  <Download
                    href={statementHref(s)}
                    word={say('partner.docs.firm.statement', locale)}
                    of={say('partner.docs.firm.of', locale, {
                      quarter: quarterName(s.period, locale),
                    })}
                  />
                  <Invoice s={s} short locale={locale} />
                  {payment(s, locale)}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {view.statements.length > 0 && (
        <p className="iv-note par-docs__note">
          <Icon name="info" />
          <span>
            {note[0]}
            <NextLink className="iv-link" href="/cabinet/remuneration">
              {say('partner.docs.firm.note.link', locale)}
            </NextLink>
            {note[1]}
          </span>
        </p>
      )}
    </section>
  )
}
