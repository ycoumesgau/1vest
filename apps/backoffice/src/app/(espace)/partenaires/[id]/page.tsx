import { Badge, EmptyState, Icon } from '@1vest/ui'
import Link from 'next/link'
import { firms } from '../../../../lib/core'
import {
  AGREEMENT_TONE,
  contactSaid,
  type FirmRate,
  type FirmVersion,
  LEGAL_FORMS,
  pct,
  type StaffFirm,
  shareOfFee,
  showsParts,
} from '../../../../lib/firms'
import { type Words, words } from '../../../../lib/say'
import type { Query } from '../../_parts/frame'
import { FirmRecord, refused, tabHref } from './record'

export const dynamic = 'force-dynamic'

/** « Identité »: as the firm gave it, its e-mail and its contact at 1vest; a field it lacks is left out. */
function Identity({ f, w }: { f: StaffFirm; w: Words }) {
  const { say } = w
  const g = f.head?.civility === 'Mme' ? 'f' : f.head?.civility === 'M.' ? 'm' : 'x'
  const form = f.profile.legalForm
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.firm.profile.identity')}</h2>
      </div>
      <dl className="iv-kv">
        <dt>{say('bo.firm.profile.name')}</dt>
        <dd>{f.name}</dd>
        {form && (
          <>
            <dt>{say('bo.firm.profile.form')}</dt>
            <dd>
              {(LEGAL_FORMS as readonly string[]).includes(form)
                ? say(`bo.firm.profile.form.${form}`)
                : form}
            </dd>
          </>
        )}
        {f.profile.registrationNumber && (
          <>
            <dt>{say('bo.firm.profile.siren')}</dt>
            <dd>{say('bo.firm.profile.siren.value', { number: f.profile.registrationNumber })}</dd>
          </>
        )}
        {f.city && (
          <>
            <dt>{say('bo.firm.profile.seat')}</dt>
            <dd>{f.city}</dd>
          </>
        )}
        {f.head && (
          <>
            <dt>{say(`bo.firm.head.${g}`)}</dt>
            <dd>{f.head.name}</dd>
          </>
        )}
        {f.regulatoryNumber && (
          <>
            <dt>{say('bo.firm.registration')}</dt>
            <dd>
              {say('bo.firm.registration.orias', { number: f.regulatoryNumber })}
              {f.profile.regulatedStatus && (
                <span className="bo-sub">{f.profile.regulatedStatus}</span>
              )}
            </dd>
          </>
        )}
        {f.profile.email && (
          <>
            <dt>{say('bo.firm.profile.email')}</dt>
            <dd>{f.profile.email}</dd>
          </>
        )}
        {f.profile.contact && (
          <>
            <dt>{say('bo.firm.profile.contact')}</dt>
            <dd>{contactSaid(f.profile.contact, w)}</dd>
          </>
        )}
      </dl>
    </div>
  )
}

/** The version the agreement's state names, and the one it replaced. */
function versionsOf(f: StaffFirm) {
  const version = f.agreement.status !== 'none' ? f.agreement.version : null
  const current = f.versions.find((v) => v.version === version) ?? null
  const before =
    current &&
    f.versions
      .filter((v) => v.version < current.version && v.state !== 'draft')
      .sort((a, b) => b.version - a.version)[0]
  return { current, before: before ?? null }
}

/** « Convention de distribution » (D3 v176 `BO-51-profil`; ended: `BO-51-onglets-etats`, 1). */
function Agreement({ f, w }: { f: StaffFirm; w: Words }) {
  const { say } = w
  const a = f.agreement
  const { current, before } = versionsOf(f)
  const sub = (v: FirmVersion) =>
    before
      ? say('bo.firm.agreement.signed.replacing', {
          date: w.date(v.signedOn),
          version: before.version,
          before: w.date(before.signedOn),
        })
      : say('bo.firm.agreement.signed', { date: w.date(v.signedOn) })
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.firm.agreement.title')}</h2>
        <Badge tone={AGREEMENT_TONE[a.status]}>{say(`bo.firms.agreement.${a.status}`)}</Badge>
      </div>
      <dl className="iv-kv">
        {(a.status === 'in_force' || a.status === 'suspended') && (
          <>
            {/* Rates only (D3 v179, 11): no version, the state alone. */}
            <dt>{say(current ? 'bo.firm.agreement.current' : 'bo.firm.agreement.plain')}</dt>
            <dd>
              {current
                ? say('bo.firm.agreement.current.value', {
                    version: current.version,
                    date: w.date(current.startsOn),
                  })
                : say('bo.firms.agreement.since', { date: w.date(a.since) })}
              {current && <span className="bo-sub">{sub(current)}</span>}
            </dd>
          </>
        )}
        {a.status === 'upcoming' && (
          <>
            <dt>{say('bo.firm.agreement.next')}</dt>
            <dd>
              {current
                ? say('bo.firm.agreement.next.value', {
                    version: current.version,
                    date: w.date(current.startsOn),
                  })
                : say('bo.firms.agreement.from', { date: w.date(a.since) })}
              {current && <span className="bo-sub">{sub(current)}</span>}
            </dd>
          </>
        )}
        {a.status === 'ended' && (
          <>
            <dt>{say('bo.firm.agreement.last')}</dt>
            <dd>
              {current
                ? say('bo.firm.agreement.last.value', {
                    version: current.version,
                    from: w.date(current.startsOn),
                    to: w.date(a.endsOn),
                  })
                : say('bo.firm.agreement.period', { from: w.date(a.since), to: w.date(a.endsOn) })}
            </dd>
            <dt>{say('bo.firm.agreement.end')}</dt>
            <dd>{say('bo.firms.agreement.on', { date: w.date(a.endsOn) })}</dd>
          </>
        )}
        {f.terms && a.status !== 'ended' && (
          <>
            <dt>{say('bo.firm.agreement.pay')}</dt>
            <dd>
              {say(`bo.firm.terms.model.${f.terms.model}`)}
              <span className="bo-sub">{say('bo.firm.agreement.pay.sub')}</span>
            </dd>
          </>
        )}
        {(a.status === 'in_force' || a.status === 'suspended' || a.status === 'upcoming') && (
          <>
            <dt>{say('bo.firm.agreement.suspension')}</dt>
            <dd>
              {say(
                a.status === 'suspended'
                  ? 'bo.firm.agreement.suspension.on'
                  : 'bo.firm.agreement.suspension.none',
              )}
              <span className="bo-sub">{say('bo.firm.agreement.suspension.sub')}</span>
            </dd>
          </>
        )}
      </dl>
      {/* No agreement (D3 v179, 12): one sentence, and the agreement tab to record one. */}
      {a.status === 'none' && <p>{say('bo.firm.agreement.none.text')}</p>}
      <div className="iv-box__foot">
        <Link className="iv-link" href={tabHref(f.id, 'agreement')}>
          {say(
            a.status === 'none'
              ? 'bo.firm.agreement.record'
              : f.versions.length > 0
                ? 'bo.firm.agreement.more'
                : 'bo.firm.agreement.rates',
          )}
        </Link>
      </div>
    </div>
  )
}

const list = (items: string[], w: Words) =>
  new Intl.ListFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'long',
    type: 'conjunction',
  }).format(items)

/** « Parts ouvertes au cabinet », their entry fee cap and retrocession (D3 v176 `BO-51-profil`). */
function Parts({ f, w }: { f: StaffFirm; w: Words }) {
  const { say } = w
  const open = f.rates.filter((r) => r.open)
  const closed = f.rates.filter((r) => !r.open)
  const labels = [
    say('bo.firm.rates.col.class'),
    say('bo.firm.parts.col.entry'),
    say('bo.firm.rates.col.retro'),
  ]
  if (f.agreement.status === 'ended') {
    const n = f.clients
    return (
      <EmptyState icon="lock" title={say('bo.firm.parts.none.title')} box>
        {say(
          n === 0
            ? 'bo.firm.parts.none.ended.zero'
            : n === 1
              ? 'bo.firm.parts.none.ended.one'
              : 'bo.firm.parts.none.ended.many',
          { date: w.date(f.agreement.endsOn), n },
        )}
      </EmptyState>
    )
  }
  const version = f.agreement.status !== 'none' ? f.agreement.version : null
  const count = say(open.length === 1 ? 'bo.firm.parts.count.one' : 'bo.firm.parts.count.many', {
    n: open.length,
  })
  const retro = (r: FirmRate) =>
    r.retrocessionBp === null
      ? say('bo.firm.rates.retro.none')
      : r.rule
        ? say('bo.firm.rates.retro.share', {
            share: shareOfFee(r.retrocessionBp, r.rule.feeBp, w),
          })
        : pct(r.retrocessionBp, w, true)
  return (
    <>
      {open.length === 0 ? (
        <EmptyState icon="lock" title={say('bo.firm.parts.none.title')} box>
          {say('bo.firm.parts.none.text')}
        </EmptyState>
      ) : (
        // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
        <div
          className="iv-datatable-wrap"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
          tabIndex={0}
          role="region"
          aria-labelledby="bo51p-parts"
        >
          <table className="iv-datatable iv-datatable--compact iv-datatable--dense iv-datatable--stack bo51-stack">
            <caption id="bo51p-parts">
              {say('bo.firm.parts.caption')}
              <small>
                {version !== null
                  ? say('bo.firm.parts.version', { count, version })
                  : say('bo.firm.parts.plain', { count })}{' '}
                {say('bo.firm.parts.text')}{' '}
                <Link className="iv-link" href={tabHref(f.id, 'agreement')}>
                  {say('bo.firm.parts.link')}
                </Link>
                {say('bo.firm.parts.after')}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col">{labels[0]}</th>
                <th scope="col" className="is-num bo51-cap">
                  {labels[1]}
                </th>
                <th scope="col" className="bo51-retro">
                  {labels[2]}
                </th>
              </tr>
            </thead>
            <tbody>
              {open.map((r) => (
                <tr key={r.shareClassId}>
                  <td data-label={labels[0]}>
                    <b>{r.fund.name}</b>
                    <span className="bo-sub">
                      {say('bo.firm.rates.class', { code: r.classCode })}
                    </span>
                  </td>
                  <td className="is-num" data-label={labels[1]}>
                    {r.entryFeeBp !== null ? (
                      pct(r.entryFeeBp, w, true)
                    ) : (
                      <span className="iv-muted">{say('bo.firm.rates.max.none')}</span>
                    )}
                  </td>
                  <td data-label={labels[2]}>{retro(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {closed.length > 0 && (
        <p className="iv-note">
          <Icon name="info" />
          <span>
            {say(closed.length === 1 ? 'bo.firm.parts.closed.one' : 'bo.firm.parts.closed.many', {
              // « Qorval Founders Club et 1vest Flexible Opportunities 3, part A ».
              classes: list(
                [...new Set(closed.map((r) => r.classCode))].map((code) =>
                  say('bo.firm.parts.closed.item', {
                    funds: list(
                      closed.filter((r) => r.classCode === code).map((r) => r.fund.name),
                      w,
                    ),
                    code,
                  }),
                ),
                w,
              ),
            })}
          </span>
        </p>
      )}
    </>
  )
}

/**
 * BO-51 « Profil » (D3 v176 `BO-51-profil`), the tab a firm opens on: who the firm is, its
 * agreement now, and the classes open to it with their caps.
 */
export default async function FirmProfile({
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
  return (
    <FirmRecord
      id={id}
      firm={ok ? read.body : null}
      tab="profile"
      readable={ok}
      down={w.say('bo.firm.profile.unavailable')}
      query={query}
      w={w}
    >
      {ok && (
        <>
          <div className="bo-grid2">
            <Identity f={read.body} w={w} />
            <Agreement f={read.body} w={w} />
          </div>
          {showsParts(read.body) && <Parts f={read.body} w={w} />}
        </>
      )}
    </FirmRecord>
  )
}
