import { t } from '@1vest/i18n'
import { Avatar, Badge, List, ListItem, StatusTimeline } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import {
  CompanyReportPanel,
  companyExpected,
  companyReviews,
  ReportBadge,
  reportRows,
} from '../../../../../components/company-report/panel'
import {
  EntityMessagesPanel,
  entityExpected,
  hostedEntities,
  MessagesCell,
} from '../../../../../components/entity-messages/panel'
import { ReviewBox } from '../../../../../components/household-box'
import { MemberMenu } from '../../../../../components/household-people'
import { SpotRequestsBox, spotExpected } from '../../../../../components/spot-requests'
import { byOwner, signerRole, UpdateLine } from '../../../../../components/update-line'
import { RemindFeedback } from '../../../../../components/updates'
import { partner } from '../../../../../lib/core'
import {
  counted,
  day,
  fileStatusLabel,
  money,
  parisDay,
  say,
  when,
} from '../../../../../lib/format'
import {
  FILE_TONE,
  genderOf,
  householdIn,
  memberActions,
  of,
  percent,
  personMeta,
  signatoryOf,
  subscriberMeta,
} from '../../../../../lib/household'
import { eventRows } from '../../../../../lib/lines'
import { session } from '../../../../../lib/session'

/**
 * PAR-21 « Fiche d'un foyer » (D2 v148 `PAR-21-foyer`), « Synthèse »: what is expected of the
 * household's files, its subscribers with their line of PAR-20, its last events, its persons and
 * the year's review (D2 v150). Any adviser of the household's firm reads it; `core` answers 404
 * to anyone else.
 */
export default async function HouseholdPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const { id } = await params
  const asked = (await searchParams) ?? {}
  const { me, locale } = await session()
  const file = await partner.household(id)
  if (!file) notFound()
  const base = `/clients/foyers/${file.id}`
  const [timelines, updates, spot, hosted, own] = await Promise.all([
    Promise.all(
      file.subscribers.map(async (s) => ({ s, lines: await partner.holderTimeline(s.holderId) })),
    ),
    Promise.all(
      file.subscribers.map(async (s) => ({
        s,
        line:
          (await partner.updatesDue({ holder: s.holderId }).catch(() => null))?.clients.find(
            (c) => c.holderId === s.holderId,
          ) ?? null,
      })),
    ),
    // A sampling check's requests on the household (D2 v194 9 a).
    partner.spotRequests({ household: id }),
    // D2 v217 state 2: its companies' messages, filed with them and opened here.
    hostedEntities(
      file.subscribers.filter((s) => s.type === 'legal_entity'),
      base,
    ),
    // A person's own messages: her « Messages » tab.
    Promise.all(
      file.subscribers
        .filter((s) => s.type === 'person')
        .map(async (s) => ({
          id: s.holderId,
          count: (await partner.clientMessages(s.holderId).catch(() => null))?.items.length ?? 0,
        })),
    ),
  ])
  // #1247 (D2 v212 1): a report on the file of a company this page holds, and its client's line.
  const companyFiles = await companyReviews(hosted.map((h) => h.id))
  const panelRows = await reportRows(companyFiles, asked, me.user.id, locale)
  const reported = companyExpected(companyFiles, base, locale)
  const main = file.members.find((m) => m.mainContact) ?? file.members[0]
  const name = file.name ?? main?.name ?? ''
  const now = new Date()
  const today = parisDay(now)
  // « Ce qui est attendu »: each subscriber's line as `core` serves it to PAR-26
  // (`updates-due?holder=`), with the reminder or the invitation `core` would send.
  const order = byOwner(now)
  const expected = updates
    .flatMap(({ s, line }) => (line ? [{ s, line }] : []))
    // « À vous d'agir », then « Votre client », then « 1vest » (D2 v193 `PAR-21-attendu`).
    .sort((a, b) => order(a.line, b.line))
    .map(({ s, line }) => (
      <UpdateLine
        key={s.holderId}
        line={line}
        name={s.name}
        role={signerRole(s, line, locale)}
        householdId={file.id}
        adviser={me.user.displayName}
        locale={locale}
        now={now}
      />
    ))

  // The subscribers' events, and the household's yearly reviews (D2 v148: « Revue annuelle faite,
  // en visio · Enregistrée par Nadia Ferrand »), one line for a review shared by its clients.
  const reviews = [
    ...new Map(
      file.review.rows.map((r) => [
        [r.reviewedOn, r.outcome, r.channel, r.recordedBy].join('|'),
        {
          id: `review-${r.personId}`,
          at: r.reviewedOn,
          label: say(`partner.household.events.review.${r.outcome}`, locale, {
            channel: say(`partner.household.channel.${r.channel}`, locale),
          }),
          meta: [
            r.recordedBy
              ? say('partner.household.events.recorded', locale, { name: r.recordedBy })
              : null,
            day(r.reviewedOn, locale),
          ]
            .filter(Boolean)
            .join(' · '),
        },
      ]),
    ).values(),
  ]
  const events = [
    ...timelines.flatMap(({ s, lines }) =>
      eventRows(
        lines,
        {
          id: s.holderId,
          name: s.name,
          female: genderOf(s.signatory?.type === 'self' ? s.signatory.civility : null) === 'f',
          company: s.type === 'legal_entity',
        },
        locale,
      ).map((e) => ({
        id: e.id,
        at: e.at,
        label: e.reference ? `${e.label} · ${e.reference.text}` : e.label,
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
      })),
    ),
    // « Relance : revue du dossier de Santerre Participations SAS · Envoyée à Olivier Santerre ».
    ...timelines.flatMap(({ s, lines }) =>
      lines
        .filter((l) => l.action === 'file.reminded')
        .map((l) => {
          const to =
            (typeof l.after?.toName === 'string' ? l.after.toName : null) ??
            s.signatory?.name ??
            null
          return {
            id: l.id,
            at: l.occurredAt,
            label: say('partner.household.events.reminded', locale, {
              of: of(s.name, locale),
              name: s.name,
            }),
            meta: [
              to ? say('partner.household.events.sent', locale, { name: to }) : null,
              when(l.occurredAt, locale),
            ]
              .filter(Boolean)
              .join(' · '),
          }
        }),
    ),
    ...reviews,
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5)
  const valued = file.subscribers.filter((s) => s.line?.value)
  const total = valued.reduce((sum, s) => sum + (s.line?.value?.amount ?? 0), 0)

  return (
    <>
      {expected.length +
        reported.first.length +
        reported.client.length +
        entityExpected(hosted, base, locale).length +
        spot.filter((r) => r.state === 'to_provide' || r.state === 'late').length >
        0 && (
        // « Inviter … » says, over the box, that the invitation went (as PAR-26 does).
        <RemindFeedback locale={locale}>
          <section className="iv-box" aria-labelledby="attendu">
            <div className="iv-box__head">
              <h2 id="attendu" className="iv-box__title">
                {t('partner.client.expected', locale)}
              </h2>
            </div>
            <List>
              {[
                ...reported.first,
                ...reported.client,
                ...entityExpected(hosted, base, locale),
                ...spotExpected(spot, locale),
                ...expected,
              ]}
            </List>
          </section>
        </RemindFeedback>
      )}
      <SpotRequestsBox list={spot} name={name} paths={[base]} locale={locale} />

      <section className="iv-box" aria-labelledby="souscripteurs">
        <div className="iv-box__head">
          <h2 id="souscripteurs" className="iv-box__title">
            {say('partner.household.subscribers', locale)}
          </h2>
        </div>
        <div className="iv-datatable-wrap par-souscr">
          <table className="iv-datatable iv-datatable--rowlink">
            <caption className="iv-sr">
              {say('partner.household.subscribers.caption', locale, { name })}
            </caption>
            <thead>
              <tr>
                <th scope="col">{say('partner.household.col.subscriber', locale)}</th>
                <th scope="col">{say('partner.household.col.signatory', locale)}</th>
                <th scope="col">{t('partner.em.col', locale)}</th>
                <th scope="col">{say('partner.household.col.owners', locale)}</th>
                <th scope="col">{say('partner.household.col.file', locale)}</th>
                <th scope="col" className="is-num">
                  {say('partner.household.col.value', locale)}
                </th>
              </tr>
            </thead>
            <tbody>
              {file.subscribers.map((s) => {
                const f = s.line?.file
                return (
                  <tr key={s.holderId}>
                    <td data-label={say('partner.household.col.subscriber', locale)}>
                      <NextLink className="iv-link iv-rowlink" href={`/clients/${s.holderId}`}>
                        {s.name}
                      </NextLink>
                      <br />
                      <small>{subscriberMeta(s, locale)}</small>
                      <ReportBadge
                        review={companyFiles.find((r) => r.holderId === s.holderId)}
                        locale={locale}
                      />
                    </td>
                    <td data-label={say('partner.household.col.signatory', locale)}>
                      {signatoryOf(s, locale)}
                    </td>
                    <td data-label={t('partner.em.col', locale)}>
                      <MessagesCell
                        hosted={hosted.find((h) => h.id === s.holderId)}
                        person={own.find((p) => p.id === s.holderId)}
                        page={base}
                        locale={locale}
                      />
                    </td>
                    <td data-label={say('partner.household.col.owners', locale)}>
                      {s.owners.length === 0
                        ? t('partner.dash', locale)
                        : s.owners.map((o, i) => (
                            <span key={o.name}>
                              {i > 0 && <br />}
                              {o.percentBp === null
                                ? o.name
                                : say('partner.household.owner', locale, {
                                    name: o.name,
                                    percent: percent(o.percentBp, locale) ?? '',
                                  })}
                            </span>
                          ))}
                    </td>
                    <td data-label={say('partner.household.col.file', locale)}>
                      {f ? (
                        <>
                          <Badge tone={FILE_TONE[f.status] ?? 'info'}>
                            {fileStatusLabel(f.status, locale)}
                          </Badge>
                          {f.dueOn && (
                            <>
                              <br />
                              <small>
                                {f.dueOn < today ? (
                                  <span className="iv-age iv-age--red">
                                    {say('partner.household.overdue', locale, {
                                      date: day(f.dueOn, locale),
                                    })}
                                  </span>
                                ) : (
                                  say('partner.household.next_review', locale, {
                                    date: day(f.dueOn, locale),
                                  })
                                )}
                              </small>
                            </>
                          )}
                        </>
                      ) : (
                        t('partner.dash', locale)
                      )}
                    </td>
                    <td data-label={say('partner.household.col.value', locale)} className="is-num">
                      {s.line?.value
                        ? money(s.line.value.amount, locale)
                        : t('partner.dash', locale)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            {valued.length > 0 && (
              <tfoot>
                <tr>
                  <th scope="row" colSpan={5}>
                    {counted('partner.household.total', file.subscribers.length, locale)}
                  </th>
                  <td className="is-num">{money(total, locale)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="iv-t-footnote iv-muted par-household__note">
          {say('partner.household.subscribers.note', locale)}
        </p>
      </section>

      <div className="par-cols">
        <div className="iv-vstack par-cols__main">
          <section className="iv-box" aria-labelledby="evenements">
            <div className="iv-box__head">
              <h2 id="evenements" className="iv-box__title">
                {say('partner.household.events', locale)}
              </h2>
              <NextLink className="iv-link iv-link--alone" href={`${base}/activite`}>
                {say('partner.household.events.all', locale)}
              </NextLink>
            </div>
            {events.length === 0 ? (
              <p className="iv-t-body iv-muted">{say('partner.household.events.empty', locale)}</p>
            ) : (
              <div className="par-bare">
                <StatusTimeline
                  steps={events.map((e) => ({
                    id: e.id,
                    label: e.label,
                    state: 'done' as const,
                    meta: e.meta,
                  }))}
                  locale={locale}
                />
              </div>
            )}
          </section>
        </div>
        <div className="iv-vstack par-cols__side">
          <section className="iv-box" aria-labelledby="personnes">
            <div className="iv-box__head">
              <h2 id="personnes" className="iv-box__title">
                {say('partner.household.people', locale)}
              </h2>
            </div>
            <List>
              {file.members.map((m) => (
                <ListItem
                  key={m.personId}
                  lead={<Avatar name={m.name} size="sm" decorative />}
                  title={m.name}
                  meta={personMeta(m, file, locale)}
                  trail={
                    <MemberMenu
                      actions={memberActions(
                        file,
                        m,
                        {
                          referent: file.referent?.name ?? null,
                          review: (() => {
                            const r = file.review.rows.find((x) => x.personId === m.personId)
                            return r ? { year: file.review.year, on: r.reviewedOn } : null
                          })(),
                        },
                        locale,
                        (iso) => day(iso, locale),
                      )}
                      locale={locale}
                    />
                  }
                />
              ))}
            </List>
            <p className="iv-t-footnote iv-muted par-household__note">
              {say('partner.household.people.note', locale)}
            </p>
            <NextLink
              className="iv-link iv-t-footnote par-household__add"
              href={`/clients/nouveau?foyer=${encodeURIComponent(file.id)}`}
            >
              {say('partner.household.people.add', locale)}
            </NextLink>
          </section>
          <ReviewBox file={file} paths={[base]} locale={locale} />
        </div>
      </div>
      <CompanyReportPanel
        rows={panelRows}
        reviews={companyFiles}
        page={base}
        asked={asked}
        me={me.user.id}
        locale={locale}
      />
      <EntityMessagesPanel
        hosted={hosted}
        household={householdIn(file, locale)}
        page={base}
        asked={asked}
        locale={locale}
      />
    </>
  )
}
