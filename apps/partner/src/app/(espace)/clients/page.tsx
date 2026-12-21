import { type MessageKey, t } from '@1vest/i18n'
import { PageTitleTip } from '@1vest/portal/client'
import {
  Age,
  Badge,
  type BadgeTone,
  ButtonLink,
  DataTable,
  EmptyState,
  OwnerBadge,
  Pagination,
} from '@1vest/ui'
import NextLink from 'next/link'
import '../../(parcours)/clients/client-file.css'
import { ClientFilters } from '../../../components/clients'
import { type ClientLine, partner } from '../../../lib/core'
import { counted, day, money, say } from '../../../lib/format'
import { session } from '../../../lib/session'

/** The file statuses of the filter, as drawn (D2 v115, PAR-20). */
const FILE_FILTER = [
  'draft',
  'in_review',
  'info_requested',
  'approved',
  'update_due',
  'restricted',
  'rejected',
] as const
const FILE_TONE: Record<string, BadgeTone> = {
  draft: 'plain',
  submitted: 'info',
  in_review: 'info',
  info_requested: 'warning',
  approved: 'success',
  update_due: 'warning',
  restricted: 'error',
  rejected: 'error',
}
/** Whom a client waits on, in the order of the list: the adviser's own turn first. */
const AWAITING = ['me', 'adviser', 'client', 'onevest', 'none'] as const
const PER_PAGE = 10
/** A review within this many days is drawn amber (PAR-20: 08/12/2026 on 29/11). */
const SOON_DAYS = 30

const rank = (line: ClientLine) => AWAITING.indexOf(line.awaiting ?? 'none')
/** The file a household's line shows: the one that asks most of it (D2 v148, PAR-20). */
const FILE_WEIGHT = [
  'restricted',
  'rejected',
  'update_due',
  'info_requested',
  'in_review',
  'submitted',
  'draft',
  'approved',
]
const weight = (line: ClientLine) => {
  const i = FILE_WEIGHT.indexOf(line.file?.status ?? '')
  return i < 0 ? FILE_WEIGHT.length : i
}

/** A line of the list: a client, or a household of several clients and its subscribers. */
type Row =
  | { kind: 'one'; id: string; line: ClientLine }
  | {
      kind: 'household'
      id: string
      household: NonNullable<ClientLine['household']>
      lines: ClientLine[]
      /** The line each column reads: the file that asks most, the first review, whom it waits on. */
      file: ClientLine
      review: ClientLine
      owner: ClientLine
    }

function rowsOf(lines: ClientLine[]): Row[] {
  const rows: Row[] = []
  const at = new Map<string, number>()
  const count = new Map<string, number>()
  for (const l of lines)
    if (l.household) count.set(l.household.id, (count.get(l.household.id) ?? 0) + 1)
  for (const line of lines) {
    const h = line.household
    if (!h || (count.get(h.id) ?? 0) < 2) {
      rows.push({ kind: 'one', id: line.id, line })
      continue
    }
    const i = at.get(h.id)
    const row = i === undefined ? null : rows[i]
    if (row?.kind === 'household') {
      row.lines.push(line)
      if (weight(line) < weight(row.file)) row.file = line
      const date = line.file?.nextReviewAt
      if (date && (!row.review.file?.nextReviewAt || date < row.review.file.nextReviewAt)) {
        row.review = line
      }
      if (rank(line) < rank(row.owner)) row.owner = line
      continue
    }
    at.set(h.id, rows.length)
    rows.push({
      kind: 'household',
      id: h.id,
      household: h,
      lines: [line],
      file: line,
      review: line,
      owner: line,
    })
  }
  return rows
}

/** « Olivier et Anne Santerre », else each full name. */
function membersOf(h: NonNullable<ClientLine['household']>, locale: 'fr' | 'en') {
  const list = new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' })
  const last = h.members[0]?.lastName
  if (h.members.every((m) => m.lastName === last && m.firstNames)) {
    return say('partner.household.names', locale, {
      first: list.format(h.members.map((m) => m.firstNames as string)),
      last: last ?? '',
    })
  }
  return list.format(
    h.members.map((m) =>
      say('partner.household.names', locale, {
        first: m.firstNames ?? '',
        last: m.lastName ?? '',
      }).trim(),
    ),
  )
}

/** « en nom propre et 2 sociétés ». */
function subscribersOf(lines: ClientLine[], locale: 'fr' | 'en') {
  const own = lines.filter((l) => l.type === 'person').length
  const companies = lines.length - own
  const ownText =
    own === 0
      ? null
      : own === 1
        ? say('partner.clients.household.own', locale)
        : say('partner.clients.household.owns', locale, { count: own })
  const companyText =
    companies === 0 ? null : counted('partner.clients.household.companies', companies, locale)
  return ownText && companyText
    ? say('partner.clients.household.and', locale, { own: ownText, companies: companyText })
    : (ownText ?? companyText ?? '')
}

/** The address of the list with one setting changed. */
function hrefWith(query: Record<string, string | undefined>, change: Record<string, string>) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...query, ...change })) if (v) params.set(k, v)
  const s = params.toString()
  return s ? `/clients?${s}` : '/clients'
}

/**
 * PAR-20 (D2 v115): the firm's clients, searched and filtered (file, whom they wait on, referent,
 * fund held), sorted by the action expected, the adviser's own first. Drawn in the firm's scope
 * (« Les 14 clients du cabinet Hélianthe Patrimoine », both referents in the list).
 */
export default async function Clients({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { locale } = await session()
  const pick = <T extends string>(value: string | undefined, allowed: readonly T[]) =>
    allowed.find((a) => a === value) ?? ''
  const q = (query.q ?? '').trim().slice(0, 100)
  const fileStatus = pick(query.dossier, FILE_FILTER)
  const awaiting = pick(query.attendu, AWAITING)

  // Every client of the scope, for the options of the filters; then the matching ones.
  const all = (await partner.holders({ scope: 'firm' })) ?? {
    inScope: 0,
    people: 0,
    households: 0,
    items: [],
  }
  const referents = [
    ...new Map(
      all.items.flatMap((l) => (l.referent ? [[l.referent.id, l.referent.name]] : [])),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], locale))
  const funds = [
    ...new Map(all.items.flatMap((l) => l.funds.map((f) => [f.id, f.name]))).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], locale))
  const referentId = referents.some(([id]) => id === query.referent) ? (query.referent ?? '') : ''
  const fundId = funds.some(([id]) => id === query.fonds) ? (query.fonds ?? '') : ''
  const filtered = Boolean(q || fileStatus || awaiting || referentId || fundId)
  const matching = filtered
    ? ((await partner.holders({ scope: 'firm', q, fileStatus, awaiting, referentId, fundId }))
        ?.items ?? [])
    : all.items
  // Core gives them by name; the list puts whom they wait on first, by name within.
  const sorted = matching
    .map((line, i) => ({ line, i }))
    .sort((a, b) => rank(a.line) - rank(b.line) || a.i - b.i)
    .map((x) => x.line)
  // A household of several clients is one line, where its first client in this order stands.
  const grouped = rowsOf(sorted)
  const pages = Math.max(1, Math.ceil(grouped.length / PER_PAGE))
  const current = Math.min(pages, Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1))
  const rows = grouped.slice((current - 1) * PER_PAGE, current * PER_PAGE)

  const awaitingLabel = (a: (typeof AWAITING)[number]) =>
    t(`partner.clients.awaiting.${a}` as MessageKey, locale)
  const fileLabel = (s: string) => t(`partner.clients.file.${s}` as MessageKey, locale)
  const everyone = t('partner.clients.filter.all', locale)
  const shownAwaiting = AWAITING.filter(
    (a) => a !== 'adviser' || all.items.some((l) => l.awaiting === 'adviser'),
  )
  const filters = [
    {
      name: 'dossier',
      label: t('partner.clients.filter.file', locale),
      value: fileStatus,
      options: [
        { value: '', label: everyone },
        ...FILE_FILTER.map((s) => ({ value: s, label: fileLabel(s) })),
      ],
    },
    {
      name: 'attendu',
      label: t('partner.clients.filter.awaiting', locale),
      value: awaiting,
      options: [
        { value: '', label: everyone },
        ...shownAwaiting.map((a) => ({ value: a, label: awaitingLabel(a) })),
      ],
    },
    {
      name: 'referent',
      label: t('partner.clients.filter.referent', locale),
      value: referentId,
      options: [
        { value: '', label: everyone },
        ...referents.map(([id, name]) => ({ value: id, label: name })),
      ],
    },
    {
      name: 'fonds',
      label: t('partner.clients.filter.fund', locale),
      value: fundId,
      options: [
        { value: '', label: everyone },
        ...funds.map(([id, name]) => ({ value: id, label: name })),
      ],
    },
  ]
  const chips = [
    q ? say('partner.clients.chip.q', locale, { value: q }) : null,
    ...filters
      .filter((f) => f.value)
      .map((f) =>
        say('partner.clients.chip', locale, {
          filter: f.label,
          value: f.options.find((o) => o.value === f.value)?.label ?? '',
        }),
      ),
  ].filter((c): c is string => c !== null)

  // « Prochaine revue » is the file's review date, as PAR-21 shows it: red « Dépassée » once past,
  // amber within 30 days or while the file is overdue (an update due, restricted operations).
  const review = (line: ClientLine) => {
    const date = line.file?.nextReviewAt
    if (!line.file || !date) return t('partner.dash', locale)
    const days = (Date.parse(date) - Date.now()) / 86_400_000
    if (days < 0) {
      return (
        <Age level="red" locale={locale}>
          {say('partner.clients.overdue', locale, { date: day(date, locale) })}
        </Age>
      )
    }
    if (line.file.overdue || days <= SOON_DAYS) {
      return (
        <Age level="amber" locale={locale}>
          {day(date, locale)}
        </Age>
      )
    }
    return day(date, locale)
  }
  // D2 v214 6 b: a message from the client the adviser has not opened, by the name. A company's
  // dots the line of the client or household whose page holds it (D2 v217 state 8): the lines'
  // counts summed.
  const unreadDot = (lines: (ClientLine | undefined)[]) => {
    const n = lines.reduce((sum, l) => sum + (l?.unreadMessages ?? 0), 0)
    return n ? (
      <>
        <span className="iv-notif__dot par-clients__dot" aria-hidden="true" />
        <span className="iv-sr">
          {n === 1
            ? t('partner.clients.unread.one', locale)
            : say('partner.clients.unread.many', locale, { n })}
        </span>
      </>
    ) : null
  }
  const owner = (line: ClientLine) => {
    // D2 v214 6 b: « À vous de lire » when a client's unread message is all that waits on him.
    if (line.awaiting === 'me')
      return (
        <OwnerBadge
          owner="me"
          label={line.awaitingRead ? t('partner.msg.expected.owner', locale) : undefined}
          locale={locale}
        />
      )
    if (!line.awaiting) return <OwnerBadge owner="none" locale={locale} />
    const label = {
      adviser: t('partner.clients.owner.adviser', locale),
      client: t('partner.client.owner.client', locale),
      onevest: t('partner.client.owner.onevest', locale),
    }[line.awaiting]
    return (
      <OwnerBadge
        owner="other"
        label={label}
        icon={line.awaiting === 'onevest' ? 'entity' : 'person'}
        locale={locale}
      />
    )
  }
  const clear = (
    <ButtonLink as={NextLink} variant="secondary" href="/clients">
      {t('partner.clients.clear', locale)}
    </ButtonLink>
  )

  return (
    <div className="iv-vstack par-page">
      <div className="par-head">
        {/* The (i) follows the page's title, « Clients » (D0 v158, D2 v210 PAR-20). */}
        <PageTitleTip
          label={t('partner.clients.info.label', locale)}
          text={t('partner.clients.info.text', locale)}
        />
        <p className="iv-t-body iv-muted">
          {counted('partner.clients.lead.households', all.households, locale, {
            clients: counted('partner.clients', all.people, locale),
          })}
        </p>
        <ButtonLink as={NextLink} variant="primary" icon="add" href="/clients/nouveau">
          {t('partner.clients.new', locale)}
        </ButtonLink>
      </div>
      {all.inScope === 0 ? (
        <EmptyState box icon="person" title={t('partner.clients.none', locale)} />
      ) : (
        <>
          <ClientFilters
            label={t('partner.clients.search', locale)}
            search={{
              label: t('partner.clients.q', locale),
              placeholder: t('partner.clients.q.placeholder', locale),
              value: q,
            }}
            filters={filters}
          />
          {chips.length > 0 && rows.length > 0 && (
            <div className="par-chips">
              {chips.map((c) => (
                <Badge key={c} tone="info">
                  {c}
                </Badge>
              ))}
              <ButtonLink as={NextLink} variant="tertiary" size="sm" href="/clients">
                {t('partner.clients.clear', locale)}
              </ButtonLink>
              <output className="iv-t-footnote iv-muted" aria-live="polite">
                {counted('partner.clients.count', matching.length, locale, {
                  total: all.inScope,
                })}
              </output>
            </div>
          )}
          {rows.length === 0 ? (
            <EmptyState
              box
              icon="search"
              title={
                q
                  ? say('partner.clients.empty.q', locale, { q })
                  : t('partner.clients.empty', locale)
              }
              action={
                <div className="iv-hstack par-empty__actions">
                  {clear}
                  <ButtonLink as={NextLink} variant="tertiary" href="/clients/nouveau">
                    {t('partner.clients.create', locale)}
                  </ButtonLink>
                </div>
              }
            >
              {t('partner.clients.empty.hint', locale)}
            </EmptyState>
          ) : (
            <>
              <DataTable
                id="clients-table"
                caption={
                  <>
                    {t('partner.clients.caption', locale)}{' '}
                    <small>
                      {say('partner.clients.caption.sorted', locale, {
                        count: rows.length,
                        total: grouped.length,
                      })}
                    </small>
                  </>
                }
                rowLink
                stack
                rows={rows}
                rowKey={(r) => r.id}
                columns={[
                  {
                    key: 'client',
                    header: t('partner.clients.col.client', locale),
                    cell: (r) =>
                      r.kind === 'one' ? (
                        <NextLink className="iv-link iv-rowlink" href={`/clients/${r.id}`}>
                          {r.line.name}
                          {unreadDot([r.line])}
                        </NextLink>
                      ) : r.household.members.length < 2 ? (
                        // A client alone with their companies (D2 v149 PAR-20, « avec Rouvière
                        // Participations SAS »): the person's line, the companies under it.
                        <>
                          <NextLink
                            className="iv-link iv-rowlink"
                            href={`/clients/${(r.lines.find((l) => l.type === 'person') ?? r.lines[0])?.id}`}
                          >
                            {(r.lines.find((l) => l.type === 'person') ?? r.lines[0])?.name}
                            {unreadDot(r.lines)}
                          </NextLink>
                          <br />
                          <small>
                            {say('partner.clients.household.with', locale, {
                              companies: new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
                                type: 'conjunction',
                              }).format(
                                r.lines
                                  .filter(
                                    (l) =>
                                      l !==
                                      (r.lines.find((x) => x.type === 'person') ?? r.lines[0]),
                                  )
                                  .map((l) => l.name),
                              ),
                            })}
                          </small>
                        </>
                      ) : (
                        <>
                          <NextLink className="iv-link iv-rowlink" href={`/clients/foyers/${r.id}`}>
                            {r.household.name ?? membersOf(r.household, locale)}
                          </NextLink>
                          {/* A member's unread message dots the household's line too (6 b). */}
                          {unreadDot(r.lines)}
                          <br />
                          <small>
                            {[membersOf(r.household, locale), subscribersOf(r.lines, locale)].join(
                              ' · ',
                            )}
                          </small>
                        </>
                      ),
                  },
                  {
                    key: 'file',
                    header: t('partner.clients.col.file', locale),
                    cell: (r) => {
                      const line = r.kind === 'one' ? r.line : r.file
                      if (!line.file) return t('partner.dash', locale)
                      return (
                        <>
                          <Badge tone={FILE_TONE[line.file.status] ?? 'info'}>
                            {fileLabel(line.file.status)}
                          </Badge>
                          {r.kind === 'household' && line.file.status !== 'approved' && (
                            <>
                              <br />
                              <small>{line.name}</small>
                            </>
                          )}
                        </>
                      )
                    },
                  },
                  {
                    key: 'review',
                    header: t('partner.clients.col.review', locale),
                    cell: (r) => review(r.kind === 'one' ? r.line : r.review),
                  },
                  {
                    key: 'owner',
                    header: t('partner.clients.col.owner', locale),
                    cell: (r) => owner(r.kind === 'one' ? r.line : r.owner),
                  },
                  {
                    key: 'value',
                    header: t('partner.clients.col.value', locale),
                    numeric: true,
                    cell: (r) => {
                      const lines = r.kind === 'one' ? [r.line] : r.lines
                      const valued = lines.filter((l) => l.value)
                      if (valued.length === 0) return t('partner.dash', locale)
                      const total = valued.reduce((sum, l) => sum + (l.value?.amount ?? 0), 0)
                      return money(total, locale, 0, valued[0]?.value?.currency)
                    },
                  },
                  {
                    key: 'referent',
                    header: t('partner.clients.col.referent', locale),
                    cell: (r) =>
                      (r.kind === 'one' ? r.line : r.lines[0])?.referent?.name ??
                      t('partner.dash', locale),
                  },
                ]}
                locale={locale}
              />
              <div className="par-foot">
                <p className="iv-t-footnote iv-muted">
                  {t(
                    grouped.some((r) => r.kind === 'household')
                      ? 'partner.clients.note.household'
                      : 'partner.clients.note',
                    locale,
                  )}
                </p>
                {pages > 1 && (
                  <Pagination
                    label={t('partner.clients.pages', locale)}
                    current={current}
                    total={pages}
                    href={(n) => hrefWith(query, { page: n === 1 ? '' : String(n) })}
                    linkAs={NextLink}
                    locale={locale}
                  />
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
