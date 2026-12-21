import './screening.css'
import {
  Badge,
  ButtonLink,
  DateRangeField,
  DemoTag,
  EmptyState,
  Icon,
  ListItem,
  Select,
  StatusBanner,
} from '@1vest/ui'
import Link from 'next/link'
import { bounds, PERIODS, periodDays, periodOf } from '../../../../lib/audit'
import { one as singular } from '../../../../lib/mails'
import { type Words, words } from '../../../../lib/say'
import {
  hitLines,
  lastPassText,
  limitBanner,
  providerBox,
  providerName,
  providerSubject,
  RESULTS,
  type RunLine,
  resultText,
  type ScreeningView,
  type Subject,
  scheduleEdit,
  scheduleRule,
  screeningRuns,
  screeningSubjects,
  screeningView,
  subjectCard,
  subjectEntry,
  subjectSub,
  TRIGGERS,
  triggerLines,
} from '../../../../lib/screening'
import { FilterForm, Pager } from '../../_parts/client'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { UrlPanel } from '../../_parts/overlay'
import { Region } from '../../_parts/region'
import { relaunch } from './actions'
import { HolderPicker } from './picker'

export const dynamic = 'force-dynamic'

const HOME = '/conformite/criblage'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function Back({ w }: { w: Words }) {
  return (
    <Link className="iv-link iv-link--back" href="/conformite">
      <Icon name="chevron-left" />
      {w.say('bo.screening.back')}
    </Link>
  )
}

/** « Criblage programmé » (states 9 to 12). */
function Schedule({ view, w }: { view: ScreeningView; w: Words }) {
  const { say } = w
  const s = view.schedule
  const last = lastPassText(view, w)
  const rule = scheduleRule(view, w)
  const edit = scheduleEdit(w)
  return (
    <section className="iv-box" aria-labelledby="bo44-cal">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo44-cal">
          {say('bo.screening.schedule.title')}
        </h2>
      </div>
      <dl className="iv-kv">
        <dt>{say('bo.screening.schedule.rule')}</dt>
        <dd>{rule.rule}</dd>
        <dt>{say('bo.screening.schedule.last')}</dt>
        <dd>
          {last.title}
          {last.sub && (
            // D3 v184 state 16: a running pass's count is said as it goes up.
            <span className="bo-sub" role={last.running ? 'status' : undefined}>
              {last.running && <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />}
              {last.running ? ' ' : null}
              {last.sub}
              {last.see && s.lastPass && (
                <>
                  {' '}
                  <Link className="iv-link iv-nowrap" href={`${HOME}?passage=${s.lastPass.id}`}>
                    {say('bo.screening.schedule.see')}
                  </Link>
                </>
              )}
            </span>
          )}
        </dd>
        {rule.next && (
          <>
            <dt>{say('bo.screening.schedule.next')}</dt>
            <dd>{rule.next}</dd>
          </>
        )}
      </dl>
      <div className="iv-box__foot bo44-foot">
        <p className="bo-sub bo44-foot__text">{say('bo.screening.schedule.foot')}</p>
        {/* « Modifier dans les paramètres »: BO-94's « Conformité » family, the administrator's
            (« Paramètres » is under « Administration »); compliance sees no link to a page it
            cannot open, but the sentence that says who sets it (state 9). */}
        {edit.link ? (
          <Link className="iv-link" href="/administration/parametres/conformite">
            {edit.link}
          </Link>
        ) : (
          <p className="bo-sub bo44-foot__by">{edit.note}</p>
        )}
      </div>
    </section>
  )
}

function Provider({ view, w }: { view: ScreeningView; w: Words }) {
  const { say } = w
  const box = providerBox(view, w)
  return (
    <section className="iv-box" aria-labelledby="bo44-four">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo44-four">
          {say('bo.screening.provider.title')}
        </h2>
        <Badge tone={box.badge.tone}>{box.badge.text}</Badge>
      </div>
      <dl className="iv-kv">
        <dt>{say('bo.screening.provider.row')}</dt>
        <dd>
          {box.name}
          <span className="bo-sub">{box.nameSub}</span>
        </dd>
        <dt>{box.row}</dt>
        <dd>
          {box.value}
          {box.sub && <span className="bo-sub">{box.sub}</span>}
        </dd>
        {box.limit && (
          <>
            <dt>{box.limit.row}</dt>
            <dd>
              {box.limit.value}
              <span className="bo-sub">{box.limit.sub}</span>
            </dd>
          </>
        )}
      </dl>
    </section>
  )
}

function Run({ line, w }: { line: RunLine; w: Words }) {
  const { say } = w
  const col = (key: string) => say(`bo.screening.col.${key}`)
  const trigger = triggerLines(line, w)
  const hits = hitLines(line, w)
  return (
    <tr>
      <td data-label={col('date')}>
        {w.date(line.ranAt)}
        <span className="bo-sub">{w.time(line.ranAt)}</span>
      </td>
      <td data-label={col('subject')}>
        {line.subject.holderId ? (
          <Link className="iv-link" href={`/investisseurs/${line.subject.holderId}`}>
            {line.subject.name}
          </Link>
        ) : (
          line.subject.name
        )}
        <span className="bo-sub">{subjectSub(line.subject, say)}</span>
      </td>
      <td data-label={col('trigger')}>
        {trigger.title}
        {trigger.sub && <span className="bo-sub">{trigger.sub}</span>}
      </td>
      <td data-label={col('provider')}>
        {line.provider === 'opensanctions' || line.provider === 'simulated'
          ? providerName(line.provider === 'simulated', say)
          : line.provider}
      </td>
      <td data-label={col('hits')}>
        {hits.none ? (
          <span className="iv-muted">{hits.title}</span>
        ) : (
          <>
            {hits.href ? (
              <Link className="iv-link" href={hits.href}>
                {hits.title}
              </Link>
            ) : (
              hits.title
            )}
            <span className="bo-sub">{hits.sub}</span>
            {/* D3 v187 state 5: the namesake's mark under its state. */}
            {hits.example && (
              <span className="bo-sub">
                <DemoTag locale={w.locale} />
              </span>
            )}
          </>
        )}
      </td>
    </tr>
  )
}

/**
 * The chosen holder (states 1, 2, 6): file, channel, last screening, scope. Its last screening and
 * its scope give way to the note while it is screened (state 3), and are not shown on a failure
 * (state 6, `brief`).
 */
function Chosen({
  subject,
  change,
  brief,
  w,
}: {
  subject: Subject
  change?: string
  brief?: boolean
  w: Words
}) {
  const { say } = w
  const card = subjectCard(subject, w)
  return (
    <div className="bo-subcard">
      <p>
        <b>{subject.name}</b> <Badge tone="plain">{card.kind}</Badge>{' '}
        {change && (
          <ButtonLink as={Link} variant="tertiary" size="sm" href={change}>
            {say('bo.screening.panel.change')}
          </ButtonLink>
        )}
      </p>
      <dl className="iv-kv">
        <dt>{say('bo.screening.panel.file')}</dt>
        <dd>{card.file}</dd>
        {card.channel && (
          <>
            <dt>{say('bo.screening.panel.channel')}</dt>
            <dd>{card.channel}</dd>
          </>
        )}
        {card.last && !brief && (
          <div className="bo44-idle">
            <dt>{say('bo.screening.panel.last')}</dt>
            <dd>{card.last}</dd>
          </div>
        )}
        {!brief && (
          <div className="bo44-idle">
            <dt>{say('bo.screening.panel.scope')}</dt>
            <dd>{card.scope}</dd>
          </div>
        )}
      </dl>
    </div>
  )
}

/**
 * « Relancer un criblage » (D3 v172 `BO-44-relancer`, `BO-44-etats` states 1 to 7): the search,
 * the holder chosen, its result read back from the runs (`?criblage=` is the run's time), or the
 * provider's failure (`?echec=`), the holder kept for « Réessayer ».
 */
async function Relaunch({
  query,
  view,
  close,
  w,
}: {
  query: Record<string, string | string[] | undefined>
  view: ScreeningView | null
  close: string
  w: Words
}) {
  const { say, locale } = w
  const subjects = (await screeningSubjects()) ?? []
  const chosenId = one(query.titulaire) ?? ''
  const chosen = UUID.test(chosenId) ? subjects.find((s) => s.holderId === chosenId) : undefined
  const failed = one(query.echec)
  const at = one(query.criblage)
  const simulated = view?.provider.simulated ?? true
  const sub = say('bo.screening.panel.sub.manual')
  const title = say('bo.screening.relaunch')
  const busy = {
    label: say('bo.screening.panel.busy'),
    note: say('bo.screening.panel.busy.note', { name: chosen?.name ?? '', time: '{{time}}' }),
  }
  const again = `${HOME}?relancer=1`
  const note = (
    <p className="iv-note bo44-idle">
      <Icon name="info" />
      <span>{say(simulated ? 'bo.screening.panel.note' : 'bo.screening.panel.note.live')}</span>
    </p>
  )
  // The result: the runs of this relaunch, read by its time.
  if (chosen && at && !Number.isNaN(Date.parse(at))) {
    const since = new Date(at)
    const [runs, raised] = await Promise.all([
      screeningRuns({
        holder: chosen.holderId,
        trigger: 'manual',
        since: since.toISOString(),
        until: new Date(since.getTime() + 1).toISOString(),
        perPage: '100',
      }),
      // A match raised before and still to review is not raised again: the result says so.
      screeningRuns({
        holder: chosen.holderId,
        result: 'hits',
        until: since.toISOString(),
        perPage: '100',
      }),
    ])
    // This run's lines only: its subjects share its time to the millisecond.
    const lines = (runs?.items ?? []).filter((l) => l.ranAt === since.toISOString())
    // No line read back (core unreachable, or an address with no such run): never « Aucune
    // correspondance », which would say a result nobody read.
    if (!runs || !raised || lines.length === 0) {
      return (
        <UrlPanel
          close={close}
          title={title}
          sub={sub}
          form="bo44-relaunch"
          wide
          clear
          locale={locale}
        >
          <section className="bo-panelsec bo-stack">
            <StatusBanner tone="error" wide locale={locale}>
              {say('bo.screening.unavailable')}
            </StatusBanner>
          </section>
        </UrlPanel>
      )
    }
    const earlier = (raised?.items ?? []).filter((l) => l.subject.holderId === chosen.holderId)
    const result = resultText(chosen, lines, simulated, w, earlier)
    return (
      <UrlPanel
        close={close}
        title={title}
        sub={sub}
        form="bo44-relaunch"
        wide
        clear
        // The panel's own « Fermer » ends its foot; « Relancer un autre criblage » before it.
        actions={
          result.again ? (
            <ButtonLink as={Link} variant="tertiary" href={again}>
              {say('bo.screening.panel.again')}
            </ButtonLink>
          ) : undefined
        }
        locale={locale}
      >
        <section className="bo-panelsec bo-stack" id="bo44-relaunch">
          <p>
            <span className={`iv-result iv-result--${result.ok ? 'ok' : 'look'}`}>
              <Icon name={result.ok ? 'check-circle' : 'warning'} />
              {result.title}
            </span>
          </p>
          <p>{result.text}</p>
          {result.items.length > 0 && (
            <ul className="iv-list" aria-label={result.list}>
              {result.items.map((item) => (
                <ListItem
                  key={item.id}
                  title={item.title}
                  meta={item.meta}
                  trail={
                    result.known ? (
                      <>
                        <Badge tone="warning">{say('bo.screening.hit.pending')}</Badge>
                        <Icon name="chevron-right" />
                      </>
                    ) : undefined
                  }
                  href={item.href}
                  linkAs={Link}
                />
              ))}
            </ul>
          )}
          {(result.clear || result.fictitious) && (
            <p className="bo-sub">{[result.clear, result.fictitious].filter(Boolean).join(' ')}</p>
          )}
        </section>
      </UrlPanel>
    )
  }
  const form = (
    <form id="bo44-relaunch" action={relaunch} className="bo-stack">
      <input type="hidden" name="holderId" value={chosen?.holderId ?? ''} />
    </form>
  )
  if (chosen) {
    // D3 v187 `BO-44-direct-etats` state 1: a ceiling reached is the demo limits' information
    // banner under the holder, never the failure's, and « Lancer le criblage » is held.
    const limit = limitBanner(view, failed, w)
    const shown = limit ? undefined : failed
    return (
      <UrlPanel
        close={close}
        title={title}
        sub={sub}
        form="bo44-relaunch"
        submit={say(shown ? 'bo.screening.panel.retry' : 'bo.screening.panel.submit')}
        hold={Boolean(limit)}
        busy={busy}
        wide
        clear
        locale={locale}
      >
        <section className="bo-panelsec bo-stack">
          {shown && (
            <StatusBanner
              tone="error"
              wide
              title={say(
                shown === 'quota' ? 'bo.screening.failed.title.quota' : 'bo.screening.failed.title',
                { provider: providerSubject(simulated, say) },
              )}
              locale={locale}
            >
              {say(
                shown === 'quota' ? 'bo.screening.failed.text.quota' : 'bo.screening.failed.text',
                { name: chosen.name },
              )}
            </StatusBanner>
          )}
          <Chosen subject={chosen} change={again} brief={Boolean(shown)} w={w} />
          {limit && (
            <StatusBanner tone="info" wide title={limit.title} locale={locale}>
              {limit.text}
            </StatusBanner>
          )}
          {!shown && !limit && note}
          {form}
        </section>
      </UrlPanel>
    )
  }
  return (
    <UrlPanel
      close={close}
      title={title}
      sub={sub}
      form="bo44-relaunch"
      submit={say('bo.screening.panel.submit')}
      needs={['holderId']}
      wide
      clear
      locale={locale}
    >
      <section className="bo-panelsec bo-stack">
        <HolderPicker
          label={say('bo.screening.panel.holder')}
          texts={{
            placeholder: say('bo.screening.panel.holder.placeholder'),
            people: say('bo.screening.panel.group.people'),
            entities: say('bo.screening.panel.group.entities'),
            foot: say('bo.screening.panel.holder.help'),
            // The kit fills in what was typed.
            empty: say('bo.screening.panel.empty', { text: '{{text}}' }),
            emptyHelp: say('bo.screening.panel.empty.help'),
          }}
          entries={subjects.map((s) => subjectEntry(s, w))}
          base={again}
          locale={locale}
        />
        {note}
        {form}
      </section>
    </UrlPanel>
  )
}

/**
 * BO-44 « Criblage » (D3 v172 `BO-44-criblage`, `-390`, `-etats`; back-office PRD BO-44; #574):
 * the scheduled screening and the provider, then every run, one line per subject screened,
 * newest first, filtered by subject, trigger, result and period (the last seven days by default,
 * as the audit log). « Relancer un criblage » screens a holder now. Compliance's only: `core`
 * refuses the reads to anyone else.
 */
export default async function ScreeningPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const view = await screeningView()
  if (!view) {
    const compliance = (w.me?.staffRoles as string[] | undefined)?.includes('compliance') ?? false
    return (
      <Page title={say('bo.screening.title')}>
        <div className="bo-head">
          <Back w={w} />
        </div>
        <StatusBanner tone="error" wide locale={locale}>
          {say(compliance ? 'bo.screening.unavailable' : 'bo.error.notfound')}
        </StatusBanner>
      </Page>
    )
  }
  const f = {
    sujet: (one(query.sujet) ?? '').trim(),
    declencheur: one(query.declencheur) ?? '',
    resultat: one(query.resultat) ?? '',
    periode: periodOf(one(query.periode)),
    du: one(query.du) ?? '',
    au: one(query.au) ?? '',
    passage: one(query.passage) ?? '',
  }
  const pass =
    UUID.test(f.passage) && view.schedule.lastPass?.id === f.passage ? view.schedule.lastPass : null
  const asked = Math.min(1_000_000, Math.max(1, Math.floor(Number(one(query.page))) || 1))
  const typed = bounds(f.periode, f.du, f.au)
  const { range } = typed
  const week = periodDays()
  const wrong = Boolean(range?.errors.from || range?.errors.to)
  const { since, until, days } = wrong ? { since: week.since, until: null, days: week } : typed
  const ask: Record<string, string> = { page: String(asked) }
  // « Voir ces criblages »: the pass's runs, whatever the period.
  if (pass) ask.pass = pass.id
  else {
    if (since) ask.since = since.toISOString()
    if (until) ask.until = until.toISOString()
  }
  if (f.sujet) ask.subject = f.sujet.slice(0, 100)
  if ((TRIGGERS as readonly string[]).includes(f.declencheur)) ask.trigger = f.declencheur
  if ((RESULTS as readonly string[]).includes(f.resultat)) ask.result = f.resultat
  const read = await screeningRuns(ask)
  const pages = read ? Math.max(1, Math.ceil(read.total / read.perPage)) : 1
  const kept = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    const value = one(v)
    // A done action's banner (`erreur`, `fait`) is said once, not carried by the filters.
    if (
      value &&
      !['page', 'relancer', 'titulaire', 'echec', 'criblage', 'erreur', 'fait'].includes(k)
    )
      kept.set(k, value)
  }
  const here = kept.size ? `${HOME}?${kept}` : HOME
  const relaunchLink = (
    <ButtonLink
      as={Link}
      variant="primary"
      href={`${HOME}?${new URLSearchParams([...kept, ['relancer', '1']])}`}
    >
      {say('bo.screening.relaunch')}
    </ButtonLink>
  )
  const day = (d: string | null) => (d ? w.date(`${d}T12:00:00Z`) : '')
  const whole = (n: number) => new Intl.NumberFormat(locale).format(n)
  const count = read
    ? say(
        singular(read.total, locale) ? 'bo.screening.runs.count.one' : 'bo.screening.runs.count',
        {
          n: whole(read.total),
        },
      )
    : ''
  const onPeriod = days
    ? say('bo.mails.when.range', { from: day(days.first), to: day(days.last) })
    : range?.since && range.until
      ? say('bo.mails.when.range', { from: day(range.start), to: day(range.end) })
      : range?.since
        ? say('bo.mails.when.from', { from: day(range.start) })
        : range?.until
          ? say('bo.mails.when.to', { to: day(range.end) })
          : say('bo.mails.when.all')
  const when = pass
    ? say('bo.screening.runs.when.pass', {
        date: w.date(pass.startedAt),
        time: w.time(pass.startedAt),
      })
    : onPeriod
  const rangeError = (e: 'format' | 'order' | null | undefined, side: 'from' | 'to') =>
    e === 'order' && side === 'to' && range?.start
      ? say('bo.audit.range.order', { date: day(range.start) })
      : e
        ? say(`bo.mails.range.${e}`)
        : undefined
  // « Retirer les filtres » keeps the period (as BO-91).
  const unfiltered = new URLSearchParams()
  for (const k of ['periode', 'du', 'au']) {
    const value = one(query[k])
    if (value) unfiltered.set(k, value)
  }
  const relaunching = one(query.relancer) === '1'
  // No run at all (state 12), or none in the filters and the period (state 13): asked of `core`
  // only when the page is empty.
  const none =
    read !== null && read.total === 0 ? ((await screeningRuns({}))?.total ?? 0) === 0 : false
  return (
    <Page title={say('bo.screening.title')}>
      <Outcome query={query} w={w} />
      {/* At 390 px the action takes its own row under the title (D3 v172 `BO-44-criblage-390`):
          the same link, shown once by width. */}
      <div className="bo-head">
        <Back w={w} />
        <div className="bo-actions bo44-wide">{relaunchLink}</div>
      </div>
      <div className="bo-actions bo44-narrow">{relaunchLink}</div>
      <div className="bo-cols bo-cols--2 bo-cols--stretch">
        <Schedule view={view} w={w} />
        <Provider view={view} w={w} />
      </div>
      <FilterForm className="bo-filters bo-filters--dense bo44-filters">
        {pass && <input type="hidden" name="passage" value={pass.id} />}
        <div className="iv-field bo44-subject">
          <label className="iv-field__label" htmlFor="bo44-sujet">
            {say('bo.screening.filter.subject')}
          </label>
          <div className="iv-input iv-input--search">
            <Icon name="search" size="sm" />
            <input
              id="bo44-sujet"
              type="search"
              name="sujet"
              defaultValue={f.sujet}
              placeholder={say('bo.screening.filter.subject.hint')}
            />
          </div>
        </div>
        <Select
          className="bo44-trigger"
          name="declencheur"
          label={say('bo.screening.filter.trigger')}
          defaultValue={ask.trigger ?? ''}
          options={[
            { value: '', label: say('bo.screening.filter.trigger.all') },
            ...TRIGGERS.map((value) => ({ value, label: say(`bo.screening.trigger.${value}`) })),
          ]}
          locale={locale}
        />
        <Select
          className="bo44-result"
          name="resultat"
          label={say('bo.screening.filter.result')}
          defaultValue={ask.result ?? ''}
          options={[
            { value: '', label: say('bo.screening.filter.result.all') },
            ...RESULTS.map((value) => ({
              value,
              label: say(`bo.screening.filter.result.${value}`),
            })),
          ]}
          locale={locale}
        />
        {!pass && (
          <Select
            className="bo44-period"
            name="periode"
            label={say('bo.screening.filter.period')}
            defaultValue={f.periode}
            options={PERIODS.map((value) => ({
              value,
              label:
                value === '7-jours'
                  ? say('bo.audit.period.7-jours', { from: day(week.first), to: day(week.last) })
                  : say(`bo.audit.period.${value}`),
            }))}
            locale={locale}
          />
        )}
        {!pass && f.periode === 'autre' && (
          <DateRangeField
            legend={say('bo.mails.range')}
            help={say('bo.mails.range.help')}
            from={{ name: 'du', defaultValue: f.du, error: rangeError(range?.errors.from, 'from') }}
            to={{ name: 'au', defaultValue: f.au, error: rangeError(range?.errors.to, 'to') }}
            locale={locale}
          />
        )}
      </FilterForm>
      {read === null && (
        <StatusBanner tone="error" wide locale={locale}>
          {say('bo.screening.unavailable')}
        </StatusBanner>
      )}
      {read !== null && read.total === 0 && (
        <div className="iv-box">
          {!none ? (
            <EmptyState
              icon="search"
              title={say('bo.screening.empty.filtered')}
              action={
                <ButtonLink
                  as={Link}
                  variant="secondary"
                  href={unfiltered.size ? `${HOME}?${unfiltered}` : HOME}
                >
                  {say('bo.screening.empty.clear')}
                </ButtonLink>
              }
            >
              {say('bo.screening.empty.filtered.text')}
            </EmptyState>
          ) : (
            <EmptyState icon="search" title={say('bo.screening.empty.title')}>
              {say('bo.screening.empty.text')}
            </EmptyState>
          )}
        </div>
      )}
      {read !== null && read.total > 0 && (
        <Region cls="iv-datatable-wrap" by="bo44-runs">
          <table className="iv-datatable iv-datatable--compact iv-datatable--dense iv-datatable--stack bo44-table">
            <caption id="bo44-runs">
              {say('bo.screening.runs.title')}
              <small>{say('bo.screening.runs.caption', { count, when })}</small>
            </caption>
            <thead>
              <tr>
                <th scope="col" style={{ width: 118 }}>
                  {say('bo.screening.col.date')}
                </th>
                <th scope="col">{say('bo.screening.col.subject')}</th>
                <th scope="col" style={{ width: 214 }}>
                  {say('bo.screening.col.trigger')}
                </th>
                <th scope="col" style={{ width: 150 }}>
                  {say('bo.screening.col.provider')}
                </th>
                <th scope="col" style={{ width: 230 }}>
                  {say('bo.screening.col.hits')}
                </th>
              </tr>
            </thead>
            <tbody>
              {read.items.map((line) => (
                <Run key={line.id} line={line} w={w} />
              ))}
            </tbody>
          </table>
        </Region>
      )}
      {pages > 1 && read && (
        <Pager
          label={say('bo.screening.runs.pages')}
          current={Math.min(read.page, pages)}
          total={pages}
          query={kept.toString()}
          locale={locale}
        />
      )}
      <p className="iv-note">
        <Icon name="info" />
        <span>
          {say('bo.screening.note')}{' '}
          <Link className="iv-link" href="/conformite">
            {say('bo.screening.note.link')}
          </Link>
          {say('bo.screening.note.end')}
        </span>
      </p>
      {relaunching && <Relaunch query={query} view={view} close={here} w={w} />}
    </Page>
  )
}
