import { Badge, CheckResult, Icon, OwnerBadge } from '@1vest/ui'
import Link from 'next/link'
import {
  type FirmRemuneration,
  type FirmRow,
  inNameOf,
  paidOnOldAccount,
  staffName,
} from '../../../../../lib/firm-remuneration'
import { bp, grouped, maskedAccount, quarterOf } from '../../../../../lib/retro'
import type { Words } from '../../../../../lib/say'
import { EnterDone } from '../../../_parts/enter'
import { AccountPanel } from '../../retrocessions/[id]/client'
import { refuseFirmAccount, verifyFirmAccount } from './actions'

/**
 * BO-51's « Compte de facturation » (D3 v145, v180, v182): the box in every state, the panel
 * « Vérifier le compte », and its toasts.
 */

/** The quarter after a period's last day: « 4e trimestre 2026 ». */
export function nextQuarter(periodEnd: string, w: Pick<Words, 'say'>) {
  const d = new Date(`${periodEnd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return quarterOf(d.toISOString().slice(0, 10), w)
}

/** The quarter the next payment will be for: after the latest statement, else the current one. */
const next = (r: FirmRemuneration, w: Words) => {
  const [latest] = r.statements
  return latest
    ? nextQuarter(latest.period.end, w)
    : quarterOf(
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()),
        w,
      )
}

/** « d’Estuaire Gestion Privée »: the French elision before a vowel or a mute h. */
const elided = (firm: string, w: Pick<Words, 'locale'>) =>
  w.locale !== 'en' && /^[aeiouyhàâéèêëîïôöûüœ]/i.test(firm)

/**
 * The panel's line when no statement waits (D3 v182 `BO-51-compte-seul-verifier`): « Aucun relevé
 * ne l'attend : le dernier, EST-2026-T3, a été payé le 10/11/2026 sur l'ancien compte. »
 */
function alone(r: FirmRemuneration, w: Words, g: 'f' | 'm') {
  const c = r.billing.change
  const [latest] = r.statements
  const facts = {
    firm: r.firm.name,
    date: w.date(r.billing.changedOn),
    name: c?.name ?? '',
    role: w.say(`bo.ret.acc.role.${g}`),
  }
  return latest?.paidOn && paidOnOldAccount(latest)
    ? w.say('bo.firm.rem.acc.sub.alone.paid', {
        ...facts,
        number: latest.number,
        paid: w.date(latest.paidOn),
      })
    : w.say('bo.firm.rem.acc.sub.alone', facts)
}

/**
 * « Compte de facturation » (D3 v145, v180, v182): checked, with when a new check takes place;
 * changed by the firm and to check, with « Vérifier le compte » whether a statement waits for it
 * or not (`BO-51-compte-seul`); refused, with its reason (state 6); none given (state 5). Sales
 * reads it with no button (state 8).
 */
export function Billing({
  r,
  held,
  here,
  w,
}: {
  r: FirmRemuneration
  held: FirmRow | null
  here: string
  w: Words
}) {
  const { say, locale } = w
  const b = r.billing
  const account = maskedAccount(b)
  const c = b.change
  const previous = c?.previous
  const vat = r.firm.vatRegime
    ? r.firm.vatRegime === 'standard'
      ? say('bo.firm.rem.billing.vat.standard', { rate: bp(2000, w, 0) })
      : say('bo.firm.rem.billing.vat.franchise')
    : null
  const head = (
    <div className="iv-box__head">
      <h2 className="iv-box__title" id="bo51r-billing">
        {say('bo.firm.rem.billing')}
      </h2>
      {b.state === 'verified' && (
        <Badge tone="success">{say('bo.firm.rem.billing.verified')}</Badge>
      )}
      {b.state === 'to_check' && (
        <>
          <Badge tone="warning">{say('bo.firm.rem.billing.to_check')}</Badge>
          {r.acts && <OwnerBadge owner="me" locale={locale} />}
        </>
      )}
      {b.state === 'refused' && <Badge tone="error">{say('bo.firm.rem.billing.refused')}</Badge>}
      {b.state === 'missing' && <Badge tone="plain">{say('bo.firm.rem.billing.missing')}</Badge>}
    </div>
  )
  if (b.state === 'missing')
    return (
      <section className="iv-box" aria-labelledby="bo51r-billing">
        {head}
        <dl className="iv-kv iv-kv--stacked">
          <dt>{say('bo.firm.rem.billing.account')}</dt>
          <dd>{say('bo.firm.rem.billing.missing.account')}</dd>
          <dt>{say('bo.firm.rem.billing.vat')}</dt>
          <dd>{vat ?? say('bo.firm.rem.billing.missing.vat')}</dd>
        </dl>
        <p>{say('bo.firm.rem.billing.missing.note')}</p>
      </section>
    )
  if (b.state === 'refused') {
    const g = c?.civility === 'M.' ? 'm' : 'f'
    return (
      <section className="iv-box" aria-labelledby="bo51r-billing">
        {head}
        <dl className="iv-kv iv-kv--stacked">
          <dt>{say('bo.firm.rem.billing.proposed')}</dt>
          <dd>
            {say('bo.firm.rem.billing.account.value', { account, of: inNameOf(r.firm.name, w) })}
          </dd>
          {b.refused && (
            <>
              <dt>{say('bo.firm.rem.billing.refused')}</dt>
              <dd>
                {say('bo.firm.rem.billing.refused.on', {
                  date: w.date(b.refused.at),
                  name: staffName(b.refused.name),
                })}
              </dd>
              <dt>{say('bo.firm.rem.billing.refused.reason')}</dt>
              <dd>{say('bo.firm.rem.quoted', { text: b.refused.reason })}</dd>
            </>
          )}
        </dl>
        <p>{say(`bo.firm.rem.billing.refused.note.${g}`)}</p>
      </section>
    )
  }
  return (
    <section className="iv-box" aria-labelledby="bo51r-billing">
      {head}
      <dl className="iv-kv iv-kv--stacked">
        <dt>{say('bo.firm.rem.billing.account')}</dt>
        <dd>
          {say('bo.firm.rem.billing.account.value', {
            account,
            of: inNameOf(r.firm.name, w),
          })}
        </dd>
        {b.state === 'verified' && b.verified && (
          <>
            <dt>{say('bo.firm.rem.billing.last')}</dt>
            <dd>
              {say('bo.firm.rem.billing.last.value', {
                date: w.date(b.verified.on),
                name: staffName(b.verified.name),
              })}
              {b.changedOn && (
                <span className="bo-sub">
                  {say('bo.firm.rem.billing.last.changed', { date: w.date(b.changedOn) })}
                </span>
              )}
            </dd>
          </>
        )}
        {b.state === 'to_check' && c && (
          <>
            <dt>{say('bo.firm.rem.billing.changed')}</dt>
            <dd>
              {say('bo.firm.rem.billing.changed.value', {
                date: w.date(c.at),
                time: w.time(c.at),
                name: c.name ?? '',
              })}
              {c.method === 'email_code' && (
                <span className="bo-sub">{say('bo.firm.rem.billing.changed.code')}</span>
              )}
            </dd>
          </>
        )}
        {b.state === 'to_check' && previous?.ibanEnd && (
          <>
            <dt>{say('bo.firm.rem.billing.old')}</dt>
            <dd>
              {say('bo.firm.rem.billing.old.value', {
                account: `${previous.country ?? ''}•• •••• ${previous.ibanEnd}`,
                date: w.date(previous.verifiedOn),
              })}
              <span className="bo-sub">{say('bo.firm.rem.billing.old.gone')}</span>
            </dd>
          </>
        )}
        {vat && (
          <>
            <dt>{say('bo.firm.rem.billing.vat')}</dt>
            <dd>{vat}</dd>
          </>
        )}
      </dl>
      {b.state === 'verified' && (
        <p className="bo-sub">{say('bo.firm.rem.billing.verified.note')}</p>
      )}
      {b.state === 'to_check' && !held && (
        <p className="bo-sub">{say('bo.firm.rem.billing.alone')}</p>
      )}
      {b.state === 'to_check' && r.acts && (
        <div className="iv-box__foot">
          <Link
            className="iv-button iv-button--primary iv-button--sm"
            href={`${here}?compte=1`}
            scroll={false}
            aria-haspopup="dialog"
          >
            {say('bo.firm.rem.billing.verify')}
          </Link>
        </div>
      )}
    </section>
  )
}

/**
 * « Vérifier le compte de facturation » over the tab (D3 v145 `BO-51-compte-verifier`), for the
 * statement that waits for the account; with none, the account alone (D3 v182
 * `BO-51-compte-seul-verifier`): it serves the next payment.
 */
export function Panel({
  r,
  s,
  here,
  w,
}: {
  r: FirmRemuneration
  s: FirmRow | null
  here: string
  w: Words
}) {
  const { say, locale } = w
  const b = r.billing
  const c = b.change
  const read = c?.read
  const previous = c?.previous
  const kept = c?.asRead
  const g = c?.civility === 'M.' ? 'm' : 'f'
  const how =
    kept === true ? 'bo.ret.acc.kept' : kept === false ? 'bo.ret.acc.changed' : 'bo.ret.acc.typed'
  const country = (code: string | null | undefined) =>
    code
      ? (new Intl.DisplayNames([locale === 'en' ? 'en-GB' : 'fr-FR'], { type: 'region' }).of(
          code,
        ) ?? code)
      : say('bo.ret.acc.none')
  const firm = r.firm.name
  const checks: { label: string; source: string; ok: boolean }[] = [
    {
      label: say('bo.ret.acc.check.holder'),
      source: read?.accountHolder
        ? say('bo.ret.acc.check.holder.src', { read: read.accountHolder, firm })
        : say('bo.ret.acc.check.holder.unread', { firm }),
      ok:
        !!read?.accountHolder &&
        read.accountHolder.localeCompare(firm, 'fr', { sensitivity: 'base' }) === 0,
    },
    {
      label: say('bo.ret.acc.check.iban'),
      source: say(b.ibanValid ? 'bo.ret.acc.check.iban.ok' : 'bo.ret.acc.check.iban.ko'),
      ok: !!b.ibanValid,
    },
    {
      label: say('bo.ret.acc.check.sepa'),
      source: b.sepa
        ? `${country(b.country)}.`
        : say('bo.ret.acc.check.sepa.out', { country: country(b.country) }),
      ok: !!b.sepa,
    },
    {
      label: say('bo.ret.acc.check.unique'),
      source: say(b.elsewhere ? 'bo.ret.acc.check.unique.ko' : 'bo.ret.acc.check.unique.ok'),
      ok: !b.elsewhere,
    },
    {
      label: say('bo.ret.acc.check.code'),
      source:
        c?.method === 'email_code'
          ? say(`bo.ret.acc.check.code.ok.${g}`, { date: w.date(c.at), time: w.time(c.at) })
          : say('bo.ret.acc.check.code.none'),
      ok: c?.method === 'email_code',
    },
  ]
  const okCount = checks.filter((l) => l.ok).length
  const lookCount = checks.length - okCount
  return (
    <AccountPanel
      close={here}
      title={say('bo.ret.acc.title')}
      sub={
        !s
          ? alone(r, w, g)
          : c?.name
            ? say('bo.ret.acc.sub', {
                firm,
                date: w.date(b.changedOn),
                name: c.name,
                role: say(`bo.ret.acc.role.${g}`),
                number: s.number,
              })
            : say('bo.ret.acc.sub.nobody', { firm, date: w.date(b.changedOn), number: s.number })
      }
      closeLabel={say('bo.ret.acc.close.button')}
      statement={s?.id ?? ''}
      firm={r.firm.id}
      iban={b.iban ?? ''}
      validate={verifyFirmAccount}
      refuse={refuseFirmAccount}
      words={{
        reason: say(`bo.ret.acc.reason.${g}`),
        help: say(`bo.ret.acc.reason.help.${g}`),
        refuse: say('bo.ret.acc.refuse'),
        refuseWhy: say('bo.ret.acc.refuse.why'),
        validate: say('bo.ret.acc.validate'),
      }}
      decision={
        <>
          <h3 id="bo84-dec">{say('bo.ret.acc.decision')}</h3>
          <dl className="iv-kv">
            <dt>{say('bo.ret.acc.if.ok')}</dt>
            <dd>
              {s
                ? say(`bo.ret.acc.if.ok.text.${g}`, { number: s.number })
                : say(`bo.firm.rem.acc.if.ok.${g}`, { quarter: next(r, w) })}
            </dd>
            <dt>{say('bo.ret.acc.if.ko')}</dt>
            <dd>{say(s ? `bo.ret.acc.if.ko.text.${g}` : `bo.firm.rem.acc.if.ko.${g}`)}</dd>
          </dl>
        </>
      }
      locale={locale}
    >
      <section className="iv-sidepanel__sec" aria-labelledby="bo51r-piece">
        <h3 id="bo51r-piece">{say('bo.ret.acc.piece')}</h3>
        {c?.documentId && (
          <div className="iv-docrow">
            <span className="iv-docrow__icon">
              <Icon name="document" />
            </span>
            <span className="iv-docrow__text">
              <span className="iv-docrow__title">{say('bo.ret.acc.rib')}</span>
              <span className="iv-docrow__meta">
                {say(`bo.ret.acc.rib.meta.${g}`, { date: w.date(c.at) })}
              </span>
            </span>
            <a
              aria-haspopup="dialog"
              className="iv-button iv-button--tertiary iv-button--sm"
              href={`/piece/${encodeURIComponent(c.documentId)}`}
            >
              {say('bo.ret.acc.rib.see')}
              <span className="iv-sr">{say('bo.ret.acc.rib.see.what')}</span>
            </a>
          </div>
        )}
        <p className="bo-sub">
          {read
            ? say(kept === false ? `bo.ret.acc.read.changed.${g}` : `bo.ret.acc.read.kept.${g}`)
            : say('bo.ret.acc.read.none')}
        </p>
      </section>
      <section className="iv-sidepanel__sec" aria-labelledby="bo51r-acc">
        <h3 id="bo51r-acc">{say('bo.ret.acc.accounts')}</h3>
        {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
        <div
          className="iv-datatable-wrap iv-flat"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
          tabIndex={0}
          role="region"
          aria-labelledby="bo51r-acc"
        >
          <table className="iv-datatable iv-datatable--compact">
            <caption className="iv-sr">{say('bo.ret.acc.accounts.caption')}</caption>
            <thead>
              <tr>
                <th scope="col" className="bo51r-data">
                  <span className="iv-sr">{say('bo.ret.acc.col.data')}</span>
                </th>
                <th scope="col">{say('bo.ret.acc.col.old')}</th>
                <th scope="col">{say('bo.ret.acc.col.new')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{say('bo.ret.acc.holder')}</th>
                <td>{previous?.ibanEnd ? firm : say('bo.ret.acc.none')}</td>
                <td>
                  {read?.accountHolder ?? firm}
                  <span className="bo-sub">
                    {say(read?.accountHolder ? 'bo.ret.acc.kept' : 'bo.ret.acc.typed')}
                  </span>
                </td>
              </tr>
              <tr>
                <th scope="row">{say('bo.ret.acc.iban')}</th>
                <td className="bo-nowrap">
                  {previous?.ibanEnd
                    ? `${previous.country ?? ''}•• •••• •••• ${previous.ibanEnd}`
                    : say('bo.ret.acc.none')}
                  {previous?.verifiedOn && (
                    <span className="bo-sub">
                      {say('bo.ret.acc.old.verified', { date: w.date(previous.verifiedOn) })}
                    </span>
                  )}
                </td>
                <td className="bo-nowrap">
                  {b.iban ? grouped(b.iban) : maskedAccount(b)}
                  <span className="bo-sub">{say(how)}</span>
                </td>
              </tr>
              <tr>
                <th scope="row">{say('bo.ret.acc.country')}</th>
                <td>{previous?.country ? country(previous.country) : say('bo.ret.acc.none')}</td>
                <td>{country(b.country)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section className="iv-sidepanel__sec" aria-labelledby="bo51r-ctrl">
        <h3 id="bo51r-ctrl">{say('bo.ret.acc.checks')}</h3>
        <ul className="iv-checks" aria-label={say('bo.ret.acc.checks.label')}>
          <li className="iv-checks__sum">
            {say('bo.ret.acc.checks.label')}
            <span className="iv-checks__pill iv-checks__pill--ok">
              <Icon name="check-circle" size="sm" />
              {say(okCount > 1 ? 'bo.ret.checks.ok.many' : 'bo.ret.checks.ok.one', { n: okCount })}
            </span>
            {lookCount > 0 && (
              <span className="iv-checks__pill iv-checks__pill--look">
                <Icon name="visibility" size="sm" />
                {say(lookCount > 1 ? 'bo.ret.checks.look.many' : 'bo.ret.checks.look.one', {
                  n: lookCount,
                })}
              </span>
            )}
          </li>
          {checks.map((line, i) => (
            <li key={line.label}>
              <div className="iv-checkrow">
                <span className="iv-checkrow__n">{i + 1}</span>
                <div>
                  <span className="iv-checkrow__label">{line.label}</span>
                  <span className="iv-checkrow__src">{line.source}</span>
                </div>
                <CheckResult kind={line.ok ? 'ok' : 'look'} locale={locale} />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </AccountPanel>
  )
}

/** The toasts of the panel's decisions (D3 v145 `BO-51-compte-verifie`), as BO-84 says them. */
export function Done({
  done,
  s,
  r,
  here,
  w,
}: {
  done: string
  s: FirmRow | null
  r: FirmRemuneration
  here: string
  w: Words
}) {
  const { say, locale } = w
  const number = s?.number ?? ''
  const g = r.billing.change?.civility === 'M.' ? 'm' : 'f'
  const texts: Record<string, [string, string]> = {
    'retro.verified': [
      say('bo.ret.done.verified.title'),
      say('bo.ret.done.verified', { firm: r.firm.name, number }),
    ],
    'retro.account_refused': [
      say('bo.ret.done.refused.title'),
      say(`bo.ret.done.refused.${g}`, { number }),
    ],
  }
  // No statement waited (D3 v182 `BO-51-compte-seul-verifie`): the account alone.
  const alone: Record<string, [string, string]> = {
    'retro.verified': [
      say('bo.ret.done.verified.title'),
      say(
        elided(r.firm.name, w)
          ? 'bo.firm.rem.done.verified.alone.elided'
          : 'bo.firm.rem.done.verified.alone',
        { firm: r.firm.name },
      ),
    ],
    'retro.account_refused': [
      say('bo.ret.done.refused.title'),
      say(`bo.firm.rem.done.refused.alone.${g}`),
    ],
  }
  const said = number ? texts[done] : alone[done]
  if (!said) return null
  return <EnterDone title={said[0]} text={said[1]} close={here} locale={locale} />
}
