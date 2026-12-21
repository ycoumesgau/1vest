import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { PageCrumb, PageTitle } from '@1vest/portal/client'
import { DocumentLine, DocumentShelf } from '@1vest/portal/documents'
import { taxRegimeOf } from '@1vest/portal/tax'
import {
  Age,
  Badge,
  type BadgeTone,
  formatPercent,
  List,
  Outcome,
  OwnerBadge,
  PaymentCard,
  PaymentStatus,
  RequestThread,
  RequirementItem,
  Requirements,
  StatusBanner,
  StatusTimeline,
  type ThreadMessage,
} from '@1vest/ui'
import NextLink from 'next/link'
import { ChangeDone, ChangeThread } from '../../../../components/change-asked'
import { PaperFiled } from '../../../../components/paper-form'
import { AnswerForm, TrackActions } from '../../../../components/tracking'
import { cancelNote } from '../../../../lib/cancel-note'
import { type Document, type FundDocument, partner, type Request } from '../../../../lib/core'
import { mayFillForClient, sentToClient } from '../../../../lib/fill'
import { clock, counted, day, money, say, sayMaybe } from '../../../../lib/format'
import { changeAsked, changeHandled, classLine } from '../../../../lib/lines'
import { orderOf } from '../../../../lib/order'
import { ownerOf } from '../../../../lib/owner'
import {
  asksMandate,
  mayFilePaper,
  paperBanner,
  parisDay as paperDay,
  paysByDebit,
} from '../../../../lib/paper'
import { progress } from '../../../../lib/progress'
import { requestView } from '../../../../lib/request-end'
import { session } from '../../../../lib/session'
import { sendBack } from '../../../(parcours)/souscriptions/actions'
import { answerForClient, cancelOrder } from './actions'
import { filePaper, fileScan, readScans } from './paper-actions'

const STATUS_TONE: Record<string, BadgeTone> = {
  draft: 'neutral',
  info_requested: 'warning',
  approved: 'success',
  funded: 'success',
  units_issued: 'success',
  rejected: 'error',
  cancelled: 'neutral',
}

const TYPE: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
}

const parisDay = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d)

/** « depuis le 24/11/2026, 16:05 », or « depuis aujourd'hui, 09:12 ». */
function since(iso: string, locale: Locale) {
  const time = clock(iso, locale)
  return parisDay(new Date(iso)) === parisDay(new Date())
    ? say('partner.track.since.today', locale, { time })
    : say('partner.track.since', locale, { date: day(iso, locale), time })
}

/**
 * PAR-33 (D2 v116): the tracking of one subscription; PAR-34 is its state 3, a change the client
 * asked its state 8.
 */
export default async function SubscriptionTracking({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const query = await searchParams
  const { me, locale } = await session()
  const { sub, holder, name, female, company, index } = await orderOf(id)
  const f = female ? '.f' : ''
  const [lines, list, documents, fund] = await Promise.all([
    partner.timeline(sub.id),
    partner.requests(sub.id),
    partner.holderDocuments(holder.id),
    partner.fund(sub.fundId),
  ])
  const requests = (
    await Promise.all(list.map(async (r) => (await partner.request(r.id)) ?? r))
  ).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const open = requests.find((r) => r.status === 'open')
  const change = changeAsked(sub.status, lines)
  const handled = change ? null : changeHandled(lines, locale)
  // D2 PAR-33 state 10: the answers filled for the client, just sent back to them.
  const sentNow = sentToClient(lines, me.user.id)
  const stamp = (iso: string) =>
    say('partner.track.thread.at', locale, { date: day(iso, locale), time: clock(iso, locale) })
  const line = classLine(sub.fundId, sub.shareClassId, index, locale)
  const short = index.get(sub.fundId)?.shortName ?? index.get(sub.fundId)?.name ?? ''
  const title = [name, line].filter(Boolean).join(' · ')
  const owner = ownerOf(sub, me.user.id, locale, requests)
  // D2 PAR-33 · États state 4: a paper form filed waits for the middle office.
  const paper = sub.paperSignature ?? null
  const statusLabel = paper
    ? t('partner.paper.status', locale)
    : t(`status.partner.${sub.status}` as MessageKey, locale)

  // The head line: « 20 000 € investis · frais d'entrée 3 %, soit 600 € · total 20 600 € ».
  const fees =
    sub.amount !== null && sub.entryFeeBp ? Math.round((sub.amount * sub.entryFeeBp) / 10_000) : 0
  const total = (sub.amount ?? 0) + fees
  const headLine =
    sub.amount === null
      ? say('partner.track.head.no_amount', locale, { reference: sub.reference })
      : fees > 0 && sub.entryFeeBp
        ? say('partner.track.head', locale, {
            amount: money(sub.amount, locale, 0, sub.currency),
            rate: formatPercent(sub.entryFeeBp / 100, {
              locale,
              decimals: sub.entryFeeBp % 100 === 0 ? 0 : 2,
            }),
            fees: money(fees, locale, 0, sub.currency),
            total: money(total, locale, 0, sub.currency),
            reference: sub.reference,
          })
        : say('partner.track.head.no_fees', locale, {
            amount: money(sub.amount, locale, 0, sub.currency),
            reference: sub.reference,
          })

  // D2 PAR-33-papier: the dialog of the paper form, while the order may take one.
  const paperForm = mayFilePaper(sub)
    ? {
        id: sub.id,
        holderId: holder.id,
        name,
        female,
        lead: [
          name,
          line,
          sub.amount !== null ? money(sub.amount, locale, 0, sub.currency) : null,
          t(paysByDebit(sub) ? 'partner.paper.lead.debit' : 'partner.paper.lead.transfer', locale),
        ]
          .filter(Boolean)
          .join(' · '),
        fundLine: line,
        order: { amount: sub.amount, entryFeeBp: sub.entryFeeBp, currency: sub.currency },
        attestedOn: paperDay(new Date(sub.statusChangedAt)),
        asksMandate: asksMandate(sub),
        total: money(total, locale, 0, sub.currency),
        store: fileScan,
        read: readScans,
        file: filePaper,
      }
    : null
  const filedBanner = paper ? paperBanner(paper, name, female, locale) : null

  // « Répondre pour la cliente »: a request made to the client, still open.
  const forClient = requests.find((r) => r.status === 'open' && r.addresseeRole === 'investor')
  const answering = query.repondre && forClient?.id === query.repondre ? forClient : undefined
  const who = (m: NonNullable<Request['messages']>[number], r: Request) => {
    if (m.authorUserId === me.user.id) {
      return m.onBehalfOfHolderId
        ? say('partner.track.thread.on_behalf', locale, {
            name: t('partner.track.thread.you', locale),
            client: name,
          })
        : t('partner.track.thread.you', locale)
    }
    if (m.authorUserId && m.authorUserId === r.addresseeUserId) return m.authorName ?? name
    return t('partner.track.thread.onevest', locale)
  }
  const messages = (r: Request): ThreadMessage[] =>
    (r.messages ?? []).map((m) => ({
      id: m.id,
      who: who(m, r),
      mine: m.authorUserId === me.user.id,
      time: say('partner.track.thread.at', locale, {
        date: day(m.createdAt, locale),
        time: clock(m.createdAt, locale),
      }),
      dateTime: m.createdAt,
      body: m.body,
      // The pieces sent with the message, by the names of the client's documents the adviser reads.
      attachments: m.documentIds.flatMap((docId) => {
        const doc = documents.find((d) => d.id === docId)
        return doc ? [{ name: doc.title, href: `/telecharger/${doc.id}` }] : []
      }),
    }))
  const to = (r: Request) =>
    t(
      (r.addresseeRole === 'adviser'
        ? 'partner.track.request.to.you'
        : `partner.track.request.to.client${f}`) as MessageKey,
      locale,
    )
  const openCount = requests.filter((r) => r.status === 'open').length
  const cancelLine = cancelNote(sub, female, locale)

  // The payment (Q11): « Attendu » until 1vest approves; then the transfer's or the debit's.
  const method = sub.payment?.method ?? sub.paymentMethod.method ?? 'transfer'
  const mandate = sub.paymentMethod.mandate
  const received = sub.payment && ['received', 'matched'].includes(sub.payment.status)
  const payRows =
    method === 'direct_debit'
      ? [
          ...(mandate
            ? [
                {
                  label: t('partner.track.pay.account', locale),
                  value: say('partner.track.pay.account.value', locale, {
                    last4: mandate.ibanLast4,
                  }),
                },
                {
                  label: t('partner.track.pay.mandate', locale),
                  value: say('partner.track.pay.mandate.value', locale, {
                    date: day(mandate.signedAt, locale),
                  }),
                },
              ]
            : []),
        ]
      : sub.payment?.dedicatedIban
        ? [
            { label: t('partner.track.pay.iban', locale), value: sub.payment.dedicatedIban },
            { label: t('partner.track.pay.reference', locale), value: sub.payment.reference },
          ]
        : []
  const payState = received ? (
    <PaymentStatus state="matched" title={t('partner.track.pay.done', locale)}>
      {t('partner.track.pay.done.body', locale)}
    </PaymentStatus>
  ) : sub.payment ? (
    <PaymentStatus state="expected" title={t('partner.track.pay.waiting', locale)}>
      {t('partner.track.pay.waiting.body', locale)}
    </PaymentStatus>
  ) : method === 'direct_debit' ? (
    <PaymentStatus state="expected" title={t('partner.track.pay.debit.after', locale)}>
      {t('partner.track.pay.debit.after.body', locale)}
    </PaymentStatus>
  ) : (
    <PaymentStatus state="expected" title={t('partner.track.pay.transfer.after', locale)}>
      {t(`partner.track.pay.transfer.after.body${f}` as MessageKey, locale)}
    </PaymentStatus>
  )
  const showPayment =
    sub.amount !== null && !['draft', 'cancelled', 'rejected'].includes(sub.status)
  const wide = requests.length > 0 || showPayment || Boolean(change || handled)

  // « Documents »: the order's own, then the key information document the client opened.
  const own = documents.filter((d) => d.subscriptionId === sub.id)
  const kid: FundDocument | undefined = sub.kidOpenedAt
    ? (fund?.documents ?? []).find(
        (d) => d.category === 'kid' && (!d.shareClassId || d.shareClassId === sub.shareClassId),
      )
    : undefined
  // The « Documents » block (PAR-33), in its order: the client's documents, then the KID opened.
  const blockDocs = [
    ...own.map((d) => {
      const type = TYPE[d.mimeType] ?? 'PDF'
      const category = sayMaybe(`partner.document.category.${d.category}`, locale)
      return {
        href: `/telecharger/${d.id}`,
        title: category ?? d.title,
        type,
        row: [category ? d.title : null, type].filter(Boolean).join(' · '),
        meta: [category ? d.title : null, line].filter(Boolean).join(' · '),
      }
    }),
    ...(kid && sub.kidOpenedAt
      ? [
          {
            href: `/telecharger/${kid.id}`,
            title: say('partner.track.doc.kid', locale, { line }),
            type: 'PDF',
            row: say(`partner.track.doc.kid.meta${f}` as MessageKey, locale, {
              version: sub.kidOpenedVersion ?? '',
              date: day(sub.kidOpenedAt, locale),
            }),
            meta: line,
          },
        ]
      : []),
  ]

  // The pieces sent with the requests' messages open in the viewer too (D2 v213), through the
  // client's documents.
  const pieces = documents.map((d) => ({
    href: `/telecharger/${d.id}`,
    title: d.title,
    meta: line,
  }))
  return (
    <DocumentShelf documents={pieces} locale={locale}>
      <div className="iv-vstack par-page">
        <PageTitle title={title} />
        <PageCrumb
          items={[{ label: t('portal.nav.partner.subscriptions', locale), href: '/souscriptions' }]}
          current={say('partner.track.crumb', locale, { name, fund: short })}
        />
        {query.attestee === '1' && (
          <StatusBanner tone="success">
            {t(`partner.track.attested${f}` as MessageKey, locale)}
          </StatusBanner>
        )}
        {query.confirmation === '1' && sentNow && (
          <Outcome
            state="resolved"
            title={say('partner.fill.sent', locale, {
              name,
              date: day(sentNow.occurredAt, locale),
              time: clock(sentNow.occurredAt, locale),
            })}
          >
            {t(`partner.fill.sent.body${f}` as MessageKey, locale)}
          </Outcome>
        )}
        {query.repondu === '1' && (
          <StatusBanner tone="success">
            {t(`partner.track.answered${f}` as MessageKey, locale)}
          </StatusBanner>
        )}
        <div className="par-head par-head--own par-head--loose">
          <div className="iv-vstack par-head__text">
            <p className="iv-t-title-2 par-head__title" aria-hidden="true">
              {title}
            </p>
            <p className="iv-t-body iv-muted iv-tnum">{headLine}</p>
            <div className="par-client__file">
              <Badge tone={paper ? 'info' : (STATUS_TONE[sub.status] ?? 'info')}>
                {statusLabel}
              </Badge>
              {!['units_issued', 'rejected', 'cancelled'].includes(sub.status) && (
                <OwnerBadge
                  owner={owner.who === 'me' ? 'me' : 'other'}
                  label={owner.label}
                  locale={locale}
                />
              )}
              <Age locale={locale}>{since(paper?.filedAt ?? sub.statusChangedAt, locale)}</Age>
            </div>
            {cancelLine && (
              // D2 v197 PAR-avant-clic 13 (#897): after the signature, the cancellation is
              // 1vest's; the menu no longer offers it, this line says so before any click.
              <p className="iv-t-footnote iv-muted par-track__cancel">
                {cancelLine.text}
                {cancelLine.writes && (
                  <>
                    {' '}
                    <NextLink className="iv-link iv-nowrap" href="/aide">
                      {t('partner.track.write', locale)}
                    </NextLink>
                  </>
                )}
              </p>
            )}
          </div>
          <TrackActions
            id={sub.id}
            name={name}
            female={female}
            summary={[
              name,
              line,
              sub.amount !== null ? money(sub.amount, locale, 0, sub.currency) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            answerHref={
              forClient
                ? `/souscriptions/${sub.id}?repondre=${forClient.id}#demande-${forClient.id}`
                : null
            }
            fillHref={mayFillForClient(sub) ? `/souscriptions/${sub.id}/remplir` : null}
            canSendBack={sub.actions.includes('send_back')}
            canCancel={sub.actions.includes('cancel')}
            sendBack={sendBack}
            cancel={cancelOrder}
            paper={paperForm}
            locale={locale}
          />
        </div>
        {filedBanner && (
          <StatusBanner title={filedBanner.title} wide>
            {` ${filedBanner.body}`}
          </StatusBanner>
        )}
        {query.papier === '1' && paper && <PaperFiled locale={locale} />}
        {/* Nothing in the wide column (a draft, a cancelled order): the two boxes side by side, so
          that no column is left empty (no hole in the page). */}
        <div className={wide ? 'par-cols' : 'par-grid2'}>
          <div className={wide ? 'iv-vstack par-cols__main' : 'par-none'}>
            {change && (
              <ChangeThread
                mode="track"
                id={sub.id}
                canAnswer={sub.actions.includes('attest')}
                change={change}
                name={name}
                female={female}
                at={say('partner.track.thread.at', locale, {
                  date: day(change.at, locale),
                  time: clock(change.at, locale),
                })}
                locale={locale}
              />
            )}
            {handled && (
              <ChangeDone
                name={name}
                writer={handled.by ?? name}
                message={{ at: handled.at, time: stamp(handled.at), text: handled.reason }}
                answer={
                  handled.answer
                    ? {
                        by: handled.answer.by ?? t('partner.track.thread.you', locale),
                        at: handled.answer.at,
                        time: stamp(handled.answer.at),
                        text: handled.answer.text,
                      }
                    : null
                }
                closed={[
                  say(
                    handled.done.length ? 'partner.change.done' : 'partner.change.done.plain',
                    locale,
                    {
                      date: day(handled.closedAt, locale),
                      time: clock(handled.closedAt, locale),
                      name: handled.closedBy ?? t('partner.track.thread.onevest', locale),
                      what: handled.done.join(', '),
                    },
                  ),
                  handled.back ? say('partner.change.done.back', locale, { client: name }) : null,
                ]
                  .filter(Boolean)
                  .join(' ')}
                locale={locale}
              />
            )}
            {requests.length > 0 && (
              <section className="iv-box" aria-labelledby="demandes">
                <div className="iv-box__head">
                  <h2 id="demandes" className="iv-box__title">
                    {t('partner.track.requests', locale)}
                  </h2>
                  {openCount > 0 && (
                    <Badge tone="warning">
                      {counted('partner.track.requests.open', openCount, locale)}
                    </Badge>
                  )}
                </div>
                <Requirements>
                  {requests.map((r) => (
                    <RequirementItem
                      key={r.id}
                      title={r.subject}
                      state={requestView(r, locale).state}
                      meta={say(
                        r.dueOn ? 'partner.track.request.meta.due' : 'partner.track.request.meta',
                        locale,
                        {
                          to: to(r),
                          date: day(r.createdAt, locale),
                          due: r.dueOn ? day(r.dueOn, locale) : '',
                        },
                      )}
                      locale={locale}
                    />
                  ))}
                </Requirements>
                {requests.map((r) => (
                  <div key={r.id} id={`demande-${r.id}`} className="iv-vstack par-thread">
                    <RequestThread
                      id={`fil-${r.id}`}
                      title={r.subject}
                      meta={
                        answering?.id === r.id
                          ? say(`partner.track.thread.answering${f}` as MessageKey, locale, {
                              date: day(r.createdAt, locale),
                            })
                          : t(
                              (r.addresseeRole === 'adviser'
                                ? 'partner.track.thread.meta.you'
                                : `partner.track.thread.meta${f}`) as MessageKey,
                              locale,
                            )
                      }
                      messages={messages(r)}
                      closed={requestView(r, locale).closed}
                      locale={locale}
                    />
                    {answering?.id === r.id && (
                      <AnswerForm
                        id={sub.id}
                        holderId={holder.id}
                        requestId={r.id}
                        action={answerForClient}
                        locale={locale}
                      />
                    )}
                  </div>
                ))}
              </section>
            )}
            {showPayment && (
              <PaymentCard
                id="reglement"
                wide
                title={t(`partner.track.pay.${method}` as MessageKey, locale)}
                status={
                  received
                    ? { tone: 'success', label: t('partner.track.pay.received', locale) }
                    : { tone: 'info', label: t('partner.track.pay.expected', locale) }
                }
                amount={money(sub.payment?.expectedAmount ?? total, locale, 2, sub.currency)}
                rows={payRows}
                state={payState}
                locale={locale}
              />
            )}
          </div>
          <div className={wide ? 'iv-vstack par-cols__side' : 'par-none'}>
            <section className="iv-box" aria-labelledby="avancement">
              <div className="iv-box__head">
                <h2 id="avancement" className="iv-box__title">
                  {t('partner.track.progress', locale)}
                </h2>
              </div>
              <div className="par-bare">
                <StatusTimeline
                  steps={progress(
                    sub.status,
                    lines,
                    open,
                    female,
                    locale,
                    change && { at: change.at, by: change.by ?? name },
                    company,
                    paper,
                    // D2 v211 PAR-31-revue 7: only a part that opens a tax regime of favour.
                    taxRegimeOf(fund) ? { discuss: sub.answers.taxToDiscuss === true } : null,
                  )}
                  locale={locale}
                />
              </div>
            </section>
            <section className="iv-box" aria-labelledby="documents">
              <div className="iv-box__head">
                <h2 id="documents" className="iv-box__title">
                  {t('partner.track.documents', locale)}
                </h2>
              </div>
              {own.length === 0 && !kid ? (
                <p className="iv-t-body iv-muted">{t('partner.track.documents.empty', locale)}</p>
              ) : (
                // D2 v213 PAR-visionneuse: each title opens the viewer, whose arrows go through the
                // documents of the block; the row's icon saves the file.
                <DocumentShelf documents={blockDocs} locale={locale}>
                  <List>
                    {blockDocs.map((d) => (
                      <DocumentLine
                        key={d.href}
                        href={d.href}
                        title={d.title}
                        type={d.type}
                        meta={d.row}
                        locale={locale}
                      />
                    ))}
                  </List>
                </DocumentShelf>
              )}
            </section>
          </div>
        </div>
      </div>
    </DocumentShelf>
  )
}
