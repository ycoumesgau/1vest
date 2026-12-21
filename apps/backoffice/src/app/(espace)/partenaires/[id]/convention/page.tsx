import { Badge, EmptyState, Icon, StatusBanner } from '@1vest/ui'
import { firms } from '../../../../../lib/core'
import {
  type FirmRate,
  type FirmVersion,
  openClasses,
  pct,
  type StaffFirm,
  shareOfFee,
  versionPeriod,
} from '../../../../../lib/firms'
import { type Words, words } from '../../../../../lib/say'
import { EnterDone } from '../../../_parts/enter'
import { one, type Query } from '../../../_parts/frame'
import { FirmRecord, refused } from '../record'
import { VersionPanel } from './version'

export const dynamic = 'force-dynamic'

const VERSION_TONE = {
  in_force: 'success',
  suspended: 'warning',
  upcoming: 'info',
  replaced: 'plain',
  ended: 'plain',
  draft: 'plain',
} as const

const CHECK_RESULT = { below: 'ok', at: 'ok', above: 'block' } as const
const CHECK_ICON = { below: 'check-circle', at: 'check-circle', above: 'error' } as const

/** « Fonds et part » to « Contrôle », one class of the agreement (D3 v145 `BO-51-convention`). */
function RateRow({ r, w }: { r: FirmRate; w: Words }) {
  const { say } = w
  const fee = r.rule
    ? say(
        r.rule.base === 'nav_share' || r.rule.base === 'nav_pro_rata_subscriptions'
          ? 'bo.firm.rates.retro.fee.nav'
          : 'bo.firm.rates.retro.fee.subscriptions',
        { rate: pct(r.rule.feeBp, w, true) },
      )
    : null
  const max =
    r.retrocessionBp !== null
      ? r.rule
        ? {
            value:
              r.rule.unit === 'pct_of_nav'
                ? say('bo.firm.rates.retro.fee.nav', { rate: pct(r.rule.maxBp, w, true) })
                : pct(r.rule.maxBp, w),
            why: r.rule.pureRegistered
              ? say('bo.firm.rates.max.pure')
              : r.rule.article
                ? say('bo.firm.rates.max.article', { article: r.rule.article })
                : say('bo.firm.rates.max.rules'),
          }
        : null
      : r.entryFeeMaxBp !== null
        ? { value: pct(r.entryFeeMaxBp, w), why: say('bo.firm.rates.max.published') }
        : null
  return (
    <tr>
      <td className="iv-nowrap" data-label={say('bo.firm.rates.col.class')}>
        <b>{r.fund.name}</b>
        <span className="bo-sub">{say('bo.firm.rates.class', { code: r.classCode })}</span>
      </td>
      <td className="is-num" data-label={say('bo.firm.rates.col.entry')}>
        {r.open && r.entryFeeBp !== null ? (
          <>
            {pct(r.entryFeeBp, w, true)}
            <span className="bo-sub">{say('bo.firm.rates.entry.most')}</span>
          </>
        ) : (
          <>
            {say('bo.firm.rates.entry.na')}
            {!r.open && <span className="bo-sub">{say('bo.firm.rates.entry.closed')}</span>}
          </>
        )}
      </td>
      <td data-label={say('bo.firm.rates.col.retro')}>
        {r.retrocessionBp !== null && r.rule ? (
          <>
            {say('bo.firm.rates.retro.share', {
              share: shareOfFee(r.retrocessionBp, r.rule.feeBp, w),
            })}
            <span className="bo-sub">
              {say('bo.firm.rates.retro.fee')} <span className="iv-nowrap">{fee}</span>
            </span>
          </>
        ) : r.retrocessionBp !== null ? (
          pct(r.retrocessionBp, w, true)
        ) : (
          <>
            {say('bo.firm.rates.retro.none')}
            <span className="bo-sub">{say('bo.firm.rates.retro.entry_only')}</span>
          </>
        )}
      </td>
      <td className="iv-nowrap" data-label={say('bo.firm.rates.col.max')}>
        {max ? (
          <>
            {max.value}
            <span className="bo-sub">{max.why}</span>
          </>
        ) : (
          <span className="iv-muted">{say('bo.firm.rates.max.none')}</span>
        )}
      </td>
      <td data-label={say('bo.firm.rates.col.check')}>
        {r.check && (
          <span className={`iv-result iv-result--${CHECK_RESULT[r.check]}`}>
            <Icon name={CHECK_ICON[r.check]} />
            {say(`bo.firm.rates.check.${r.check}`)}
          </span>
        )}
      </td>
    </tr>
  )
}

function VersionRow({
  v,
  followed,
  firmId,
  w,
}: {
  v: FirmVersion
  /** A later version is saved: the version says its last day (D3 v176). */
  followed: boolean
  firmId: string
  w: Words
}) {
  const { say } = w
  return (
    <tr>
      <td data-label={say('bo.firm.versions.col.version')}>{v.version}</td>
      <td data-label={say('bo.firm.versions.col.signed')}>{w.date(v.signedOn)}</td>
      <td className="iv-nowrap" data-label={say('bo.firm.versions.col.period')}>
        {versionPeriod(v, w, followed)}
      </td>
      <td data-label={say('bo.firm.versions.col.state')}>
        <Badge tone={VERSION_TONE[v.state]}>{say(`bo.firm.versions.state.${v.state}`)}</Badge>
      </td>
      <td data-label={say('bo.firm.versions.col.document')}>
        {v.state !== 'draft' && (
          <a
            className="iv-link"
            href={`/partenaires/${firmId}/convention/${v.id}`}
            // Printed on demand, read in the viewer (D3 BO-41-visionneuse).
            data-doc="made"
            data-title={say('bo.firm.versions.pdf.label', { version: v.version })}
            aria-haspopup="dialog"
            aria-label={say('bo.firm.versions.pdf.label', { version: v.version })}
          >
            {say('bo.firm.versions.pdf')}
          </a>
        )}
      </td>
    </tr>
  )
}

/**
 * « Enregistrer une nouvelle version »: the middle office's (`retrocession.run`, which `core`
 * checks again), on an agreement in force or to come; « Enregistrer la convention », on a firm
 * with no agreement and no rate (D3 v187 `BO-51-convention-etats` 1). A firm with rates and no
 * agreement (D3 v179, 11) records nothing here.
 */
const mayRecord = (f: StaffFirm, w: Words) =>
  (w.me?.staffRoles.includes('middle_office') ?? false) &&
  (f.agreement.status === 'in_force' ||
    f.agreement.status === 'upcoming' ||
    (f.agreement.status === 'none' && f.rates.length === 0))

/**
 * « Version 3 enregistrée », « En vigueur le 01/01/2027, à la suite de la version 2. »; a first
 * agreement, « En vigueur le 01/01/2027 : jusque-là, aucune part n'est ouverte au cabinet. »
 * (D3 v187 `BO-51-premiere-enregistree`).
 */
function VersionSaved({ f, n, w }: { f: StaffFirm; n: number; w: Words }) {
  const saved = f.versions.find((v) => v.version === n)
  if (!saved) return null
  // The version it follows: the latest listed before it (versions are numbered over drafts too).
  const previous = Math.max(
    0,
    ...f.versions.filter((v) => v.version < n && v.state !== 'draft').map((v) => v.version),
  )
  const date = w.date(saved.startsOn)
  return (
    <EnterDone
      title={w.say('bo.firm.version.saved.title', { version: n })}
      text={
        previous > 0
          ? w.say('bo.firm.version.saved.text', { date, previous })
          : saved.state === 'upcoming'
            ? w.say('bo.firm.version.saved.first', { date })
            : w.say('bo.firm.version.saved.first.started', { date })
      }
      close={`/partenaires/${f.id}/convention`}
      locale={w.locale}
    />
  )
}

/** « Taux par part », the versions and « Termes de la convention » (D3 v145 `BO-51-convention`). */
function AgreementTab({ f, w }: { f: StaffFirm; w: Words }) {
  const { say } = w
  const state = say(`bo.firm.state.${f.agreement.status}`)
  const version = f.agreement.status !== 'none' ? f.agreement.version : null
  const classes = openClasses(f.rates, w)
  const a = f.agreement
  if (a.status === 'none' && f.rates.length === 0)
    return (
      <>
        <div className="iv-box">
          <EmptyState
            icon="document"
            title={say('bo.firm.version.page.none.title')}
            action={
              mayRecord(f, w) ? (
                <a className="iv-button iv-button--primary" href="?nouvelle">
                  {say('bo.firm.agreement.record')}
                </a>
              ) : undefined
            }
          >
            {say('bo.firm.version.page.none.text')}
          </EmptyState>
        </div>
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.firm.version.page.none.note')}</span>
        </p>
      </>
    )
  const upcoming = a.status === 'upcoming' ? a : null
  return (
    <>
      {upcoming && (
        <StatusBanner
          tone="info"
          title={say('bo.firm.version.page.upcoming.title', { date: w.date(upcoming.since) })}
          locale={w.locale}
        >
          {say('bo.firm.version.page.upcoming.text')}
        </StatusBanner>
      )}
      {
        // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
        <div
          className="iv-datatable-wrap"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
          tabIndex={0}
          role="region"
          aria-labelledby="bo51-taux"
        >
          <table className="iv-datatable iv-datatable--compact iv-datatable--stack bo51-stack">
            <caption id="bo51-taux">
              {say('bo.firm.rates.caption')}
              <small>
                {upcoming && version !== null
                  ? say('bo.firm.version.page.upcoming.rates', {
                      version,
                      date: w.date(upcoming.since),
                    })
                  : say('bo.firm.rates.text', {
                      state:
                        version !== null
                          ? say('bo.firm.rates.state.version', { state, version })
                          : state,
                    })}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col">{say('bo.firm.rates.col.class')}</th>
                <th scope="col" className="is-num bo51-entry">
                  {say('bo.firm.rates.col.entry')}
                </th>
                <th scope="col" className="bo51-retro">
                  {say('bo.firm.rates.col.retro')}
                </th>
                <th scope="col" className="bo51-max">
                  {say('bo.firm.rates.col.max')}
                </th>
                <th scope="col" className="bo51-check">
                  {say('bo.firm.rates.col.check')}
                </th>
              </tr>
            </thead>
            <tbody>
              {f.rates.map((r) => (
                <RateRow key={r.shareClassId} r={r} w={w} />
              ))}
              {f.rates.length === 0 && (
                <tr>
                  <td colSpan={5} className="iv-muted">
                    {say('bo.firm.rates.empty')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      }
      {f.terms && (
        <div className="iv-pagecols">
          <div className="iv-pagecols__main">
            {
              // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
              <div
                className="iv-datatable-wrap"
                // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
                tabIndex={0}
                role="region"
                aria-labelledby="bo51-versions"
              >
                <table className="iv-datatable iv-datatable--compact iv-datatable--stack bo51-stack">
                  <caption id="bo51-versions">{say('bo.firm.versions.caption')}</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="bo51-version">
                        {say('bo.firm.versions.col.version')}
                      </th>
                      <th scope="col" className="bo51-signed">
                        {say('bo.firm.versions.col.signed')}
                      </th>
                      <th scope="col" className="bo51-period">
                        {say('bo.firm.versions.col.period')}
                      </th>
                      <th scope="col" className="bo51-state">
                        {say('bo.firm.versions.col.state')}
                      </th>
                      <th scope="col">{say('bo.firm.versions.col.document')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.versions.map((v) => (
                      <VersionRow
                        key={v.id}
                        v={v}
                        followed={f.versions.some(
                          (o) => o.version > v.version && o.state === 'upcoming',
                        )}
                        firmId={f.id}
                        w={w}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            }
            <div className="iv-box__foot">
              {mayRecord(f, w) && (
                <a className="iv-button iv-button--secondary" href="?nouvelle">
                  {say('bo.firm.version.new')}
                </a>
              )}
              {/* No version in force yet: nothing to replace (D3 v187 `BO-51-premiere-enregistree`). */}
              {!upcoming && (
                <p className="iv-note bo51-note">
                  <Icon name="info" />
                  <span>{say('bo.firm.versions.note')}</span>
                </p>
              )}
            </div>
          </div>
          <aside
            className="iv-pagecols__side iv-pagecols__side--stay"
            aria-label={say('bo.firm.terms.title')}
          >
            <div className="iv-box">
              <div className="iv-box__head">
                <h2 className="iv-box__title">{say('bo.firm.terms.title')}</h2>
              </div>
              <dl className="iv-kv iv-kv--stacked">
                <dt>{say('bo.firm.terms.model')}</dt>
                <dd>{say(`bo.firm.terms.model.${f.terms.model}`)}</dd>
                <dt>{say('bo.firm.terms.paid')}</dt>
                <dd>{say('bo.firm.terms.paid.firm')}</dd>
                <dt>{say('bo.firm.terms.frequency')}</dt>
                <dd>{say('bo.firm.terms.frequency.quarterly')}</dd>
                {f.terms.minimumAmount !== null && (
                  <>
                    <dt>{say('bo.firm.terms.minimum')}</dt>
                    <dd>
                      {say('bo.firm.terms.minimum.value', {
                        amount: w.money(f.terms.minimumAmount, 'EUR'),
                      })}
                    </dd>
                  </>
                )}
                <dt>{say('bo.firm.terms.invoicing')}</dt>
                <dd>{say(`bo.firm.terms.invoicing.${f.terms.invoicingMode}`)}</dd>
                <dt>{say('bo.firm.terms.classes')}</dt>
                <dd>
                  {upcoming
                    ? say('bo.firm.version.page.upcoming.classes', {
                        date: w.date(upcoming.since),
                        classes: classes.open,
                      })
                    : classes.open}
                  {classes.closed && <span className="bo-sub">{classes.closed}</span>}
                </dd>
              </dl>
            </div>
          </aside>
        </div>
      )}
    </>
  )
}

/**
 * BO-51 « Convention et taux » (D3 v145 `BO-51-convention`): the rates of the agreement checked
 * against the fund's maximum, its versions with their signed PDF, and its terms.
 */
export default async function FirmAgreement({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const read = await firms.one(id)
  refused(read.status)
  const ok = read.status === 200
  const f = ok ? read.body : null
  // « Enregistrer une nouvelle version » opens the drawer (D3 v176 `BO-51-nouvelle-version`);
  // « Enregistrer la convention », the first agreement's (D3 v187 `BO-51-premiere-convention`).
  const opening = f !== null && query.nouvelle !== undefined && mayRecord(f, w)
  const next = opening ? await firms.nextVersion(id) : null
  const saved = Number(one(query.version))
  return (
    <FirmRecord
      id={id}
      firm={ok ? read.body : null}
      tab="agreement"
      readable={ok}
      down={w.say('bo.firm.unavailable')}
      query={query}
      w={w}
    >
      {f && <AgreementTab f={f} w={w} />}
      {f && opening && (
        <VersionPanel
          firmId={f.id}
          firmName={f.name}
          draft={next?.status === 200 ? next.body : null}
          close={`/partenaires/${f.id}/convention`}
          locale={w.locale}
        />
      )}
      {f && Number.isInteger(saved) && saved >= 1 && <VersionSaved f={f} n={saved} w={w} />}
    </FirmRecord>
  )
}
