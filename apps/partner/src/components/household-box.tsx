import '../app/(espace)/clients/foyers/household.css'

import type { Locale, MessageKey } from '@1vest/i18n'
import { DocumentOpen } from '@1vest/portal/documents'
import { Badge, type BadgeTone } from '@1vest/ui'
import type { HouseholdFile } from '../lib/core'
import { day, say } from '../lib/format'
import { genderOf, of, roleOf } from '../lib/household'
import { HouseholdReview, type ReviewPerson } from './household-review'

type Member = HouseholdFile['members'][number]
type Row = HouseholdFile['review']['rows'][number]

const list = (items: string[], locale: Locale) =>
  new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' }).format(items)

/** « Olivier et Anne Santerre » when they share a name, else each full name. */
export function membersLine(members: Member[], locale: Locale) {
  const last = members[0]?.lastName
  if (members.length > 1 && members.every((m) => m.lastName === last && m.firstNames)) {
    return say('partner.household.names', locale, {
      first: list(
        members.map((m) => m.firstNames as string),
        locale,
      ),
      last: last ?? '',
    })
  }
  return list(
    members.map((m) => m.name),
    locale,
  )
}

/** « deux souscripteurs », … (D2 v148: « leurs trois souscripteurs »). */
function subscribersWord(count: number, locale: Locale) {
  if (count === 1) return say('partner.household.subscribers.count.1', locale)
  return count >= 2 && count <= 5
    ? say(`partner.household.subscribers.count.${count}` as MessageKey, locale)
    : say('partner.household.subscribers.count.many', locale, { count })
}

const TONE: Record<Row['outcome'], BadgeTone> = {
  done: 'success',
  offered_declined: 'info',
  offered_no_answer: 'info',
}

/** The latest review of the year among the rows given. */
const latest = (rows: Row[]) =>
  [...rows].sort((a, b) => b.reviewedOn.localeCompare(a.reviewedOn))[0] ?? null

/** What a review says in one sentence: « Le 23/06/2026, en visio, avec Nadia Ferrand. » */
function said(row: Row, locale: Locale, withWhom?: string) {
  const values = {
    date: day(row.reviewedOn, locale),
    channel: say(`partner.household.channel.${row.channel}`, locale),
  }
  if (row.outcome !== 'done') return say('partner.household.review.offered', locale, values)
  if (withWhom) return say('partner.household.review.done', locale, { ...values, by: withWhom })
  return row.recordedBy
    ? say('partner.household.review.done', locale, { ...values, by: row.recordedBy })
    : say('partner.household.review.done.nobody', locale, values)
}

/** Under a client's name in the window: « En nom propre », « En nom propre et Alcyon Invest ». */
function detailOf(m: Member, locale: Locale) {
  const companies = m.signs.map((s) => s.name)
  if (m.holderId && companies.length > 0) {
    return say('partner.household.dialog.member.own_and', locale, {
      companies: list(companies, locale),
    })
  }
  if (m.holderId) return say('partner.household.dialog.member.own', locale)
  if (companies.length > 0) return list(companies, locale)
  // A client who signs for nothing: the companies they own (D2 draws no such client).
  return m.owns.length > 0
    ? list(
        m.owns.map((o) => o.name),
        locale,
      )
    : null
}

/**
 * « Revue annuelle {year} » (D2 v148 `PAR-21-foyer`, v150 `PAR-21` and `PAR-21-foyer-etats`
 * state 1): the year's review of a household, or of one client of it on their own file, with
 * « Enregistrer une revue annuelle » for any adviser of the firm and the report, when a file is
 * behind it.
 *
 * `only` names the client whose file it is (PAR-21): the box reads their row alone, and the
 * window records for them alone.
 */
export function ReviewBox({
  file,
  only,
  company,
  paths,
  locale,
}: {
  file: HouseholdFile
  only?: string
  /** A company's file (D2 v150 state 10): its representative's review, which covers it. */
  company?: string
  paths: string[]
  locale: Locale
}) {
  const { year } = file.review
  const members = only ? file.members.filter((m) => m.personId === only) : file.members
  if (members.length === 0) return null
  const rows = file.review.rows.filter((r) => members.some((m) => m.personId === r.personId))
  const row = latest(rows)
  const missing = members.filter((m) => !rows.some((r) => r.personId === m.personId))
  const many = members.length > 1
  // Whom the review covers: the clients it was recorded for, and the subscribers they sign or
  // subscribe for (D2 v148: « Elle vaut pour Olivier et Anne Santerre et leurs trois
  // souscripteurs »).
  const covered = members.filter((m) => rows.some((r) => r.personId === m.personId))
  const subscribers = new Set(
    covered.flatMap((m) => [
      ...(m.holderId ? [m.holderId] : []),
      ...m.signs.map((s) => s.holderId),
    ]),
  ).size
  const coverage = many
    ? covered.length === 1
      ? say('partner.household.review.for.one', locale, {
          name: (covered[0] as Member).name,
          subscribers: subscribersWord(Math.max(subscribers, 1), locale),
        })
      : subscribers <= 1
        ? say('partner.household.review.for.household.one', locale, {
            clients: membersLine(covered, locale),
          })
        : say('partner.household.review.for.household', locale, {
            clients: membersLine(covered, locale),
            subscribers: subscribersWord(subscribers, locale),
          })
    : company
      ? say('partner.household.review.for.company', locale)
      : say('partner.household.review.for.own', locale)
  const one = members[0] as Member
  // « avec Bastien Corvel, président d'Ostrale Holding SAS » (D2 v150 state 10).
  const signing = company ? one.signs.find((s) => s.holderId === company) : undefined
  const subscriber = file.subscribers.find((s) => s.holderId === company)
  const withWhom = signing
    ? `${one.name}, ${say('partner.household.person.signs', locale, {
        role: roleOf(signing.type, subscriber?.legalForm ?? null, genderOf(one.civility), locale),
        of: of(signing.name, locale),
        company: [signing.name, subscriber?.legalForm].filter(Boolean).join(' '),
      })}`
    : undefined
  const people: ReviewPerson[] = members.map((m) => ({
    personId: m.personId,
    name: m.name,
    female: m.civility === 'Mme',
    detail: detailOf(m, locale),
  }))
  return (
    <section className="iv-box" aria-labelledby="revue-annuelle">
      <div className="iv-box__head">
        <h2 id="revue-annuelle" className="iv-box__title">
          {say('partner.household.review.title', locale, { year })}
        </h2>
        <Badge tone={row ? TONE[row.outcome] : 'warning'}>
          {say(`partner.household.review.badge.${row?.outcome ?? 'none'}`, locale)}
        </Badge>
      </div>
      {row ? (
        <p className="iv-t-body">
          {said(row, locale, withWhom)} {coverage}
        </p>
      ) : (
        <p className="iv-t-body">{say('partner.household.review.none', locale, { year })}</p>
      )}
      {row && missing.length > 0 && (
        <p className="iv-t-footnote iv-muted">
          {say('partner.household.review.partly', locale, {
            names: list(
              missing.map((m) => m.name),
              locale,
            ),
          })}
        </p>
      )}
      <div className="par-review__actions">
        <HouseholdReview
          householdId={file.id}
          year={year}
          people={people}
          title={
            many
              ? say('partner.household.dialog.title', locale)
              : say('partner.household.dialog.title.one', locale, {
                  of: say(
                    /^[aeiouyhàâéèêîôû]/i.test(one.name)
                      ? 'partner.household.of.vowel'
                      : 'partner.household.of',
                    locale,
                  ),
                  name: one.name,
                })
          }
          sub={many ? null : coverage}
          primary={!row}
          paths={paths}
          locale={locale}
        />
        {row?.reportId && (
          <DocumentOpen
            className="iv-link iv-t-footnote"
            href={`/telecharger/${row.reportId}`}
            title={say('partner.household.review.report', locale)}
            label={say('partner.household.review.report.of', locale, {
              date: day(row.reviewedOn, locale),
            })}
            locale={locale}
          >
            {say('partner.household.review.report', locale)}
          </DocumentOpen>
        )}
      </div>
    </section>
  )
}
