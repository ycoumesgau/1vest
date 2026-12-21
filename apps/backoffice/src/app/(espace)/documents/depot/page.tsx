import { Icon, StatusBanner } from '@1vest/ui'
import { funds as fundsOf } from '../../../../lib/core'
import {
  type Deposit,
  type DepositAudience,
  type DepositFields,
  type DepositFile,
  kept,
  type Names,
  namesOf,
  stepOf,
  targetSaid,
} from '../../../../lib/deposit'
import { depositAudience, openDepositOf } from '../../../../lib/deposit-reads'
import type { Say } from '../../../../lib/formats'
import { categoryLabel, classOf } from '../../../../lib/library'
import { libraryHolders } from '../../../../lib/library-reads'
import { words } from '../../../../lib/say'
import { one, Page, type Query } from '../../_parts/frame'
import { Breakable, DepositSteps, type FundChoice, PublishFoot } from './deposit'
import '../documents.css'
import './deposit.css'

export const dynamic = 'force-dynamic'

/**
 * BO-71 « Dépôt en masse » (D3 v145 `BO-71-depot`, `-affectation`, `-publication`): the caller's
 * open deposit in three steps, `?etape=1|2|3`. Steps 1 and 2 are the browser's (the files sent,
 * then read and assigned); step 3, « Qui verra quoi », is counted here by `core` before
 * « Publier n documents ». `core` decides every right: a role that may not publish gets 404.
 */
export default async function BulkDeposit({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const deposit = await openDepositOf().catch(() => undefined)
  if (deposit === undefined)
    return (
      <Page title={say('bo.dep.title')}>
        <StatusBanner tone="error" wide locale={locale}>
          {say('bo.dep.error.failed')}
        </StatusBanner>
      </Page>
    )
  const step = stepOf(one(query.etape), deposit)
  const [byId, holders] = await Promise.all([fundsOf(), step === 1 ? [] : libraryHolders()])
  const funds: FundChoice[] = [...byId.values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    .map((fund) => ({
      id: fund.id,
      name: fund.name,
      classes: fund.shareClasses.map((c) => ({ id: c.id, code: c.code, isin: c.isin })),
    }))
  const publish =
    step === 3 && deposit ? (
      <Publication
        deposit={deposit}
        audience={await depositAudience(deposit.id)}
        names={namesOf(funds, holders)}
        say={say}
        locale={locale}
      />
    ) : undefined
  return (
    <Page title={say('bo.dep.title')}>
      <DepositSteps
        deposit={deposit}
        step={step === 3 ? 2 : step}
        funds={funds}
        holders={holders}
        publish={publish}
        locale={locale}
      />
    </Page>
  )
}

/** Step 3 (`BO-71-publication`): who will see each document, generic ones first. */
function Publication({
  deposit,
  audience,
  names,
  say,
  locale,
}: {
  deposit: Deposit
  audience: DepositAudience[] | null
  names: Names
  say: Say
  locale: Parameters<typeof PublishFoot>[0]['locale']
}) {
  const files = kept(deposit)
  const removed = deposit.files.filter((f) => f.state === 'removed')
  const byId = new Map((audience ?? []).map((a) => [a.id, a.audience]))
  const fieldsOf = (f: DepositFile) => f.assignment as DepositFields
  const generic = files.filter((f) => classOf(fieldsOf(f).category) === 'generic')
  const personal = files.filter((f) => classOf(fieldsOf(f).category) !== 'generic')
  const n = files.length
  const cellsOf = (f: DepositFile) => {
    const fields = fieldsOf(f)
    const a = byId.get(f.id)
    const na = <span className="iv-muted">{say('bo.dep.pub.na')}</span>
    const holdersCell = !a || a.kind === 'catalogue' ? na : a.kind === 'report' ? a.holders : 1
    const usersCell = !a || a.kind === 'catalogue' ? na : a.notified
    const who = !a
      ? ''
      : a.kind === 'catalogue'
        ? say('bo.dep.pub.who.catalogue')
        : a.kind === 'report'
          ? a.shareClass
            ? say('bo.dep.pub.who.report.class', { code: a.shareClass })
            : say('bo.dep.pub.who.report')
          : a.firm
            ? say(a.advisers === 1 ? 'bo.dep.pub.who.firm.one' : 'bo.dep.pub.who.firm.many', {
                holder: a.holder,
                firm: a.firm,
                n: a.advisers,
              })
            : a.holder
    const file =
      f.asProposed === false ? (
        <>
          <Breakable name={f.fileName} />
          {say('bo.dep.pub.corrected.after')}
        </>
      ) : (
        <Breakable name={f.fileName} />
      )
    return {
      title: categoryLabel(fields.category, fields.periodEnd, say),
      file,
      target: targetSaid(fields, names, say),
      holdersCell,
      usersCell,
      who,
    }
  }
  const row = (f: DepositFile) => {
    const c = cellsOf(f)
    return (
      <tr key={f.id}>
        <td>
          <b>{c.title}</b>
          <span className="bo-sub">{c.file}</span>
        </td>
        <td>{c.target}</td>
        <td className="is-num">{c.holdersCell}</td>
        <td className="is-num">{c.usersCell}</td>
        <td>{c.who}</td>
      </tr>
    )
  }
  // At 390 px, a card a document (D3 v202 `BO-71-publication-390`).
  const card = (f: DepositFile) => {
    const c = cellsOf(f)
    return (
      <li key={f.id}>
        <b>{c.title}</b>
        <small>{c.file}</small>
        <dl className="bo-flist__kv">
          <div>
            <dt>{say('bo.dep.pub.col.target')}</dt>
            <dd>{c.target}</dd>
          </div>
          <div>
            <dt>{say('bo.dep.pub.users')}</dt>
            <dd>
              {c.holdersCell}
              {say('bo.dep.count.sep')}
              {c.usersCell}
            </dd>
          </div>
        </dl>
        {c.who && <small>{say('bo.dep.pub.who.said', { who: c.who })}</small>}
      </li>
    )
  }
  return (
    <div className="bo-stack bo-stack--lg">
      <StatusBanner tone="info" wide locale={locale} title={say('bo.dep.pub.banner.title')}>
        <span className="bo71-wide">{say('bo.dep.pub.banner.text')}</span>
        <span className="bo71-narrow">{say('bo.dep.pub.banner.short')}</span>
      </StatusBanner>
      {audience === null && (
        <StatusBanner tone="error" wide locale={locale}>
          {say('bo.dep.pub.unavailable')}
        </StatusBanner>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
      <div
        className="iv-datatable-wrap bo71-wide"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
        tabIndex={0}
        role="region"
        aria-labelledby="bo71-qui"
      >
        <table className="iv-datatable iv-datatable--dense bo71-publish">
          <caption id="bo71-qui">
            {say('bo.dep.pub.caption')}
            <small>
              {say(n === 1 ? 'bo.dep.pub.caption.one' : 'bo.dep.pub.caption.many', { n })}
            </small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.dep.pub.col.document')}</th>
              <th scope="col">{say('bo.dep.pub.col.target')}</th>
              <th scope="col" className="is-num">
                {say('bo.dep.pub.col.holders')}
              </th>
              <th scope="col" className="is-num">
                {say('bo.dep.pub.col.users')}
              </th>
              <th scope="col">{say('bo.dep.pub.col.who')}</th>
            </tr>
          </thead>
          <tbody>
            {generic.length > 0 && (
              <tr>
                <th scope="colgroup" colSpan={5}>
                  {say('bo.dep.pub.generic')}
                </th>
              </tr>
            )}
            {generic.map(row)}
            {personal.length > 0 && (
              <tr>
                <th scope="colgroup" colSpan={5}>
                  {say('bo.dep.pub.personal')}
                </th>
              </tr>
            )}
            {personal.map(row)}
          </tbody>
        </table>
      </div>
      <div className="bo71-phone bo-stack">
        <h2 className="iv-t-title-3">{say('bo.dep.pub.caption')}</h2>
        <p className="bo-sub">
          {say(n === 1 ? 'bo.dep.pub.count.one' : 'bo.dep.pub.count.many', { n })}
        </p>
        {generic.length > 0 && (
          <>
            <h3 className="bo-repeat__title">{say('bo.dep.pub.generic')}</h3>
            <ul className="bo-flist" aria-label={say('bo.dep.pub.generic')}>
              {generic.map(card)}
            </ul>
          </>
        )}
        {personal.length > 0 && (
          <>
            <h3 className="bo-repeat__title">{say('bo.dep.pub.personal')}</h3>
            <ul className="bo-flist" aria-label={say('bo.dep.pub.personal')}>
              {personal.map(card)}
            </ul>
          </>
        )}
      </div>
      <p className="iv-note">
        <Icon name="info" />
        <span>
          {removed.length > 0 && (
            <span className="bo71-removed">
              {say(removed.length === 1 ? 'bo.dep.pub.removed.one' : 'bo.dep.pub.removed.many', {
                n: removed.length,
                names: removed.map((f) => f.fileName).join(say('bo.dep.count.sep')),
              })}
            </span>
          )}
          <span className="bo71-wide">{say('bo.dep.pub.withdraw')}</span>
          <span className="bo71-narrow">{say('bo.dep.pub.withdraw.short')}</span>
        </span>
      </p>
      {audience !== null && (
        <PublishFoot depositId={deposit.id} count={n} files={files.length} locale={locale} />
      )}
    </div>
  )
}
