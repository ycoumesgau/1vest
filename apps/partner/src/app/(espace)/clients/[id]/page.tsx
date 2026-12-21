import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { Badge, KeyValue, List, ListItem, StatusTimeline, SummaryCard } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { ClientRemuneration } from '../../../../components/client-remuneration'
import {
  CompanyReportPanel,
  companyExpected,
  companyReviews,
  ReportBadge,
  reportRows,
} from '../../../../components/company-report/panel'
import { ContactBox } from '../../../../components/contact-box'
import {
  EntityMessagesPanel,
  entityExpected,
  hostedEntities,
  MessagesCell,
} from '../../../../components/entity-messages/panel'
import { ReviewBox } from '../../../../components/household-box'
import { redemptionOverview } from '../../../../components/redemption-overview'
import { SpotRequestsBox, spotExpected } from '../../../../components/spot-requests'
import { byOwner, roleText, signerRole, UpdateLine } from '../../../../components/update-line'
import { blockStateKey } from '../../../../lib/block-state'
import { clientRecord, IN_PROGRESS } from '../../../../lib/client'
import { messageAt } from '../../../../lib/client-messages'
import { type FileView, partner } from '../../../../lib/core'
import { orderHref } from '../../../../lib/dashboard'
import {
  counted,
  day,
  feminine,
  holderName,
  isCompany,
  money,
  say,
  sayMaybe,
  when,
} from '../../../../lib/format'
import { householdIn, signatoryOf, subscriberMeta } from '../../../../lib/household'
import { eventRows, fundIndex, orderLine } from '../../../../lib/lines'
import { ownerOf } from '../../../../lib/owner'
import { session } from '../../../../lib/session'

const BLOCKS = ['contact', 'wealth_and_source_of_funds', 'tax_residence', 'identity'] as const

/** A block of the file in a few words (PAR-21 « Dossier investisseur »). */
function blockValue(
  block: NonNullable<FileView['blocks']>[number],
  female: boolean,
  locale: Locale,
): string {
  if (block.status !== 'up_to_date') {
    return t(blockStateKey(block.status), locale)
  }
  const data = block.data ?? {}
  if (block.kind === 'identity') {
    const doc = data.idDocument as { type?: string; expiresOn?: string } | undefined
    const name = doc?.type ? sayMaybe(`partner.client.block.identity.${doc.type}`, locale) : null
    if (name && (doc?.expiresOn ?? block.validUntil)) {
      return say('partner.client.block.identity.value', locale, {
        document: name,
        date: day((doc?.expiresOn ?? block.validUntil) as string, locale),
      })
    }
  }
  if (block.kind === 'tax_residence') {
    const residences = (data.residences as { country: string }[] | undefined) ?? []
    if (residences.length > 0) {
      const names = new Intl.DisplayNames([locale === 'fr' ? 'fr-FR' : 'en-GB'], {
        type: 'region',
      })
      return say(
        female ? 'partner.client.block.tax.value.f' : 'partner.client.block.tax.value',
        locale,
        { countries: residences.map((r) => names.of(r.country) ?? r.country).join(', ') },
      )
    }
  }
  return t('partner.client.block.up_to_date', locale)
}

/** PAR-21 « Synthèse » (D2 v115): what is expected, the portfolio's value, the file, events. */
export default async function ClientOverview({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  const query = (await searchParams) ?? {}
  const { me, locale } = await session()
  const record = await clientRecord(id)
  if (!record) notFound()
  const { holder, file, subscriptions } = record
  const name = holderName(holder)
  const current = subscriptions.filter((s) => IN_PROGRESS.includes(s.status))
  const [positions, funds, lines, requests, household, redemptions, contact, updates, spot, pay] =
    await Promise.all([
      partner.positions(id),
      partner.funds(),
      partner.holderTimeline(id),
      Promise.all(current.map(async (sub) => ({ sub, list: await partner.requests(sub.id) }))),
      holder.householdId ? partner.household(holder.householdId) : Promise.resolve(null),
      // Its redemption requests (D2 v153 `PAR-21-rachat-etats`, states 5 and 6).
      redemptionOverview(id, feminine(holder), locale, isCompany(holder)),
      // « Contact » (D2 v177 `PAR-26-suite` state 14).
      partner.holderContact(id),
      // Its file's update, as PAR-26 serves its line (`updates-due?holder=`).
      // A failed read leaves the line out, never the page.
      partner.updatesDue({ holder: id }).catch(() => null),
      // A sampling check's requests, on the sheet of a household's only client (D2 v194 9 a).
      holder.householdId
        ? partner
            .spotRequests({ household: holder.householdId })
            .then((list) => list.filter((r) => r.holderId === id))
        : Promise.resolve([]),
      // « Rémunération perçue sur ce client » (D2 PAR-21 · États 4): the firm head's only. A
      // failed read leaves the block out, never the page.
      partner.holderRemuneration(id).catch(() => null),
    ])
  // « Revue annuelle » (D2 v150 PAR-21): the client's own row (state 1); on a company's file, the
  // row of the client who signs for it, its legal representative first (state 10).
  const signer = household?.members
    .filter((m) => m.signs.some((s) => s.holderId === id))
    .sort(
      (a, b) =>
        Number(b.signs.some((s) => s.holderId === id && s.type === 'legal_representative')) -
        Number(a.signs.some((s) => s.holderId === id && s.type === 'legal_representative')),
    )[0]
  const reviewed = !household
    ? null
    : holder.person
      ? (holder.personId ?? null)
      : (signer?.personId ?? null)
  const index = fundIndex(funds, positions?.positions)
  const events = eventRows(
    lines,
    { id, name, female: feminine(holder), company: isCompany(holder) },
    locale,
  ).slice(0, 3)

  // D2 v214 state 6: a client's message the reader has not opened heads « Ce qui est attendu »,
  // for the reader alone (a head on another adviser's client sees no line). A company's messages
  // are filed with it, on the page that holds its line (D2 v217 state 3).
  const here = `/clients/${id}`
  const [mine, hosted] = await Promise.all([
    holder.type === 'person' ? partner.clientMessages(id) : Promise.resolve(null),
    hostedEntities(
      [
        ...(isCompany(holder) && !household?.subscribers.some((s) => s.holderId === id)
          ? [
              {
                holderId: id,
                name,
                legalForm: holder.organisation?.legalForm ?? null,
                signatory: null,
              },
            ]
          : []),
        ...(household?.subscribers.filter((s) => s.type === 'legal_entity') ?? []),
      ],
      here,
    ),
  ])
  // #1247 (D2 v212 1): a report on the file of a company this page holds, and its client's line.
  const reviews = await companyReviews(hosted.map((h) => h.id))
  const panelRows = await reportRows(reviews, query, me.user.id, locale)
  const reported = companyExpected(reviews, here, locale)
  const unread = (mine?.items ?? []).filter((m) => m.unread)
  const toRead = unread.map((m) => (
    <ListItem
      key={m.id}
      href={`/clients/${id}/messages?message=${m.id}`}
      linkAs={NextLink}
      icon="mail"
      title={say(
        /^[aeiouyhàâäéèêëîïôöûüù]/i.test(name)
          ? 'partner.msg.expected.vowel'
          : 'partner.msg.expected',
        locale,
        { name },
      )}
      meta={[
        `« ${t(`adviser_message.subject.${m.subject}` as MessageKey, locale)} »`,
        m.subscription?.shareClass
          ? say('partner.msg.order', locale, {
              fund: m.subscription.fundShort ?? m.subscription.fund ?? '',
              code: m.subscription.shareClass,
            })
          : (m.subscription?.fundShort ?? m.subscription?.fund),
        messageAt(m.createdAt, locale),
      ]
        .filter(Boolean)
        .join(' · ')}
      trail={
        <>
          <span className="iv-button iv-button--secondary iv-button--sm">
            {t('partner.msg.expected.read', locale)}
          </span>
          <span className="iv-owner iv-owner--me">
            <span className="iv-sr">{t('partner.client.expected.owner', locale)}</span>
            {t('partner.msg.expected.owner', locale)}
          </span>
        </>
      }
    />
  ))
  // « Ce qui est attendu »: the open requests of 1vest, then the orders waiting on someone.
  const asked = requests.flatMap(({ sub, list }) =>
    list
      .filter((r) => r.status === 'open')
      .map((r) => (
        <ListItem
          key={r.id}
          href={`/souscriptions/${sub.id}#demande-${r.id}`}
          linkAs={NextLink}
          icon="attach"
          title={r.subject}
          meta={say('partner.client.expected.request.meta', locale, {
            date: day(r.createdAt, locale),
            line: orderLine(sub, index, locale),
          })}
          trail={
            <span className="iv-owner">
              <span className="iv-sr">{t('partner.client.expected.owner', locale)}</span>
              {r.addresseeRole === 'adviser'
                ? t('partner.client.owner.you', locale)
                : t('partner.client.owner.client', locale)}
            </span>
          }
        />
      )),
  )
  const waiting = current
    .filter(
      (s) => !requests.some((r) => r.sub.id === s.id && r.list.some((q) => q.status === 'open')),
    )
    .map((sub) => (
      <ListItem
        key={sub.id}
        href={orderHref(sub)}
        linkAs={NextLink}
        icon="document"
        title={sayMaybe(`status.partner.${sub.status}`, locale) ?? ''}
        meta={say('partner.client.expected.subscription.meta', locale, {
          line: orderLine(sub, index, locale),
        })}
        trail={
          <span className="iv-owner">
            <span className="iv-sr">{t('partner.client.expected.owner', locale)}</span>
            {
              ownerOf(sub, me.user.id, locale, requests.find((r) => r.sub.id === sub.id)?.list)
                .label
            }
          </span>
        }
      />
    ))
  // Its file's update, as PAR-26 lists it, and the updates of the companies the client signs
  // for, named by the company (D2 v193 `PAR-21-attendu`, state 2): the line of the household's
  // page, at the rank of the documents asked for.
  const update = updates?.clients.find((c) => c.holderId === id) ?? null
  const personId = holder.person ? (holder.personId ?? null) : null
  const signed = personId
    ? (household?.members
        .find((m) => m.personId === personId)
        ?.signs.filter((s) => s.holderId !== id)
        .map((s) => s.holderId) ?? [])
    : []
  const companies = (
    await Promise.all(
      signed.map(async (holderId) => {
        const line = (
          await partner.updatesDue({ holder: holderId }).catch(() => null)
        )?.clients.find((c) => c.holderId === holderId)
        // Only where `core` reminds this client: the line is theirs to act on.
        return line && line.remind?.to.personId === personId
          ? {
              line,
              name:
                household?.subscribers.find((s) => s.holderId === holderId)?.name ??
                line.holderName ??
                '',
            }
          : null
      }),
    )
  ).filter((c) => c !== null)
  // Who « 1 relance à … » names on a company's page, with their role: the household's signer,
  // else the Contact block's person when it is the one `core` reminds (by name: the block serves
  // no person id).
  const role = update
    ? signerRole(
        household?.subscribers.find((s) => s.holderId === id),
        update,
        locale,
      ) ||
      (contact?.for && contact.person && contact.person.name === update.remind?.to.name
        ? roleText(contact.for.role, contact.for.legalForm, contact.person.civility, locale)
        : '')
    : ''
  const now = new Date()
  const order = byOwner(now)
  const updateLine = [
    ...(update
      ? [{ line: update, name: null, role, self: update.remind?.to.personId === personId }]
      : []),
    ...companies.map((c) => ({ ...c, role: '', self: true })),
  ]
    .sort((a, b) => order(a.line, b.line))
    .map((u) => (
      <UpdateLine
        key={u.line.holderId}
        line={u.line}
        name={u.name}
        role={u.role}
        self={u.self && personId !== null}
        // Her Contact block, or the company's own page, invites and sends the invitation again,
        // under the same 48 hours and the same locks (D2 v178 15 a): the line never goes around
        // them.
        invite={false}
        // A company's « Relancer », asked from her page: her page is read again.
        {...(u.line.holderId === id ? {} : { clientId: id })}
        adviser={me.user.displayName}
        locale={locale}
        now={now}
      />
    ))
  const expected = [
    ...reported.first,
    ...reported.client,
    ...entityExpected(hosted, here, locale),
    ...toRead,
    ...spotExpected(spot, locale),
    ...updateLine,
    ...asked,
    ...redemptions.expected,
    ...waiting,
  ]
  const totals = positions?.totals
  const navs = (positions?.positions ?? []).map((p) => p.nav?.date).filter(Boolean) as string[]
  navs.sort()
  const blocks = file?.blocks ?? []

  return (
    <>
      {redemptions.boxes}
      {expected.length > 0 && (
        <section className="iv-box" aria-labelledby="attendu">
          <div className="iv-box__head">
            <h2 id="attendu" className="iv-box__title">
              {t('partner.client.expected', locale)}
            </h2>
          </div>
          <List>{expected}</List>
        </section>
      )}
      <SpotRequestsBox
        list={spot}
        name={name}
        paths={[`/clients/${id}`, ...(household ? [`/clients/foyers/${household.id}`] : [])]}
        locale={locale}
      />
      {/* D2 v217 state 2: the companies whose messages this page holds, each line opening them;
          without a message, the cell is empty. */}
      {hosted.length > 0 && (
        <section className="iv-box" aria-labelledby="souscripteurs">
          <div className="iv-box__head">
            <h2 id="souscripteurs" className="iv-box__title">
              {t('partner.em.subscribers', locale)}
            </h2>
          </div>
          <div className="iv-datatable-wrap par-souscr">
            <table className="iv-datatable iv-datatable--rowlink">
              <caption className="iv-sr">
                {say('partner.em.subscribers.caption', locale, { name })}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{say('partner.household.col.subscriber', locale)}</th>
                  <th scope="col">{say('partner.household.col.signatory', locale)}</th>
                  <th scope="col">{t('partner.em.col', locale)}</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ...(holder.type === 'person'
                    ? [household?.subscribers.find((s) => s.holderId === id) ?? null]
                    : []),
                  ...hosted.map(
                    (h) => household?.subscribers.find((s) => s.holderId === h.id) ?? h,
                  ),
                ].map((s) => {
                  if (!s) return null
                  const row = 'holderId' in s ? s : null
                  const key = row?.holderId ?? ('id' in s ? s.id : id)
                  return (
                    <tr key={key}>
                      <td data-label={say('partner.household.col.subscriber', locale)}>
                        <NextLink className="iv-link iv-rowlink" href={`/clients/${key}`}>
                          {s.name}
                        </NextLink>
                        {row && (
                          <>
                            <br />
                            <small>{subscriberMeta(row, locale)}</small>
                          </>
                        )}
                        <ReportBadge
                          review={reviews.find((r) => r.holderId === key)}
                          locale={locale}
                        />
                      </td>
                      <td data-label={say('partner.household.col.signatory', locale)}>
                        {row ? signatoryOf(row, locale) : t('partner.dash', locale)}
                      </td>
                      <td data-label={t('partner.em.col', locale)}>
                        <MessagesCell
                          hosted={hosted.find((h) => h.id === key)}
                          person={key === id && mine ? { id, count: mine.items.length } : undefined}
                          page={here}
                          locale={locale}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className="par-cols">
        <div className="iv-vstack par-cols__main">
          <section className="iv-vstack" aria-labelledby="valeur">
            <h2 id="valeur" className="iv-sr">
              {t('partner.client.value', locale)}
            </h2>
            {totals && totals.positions > 0 ? (
              <>
                <SummaryCard
                  id="valeur-client"
                  wide
                  label={t('partner.client.value.label', locale)}
                  value={money(totals.value, locale, 0, totals.currency)}
                  meta={
                    <>
                      <span>{counted('partner.funds', totals.funds, locale)}</span>
                      {(totals.directValue ?? 0) > 0 && (
                        // What she shows of her direct orders (D2 v133): counted, and said.
                        <span>
                          {say('partner.direct.of_which', locale, {
                            amount: money(totals.directValue ?? 0, locale, 0, totals.currency),
                          })}
                        </span>
                      )}
                      {navs.length > 0 && (
                        <span>
                          {say('partner.nav.range.by_fund', locale, {
                            from: day(navs[0] as string, locale),
                            to: day(navs[navs.length - 1] as string, locale),
                          })}
                        </span>
                      )}
                    </>
                  }
                  locale={locale}
                />
                <p className="iv-t-footnote iv-muted">{t('partner.client.value.note', locale)}</p>
              </>
            ) : (
              <p className="iv-t-body iv-muted">{t('partner.client.value.empty', locale)}</p>
            )}
          </section>
          {pay && (
            <ClientRemuneration pay={pay} name={name} female={feminine(holder)} locale={locale} />
          )}
          <section className="iv-box" aria-labelledby="evenements">
            <div className="iv-box__head">
              <h2 id="evenements" className="iv-box__title">
                {t('partner.client.events', locale)}
              </h2>
              <NextLink className="iv-link iv-link--alone" href={`/clients/${id}/activite`}>
                {t('partner.client.events.all', locale)}
              </NextLink>
            </div>
            {events.length === 0 ? (
              <p className="iv-t-body iv-muted">{t('partner.client.events.empty', locale)}</p>
            ) : (
              <div className="par-bare">
                <StatusTimeline
                  steps={events.map((e) => ({
                    id: e.id,
                    label: e.reference ? `${e.label} · ${e.reference.text}` : e.label,
                    state: 'done' as const,
                    meta: [
                      // A company report's block, field, or what left first (D2 v219 4).
                      ...(e.detail ? [e.detail] : []),
                      ...(e.byInLabel
                        ? []
                        : [
                            e.by
                              ? say('partner.client.events.by', locale, { name: e.by })
                              : t('partner.client.events.by_onevest', locale),
                          ]),
                      when(e.at, locale),
                    ].join(' · '),
                  }))}
                  locale={locale}
                />
              </div>
            )}
          </section>
        </div>
        <div className="iv-vstack par-cols__side">
          <section className="iv-box" aria-labelledby="dossier">
            <div className="iv-box__head">
              <h2 id="dossier" className="iv-box__title">
                {t('partner.client.file', locale)}
              </h2>
              {file?.status === 'approved' && file.approvedAt && (
                <Badge tone="success">
                  {say('partner.client.file.approved_on', locale, {
                    date: day(file.approvedAt, locale),
                  })}
                </Badge>
              )}
            </div>
            {blocks.length === 0 ? (
              <p className="iv-t-body iv-muted">{t('partner.client.file.none', locale)}</p>
            ) : (
              <KeyValue
                stacked
                items={BLOCKS.flatMap((kind) => {
                  const block = blocks.find((b) => b.kind === kind)
                  return block
                    ? [
                        {
                          key: kind,
                          label: t(`partner.client.block.${kind}`, locale),
                          value: blockValue(block, feminine(holder), locale),
                        },
                      ]
                    : []
                })}
              />
            )}
          </section>
          {contact && (
            <ContactBox
              holderId={id}
              contact={contact}
              female={holder.person ? feminine(holder) : false}
              company={!holder.person}
              adviser={me.user.displayName}
              locale={locale}
            />
          )}
          {household && reviewed && (
            <ReviewBox
              file={household}
              only={reviewed}
              {...(holder.person ? {} : { company: id })}
              paths={[`/clients/${id}`, `/clients/foyers/${household.id}`]}
              locale={locale}
            />
          )}
        </div>
      </div>
      <CompanyReportPanel
        rows={panelRows}
        reviews={reviews}
        page={here}
        asked={query}
        me={me.user.id}
        locale={locale}
      />
      <EntityMessagesPanel
        hosted={hosted}
        household={household ? householdIn(household, locale) : null}
        page={here}
        asked={query}
        locale={locale}
      />
    </>
  )
}
