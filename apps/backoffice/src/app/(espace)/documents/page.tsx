import { Badge, EmptyState, Icon, Select, StatusBanner } from '@1vest/ui'
import Link from 'next/link'
import { funds } from '../../../lib/core'
import { type Deposit, filesSaid, kept, stepOf, toCheck } from '../../../lib/deposit'
import { openDepositOf } from '../../../lib/deposit-reads'
import {
  attachedTo,
  categoryLabel,
  filtersSaid,
  GENERIC_CATEGORIES,
  type LibraryFilters,
  type LibraryLine,
  ofName,
  PERSONAL_CATEGORIES,
  periodLabel,
  visibleBy,
  WINDOWS,
} from '../../../lib/library'
import { libraryHolders, libraryLines } from '../../../lib/library-reads'
import { short, type Words, words } from '../../../lib/say'
import { FilterForm } from '../_parts/client'
import { one, Page, type Query } from '../_parts/frame'
import { readsAudit } from '../administration/tabs'
import { CancelDeposit } from './depot/cancel'
import { DropPanel } from './drop'
import { ClassFilter, ListRetry, Published } from './parts'
import { keepRefs } from './refs'
import { RowActions, type WithdrawnLine } from './withdraw'
import './documents.css'

export const dynamic = 'force-dynamic'

const PAGE = '/documents'

/** The filters from the address: anything else is no filter. */
function filtersOf(query: Record<string, string | string[] | undefined>): LibraryFilters {
  const classe = one(query.classe)
  const publie = one(query.publie_le)
  const categorie = one(query.categorie) ?? ''
  const etat = one(query.etat)
  return {
    classe: classe === 'generic' || classe === 'personal' ? classe : '',
    categorie: [...GENERIC_CATEGORIES, ...PERSONAL_CATEGORIES].some((c) => c === categorie)
      ? categorie
      : '',
    fonds: one(query.fonds) ?? '',
    porteur: (one(query.porteur) ?? '').trim().slice(0, 80),
    publie: WINDOWS.find((c) => c === publie) ?? '',
    etat: etat === 'retires' || etat === 'tous' ? etat : '',
  }
}

/**
 * BO-70 « Documents » (D3 v160 `BO-70-documents`; its states, `-documents-etats`; at 390 px,
 * `-documents-390`): the documents of the funds and of the holders that 1vest published,
 * generic and personal together, the newest first, with the filters of the canvas read by the
 * server from the address, so that a link keeps them. « Déposer un document » opens its panel
 * (`?deposer=1`); a document published comes back at the top of the list, marked « Nouveau »
 * until the page is left, under its toast. A line opens the PDF (`/piece/{id}`, signed and logged
 * by `core`).
 */
export default async function Documents({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const f = filtersOf(query)
  const retired = one(query.retire) ?? null
  const [read, funded, deposit, gone] = await Promise.all([
    // `core` not answering is the list unavailable (D3 v203 state 11), not the error page.
    libraryLines(f).catch(() => null),
    // Nor the funds' read: the list is said unavailable, never the error page.
    funds().catch(() => null),
    openDepositOf().catch(() => undefined),
    // The document just withdrawn, for its toast (D3 v202 `BO-70-retrait-etats` 5).
    retired
      ? libraryLines({
          classe: '',
          categorie: '',
          fonds: '',
          porteur: '',
          publie: '',
          etat: 'retires',
        })
          .then((all) => all?.find((l) => l.id === retired) ?? null)
          .catch(() => null)
      : null,
  ])
  // The funds unread: the list cannot be filtered or attached, it is unavailable as a whole.
  const byId = funded ?? new Map<string, never>()
  const lines = funded ? read : null
  const depositFiles = deposit ? kept(deposit) : []
  const published = Number(one(query.publies) ?? Number.NaN)
  const cancelled = Number(one(query.annule) ?? Number.NaN)
  const fundList = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  const dropping = one(query.deposer) === '1'
  const fresh = one(query.publie) ?? one(query.nouveau) ?? null
  const toastFor = one(query.publie) ? (lines?.find((l) => l.id === fresh) ?? null) : null
  const holdersCount = Number(one(query.porteurs) ?? Number.NaN)
  const filtered = Object.values(f).some(Boolean)
  const holders = dropping ? await libraryHolders() : []
  const keep = (extra: Record<string, string>) => {
    const params = new URLSearchParams()
    if (f.classe) params.set('classe', f.classe)
    if (f.categorie) params.set('categorie', f.categorie)
    if (f.fonds) params.set('fonds', f.fonds)
    if (f.porteur) params.set('porteur', f.porteur)
    if (f.publie) params.set('publie_le', f.publie)
    if (f.etat) params.set('etat', f.etat)
    for (const [k, v] of Object.entries(extra)) params.set(k, v)
    const s = params.toString()
    return s ? `${PAGE}?${s}` : PAGE
  }
  const close = keep(fresh ? { nouveau: fresh } : {})
  const one_ = (n: number) => n === 1 || (n === 0 && locale === 'fr')
  const count = (n: number) =>
    f.etat === 'retires'
      ? say(one_(n) ? 'bo.wd.count.one' : 'bo.wd.count.many', { n })
      : say(one_(n) ? 'bo.lib.count.one' : 'bo.lib.count.many', { n })
  // Who withdraws (`document.delete`: the middle office) and who reads the audit log (BO-91).
  const acts: Acts = {
    mayWithdraw: w.me?.staffRoles.includes('middle_office') ?? false,
    audit: readsAudit(w),
    done: (id) => keep({ retire: id }),
    state: f.etat ?? '',
  }
  const categories = (f.classe === 'personal' ? [] : GENERIC_CATEGORIES)
    .concat(f.classe === 'generic' ? [] : (PERSONAL_CATEGORIES as never))
    .map((c) => ({ value: c as string, label: say(`bo.lib.cat.${c}`) }))

  return (
    <Page title={say('portal.nav.backoffice.documents')}>
      {toastFor && (
        <Published
          title={say('bo.lib.toast.title')}
          text={toastText(toastFor, holdersCount, w)}
          close={keep({ nouveau: toastFor.id })}
          locale={locale}
        />
      )}
      {gone && (
        <Published
          title={say('bo.wd.toast.title')}
          text={withdrawnText(gone, w)}
          close={keep({})}
          locale={locale}
        />
      )}
      {cancelled > 0 && (
        <Published
          title={say('bo.dep.cancelled.title')}
          text={say(cancelled === 1 ? 'bo.dep.cancelled.text.one' : 'bo.dep.cancelled.text.many', {
            n: cancelled,
          })}
          close={keep({})}
          locale={locale}
        />
      )}
      {published > 0 && (
        <Published
          title={say(published === 1 ? 'bo.dep.toast.title.one' : 'bo.dep.toast.title.many', {
            n: published,
          })}
          text={say('bo.dep.toast.text')}
          close={keep({})}
          locale={locale}
        />
      )}
      <div className="bo-head bo70-head">
        <p className="bo-lede bo70-lede">{say('bo.lib.lede')}</p>
        <div className="bo-actions bo70-actions">
          <Link
            className="iv-button iv-button--secondary bo70-bulk bo70-wide"
            href="/documents/depot"
          >
            <Icon name="upload" size="sm" />
            {say('bo.dep.open')}
          </Link>
          <Link
            className="iv-button iv-button--primary bo70-drop bo70-wide"
            href={keep({ deposer: '1' })}
            scroll={false}
          >
            {say('bo.lib.drop')}
          </Link>
          {/* At 390 px both are small, « Dépôt en masse » second and without its icon (v202). */}
          <Link
            className="iv-button iv-button--primary iv-button--sm bo70-narrow"
            href={keep({ deposer: '1' })}
            scroll={false}
          >
            {say('bo.lib.drop')}
          </Link>
          <Link
            className="iv-button iv-button--secondary iv-button--sm bo70-narrow"
            href="/documents/depot"
          >
            {say('bo.dep.open')}
          </Link>
        </div>
      </div>
      {deposit && depositFiles.length > 0 && (
        <StatusBanner
          wide
          locale={locale}
          title={say('bo.dep.resume.title')}
          actions={
            <>
              <Link
                className="iv-button iv-button--secondary iv-button--sm"
                href="/documents/depot"
              >
                {say('bo.dep.resume.go')}
              </Link>
              <CancelDeposit
                depositId={deposit.id}
                files={depositFiles.length}
                className="iv-button iv-button--tertiary iv-button--sm"
                locale={locale}
              />
            </>
          }
        >
          {resumeText(deposit, w)}
        </StatusBanner>
      )}
      <FilterForm className="bo-filters bo-filters--dense bo70-filters" off={lines === null}>
        <ClassFilter
          name="classe"
          label={say('bo.lib.filter.class')}
          value={f.classe}
          options={[
            { value: '', label: say('bo.lib.filter.class.all') },
            { value: 'generic', label: say('bo.lib.filter.class.generic') },
            { value: 'personal', label: say('bo.lib.filter.class.personal') },
          ]}
        />
        <Select
          className="bo70-category"
          name="categorie"
          label={say('bo.lib.filter.category')}
          defaultValue={f.categorie}
          options={[{ value: '', label: say('bo.lib.filter.category.all') }, ...categories]}
          locale={locale}
        />
        <Select
          name="fonds"
          label={say('bo.lib.filter.fund')}
          defaultValue={f.fonds}
          options={[
            { value: '', label: say('bo.lib.filter.fund.all') },
            ...fundList.map((fund) => ({ value: fund.id, label: fund.name })),
          ]}
          locale={locale}
        />
        <div className="iv-field bo70-holder">
          <label className="iv-field__label" htmlFor="bo70-porteur">
            {say('bo.lib.filter.holder')}
          </label>
          <div className="iv-input iv-input--search">
            <Icon name="search" size="sm" />
            <input
              id="bo70-porteur"
              type="search"
              name="porteur"
              defaultValue={f.porteur}
              placeholder={say('bo.lib.filter.holder.placeholder')}
            />
          </div>
        </div>
        <Select
          className="bo70-published"
          name="publie_le"
          label={say('bo.lib.filter.published')}
          defaultValue={f.publie}
          options={[
            { value: '', label: say('bo.wd.filter.published.any') },
            ...WINDOWS.map((c) => ({
              value: c,
              label: say(
                c === '30d' || c === '12m'
                  ? `bo.lib.filter.published.${c}`
                  : `bo.wd.filter.published.${c}`,
              ),
            })),
          ]}
          locale={locale}
        />
        <Select
          className="bo70-state"
          name="etat"
          label={say('bo.wd.filter.state')}
          defaultValue={f.etat ?? ''}
          options={[
            { value: '', label: say('bo.wd.filter.state.published') },
            { value: 'retires', label: say('bo.wd.filter.state.withdrawn') },
            { value: 'tous', label: say('bo.wd.filter.state.all') },
          ]}
          locale={locale}
        />
      </FilterForm>
      {lines === null ? (
        // The list unavailable (D3 v203 state 11), not the empty library: no count, no « Effacer
        // les filtres », the filters inactive; the header's two buttons stay.
        <div className="iv-box">
          <div className="iv-empty" role="alert">
            <span className="iv-empty__icon">
              <Icon name="error" size="lg" />
            </span>
            <p className="iv-t-headline">{say('bo.lib.list.down.title')}</p>
            <p>{say('bo.lib.list.down.text')}</p>
            <ListRetry label={say('bo.lib.retry')} />
          </div>
        </div>
      ) : lines.length === 0 ? (
        <EmptyState
          box
          icon="folder"
          title={say(filtered ? 'bo.lib.empty.title' : 'bo.lib.empty.none')}
          action={
            filtered ? (
              <Link className="iv-button iv-button--secondary" href={PAGE}>
                {say('bo.lib.empty.clear')}
              </Link>
            ) : undefined
          }
        >
          {filtered
            ? filtersSaid(f, fundList.find((x) => x.id === f.fonds)?.name ?? null, say)
            : null}
        </EmptyState>
      ) : (
        <>
          <Table lines={lines} fresh={fresh} count={count(lines.length)} acts={acts} w={w} />
          <PhoneList lines={lines} fresh={fresh} count={count(lines.length)} acts={acts} w={w} />
        </>
      )}
      {dropping && (
        <DropPanel
          close={close}
          funds={fundList.map((fund) => ({
            id: fund.id,
            name: fund.name,
            classes: fund.shareClasses.map((c) => ({ id: c.id, code: c.code })),
          }))}
          holders={holders}
          fundId={f.fonds || undefined}
          locale={locale}
        />
      )}
    </Page>
  )
}

/** « Rapport annuel 2025 est visible des 31 porteurs de VCE 3 et de leurs conseillers. » */
function toastText(line: LibraryLine, holders: number, w: Words): string {
  const { say } = w
  const title = line.title
  if (line.visibility === 'catalogue')
    return say('bo.lib.toast.catalogue', { title, fund: line.fund?.name ?? '' })
  if (line.visibility === 'fund_holders') {
    const of = ofName(line.fund?.name ?? '', say)
    // The count comes with the publication; an address without it says the publication alone.
    if (!Number.isFinite(holders) || holders < 0) return say('bo.lib.toast.published', { title })
    if (holders > 1) return say('bo.lib.toast.report.many', { title, of, n: holders })
    return say(holders === 1 ? 'bo.lib.toast.report.one' : 'bo.lib.toast.report.none', {
      title,
      of,
    })
  }
  return say(line.firm ? 'bo.lib.toast.personal_firm' : 'bo.lib.toast.personal', {
    title,
    holder: line.holder?.name ?? '',
  })
}

/**
 * « Commencé par vous le 12/11/2026 à 09:12 : 8 fichiers, à l'étape « Affecter », 3 à vérifier.
 * Rien n'est publié. » (D3 v202 `BO-71-etats` 8).
 */
function resumeText(deposit: Deposit, w: Words): string {
  const { say } = w
  const files = kept(deposit)
  const step = stepOf(undefined, deposit)
  const check = step === 2 ? toCheck(files, say).length : 0
  const values = {
    date: w.date(deposit.createdAt),
    time: w.time(deposit.createdAt),
    files: filesSaid(files.length, say),
    step: say(
      ['bo.dep.step.drop', 'bo.dep.step.assign', 'bo.dep.step.publish'][step - 1] as string,
    ),
    check: say('bo.dep.step.assign.check', { n: check }),
  }
  return say(check > 0 ? 'bo.dep.resume.text' : 'bo.dep.resume.text.done', values)
}

/** « Actions » and « État » as the page knows them (D3 v202 #865). */
type Acts = {
  mayWithdraw: boolean
  audit: boolean
  done: (id: string) => string
  state: '' | 'retires' | 'tous'
}

/** « Qui ne le voit plus » (D3 v202 `BO-70-retirer`), from who reads the document. */
function whoText(line: LibraryLine, w: Words): string {
  const { say } = w
  const fund = line.fund?.name ?? ''
  if (line.visibility === 'catalogue') return say('bo.wd.who.catalogue', { fund })
  if (line.visibility === 'fund_holders') return say('bo.wd.who.fund_holders', { fund })
  const holder = line.holder?.name ?? ''
  return line.firm
    ? say('bo.wd.who.holder_firm', { holder, firm: line.firm })
    : say('bo.wd.who.holder', { holder })
}

/** « Gaspard Lemarié ne le voit plus. Il reste sous « État : Retirés ». » (state 5). */
function withdrawnText(line: LibraryLine, w: Words): string {
  const { say } = w
  const fund = line.fund?.name ?? ''
  if (line.visibility === 'catalogue' && fund) return say('bo.wd.toast.catalogue', { fund })
  if (line.visibility === 'fund_holders' && fund) return say('bo.wd.toast.fund_holders', { fund })
  if (line.holder?.name && line.firm)
    return say('bo.wd.toast.holder_firm', { holder: line.holder.name })
  if (line.holder?.name) return say('bo.wd.toast.holder', { holder: line.holder.name })
  return say('bo.wd.toast.plain')
}

/** What the dialog says of the line (D3 v202 `BO-70-retirer`). */
function dialogOf(line: LibraryLine, w: Words): WithdrawnLine {
  const { say, date } = w
  const at = attachedTo(line, say)
  const by = short(line.publishedBy)
  return {
    id: line.id,
    title: line.title,
    fileName: line.fileName,
    attached: say('bo.wd.summary.attached', { at: at.sub ? `${at.main}, ${at.sub}` : at.main }),
    published: by
      ? // « Sarah B. » ends the sentence with its own full stop.
        say('bo.wd.summary.published', { date: date(line.publishedAt), who: by.replace(/\.$/, '') })
      : say('bo.wd.summary.published.anon', { date: date(line.publishedAt) }),
    who: whoText(line, w),
  }
}

function Actions({ line, acts, w }: { line: LibraryLine; acts: Acts; w: Words }) {
  return (
    <RowActions
      line={dialogOf(line, w)}
      withdrawn={Boolean(line.withdrawn)}
      mayWithdraw={acts.mayWithdraw}
      audit={
        acts.audit
          ? `/administration/journal-d-audit?sujet=${encodeURIComponent(line.title)}`
          : null
      }
      done={acts.done(line.id)}
      locale={w.locale}
    />
  )
}

/** The cells a line shares between the table and the phone's list. */
function cellsOf(line: LibraryLine, w: Words) {
  const { say, date } = w
  const at = attachedTo(line, say)
  const by = short(line.publishedBy)
  const gone = line.withdrawn ?? null
  const remover = short(gone?.by ?? null)
  return {
    category: categoryLabel(line.category, line.periodEnd, say),
    klass: say(`bo.lib.class.${line.class}`),
    at,
    period: periodLabel(line.category, line.periodEnd, say),
    language: say(`bo.lib.lang.${line.language}`),
    published: date(line.publishedAt),
    by: !by
      ? ''
      : line.viaDeposit
        ? say('bo.dep.by_deposit', { who: by })
        : line.publishedByMe
          ? say('bo.lib.by.me', { name: by })
          : by,
    // A withdrawn line under « Tous » is read by no one any more.
    visible: line.withdrawn ? say('bo.wd.visible.none') : visibleBy(line, say),
    /** « Le 07/12/2026, par Sarah B. » and the reason (D3 v202 state 6). */
    withdrawal: gone
      ? {
          when: remover
            ? say('bo.wd.when', { date: date(gone.at), who: remover })
            : say('bo.wd.when.anon', { date: date(gone.at) }),
          reason: gone.reason,
        }
      : null,
  }
}

function Opened({
  line,
  fresh,
  badge,
  w,
}: {
  line: LibraryLine
  fresh: string | null
  /** « Retiré » beside the title under « État : Tous ». */
  badge?: boolean
  w: Words
}) {
  return (
    <>
      <a
        aria-haspopup="dialog"
        className="iv-link iv-rowlink"
        href={`/piece/${encodeURIComponent(line.id)}`}
        data-title={line.title}
        aria-label={w.say('bo.lib.open', { title: line.title })}
      >
        <b>{line.title}</b>
      </a>
      {line.id === fresh && (
        <>
          {' '}
          <Badge tone="info">{w.say('bo.lib.new')}</Badge>
        </>
      )}
      {badge && line.withdrawn && (
        <>
          {' '}
          <Badge>{w.say('bo.wd.badge')}</Badge>
        </>
      )}
    </>
  )
}

/** « Retrait »: the badge, when, by whom, why (D3 v202 `BO-70-retrait-etats` 6). */
function Withdrawal({ c, w }: { c: ReturnType<typeof cellsOf>; w: Words }) {
  if (!c.withdrawal) return null
  return (
    <>
      <Badge>{w.say('bo.wd.badge')}</Badge>
      <small>{c.withdrawal.when}</small>
      {c.withdrawal.reason && <small>{c.withdrawal.reason}</small>}
    </>
  )
}

/**
 * The table at a computer's width (D3 v160 `BO-70-documents`; v202 adds « Actions », and under
 * « État : Retirés » « Publié le » becomes « Retrait »).
 */
function Table({
  lines,
  fresh,
  count,
  acts,
  w,
}: {
  lines: LibraryLine[]
  fresh: string | null
  count: string
  acts: Acts
  w: Words
}) {
  const { say } = w
  const gone = acts.state === 'retires'
  const caption =
    acts.state === 'retires'
      ? 'bo.wd.caption.withdrawn'
      : acts.state === 'tous'
        ? 'bo.wd.caption.all'
        : 'bo.wd.caption'
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    <div
      className={
        gone ? 'iv-datatable-wrap bo70-table bo70-table--withdrawn' : 'iv-datatable-wrap bo70-table'
      }
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
      tabIndex={0}
      role="region"
      aria-labelledby="bo70-cap"
    >
      <table className="iv-datatable iv-datatable--compact iv-datatable--rowlink">
        <caption id="bo70-cap">
          {count}
          <small>{say(caption)}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.lib.col.document')}</th>
            <th scope="col" className="bo70-c-category">
              {say('bo.lib.col.category')}
            </th>
            <th scope="col" className="bo70-c-attached">
              {say('bo.lib.col.attached')}
            </th>
            <th scope="col" className="bo70-c-period">
              {say('bo.lib.col.period')}
            </th>
            {gone ? (
              <th scope="col" className="bo70-c-withdrawal">
                {say('bo.wd.col.withdrawal')}
              </th>
            ) : (
              <th scope="col" className="bo70-c-published">
                {say('bo.lib.col.published')}
              </th>
            )}
            {/* Under « Retirés » no one sees a line: the frame's state 6 has no « Visible par ». */}
            {!gone && (
              <th scope="col" className="bo70-c-visible">
                {say('bo.lib.col.visible')}
              </th>
            )}
            <th scope="col" className="bo70-c-actions">
              <span className="iv-sr">{say('bo.wd.col.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const c = cellsOf(line, w)
            return (
              <tr key={line.id} className={line.id === fresh ? 'is-new' : undefined}>
                <td>
                  <Opened line={line} fresh={fresh} badge={acts.state === 'tous'} w={w} />
                  {line.fileName && <small>{keepRefs(line.fileName)}</small>}
                </td>
                <td>
                  {c.category}
                  <small>{c.klass}</small>
                </td>
                <td>
                  {c.at.main}
                  {c.at.sub && <small>{keepRefs(c.at.sub)}</small>}
                </td>
                <td>
                  {c.period}
                  <small>{c.language}</small>
                </td>
                {gone ? (
                  <td>
                    <Withdrawal c={c} w={w} />
                  </td>
                ) : (
                  <td>
                    {c.published}
                    {c.by && <small>{c.by}</small>}
                  </td>
                )}
                {!gone && <td>{c.visible}</td>}
                <td className="bo70-c-actions">
                  <Actions line={line} acts={acts} w={w} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** The list under 600 px (D3 v160 `BO-70-documents-390`; v202 adds « Actions » to each line). */
function PhoneList({
  lines,
  fresh,
  count,
  acts,
  w,
}: {
  lines: LibraryLine[]
  fresh: string | null
  count: string
  acts: Acts
  w: Words
}) {
  const { say } = w
  const gone = acts.state === 'retires'
  return (
    <div className="bo70-phone">
      <p className="bo-sub">
        {say(gone ? 'bo.wd.phone.withdrawn' : 'bo.lib.phone.count', { count })}
      </p>
      <ul className="bo-flist" aria-label={say('portal.nav.backoffice.documents')}>
        {lines.map((line) => {
          const c = cellsOf(line, w)
          return (
            <li key={line.id} className="bo70-phone-line">
              <span>
                <Opened line={line} fresh={fresh} badge={acts.state === 'tous'} w={w} />
              </span>
              <small>{say('bo.lib.kind', { class: c.klass, category: c.category })}</small>
              <dl className="bo-flist__kv">
                <div>
                  <dt>{say('bo.lib.col.attached')}</dt>
                  <dd>
                    {c.at.main}
                    {c.at.sub && <small>{keepRefs(c.at.sub)}</small>}
                  </dd>
                </div>
                {gone ? (
                  <div>
                    <dt>{say('bo.wd.col.withdrawal')}</dt>
                    <dd>
                      <Withdrawal c={c} w={w} />
                    </dd>
                  </div>
                ) : (
                  <div>
                    <dt>{say('bo.lib.col.published')}</dt>
                    <dd>
                      {c.published}
                      {c.by && <small>{c.by}</small>}
                    </dd>
                  </div>
                )}
              </dl>
              {!gone && <small>{say('bo.lib.visible.label', { who: c.visible })}</small>}
              <div className="bo70-phone-actions">
                <Actions line={line} acts={acts} w={w} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
