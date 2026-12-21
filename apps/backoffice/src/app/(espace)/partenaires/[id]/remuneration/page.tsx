import { Badge, EmptyState, Icon, OwnerBadge, Select, StatusBanner } from '@1vest/ui'
import Link from 'next/link'
import { firms } from '../../../../../lib/core'
import {
  type AttestationHousehold,
  accountStatement,
  clientsOf,
  type FirmAttestation,
  type FirmRemuneration,
  firmRowState,
  heldBanner,
  householdMatches,
  householdReview,
  listOrder,
  OUTCOMES,
  outcomeCounts,
  paidOnOldAccount,
  reviewDay,
  sentence,
  servicesOf,
  staffName,
  statementsNote,
  subscribersOf,
} from '../../../../../lib/firm-remuneration'
import type { StaffFirm } from '../../../../../lib/firms'
import { quarterOf } from '../../../../../lib/retro'
import { type Words, words } from '../../../../../lib/say'
import { SURVEY_FILTERS, surveyMatches } from '../../../../../lib/spot-check'
import { FilterForm, SubmitOnce } from '../../../_parts/client'
import { EnterDone } from '../../../_parts/enter'
import { one, type Query } from '../../../_parts/frame'
// BO-84's panel brings its own foot: « Fermer » and the two decisions on one row (D3 v145).
import '../../retrocessions/[id]/retro.css'
import { FirmRecord, refused, tabHref } from '../record'
import { markAttestationRead } from './actions'
import { Billing, Done, nextQuarter, Panel } from './billing'
import {
  answeredReport,
  FILTER,
  PANEL,
  REPLY,
  SurveyActions,
  SurveyCell,
  SurveyFacts,
  SurveyFilterSelect,
  SurveyNote,
  SurveyPanel,
  SurveyReply,
  SurveySent,
  SurveyThread,
  THREAD,
} from './survey'

export const dynamic = 'force-dynamic'

const BADGE = {
  neutral: 'neutral',
  info: 'info',
  warning: 'warning',
  success: 'success',
} as const

/** Today, in Paris: what « depuis 28 jours » counts from. */
const parisToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())

const lines = (n: number, w: Words) =>
  w.say(n === 1 ? 'bo.firm.rem.row.lines.one' : 'bo.firm.rem.row.lines.many', { n })
const count = (w: Words, key: 'clients' | 'households', n: number) =>
  w.say(n === 1 ? `bo.firm.count.${key}.one` : `bo.firm.count.${key}.many`, { n })
const subscribers = (w: Words, n: number) =>
  w.say(n === 1 ? 'bo.firm.rem.att.subscribers.one' : 'bo.firm.rem.att.subscribers.many', { n })

/** « Relevés de rétrocession »: one row per quarter, its state the firm's way, « Payé en 2026 ». */
function Statements({ r, firm, w }: { r: FirmRemuneration; firm: StaffFirm | null; w: Words }) {
  const { say } = w
  const me = w.me?.user.id ?? null
  const today = parisToday()
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    <div
      className="iv-datatable-wrap bo51r-wrap"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
      tabIndex={0}
      role="region"
      aria-labelledby="bo51r-releves"
    >
      <table className="iv-datatable iv-datatable--compact iv-datatable--stack bo51-stack">
        <caption id="bo51r-releves">
          {say('bo.firm.rem.statements')}
          <small>{statementsNote(r, firm?.agreement, w)}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col" className="bo51r-number">
              {say('bo.firm.rem.col.statement')}
            </th>
            <th scope="col" className="bo51r-issued">
              {say('bo.firm.rem.col.issued')}
            </th>
            <th scope="col" className="is-num bo51r-amount">
              {say('bo.firm.rem.col.amount')}
            </th>
            <th scope="col">{say('bo.firm.rem.col.state')}</th>
            <th scope="col" className="bo51r-open">
              <span className="iv-sr">{say('bo.firm.rem.col.open')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {r.statements.map((s) => {
            const state = firmRowState(s, w, me, today)
            return (
              <tr key={s.id}>
                <td data-label={say('bo.firm.rem.col.statement')}>
                  <b>{s.number}</b>
                  <span className="bo-sub">
                    {say('bo.firm.rem.row.period', {
                      from: w.date(s.period.start).slice(0, 5),
                      to: w.date(s.period.end),
                    })}
                  </span>
                </td>
                <td data-label={say('bo.firm.rem.col.issued')}>
                  {w.date(s.issuedOn)}
                  <span className="bo-sub">{lines(s.lineCount, w)}</span>
                </td>
                <td data-label={say('bo.firm.rem.col.amount')} className="is-num">
                  {w.money(s.amountBeforeTax)}
                </td>
                <td data-label={say('bo.firm.rem.col.state')}>
                  <Badge tone={BADGE[state.tone]}>{state.badge}</Badge>
                  <span className="bo-sub">{state.line}</span>
                </td>
                {/* The link says itself at 390 px: no label above it (D3 v182 `BO-51-compte-390`). */}
                <td>
                  {/* Sales reads the tab, not BO-84 (D3 v180, state 8). */}
                  {!paidOnOldAccount(s) && r.acts && (
                    <Link
                      className="iv-link"
                      href={`/partenaires/retrocessions/${encodeURIComponent(s.id)}`}
                    >
                      {say('bo.firm.rem.open')}
                      <span className="iv-sr"> {s.number}</span>
                    </Link>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2}>
              {say('bo.firm.rem.paid', { year: r.paid.year })}
            </th>
            <td className="is-num">{w.money(r.paid.amount)}</td>
            <td colSpan={2} />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

/**
 * Under the statements, when none waits (D3 v182 `BO-51-compte-seul`): « Rien en attente : le
 * prochain relevé, celui du 4e trimestre 2026, … ».
 */
function NothingWaits({ r, w }: { r: FirmRemuneration; w: Words }) {
  const [latest] = r.statements
  if (!latest || r.statements.some((s) => s.status !== 'paid')) return null
  return (
    <p className="bo-sub">
      {w.say('bo.firm.rem.statements.next', { quarter: nextQuarter(latest.period.end, w) })}
    </p>
  )
}

/**
 * A firm with no statement yet (D3 v180, state 4): « Aucun relevé pour l'instant », and the
 * quarter its first one will cover, from its agreement in force.
 */
function NoStatement({ firm, w }: { firm: StaffFirm | null; w: Words }) {
  const since = firm?.agreement.status === 'in_force' ? firm.agreement.since : null
  return (
    <EmptyState icon="document" title={w.say('bo.firm.rem.statements.none')} box>
      {since
        ? w.say('bo.firm.rem.statements.none.since', {
            date: w.date(since),
            quarter: quarterOf(since, w),
          })
        : null}
    </EmptyState>
  )
}

/** « Attestation 2025 : Reçue le 22/01/2026, lue par Sarah B. Ouvrir »: the year before. */
function Previous({ id, r, w }: { id: string; r: FirmRemuneration; w: Words }) {
  const { say } = w
  const previous = r.previous
  if (!previous) return null
  return (
    <>
      <dt>{say('bo.firm.rem.att.previous', { year: previous.year })}</dt>
      <dd>
        {previous.read
          ? sentence(
              say('bo.firm.rem.att.previous.read', {
                date: w.date(previous.signedAt),
                name: staffName(previous.read.name),
              }),
            )
          : say('bo.firm.rem.att.previous.sent', { date: w.date(previous.signedAt) })}{' '}
        <a
          className="iv-link"
          href={`${tabHref(id, 'remuneration')}/attestation/${previous.year}`}
          // Made on demand, read in the viewer (D3 BO-41-visionneuse), never in a tab.
          data-doc="made"
          data-title={say('bo.firm.rem.att.title', { year: previous.year })}
          aria-haspopup="dialog"
        >
          {say('bo.firm.rem.att.previous.open')}
          <span className="iv-sr">
            {say('bo.firm.rem.att.previous.open.what', { year: previous.year })}
          </span>
        </a>
      </dd>
    </>
  )
}

/**
 * « Attestation annuelle 2026 · Non reçue » (D3 v180, state 1): no version signed and sent; a
 * draft in the firm's portal counts as none. The firm acts.
 */
function NoAttestation({
  id,
  r,
  year,
  w,
}: {
  id: string
  r: FirmRemuneration
  year: number
  w: Words
}) {
  const { say, locale } = w
  return (
    <section className="iv-box" aria-labelledby="bo51r-att">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo51r-att">
          {say('bo.firm.rem.att.title', { year })}
        </h2>
        <Badge tone="plain">{say('bo.firm.rem.att.missing')}</Badge>
        {r.acts && (
          <OwnerBadge owner="other" label={say('bo.firm.rem.att.owner.firm')} locale={locale} />
        )}
      </div>
      <div className="bo-stack">
        <p>{say('bo.firm.rem.att.missing.text')}</p>
        {r.previous && (
          <dl className="iv-kv">
            <Previous id={id} r={r} w={w} />
          </dl>
        )}
      </div>
    </section>
  )
}

/**
 * « Attestation annuelle 2026 » (D3 v145, v180, v182): received to read, with its figures and
 * « Marquer comme lue »; a correction says the version it replaces (state 3); read, its reading
 * (state 2). Sales reads it with no button (state 8).
 */
function Attestation({
  id,
  r,
  a,
  w,
}: {
  id: string
  r: FirmRemuneration
  a: FirmAttestation
  w: Words
}) {
  const { say, locale } = w
  const g = a.signer.civility === 'Mme' ? 'f' : a.signer.civility === 'M.' ? 'm' : 'x'
  const signed = say(`bo.firm.rem.att.signed.${g}`, {
    version: a.version,
    name: a.signer.name ?? '',
    date: w.date(a.signedAt),
  })
  const replaced = a.replaced
  const read = a.status === 'read'
  const byOutcome = outcomeCounts(a.list)
  // The statement the attestation's receipt released, for the note under « Marquer comme lue ».
  const released = r.statements.find(
    (s) => s.released && Number(s.period.end.slice(0, 4)) === a.year,
  )
  return (
    <section className="iv-box" aria-labelledby="bo51r-att">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo51r-att">
          {say('bo.firm.rem.att.title', { year: a.year })}
        </h2>
        {read ? (
          <Badge tone="success">{say('bo.firm.rem.att.read')}</Badge>
        ) : (
          <>
            <Badge tone="info">{say('bo.firm.rem.att.sent')}</Badge>
            {r.acts && <OwnerBadge owner="me" locale={locale} />}
          </>
        )}
      </div>
      <div className="bo-stack">
        <p>
          {signed}{' '}
          {replaced
            ? say('bo.firm.rem.att.replaces', {
                version: replaced.version,
                date: w.date(replaced.signedAt),
              })
            : !read && say('bo.firm.rem.att.computed')}
        </p>
        <dl className="iv-facts bo51r-facts" aria-label={say('bo.firm.rem.att.facts')}>
          <div>
            <dt>{say('bo.firm.rem.att.households')}</dt>
            <dd>
              {a.counts.households}
              <small>
                {say('bo.firm.rem.att.households.sub', {
                  clients: count(w, 'clients', a.counts.clients),
                  subscribers: subscribers(w, a.counts.subscribers),
                  year: a.year,
                })}
              </small>
            </dd>
          </div>
          {byOutcome.map((o) => (
            <div key={o.outcome}>
              <dt>{say(`bo.firm.rem.att.${o.outcome}`)}</dt>
              <dd>
                {count(w, 'households', o.households)}
                <small>{count(w, 'clients', o.clients)}</small>
              </dd>
            </div>
          ))}
        </dl>
        <dl className="iv-kv">
          {read && a.read && (
            <>
              <dt>{say('bo.firm.rem.att.reading')}</dt>
              <dd>
                {say('bo.firm.rem.att.reading.value', {
                  date: w.date(a.read.at),
                  time: w.time(a.read.at),
                  name: staffName(a.read.name),
                })}
              </dd>
            </>
          )}
          <SurveyFacts id={id} a={a} w={w} />
          {replaced && a.correctionReason && (
            <>
              <dt>{say('bo.firm.rem.att.correction')}</dt>
              <dd>{say('bo.firm.rem.quoted', { text: a.correctionReason })}</dd>
            </>
          )}
          {replaced && (
            <>
              <dt>{say('bo.firm.rem.att.replaced')}</dt>
              <dd>
                {replaced.read
                  ? say('bo.firm.rem.att.replaced.read', {
                      version: replaced.version,
                      date: w.date(replaced.signedAt),
                      read: w.date(replaced.read.at),
                      name: staffName(replaced.read.name),
                    })
                  : say('bo.firm.rem.att.replaced.sent', {
                      version: replaced.version,
                      date: w.date(replaced.signedAt),
                    })}{' '}
                <a
                  className="iv-link"
                  href={`${tabHref(id, 'remuneration')}/attestation/${a.year}?version=${replaced.version}`}
                  data-doc="made"
                  data-title={`${say('bo.firm.rem.att.title', { year: a.year })} ·${say(
                    'bo.firm.rem.att.replaced.open.what',
                    { version: replaced.version },
                  )}`}
                  aria-haspopup="dialog"
                >
                  {say('bo.firm.rem.att.previous.open')}
                  <span className="iv-sr">
                    {say('bo.firm.rem.att.replaced.open.what', { version: replaced.version })}
                  </span>
                </a>
              </dd>
            </>
          )}
          <dt>{say('bo.firm.rem.att.services')}</dt>
          <dd>{servicesOf(a.services, w)}</dd>
          <Previous id={id} r={r} w={w} />
        </dl>
      </div>
      {r.acts && (
        <div className="iv-box__foot">
          {!read && (
            <form action={markAttestationRead} className="bo-contents">
              <input type="hidden" name="firm" value={id} />
              <input type="hidden" name="year" value={a.year} />
              <input type="hidden" name="version" value={a.version} />
              <SubmitOnce
                className="iv-button iv-button--primary"
                label={say('bo.firm.rem.att.mark')}
              />
            </form>
          )}
          {/* D3 v200: « Contrôler par sondage » read or not, « Clore le contrôle » once it may. */}
          <SurveyActions id={id} a={a} w={w} />
          {/* A correction holds nothing: the note is the first version's (D3 v180, state 3). */}
          {!read && released?.released && !replaced && (
            <p className="iv-note">
              <Icon name="info" />
              <span>
                {say('bo.firm.rem.att.mark.note', {
                  quarter: quarterOf(released.period.start, w).replace(/\s*\d{4}$/, ''),
                  date: w.date(released.released),
                })}
              </span>
            </p>
          )}
        </div>
      )}
      <SurveyNote a={a} w={w} />
    </section>
  )
}

/** « Ce que le cabinet reçoit » (D3 v145): what each frame of the tab says of it. */
function Receives({ r, w }: { r: FirmRemuneration; w: Words }) {
  const { say } = w
  // The account's sentence once the firm changed its account, verified since or not (D3 v145
  // `BO-51-compte`, `-compte-verifie`); the service's while it never did (`BO-51-remuneration`).
  const account = r.billing.state !== 'verified' || !!r.billing.changedOn
  return (
    <section className="iv-box" aria-labelledby="bo51r-receives">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo51r-receives">
          {say('bo.firm.rem.receives')}
        </h2>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        <dt>{say('bo.firm.rem.receives.fees')}</dt>
        <dd>{say('bo.firm.rem.receives.fees.text')}</dd>
        <dt>{say('bo.firm.rem.receives.retro')}</dt>
        <dd>
          {say(
            account ? 'bo.firm.rem.receives.retro.account' : 'bo.firm.rem.receives.retro.review',
          )}
        </dd>
      </dl>
    </section>
  )
}

/** A household of the joined list: its clients, subscribers, referent, review and report. */
function Household({
  id,
  h,
  a,
  acts,
  w,
}: {
  id: string
  h: AttestationHousehold
  a: FirmAttestation
  acts: boolean
  w: Words
}) {
  const { say } = w
  const review = householdReview(h)
  const survey = a.spotChecks.households[h.householdId]
  // A report the firm answered with becomes the household's report (D3 v200 `-suivi`).
  const reportId = h.reportId ?? answeredReport(survey)
  const surveyed = a.spotChecks.checks.length > 0
  const name = h.holderId ? (
    <Link className="iv-link" href={`/investisseurs/${encodeURIComponent(h.holderId)}`}>
      {h.name}
    </Link>
  ) : (
    h.name
  )
  return (
    <tr>
      <td data-label={say('bo.firm.rem.list.col.who')}>
        {name}
        {h.grouped && h.people.length > 0 && <span className="bo-sub">{clientsOf(h, w)}</span>}
      </td>
      <td data-label={say('bo.firm.rem.list.col.subscribers')}>{subscribersOf(h, w)}</td>
      <td data-label={say('bo.firm.rem.list.col.referent')}>
        {h.referent ?? <span className="iv-muted">{say('bo.firm.clients.referent.none')}</span>}
      </td>
      <td data-label={say('bo.firm.rem.list.col.on')} className="iv-nowrap">
        {review && (
          <>
            {reviewDay(review, w)}
            <span className="bo-sub">{say(`bo.firm.rem.channel.${review.channel}`)}</span>
          </>
        )}
      </td>
      <td data-label={say('bo.firm.rem.list.col.outcome')}>
        {review && (
          <Badge tone={review.outcome === 'done' ? 'success' : 'neutral'}>
            {say(`bo.firm.rem.outcome.${review.outcome}`)}
          </Badge>
        )}
      </td>
      <td data-label={say('bo.firm.rem.list.col.report')}>
        {reportId ? (
          <a
            aria-haspopup="dialog"
            className="iv-link"
            href={`/piece/${encodeURIComponent(reportId)}`}
          >
            {say('bo.firm.rem.report.open')}
            <span className="iv-sr">{say('bo.firm.rem.report.open.what', { name: h.name })}</span>
          </a>
        ) : (
          <span className="iv-muted">{say('bo.firm.rem.report.none')}</span>
        )}
      </td>
      {surveyed && (
        <td data-label={say('bo.spot.col')}>
          <SurveyCell id={id} h={h} s={survey} acts={acts} w={w} />
        </td>
      )}
    </tr>
  )
}

/**
 * « Liste jointe à l'attestation, foyer par foyer » (D3 v145): its filters by name, result and
 * referent, kept in the address; the reviews offered without a follow-up first.
 */
function JoinedList({
  id,
  a,
  acts,
  query,
  w,
}: {
  id: string
  a: FirmAttestation
  acts: boolean
  query: Awaited<Query>
  w: Words
}) {
  const { say, locale } = w
  const referents = [...new Set(a.list.flatMap((h) => (h.referent ? [h.referent] : [])))].sort(
    (x, y) => x.localeCompare(y, 'fr'),
  )
  const byOutcome = outcomeCounts(a.list)
  const f = {
    q: (one(query.q) ?? '').trim(),
    outcome: (OUTCOMES as string[]).includes(one(query.resultat) ?? '')
      ? (one(query.resultat) ?? '')
      : '',
    referent: referents.includes(one(query.referent) ?? '') ? (one(query.referent) ?? '') : '',
  }
  // « Sondage » (D3 v200 `-suivi`): once a check of the year exists.
  const surveyed = a.spotChecks.checks.length > 0
  const survey =
    surveyed && (SURVEY_FILTERS as readonly string[]).includes(one(query[FILTER]) ?? '')
      ? (one(query[FILTER]) ?? '')
      : ''
  const kept = listOrder(a.list).filter(
    (h) => householdMatches(h, f) && surveyMatches(a.spotChecks.households[h.householdId], survey),
  )
  return (
    <>
      <div className="bo-head">
        <FilterForm className="bo-filters">
          <div className="iv-field bo51r-q">
            <label className="iv-field__label" htmlFor="bo51r-q">
              {say('bo.firm.rem.list.q')}
            </label>
            <div className="iv-input iv-input--search">
              <Icon name="search" size="sm" />
              <input
                id="bo51r-q"
                type="search"
                name="q"
                defaultValue={f.q}
                placeholder={say('bo.firm.rem.list.q.placeholder')}
              />
            </div>
          </div>
          <Select
            className="bo51r-f-result"
            name="resultat"
            label={say('bo.firm.rem.list.result')}
            defaultValue={f.outcome}
            options={[
              { value: '', label: say('bo.firm.rem.list.result.all', { n: a.list.length }) },
              ...byOutcome.map((o) => ({
                value: o.outcome,
                label: say(`bo.firm.rem.list.result.${o.outcome}`, { n: o.households }),
              })),
            ]}
            locale={locale}
          />
          {surveyed && <SurveyFilterSelect a={a} value={survey} w={w} />}
          <Select
            className="bo51r-f-referent"
            name="referent"
            label={say('bo.firm.rem.list.referent')}
            defaultValue={f.referent}
            options={[
              { value: '', label: say('bo.firm.rem.list.referent.all') },
              ...referents.map((value) => ({ value, label: value })),
            ]}
            locale={locale}
          />
        </FilterForm>
      </div>
      {kept.length === 0 ? (
        <EmptyState icon="search" title={say('bo.firm.rem.list.none')} box />
      ) : (
        // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
        <div
          className="iv-datatable-wrap bo51r-wrap"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
          tabIndex={0}
          role="region"
          aria-labelledby="bo51r-foyers"
        >
          <table className="iv-datatable iv-datatable--dense iv-datatable--stack bo51-stack">
            <caption id="bo51r-foyers">
              {say('bo.firm.rem.list.caption')}
              <small>
                {say(surveyed ? 'bo.spot.caption.note' : 'bo.firm.rem.list.caption.note', {
                  households: count(w, 'households', a.counts.households),
                  clients: count(w, 'clients', a.counts.clients),
                  subscribers: subscribers(w, a.counts.subscribers),
                })}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col" className="bo51r-who">
                  {say('bo.firm.rem.list.col.who')}
                </th>
                <th scope="col">{say('bo.firm.rem.list.col.subscribers')}</th>
                <th scope="col" className="bo51r-referent">
                  {say('bo.firm.rem.list.col.referent')}
                </th>
                <th scope="col" className="bo51r-on">
                  {say('bo.firm.rem.list.col.on')}
                </th>
                <th scope="col" className="bo51r-outcome">
                  {say('bo.firm.rem.list.col.outcome')}
                </th>
                <th scope="col" className="bo51r-report">
                  {say('bo.firm.rem.list.col.report')}
                </th>
                {surveyed && (
                  <th scope="col" className="bo51r-survey">
                    {say('bo.spot.col')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {kept.map((h) => (
                <Household key={h.householdId} id={id} h={h} a={a} acts={acts} w={w} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/**
 * BO-51 « Rémunération » (D3 v145, v180, v182, v183): the firm's statements and every reason one
 * waits, its yearly attestation (received or not, read, corrected) with its joined list, its
 * billing account in every state, and what it receives. The middle office acts; sales reads
 * with no button (`retrocession.read`); `core` answers 404 to anyone else. « Contrôler par
 * sondage » and « Historique » are steps 3d and 3e.
 */
export default async function FirmRemunerationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const [read, tab] = await Promise.all([firms.one(id), firms.remuneration(id)])
  refused(read.status)
  refused(tab.status)
  const ok = read.status === 200 && tab.status === 200
  const firm = read.status === 200 ? read.body : null
  const here = tabHref(id, 'remuneration')
  const done = one(query.fait) ?? ''
  // What a write did is the tab's own to say: the panel's toasts, the attestation now « Lue »
  // (no banner drawn for it). The record's banner says what `core` refused.
  const { fait: _done, releve: _statement, n: _n, avant: _avant, ...shown } = query
  if (!ok)
    return (
      <FirmRecord
        id={id}
        firm={firm}
        tab="remuneration"
        readable={false}
        down={w.say('bo.firm.rem.unavailable')}
        query={shown}
        w={w}
      />
    )
  const r = tab.body
  const banner = heldBanner(r, w, parisToday())
  const held = accountStatement(r.statements)
  // The statement the panel decided for, named by its toast.
  const decided = r.statements.find((s) => s.id === one(query.releve)) ?? null
  return (
    <FirmRecord
      id={id}
      firm={firm}
      tab="remuneration"
      readable
      down={w.say('bo.firm.rem.unavailable')}
      query={shown}
      w={w}
    >
      {banner && (
        <StatusBanner tone="warning" wide title={banner.title} locale={w.locale}>
          {banner.lines.map((line, i) => (
            <span key={line}>
              {i > 0 && <br />}
              {line}
            </span>
          ))}
          {banner.agreement && (
            <>
              {' '}
              <Link className="iv-link" href={tabHref(id, 'agreement')}>
                {w.say('bo.firm.rem.banner.agreement')}
              </Link>
            </>
          )}
        </StatusBanner>
      )}
      <div className="iv-pagecols">
        <div className="iv-pagecols__main">
          {r.statements.length > 0 ? (
            <>
              <Statements r={r} firm={firm} w={w} />
              <NothingWaits r={r} w={w} />
            </>
          ) : (
            <NoStatement firm={firm} w={w} />
          )}
          {r.attestation ? (
            <Attestation id={id} r={r} a={r.attestation} w={w} />
          ) : (
            r.year !== null && <NoAttestation id={id} r={r} year={r.year} w={w} />
          )}
        </div>
        <aside
          className="iv-pagecols__side iv-pagecols__side--stay"
          aria-label={w.say('bo.firm.rem.billing')}
        >
          <Billing r={r} held={held} here={here} w={w} />
          <Receives r={r} w={w} />
        </aside>
      </div>
      {/* Read, the joined list stays under it, unchanged (D3 v180, state 2). */}
      {r.attestation && <JoinedList id={id} a={r.attestation} acts={r.acts} query={query} w={w} />}
      {r.attestation && r.acts && one(query[PANEL]) === '1' && (
        <SurveyPanel id={id} r={r} a={r.attestation} today={parisToday()} w={w} />
      )}
      {r.attestation && one(query[REPLY]) && (
        <SurveyReply
          id={id}
          a={r.attestation}
          acts={r.acts}
          householdId={one(query[REPLY]) ?? ''}
          w={w}
        />
      )}
      {r.attestation && r.acts && one(query[THREAD]) && (
        <SurveyThread
          id={id}
          a={r.attestation}
          householdId={one(query[THREAD]) ?? ''}
          today={parisToday()}
          w={w}
        />
      )}
      {r.attestation && done === 'firm.spot_check_sent' && (
        <SurveySent
          r={r}
          a={r.attestation}
          n={Number(one(query.n) ?? '0')}
          dueOn={one(query.avant) ?? ''}
          here={here}
          w={w}
        />
      )}
      {(done === 'firm.spot_check_closed' || done === 'firm.spot_check_relaunched') && (
        // [P] No board draws these two toasts: the action's words, then the firm (as BO-51's).
        <EnterDone
          title={w.say(`bo.done.${done}` as 'bo.done.firm.spot_check_closed')}
          text={r.firm.name}
          close={here}
          locale={w.locale}
        />
      )}
      {one(query.compte) === '1' && r.acts && r.billing.state === 'to_check' && (
        <Panel r={r} s={held} here={here} w={w} />
      )}
      <Done done={done} s={decided} r={r} here={here} w={w} />
    </FirmRecord>
  )
}
