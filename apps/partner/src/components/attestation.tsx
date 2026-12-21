'use client'

import type { Locale, MessageKey } from '@1vest/i18n'
import { DocumentOpen } from '@1vest/portal/documents'
import { isRefusal, saidFor } from '@1vest/portal/refusal'
import {
  Badge,
  Button,
  ButtonLink,
  Check,
  DateField,
  FileDrop,
  FileRow,
  JourneyShell,
  type JourneyStep,
  KeyValue,
  Note,
  OtpField,
  PanelSection,
  RadioCard,
  RadioCards,
  RowPanel,
  SaveState,
  SearchField,
  SegmentedControl,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { prepareFirmDocument } from '../app/(espace)/cabinet/billing-actions'
import {
  recordReviews,
  saveAttestation,
  saveReason,
  sendAttestationCode,
  signAttestation,
} from '../app/(parcours)/attestation/actions'
import type {
  AttestationServices,
  AttestationView,
  HouseholdRow,
  ReviewChannel,
  ReviewOutcome,
} from '../lib/core'
import { clock, counted, day, say } from '../lib/format'
import { readDay, showDay } from '../lib/paper'
import { ACCEPTED_DOCUMENTS, MAX_DOCUMENT_BYTES, type Uploaded } from '../lib/upload'
import { CorrectionReason } from './correction-reason'
import { sendToCore } from './send-to-core'

/**
 * PAR-62 « Attestation annuelle » (D2 v147 PAR-62 and its states): the households concerned and
 * their reviews (step 1: filters, several households at once, a panel per household), the
 * services rendered (step 2), the summary computed and the signature by a code (step 3), then
 * « Envoyée » (state 8). Every count comes from `core`, computed from the reviews.
 */

export type Gender = 'f' | 'm'
const CHANNELS: readonly ReviewChannel[] = ['meeting', 'video', 'phone', 'mail']
const OUTCOMES: readonly ReviewOutcome[] = ['done', 'offered_declined', 'offered_no_answer']
type Filter = 'all' | 'none' | 'done' | 'offered'

const todayIso = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())

/** « Antoine et Corentin Mercadier », « Olivier et Anne Santerre ». */
export function clientsLine(row: HouseholdRow, locale: Locale) {
  const last = row.clients[0]?.lastName
  const list = (items: string[]) =>
    new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' }).format(items)
  if (row.clients.length > 1 && row.clients.every((c) => c.lastName === last)) {
    return `${list(row.clients.map((c) => c.firstNames))} ${last}`
  }
  return list(row.clients.map((c) => `${c.firstNames} ${c.lastName}`))
}

/**
 * Under a client who subscribes only through one company: « via Ostrale Holding SAS, holding »
 * (D2 v150 state 10).
 */
export function viaLine(row: HouseholdRow, locale: Locale) {
  const { own, companies, kinds } = row.subscribers
  if (row.grouped || own > 0 || companies.length !== 1 || row.clients.length !== 1) return null
  const kind = kinds?.[0]
  return kind
    ? say('partner.attest.via.kind', locale, {
        company: companies[0] as string,
        kind: say(`partner.attest.kind.${kind}` as MessageKey, locale),
      })
    : say('partner.attest.via', locale, { company: companies[0] as string })
}

/** « En nom propre », « 2 en nom propre », « En nom propre et 2 sociétés ». */
export function subscribersLine(row: HouseholdRow, locale: Locale) {
  const { own, companies } = row.subscribers
  const ownText =
    own === 0
      ? null
      : own === 1
        ? say('partner.attest.subscribers.own', locale)
        : say('partner.attest.subscribers.owns', locale, { count: own })
  const companyText =
    companies.length === 0
      ? null
      : // A company with no client named on the row says its name; behind a client, it is counted
        // (D2 v150 state 10: « Bastien Corvel via Ostrale Holding SAS, holding », « 1 société »).
        own === 0 && companies.length === 1 && row.clients.length === 0
        ? (companies[0] as string)
        : counted('partner.attest.subscribers.companies', companies.length, locale)
  if (ownText && companyText) {
    return say('partner.attest.subscribers.and', locale, { own: ownText, companies: companyText })
  }
  return ownText ?? companyText ?? ''
}

/** Under the badge: « Antoine et Corentin · 18/09/2026 · rendez-vous · compte rendu joint ». */
export function reviewLine(row: HouseholdRow, locale: Locale) {
  const r = row.review
  if (!r) return null
  const list = new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' })
  return [
    row.clients.length > 1 ? list.format(r.clients) : null,
    day(r.reviewedOn, locale),
    say(`partner.attest.channel.${r.channel}` as MessageKey, locale),
    r.report ? say('partner.attest.report.joined', locale) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

const badgeTone = (row: HouseholdRow) =>
  !row.review ? 'warning' : row.review.outcome === 'done' ? 'success' : 'info'

export function ReviewBadge({ row, locale }: { row: HouseholdRow; locale: Locale }) {
  return (
    <Badge tone={badgeTone(row)}>
      {say(`partner.attest.outcome.${row.review?.outcome ?? 'none'}` as MessageKey, locale)}
    </Badge>
  )
}

// ---------- The journey ----------

export function Attestation({
  view,
  step,
  gender,
  genders,
  clientHref,
  sent,
  locale,
}: {
  view: AttestationView
  step: 1 | 2 | 3
  gender: Gender
  genders: Record<string, Gender>
  /** The client file (PAR-21) of each household, by its id. */
  clientHref: Record<string, string>
  /** State 8: the version sent and the statements that now wait for 1vest's reading only. */
  sent: { on: string; quarters: string[]; version: number } | null
  locale: Locale
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  // A correction (D2 v148 `PAR-62-suite`, states 7 and 8): the version it prepares, what it replaces.
  const draft = view.draft
  const correction = draft && draft.version > 1 && draft.replaces ? draft : null
  const version = sent?.version ?? draft?.version ?? 1
  const [saved, setSaved] = useState<{ state: 'saved' | 'saving' | 'error'; at?: string }>({
    state: 'saved',
    at: view.draft?.savedAt,
  })
  const { counts, year } = view
  const go = async (to: 1 | 2 | 3) => {
    setSaved({ state: 'saving' })
    const answer = await saveAttestation(year, { step: to }).catch(() => null)
    if (!answer?.ok) {
      setSaved({ state: 'error' })
      return
    }
    setSaved({ state: 'saved', at: answer.savedAt })
    router.push(`/attestation/${year}?etape=${to}`)
  }
  const ready = counts.none === 0 && counts.households > 0
  const meta1 =
    counts.none > 0
      ? `${counted('partner.attest.households', counts.households, locale)}, ${counted('partner.attest.without', counts.none, locale)}`
      : say('partner.attest.step.1.all', locale, {
          households: counted('partner.attest.households', counts.households, locale),
        })
  const steps: JourneyStep[] = [1, 2, 3].map((n) => ({
    label: say(`partner.attest.step.${n}` as MessageKey, locale),
    state: sent ? 'done' : n < step ? 'done' : n === step ? 'current' : 'todo',
    ...(n < step && !sent ? { href: `/attestation/${year}?etape=${n}` } : {}),
    ...(n === 1 ? { meta: meta1 } : {}),
    ...(n === 2 && correction?.replaces && !sent
      ? {
          meta: say('partner.attest.step.2.carried', locale, {
            version: correction.replaces.version,
          }),
        }
      : {}),
    ...(n === 3 && !correction
      ? { meta: say(`partner.attest.step.3.meta.${gender}`, locale) }
      : {}),
  }))
  const save = sent ? undefined : (
    <SaveState
      state={saved.state}
      time={saved.at ? clock(saved.at, locale) : undefined}
      onRetry={() => go(step)}
      locale={locale}
    />
  )
  const common = {
    railTitle:
      version > 1
        ? say('partner.attest.title.version', locale, { year, version })
        : say('partner.attest.title', locale, { year }),
    railLabel: say('partner.attest.rail', locale),
    steps,
    save,
    linkAs: NextLink,
    heading: 'h1' as const,
    locale,
  }
  const banner = correction?.replaces && (
    <>
      <StatusBanner
        tone="info"
        icon="history"
        title={say('partner.attest.correction.title', locale, { version: correction.version })}
        locale={locale}
      >
        {' '}
        {say('partner.attest.correction.text', locale, {
          replaces: correction.replaces.version,
          date: day(correction.replaces.signedOn, locale),
          reason: correction.correctionReason ?? '',
        })}{' '}
        <button
          type="button"
          className="iv-link par-attest__inline"
          onClick={() => setEditing(true)}
        >
          {say('partner.attest.correction.edit', locale)}
        </button>
      </StatusBanner>
      {editing && (
        <CorrectionReason
          open
          onClose={() => setEditing(false)}
          year={year}
          title={say('partner.attest.correction.edit.title', locale)}
          text={say('partner.attest.correction.edit.text', locale, {
            version: correction.version,
          })}
          submit={say('partner.attest.correction.save', locale)}
          initial={correction.correctionReason ?? ''}
          send={saveReason}
          onDone={() => {
            setEditing(false)
            router.refresh()
          }}
          locale={locale}
        />
      )}
    </>
  )
  if (sent) {
    return (
      <JourneyShell {...common} title={common.railTitle}>
        <Sent year={year} sent={sent} locale={locale} />
      </JourneyShell>
    )
  }
  if (step === 1) {
    return (
      <>
        {banner}
        <JourneyShell
          {...common}
          title={say('partner.attest.step.1', locale)}
          later={{
            label: say('partner.attest.later', locale),
            onClick: () => router.push('/cabinet'),
          }}
          next={{
            label: say('partner.attest.next', locale),
            onClick: () => go(2),
            disabled: !ready,
          }}
          left={{
            left: counts.none,
            nature: 'points',
            say: counted('partner.attest.left', counts.none, locale),
            next: { name: '', href: '#foyers' },
          }}
        >
          <Households view={view} genders={genders} clientHref={clientHref} locale={locale} />
        </JourneyShell>
      </>
    )
  }
  if (step === 2) {
    return (
      <>
        {banner}
        <Services
          view={view}
          common={common}
          onBack={() => go(1)}
          onNext={() => go(3)}
          onSaved={(at) => setSaved({ state: 'saved', at })}
          onSaving={() => setSaved({ state: 'saving' })}
          onError={() => setSaved({ state: 'error' })}
          locale={locale}
        />
      </>
    )
  }
  return (
    <>
      {banner}
      <JourneyShell {...common} title={say('partner.attest.step.3', locale)}>
        <Recap view={view} gender={gender} onBack={() => go(2)} locale={locale} />
      </JourneyShell>
    </>
  )
}

// ---------- Step 1: the households ----------

function Households({
  view,
  genders,
  clientHref,
  locale,
}: {
  view: AttestationView
  genders: Record<string, Gender>
  clientHref: Record<string, string>
  locale: Locale
}) {
  const router = useRouter()
  const { counts, year, households } = view
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [referent, setReferent] = useState('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const missing = households.filter((h) => !h.review && !h.left)
  const rows = useMemo(() => {
    const q = query.trim().toLocaleLowerCase()
    return households.filter((h) => {
      if (filter === 'none' && (h.review || h.left)) return false
      if (filter === 'done' && h.review?.outcome !== 'done') return false
      if (filter === 'offered' && (!h.review || h.review.outcome === 'done')) return false
      if (referent !== 'all' && h.referent?.id !== referent) return false
      if (!q) return true
      return [
        h.name,
        ...h.clients.map((c) => `${c.firstNames} ${c.lastName}`),
        ...h.subscribers.companies,
      ]
        .join(' ')
        .toLocaleLowerCase()
        .includes(q)
    })
  }, [households, query, filter, referent])
  // A client who left during the year is not chosen: his line is closed (D2 v149 state 14).
  const active = rows.filter((r) => !r.left)
  const shown = active.filter((r) => selected.has(r.id))
  const all = active.length > 0 && shown.length === active.length
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  // The side panel goes from one open line to the next: a closed one has none.
  const index = active.findIndex((r) => r.id === open)
  const current = index >= 0 ? active[index] : undefined
  const names = (list: HouseholdRow[]) =>
    new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' }).format(
      list.map((h) => h.name),
    )

  return (
    <div className="iv-vstack par-attest">
      <p className="iv-t-body par-attest__lead">{say('partner.attest.lead', locale, { year })}</p>
      <dl className="par-attest__sum" aria-label={say('partner.attest.sum', locale)}>
        <div>
          <dt>{say('partner.attest.sum.households', locale)}</dt>
          <dd>
            {counts.households}
            <small>{counted('partner.attest.sum.clients', counts.clients, locale)}</small>
            {(counts.left ?? 0) > 0 && (
              <small>{counted('partner.attest.left.count', counts.left ?? 0, locale)}</small>
            )}
          </dd>
        </div>
        <div>
          <dt>{say('partner.attest.sum.done', locale)}</dt>
          <dd>{counts.done}</dd>
        </div>
        <div>
          <dt>{say('partner.attest.sum.declined', locale)}</dt>
          <dd>{counts.declined}</dd>
        </div>
        <div>
          <dt>{say('partner.attest.sum.no_answer', locale)}</dt>
          <dd>{counts.noAnswer}</dd>
        </div>
        <div>
          <dt>{say('partner.attest.sum.none', locale)}</dt>
          <dd>{counts.none}</dd>
        </div>
      </dl>
      {households.length === 0 ? (
        <StatusBanner
          tone="info"
          title={say('partner.attest.empty', locale, { year })}
          locale={locale}
        />
      ) : missing.length > 0 ? (
        <StatusBanner
          tone="warning"
          title={counted('partner.attest.missing', missing.length, locale, {
            names: names(missing),
          })}
          locale={locale}
        >
          {' '}
          {say('partner.attest.missing.text', locale)}{' '}
          <button
            type="button"
            className="iv-link par-attest__only"
            onClick={() => {
              setFilter('none')
              setReferent('all')
              setQuery('')
            }}
          >
            {counted('partner.attest.missing.only', missing.length, locale)}
          </button>
        </StatusBanner>
      ) : (
        <StatusBanner
          tone="success"
          title={
            counts.households === 1
              ? say('partner.attest.complete.one', locale)
              : say('partner.attest.complete', locale, { count: counts.households })
          }
          locale={locale}
        >
          {' '}
          {say('partner.attest.complete.text', locale)}
        </StatusBanner>
      )}
      {done && (
        <p className="iv-sr" role="status">
          {done}
        </p>
      )}
      <div className="par-attest__filters" id="foyers">
        <SearchField
          label={say('partner.attest.search', locale)}
          showLabel
          value={query}
          onChange={setQuery}
          onClear={() => setQuery('')}
          placeholder={say('partner.attest.search.placeholder', locale)}
          className="par-attest__search"
          locale={locale}
        />
        <SegmentedControl<Filter>
          label={say('partner.attest.filter.review', locale)}
          options={(['all', 'none', 'done', 'offered'] as const).map((v) => ({
            value: v,
            label: say(`partner.attest.filter.${v}`, locale),
          }))}
          value={filter}
          onChange={setFilter}
        />
        <SegmentedControl<string>
          label={say('partner.attest.filter.referent', locale)}
          options={[
            { value: 'all', label: say('partner.attest.filter.firm', locale) },
            ...view.advisers.map((a) => ({ value: a.id, label: a.name })),
          ]}
          value={referent}
          onChange={setReferent}
        />
      </div>
      {shown.length > 0 && (
        <Bulk
          year={year}
          chosen={shown}
          onDone={(n) => {
            setSelected(new Set())
            setDone(counted('partner.attest.recorded', n, locale))
            router.refresh()
          }}
          locale={locale}
        />
      )}
      <section
        className="iv-datatable-wrap"
        // The households without a review shown alone, some left: the guide's next gesture is
        // to choose them all (J9, step 3).
        data-only={filter === 'none' && missing.length > 0 ? '' : undefined}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region takes the focus (D0)
        tabIndex={0}
        aria-label={say(
          filter === 'none' ? 'partner.attest.table.none' : 'partner.attest.table',
          locale,
          { year },
        )}
      >
        <table className="iv-datatable par-attest__table">
          <caption className="iv-sr">
            {say(filter === 'none' ? 'partner.attest.table.none' : 'partner.attest.table', locale, {
              year,
            })}
          </caption>
          <thead>
            <tr>
              <th scope="col" className="par-attest__check">
                <Check
                  label=""
                  aria-label={say('partner.attest.select.all', locale)}
                  checked={all}
                  indeterminate={shown.length > 0 && !all}
                  onChange={() => setSelected(all ? new Set() : new Set(active.map((r) => r.id)))}
                />
              </th>
              <th scope="col">{say('partner.attest.column.household', locale)}</th>
              <th scope="col">{say('partner.attest.column.subscribers', locale)}</th>
              <th scope="col">{say('partner.attest.column.referent', locale)}</th>
              <th scope="col">{say('partner.attest.column.review', locale)}</th>
              <th scope="col">
                <span className="iv-sr">{say('partner.attest.column.actions', locale)}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((h) => {
              const line = reviewLine(h, locale)
              const href = clientHref[h.id]
              return (
                <tr
                  key={h.id}
                  className={selected.has(h.id) ? 'is-selected' : undefined}
                  aria-current={open === h.id ? 'true' : undefined}
                >
                  <td className="par-attest__check">
                    <Check
                      label=""
                      aria-label={
                        h.left
                          ? say('partner.attest.left.closed', locale, { name: h.name })
                          : say('partner.attest.select', locale, { name: h.name })
                      }
                      checked={selected.has(h.id)}
                      disabled={Boolean(h.left)}
                      onChange={() => toggle(h.id)}
                    />
                  </td>
                  <th scope="row" className="iv-datatable__rowhead">
                    {/* A client who left: his file is his new firm's, not a link. */}
                    {href && !h.left ? (
                      <NextLink className="iv-link" href={href}>
                        {h.name}
                      </NextLink>
                    ) : (
                      h.name
                    )}
                    {h.grouped && <small>{clientsLine(h, locale)}</small>}
                    {viaLine(h, locale) && <small>{viaLine(h, locale)}</small>}
                    {h.left && h.review && (
                      <small>
                        {say('partner.attest.left', locale, { date: day(h.left, locale) })}
                      </small>
                    )}
                  </th>
                  <td>{subscribersLine(h, locale)}</td>
                  <td>{h.referent?.name ?? '—'}</td>
                  <td>
                    {h.left && !h.review ? (
                      <>
                        <Badge tone="plain">
                          {say('partner.attest.left', locale, { date: day(h.left, locale) })}
                        </Badge>
                        <small>{say('partner.attest.left.none', locale)}</small>
                      </>
                    ) : (
                      <>
                        <ReviewBadge row={h} locale={locale} />
                        {line && (
                          <small>
                            {h.left
                              ? say('partner.attest.left.before', locale, { review: line })
                              : line}
                          </small>
                        )}
                      </>
                    )}
                  </td>
                  <td className="par-attest__action">
                    {!h.left && (
                      <Button
                        variant={h.review ? 'tertiary' : 'secondary'}
                        size="sm"
                        aria-expanded={open === h.id}
                        aria-controls="par62-panel"
                        onClick={() => setOpen(h.id)}
                      >
                        {say(h.review ? 'partner.attest.edit' : 'partner.attest.record', locale)}
                      </Button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length === 0 && households.length > 0 && (
          <p className="iv-t-footnote iv-muted par-attest__none">
            {say('partner.attest.table.empty', locale)}
          </p>
        )}
      </section>
      <p className="iv-t-footnote iv-muted">
        {say('partner.attest.computed', locale, { date: day(view.computedOn, locale) })}
        {view.pending.length > 0 && (
          <>
            {' '}
            {counted('partner.attest.pending', view.pending.length, locale, {
              names: new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
                type: 'conjunction',
              }).format(view.pending),
            })}
          </>
        )}{' '}
        {say('partner.attest.during', locale)}
      </p>
      <Note>{say('partner.attest.note', locale)}</Note>
      {current && (
        <ReviewPanel
          key={current.id}
          year={year}
          row={current}
          position={say('partner.attest.panel.position', locale, {
            n: index + 1,
            total: active.length,
          })}
          previous={active[index - 1]}
          next={active[index + 1]}
          onMove={setOpen}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null)
            setDone(counted('partner.attest.recorded', 1, locale))
            router.refresh()
          }}
          referentGender={current.referent ? (genders[current.referent.id] ?? 'm') : 'm'}
          locale={locale}
        />
      )}
    </div>
  )
}

// ---------- Several households at once (state 1) ----------

function Bulk({
  year,
  chosen,
  onDone,
  locale,
}: {
  year: number
  chosen: HouseholdRow[]
  onDone: (n: number) => void
  locale: Locale
}) {
  const [outcome, setOutcome] = useState<ReviewOutcome>('done')
  const [date, setDate] = useState(showDay(todayIso()))
  const [channel, setChannel] = useState<ReviewChannel>('video')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const iso = readDay(date)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!iso || iso.slice(0, 4) !== String(year) || iso > todayIso()) {
      setError(say('partner.attest.error.date', locale, { year }))
      return
    }
    setBusy(true)
    const answer = await recordReviews({
      year,
      households: chosen.map((h) => ({ id: h.id })),
      reviewedOn: iso,
      outcome,
      channel,
    }).catch(() => null)
    setBusy(false)
    if (answer?.ok) {
      setError(null)
      onDone(chosen.length)
      return
    }
    setError(
      saidFor(
        answer?.error,
        say(
          answer?.error === 'date' ? 'partner.attest.error.date' : 'partner.attest.error.failed',
          locale,
          { year },
        ),
        locale,
      ),
    )
  }
  const offered = outcome !== 'done'
  return (
    <form
      className="par-attest__bulk"
      aria-label={say('partner.attest.bulk', locale)}
      onSubmit={submit}
    >
      <b>{counted('partner.attest.bulk.count', chosen.length, locale)}</b>
      <div className="iv-field par-attest__auto">
        <span className="iv-field__label">{say('partner.attest.bulk.result', locale)}</span>
        <SegmentedControl<ReviewOutcome>
          label={say('partner.attest.bulk.result', locale)}
          options={OUTCOMES.map((o) => ({
            value: o,
            label: say(`partner.attest.bulk.${o}`, locale),
          }))}
          value={outcome}
          onChange={setOutcome}
        />
      </div>
      <DateField
        label={say(
          offered ? 'partner.attest.bulk.on.offered' : 'partner.attest.bulk.on.done',
          locale,
        )}
        value={date}
        onChange={(e) => setDate(e.target.value)}
        help={null}
        error={error ?? undefined}
        className="par-attest__date"
        locale={locale}
      />
      <div className="iv-field par-attest__auto">
        <span className="iv-field__label">{say('partner.attest.bulk.channel', locale)}</span>
        <SegmentedControl<ReviewChannel>
          label={say('partner.attest.bulk.channel', locale)}
          options={CHANNELS.map((c) => ({
            value: c,
            label: say(`partner.attest.channel.label.${c}`, locale),
          }))}
          value={channel}
          onChange={setChannel}
        />
      </div>
      <Button type="submit" variant="primary" busy={busy} className="par-attest__mark">
        {say(
          offered ? 'partner.attest.bulk.submit.offered' : 'partner.attest.bulk.submit.done',
          locale,
          {
            date: iso ? showDay(iso) : date,
          },
        )}
      </Button>
    </form>
  )
}

// ---------- One household (state 2) ----------

function ReviewPanel({
  year,
  row,
  position,
  previous,
  next,
  onMove,
  onClose,
  onDone,
  referentGender,
  locale,
}: {
  year: number
  row: HouseholdRow
  position: string
  previous: HouseholdRow | undefined
  next: HouseholdRow | undefined
  onMove: (id: string) => void
  onClose: () => void
  onDone: () => void
  referentGender: Gender
  locale: Locale
}) {
  const r = row.review
  const [date, setDate] = useState(showDay(r?.reviewedOn ?? todayIso()))
  const [channel, setChannel] = useState<ReviewChannel>(r?.channel ?? 'video')
  const [outcome, setOutcome] = useState<ReviewOutcome>(r?.outcome ?? 'done')
  const [present, setPresent] = useState<Set<string>>(new Set(row.clients.map((c) => c.personId)))
  const [file, setFile] = useState<{
    name: string
    state: 'sending' | 'ok' | 'error'
    progress: number
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const uploaded = useRef<Uploaded | null>(null)
  const sent = useRef<{ file: File; uploaded: Uploaded } | null>(null)
  const changed =
    date !== showDay(r?.reviewedOn ?? todayIso()) ||
    channel !== (r?.channel ?? 'video') ||
    outcome !== (r?.outcome ?? 'done') ||
    file !== null ||
    present.size !== row.clients.length
  const many = row.clients.length > 1

  const choose = async (files: File[]) => {
    const f = files[0]
    if (!f) return
    uploaded.current = null
    setFile({ name: f.name, state: 'sending', progress: 0 })
    const answer = await sendToCore(f, null, prepareFirmDocument, sent, {
      progress: (pct) => setFile((s) => (s?.state === 'sending' ? { ...s, progress: pct } : s)),
    })
    if ('error' in answer) {
      setFile(answer.error === 'cancelled' ? null : { name: f.name, state: 'error', progress: 0 })
      return
    }
    uploaded.current = answer
    setFile({ name: f.name, state: 'ok', progress: 100 })
  }

  const save = async (): Promise<boolean> => {
    const iso = readDay(date)
    if (!iso || iso.slice(0, 4) !== String(year) || iso > todayIso()) {
      setError(say('partner.attest.error.date', locale, { year }))
      return false
    }
    if (many && present.size === 0) {
      setError(say('partner.attest.error.clients', locale))
      return false
    }
    if (file?.state === 'sending') return false
    setBusy(true)
    const answer = await recordReviews({
      year,
      households: [{ id: row.id, ...(many ? { personIds: [...present] } : {}) }],
      reviewedOn: iso,
      outcome,
      channel,
      report: uploaded.current,
    }).catch(() => null)
    setBusy(false)
    if (answer?.ok) {
      onDone()
      return true
    }
    const key =
      answer?.error === 'date'
        ? 'partner.attest.error.date'
        : answer?.error === 'clients'
          ? 'partner.attest.error.clients'
          : answer?.error === 'file'
            ? 'partner.attest.error.file'
            : 'partner.attest.error.failed'
    setError(saidFor(answer?.error, say(key, locale, { year }), locale))
    return false
  }

  const subscribers = subscribersLine(row, locale)
  const referent = row.referent
    ? say(`partner.attest.panel.referent.${referentGender}`, locale, { name: row.referent.name })
    : say('partner.attest.panel.noreferent', locale)
  return (
    <RowPanel
      id="par62-panel"
      row={row.id}
      open
      onClose={onClose}
      title={say('partner.attest.panel.title', locale, { name: row.name })}
      sub={say('partner.attest.panel.sub', locale, { subscribers, referent })}
      size="wide"
      position={position}
      previous={{
        label: previous
          ? say('partner.attest.panel.previous.named', locale, { name: previous.name })
          : say('partner.attest.panel.previous', locale),
        onClick: previous ? () => onMove(previous.id) : undefined,
      }}
      next={{
        label: next
          ? say('partner.attest.panel.next.named', locale, { name: next.name })
          : say('partner.attest.panel.next', locale),
        onClick: next ? () => onMove(next.id) : undefined,
      }}
      keysLabel={say('partner.attest.panel.keys', locale)}
      submit={{
        label: many
          ? say('partner.attest.panel.submit.many', locale, { count: present.size })
          : say('partner.attest.panel.submit', locale),
        onClick: () => void save(),
        busy,
      }}
      unsaved={changed ? { onSave: save, onDiscard: () => {} } : undefined}
      locale={locale}
    >
      <PanelSection>
        <div className="iv-hstack">
          <ReviewBadge row={row} locale={locale} />
        </div>
        {r ? (
          <p>{reviewLine(row, locale)}</p>
        ) : (
          <p>{say('partner.attest.panel.none', locale, { year })}</p>
        )}
      </PanelSection>
      <PanelSection title={say('partner.attest.panel.review', locale)}>
        {many && (
          <fieldset className="par-attest__present">
            <legend className="iv-field__label">
              {say('partner.attest.panel.clients', locale)}
            </legend>
            {row.clients.map((c) => (
              <Check
                key={c.personId}
                label={`${c.firstNames} ${c.lastName}`}
                checked={present.has(c.personId)}
                onChange={() =>
                  setPresent((s) => {
                    const n = new Set(s)
                    if (n.has(c.personId)) n.delete(c.personId)
                    else n.add(c.personId)
                    return n
                  })
                }
              />
            ))}
          </fieldset>
        )}
        <div className="par-attest__when">
          <DateField
            label={say('partner.attest.panel.date', locale)}
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              setError(null)
            }}
            help={null}
            error={error ?? undefined}
            className="par-attest__date"
            locale={locale}
          />
          <div className="iv-field par-attest__auto">
            <span className="iv-field__label">{say('partner.attest.panel.channel', locale)}</span>
            <SegmentedControl<ReviewChannel>
              label={say('partner.attest.panel.channel', locale)}
              options={CHANNELS.map((c) => ({
                value: c,
                label: say(`partner.attest.channel.label.${c}`, locale),
              }))}
              value={channel}
              onChange={setChannel}
            />
          </div>
        </div>
        <RadioCards legend={say('partner.attest.panel.result', locale)}>
          {OUTCOMES.map((o) => (
            <RadioCard
              key={o}
              name={`outcome-${row.id}`}
              checked={outcome === o}
              onChange={() => setOutcome(o)}
              label={say(`partner.attest.outcome.${o}`, locale)}
              description={
                o === 'done'
                  ? say(
                      many ? 'partner.attest.result.done.many' : 'partner.attest.result.done.one',
                      locale,
                    )
                  : say(`partner.attest.result.${o}`, locale)
              }
            />
          ))}
        </RadioCards>
      </PanelSection>
      <PanelSection
        title={
          <>
            {say('partner.attest.panel.report', locale)}{' '}
            <span className="iv-muted par-attest__optional">
              {say('partner.attest.panel.optional', locale)}
            </span>
          </>
        }
      >
        {r?.report && !file && (
          <p className="iv-t-footnote">{say('partner.attest.panel.kept', locale)}</p>
        )}
        {file ? (
          <FileRow
            name={file.name}
            state={file.state}
            progress={file.state === 'sending' ? file.progress : undefined}
            message={file.state === 'error' ? say('partner.attest.error.file', locale) : undefined}
            onRemove={
              file.state !== 'sending'
                ? () => {
                    uploaded.current = null
                    sent.current = null
                    setFile(null)
                  }
                : undefined
            }
            locale={locale}
          />
        ) : (
          <FileDrop
            title={say('partner.attest.panel.drop', locale)}
            overTitle={say('partner.attest.panel.over', locale)}
            hint={say('partner.attest.panel.hint', locale)}
            accept={ACCEPTED_DOCUMENTS.join(',')}
            maxBytes={MAX_DOCUMENT_BYTES}
            onFiles={choose}
            locale={locale}
          />
        )}
      </PanelSection>
    </RowPanel>
  )
}

// ---------- Step 2: the services ----------

type Common = {
  railTitle: string
  railLabel: string
  steps: JourneyStep[]
  save: ReactNode
  linkAs: typeof NextLink
  heading: 'h1'
  locale: Locale
}

function Services({
  view,
  common,
  onBack,
  onNext,
  onSaved,
  onSaving,
  onError,
  locale,
}: {
  view: AttestationView
  common: Common
  onBack: () => void
  onNext: () => void
  onSaved: (at: string) => void
  onSaving: () => void
  onError: () => void
  locale: Locale
}) {
  const start = view.draft?.services ?? { statement: false, range: false, other: null }
  const [services, setServices] = useState<AttestationServices>(start)
  const [other, setOther] = useState(start.other !== null)
  const [otherError, setOtherError] = useState(false)
  const first = useRef(true)
  const { counts, year } = view
  // Each tick is kept as it is made (« Enregistré à … »).
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const id = setTimeout(async () => {
      onSaving()
      const answer = await saveAttestation(year, { services }).catch(() => null)
      if (answer?.ok) onSaved(answer.savedAt)
      else onError()
    }, 400)
    return () => clearTimeout(id)
  }, [services, year, onSaved, onSaving, onError])
  const next = () => {
    if (other && !services.other?.trim()) {
      setOtherError(true)
      return
    }
    onNext()
  }
  return (
    <JourneyShell
      {...common}
      fields="required"
      title={say('partner.attest.step.2', locale)}
      later={{ label: say('partner.attest.back', locale), onClick: onBack }}
      next={{ label: say('partner.attest.next', locale), onClick: next }}
    >
      <section className="iv-box iv-vstack par-attest__box" aria-labelledby="par62-services">
        <h2 id="par62-services" className="iv-box__title">
          {say('partner.attest.services.title', locale, { year })}
        </h2>
        <div className="iv-vstack par-attest__ticks">
          <Check
            label={say('partner.attest.services.review', locale)}
            description={say('partner.attest.services.review.note', locale, {
              offered: counts.households - counts.none,
              households: counts.households,
              done: counts.done,
            })}
            // Drawn ticked and enabled (D2 v148 `PAR-62-etats` state 6): the review is the
            // attestation.s own service: controlled and read only, it stays ticked, never greyed.
            checked
            readOnly
            aria-readonly="true"
          />
          <Check
            name="services-statement"
            label={say('partner.attest.services.statement', locale)}
            description={say('partner.attest.services.statement.note', locale)}
            checked={services.statement}
            onChange={(e) => setServices((s) => ({ ...s, statement: e.target.checked }))}
          />
          <Check
            name="services-range"
            label={say('partner.attest.services.range', locale)}
            description={say('partner.attest.services.range.note', locale)}
            checked={services.range}
            onChange={(e) => setServices((s) => ({ ...s, range: e.target.checked }))}
          />
          <Check
            label={say('partner.attest.services.other', locale)}
            description={say('partner.attest.services.other.note', locale)}
            checked={other}
            onChange={(e) => {
              setOther(e.target.checked)
              if (!e.target.checked) setServices((s) => ({ ...s, other: null }))
            }}
          />
          {other && (
            <TextField
              label={say('partner.attest.services.other.field', locale)}
              value={services.other ?? ''}
              maxLength={200}
              onChange={(e) => {
                setOtherError(false)
                setServices((s) => ({ ...s, other: e.target.value }))
              }}
              error={otherError ? say('partner.attest.services.other.required', locale) : undefined}
              locale={locale}
            />
          )}
        </div>
        <p className="iv-t-footnote iv-muted">{say('partner.attest.services.footnote', locale)}</p>
      </section>
    </JourneyShell>
  )
}

// ---------- Step 3: the summary and the signature ----------

/** « d'Hélianthe Patrimoine », « de Cabinet Lormel Conseil ». */
const ofName = (name: string) =>
  /^[aeiouyhàâéèêëîïôöûüœ]/i.test(name) ? `d'${name}` : `de ${name}`

function Recap({
  view,
  gender,
  onBack,
  locale,
}: {
  view: AttestationView
  gender: Gender
  onBack: () => void
  locale: Locale
}) {
  const router = useRouter()
  const { counts, year } = view
  const services = view.draft?.services ?? { statement: false, range: false, other: null }
  const [to, setTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const asked = useRef(false)
  const ask = useCallback(async () => {
    setFailure(null)
    const answer = await sendAttestationCode(year).catch(() => null)
    if (answer?.ok) {
      setTo(answer.to)
      setCode('')
    } else setFailure(answer?.error === 'too_many' ? 'too_many' : 'sent')
  }, [year])

  useEffect(() => {
    if (asked.current) return
    asked.current = true
    void ask()
  }, [ask])
  const sign = async () => {
    setBusy(true)
    const answer = await signAttestation(year, code.trim()).catch(() => null)
    setBusy(false)
    if (answer?.ok) {
      router.refresh()
      return
    }
    setFailure(answer?.error ?? 'failed')
  }
  const codeError =
    failure === 'code' || failure === 'expired' || failure === 'attempts' || failure === 'too_many'
      ? say(`partner.firm.account.error.${failure}` as MessageKey, locale)
      : undefined
  const replaces = view.draft && view.draft.version > 1 ? view.draft.replaces : null
  const serviceList = [
    say('partner.attest.services.short.review', locale),
    ...(services.statement ? [say('partner.attest.services.short.statement', locale)] : []),
    ...(services.range ? [say('partner.attest.services.short.range', locale)] : []),
    ...(services.other ? [services.other] : []),
  ].join(' ; ')
  return (
    <section className="iv-box iv-vstack par-attest__box" aria-labelledby="par62-recap">
      <h2 id="par62-recap" className="iv-box__title">
        {replaces
          ? say('partner.attest.title.version', locale, { year, version: view.draft?.version ?? 1 })
          : say('partner.attest.title', locale, { year })}
      </h2>
      <KeyValue
        items={[
          ...(replaces
            ? [
                {
                  label: say('partner.attest.recap.replaces', locale),
                  value: say('partner.attest.recap.replaces.value', locale, {
                    version: replaces.version,
                    date: day(replaces.signedOn, locale),
                  }),
                },
                {
                  label: say('partner.attest.recap.reason', locale),
                  value: view.draft?.correctionReason ?? '',
                },
              ]
            : []),
          {
            label: say('partner.attest.recap.households', locale),
            value: say('partner.attest.recap.households.value', locale, {
              households: counts.households,
              clients: counts.clients,
              subscribers: counts.subscribers,
            }),
          },
          {
            label: say('partner.attest.recap.done', locale),
            value: counted('partner.attest.recap.count', counts.done, locale),
          },
          {
            label: say('partner.attest.recap.declined', locale),
            value: counted('partner.attest.recap.count', counts.declined, locale),
          },
          {
            label: say('partner.attest.recap.no_answer', locale),
            value: counted('partner.attest.recap.count', counts.noAnswer, locale),
          },
          { label: say('partner.attest.recap.services', locale), value: serviceList },
        ]}
      />
      <div className="iv-box par-attest__doc">
        <span className="iv-docrow__icon" aria-hidden="true">
          {say('partner.attest.recap.pdf', locale)}
        </span>
        <span className="iv-t-footnote par-attest__docname">
          {/* « 12 foyers, 15 souscripteurs » (D2 v149). */}
          {say(
            replaces ? 'partner.attest.recap.list.version' : 'partner.attest.recap.list',
            locale,
            {
              version: view.draft?.version ?? 1,
              households: counted('partner.attest.recap.count', counts.households, locale),
              subscribers: counted('partner.firm.attest.subscribers', counts.subscribers, locale),
            },
          )}
        </span>
        <DocumentOpen
          className="iv-link iv-t-footnote"
          href={`/attestation/${year}/pdf?liste`}
          title={say('partner.attest.pdf.list.title', locale)}
          made
          locale={locale}
        >
          {say('partner.attest.recap.see', locale)}
        </DocumentOpen>
      </div>
      <p className="iv-t-body par-attest__sworn">
        {say(`partner.attest.recap.sworn.${gender}`, locale, {
          name: view.signatory.name,
          of: ofName(view.firm.name),
          firm: view.firm.name,
          year,
        })}
        {replaces &&
          ` ${say('partner.attest.sworn.replaces', locale, { date: day(replaces.signedOn, locale) })}`}
      </p>
      {to && (
        <OtpField
          label={say('partner.attest.code', locale)}
          value={code}
          onChange={(v) => {
            setCode(v)
            if (codeError) setFailure(null)
          }}
          help={say('partner.attest.code.sent', locale, { to })}
          error={codeError}
          locale={locale}
        />
      )}
      {(failure === 'sent' || failure === 'expired' || failure === 'attempts' || !to) && (
        <div>
          <Button variant="tertiary" size="sm" onClick={ask}>
            {say('partner.attest.code.resend', locale)}
          </Button>
        </div>
      )}
      {failure === 'sent' && (
        <StatusBanner
          tone="error"
          title={say('partner.attest.code.failed', locale)}
          locale={locale}
        />
      )}
      {(failure === 'failed' || failure === 'reviews' || isRefusal(failure ?? undefined)) && (
        <StatusBanner
          tone="error"
          title={saidFor(
            failure ?? undefined,
            say(
              failure === 'reviews' ? 'partner.attest.error.reviews' : 'partner.attest.error.sign',
              locale,
            ),
            locale,
          )}
          locale={locale}
        />
      )}
      <div className="par-attest__actions">
        <Button variant="tertiary" onClick={onBack}>
          {say('partner.attest.back', locale)}
        </Button>
        <DocumentOpen
          className="iv-button iv-button--secondary"
          href={`/attestation/${year}/pdf`}
          title={say('partner.attest.title', locale, { year })}
          made
          locale={locale}
        >
          {say('partner.attest.see', locale)}
        </DocumentOpen>
        <Button
          variant="primary"
          icon="send"
          busy={busy}
          disabled={!to || code.trim().length !== 6}
          onClick={sign}
        >
          {replaces
            ? say('partner.attest.sign.version', locale, { version: view.draft?.version ?? 1 })
            : say('partner.attest.sign', locale)}
        </Button>
      </div>
    </section>
  )
}

// ---------- State 8: sent ----------

function Sent({
  year,
  sent,
  locale,
}: {
  year: number
  sent: { on: string; quarters: string[]; version: number }
  locale: Locale
}) {
  const list = new Intl.ListFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { type: 'conjunction' })
  return (
    <div className="iv-vstack par-attest__sent">
      <StatusBanner
        tone="success"
        title={
          sent.version > 1
            ? say('partner.attest.sent.version.title', locale, {
                version: sent.version,
                year,
                date: day(sent.on, locale),
              })
            : say('partner.attest.sent.title', locale, { year, date: day(sent.on, locale) })
        }
        locale={locale}
      >
        {' '}
        {sent.version > 1
          ? say('partner.attest.sent.version.text', locale, { replaces: sent.version - 1 })
          : sent.quarters.length === 0
            ? say('partner.attest.sent.none', locale)
            : counted('partner.attest.sent', sent.quarters.length, locale, {
                quarters: list.format(sent.quarters),
              })}
      </StatusBanner>
      <div className="iv-hstack par-attest__sentlinks">
        <ButtonLink variant="primary" href="/cabinet">
          {say('partner.attest.sent.back', locale)}
        </ButtonLink>
        <ButtonLink variant="secondary" href="/cabinet/remuneration">
          {say('partner.attest.sent.pay', locale)}
        </ButtonLink>
        <DocumentOpen
          className="iv-button iv-button--tertiary"
          href={`/attestation/${year}/pdf`}
          title={say('partner.attest.title', locale, { year })}
          made
          locale={locale}
        >
          {say('partner.attest.see', locale)}
        </DocumentOpen>
      </div>
    </div>
  )
}
