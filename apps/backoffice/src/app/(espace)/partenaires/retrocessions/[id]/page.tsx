import { AiTag, CheckResult, Icon, Statement, type StatementStage, StatusBanner } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { retro } from '../../../../../lib/core'
import {
  approveState,
  bp,
  grouped,
  holds,
  invoiceChecks,
  maskedAccount,
  mine,
  quarterOf,
  refusalPrefill,
  type StaffStatement,
  secondAwaitedSub,
  secondRightHolders,
} from '../../../../../lib/retro'
import { daysBetween, short, type Words, words } from '../../../../../lib/say'
import { EnterDone } from '../../../_parts/enter'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { UrlDialog } from '../../../_parts/overlay'
import {
  approveRetro,
  payRetro,
  refuseRetroAccount,
  refuseRetroInvoice,
  verifyRetroAccount,
} from '../../actions'
import { PartnerTabs } from '../../tabs'
import { Down } from '../down'
import { AccountPanel, ApproveButton, InvoiceChecks } from './client'
import { ReasonField } from './reason'
import './retro.css'

export const dynamic = 'force-dynamic'

const STAGE: Record<StaffStatement['status'], StatementStage> = {
  issued: 'issued',
  invoice_received: 'invoice',
  approved: 'approved',
  paid: 'paid',
}

/**
 * BO-84 « Un relevé et ses lignes » (D3 v143 `BO-84-releve`, `-etats`, `-compte`,
 * `-compte-verifier`, `-compte-verifie`, `-compte-refuse`; v144 `-etats-suite`): a firm's
 * statement for a quarter as the middle office checks it. Its lines by fund and class, why its
 * payment waits, the invoice (1vest's in the firm's name, or the firm's own with its four
 * controls), « Approuver » (a second person above the threshold), « Payer » once approved, and the
 * firm's new billing account checked against its RIB in a side panel. `core` serves it to the
 * retrocession staff only; anyone else reads « introuvable ».
 */
export default async function RetroStatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const answer = await retro.statement(id)
  if (answer.status === 404) notFound()
  if (answer.status !== 200)
    return (
      <Page>
        <PartnerTabs current="retro" w={w} />
        <Back w={w} />
        <Down
          title={say('bo.ret.unavailable')}
          href={`/partenaires/retrocessions/${encodeURIComponent(id)}`}
          w={w}
        />
      </Page>
    )
  const s = answer.body
  const me = w.me?.user.id ?? null
  const here = `/partenaires/retrocessions/${encodeURIComponent(s.id)}`
  const done = one(query.fait)
  const reasons = holds(s)
  const account = maskedAccount(s.billing)
  const g = s.billing.change?.civility === 'M.' ? 'm' : 'f'
  const state = approveState(s, me)
  const checks = invoiceChecks(s, w)
  const invoiceHref =
    s.invoice.issuer === 'firm'
      ? s.invoice.documentId
        ? `/piece/${encodeURIComponent(s.invoice.documentId)}`
        : null
      : `${here}/pdf?facture`
  const awaitingSecond = s.secondNeeded && !!s.approvals.first && s.status === 'invoice_received'
  const panel = one(query.compte) === '1' && s.billing.state === 'to_check'
  const paying = one(query.payer) === '1' && state.kind === 'pay' && !state.disabled
  const refusing =
    one(query.refuser) === '1' && s.status === 'invoice_received' && s.invoice.issuer === 'firm'

  return (
    <Page>
      {/* The server's refusal of a second approval without the right: state 7's sentence. */}
      {one(query.erreur) === 'conflict.gate.second_approval' ? (
        <StatusBanner tone="error" wide locale={locale}>
          <RightWhy s={s} w={w} />
        </StatusBanner>
      ) : (
        !done?.startsWith('retro.') && <Outcome query={query} w={w} />
      )}
      <PartnerTabs current="retro" w={w} />
      <Back w={w} />
      <div className="iv-pagecols">
        <div className="iv-pagecols__main bo-stack">
          <Statement
            id="bo84r-titre"
            level={2}
            heading={say('bo.ret.heading', { quarter: quarterOf(s.period.start, w) })}
            meta={say('bo.ret.meta', {
              firm: s.firm.name,
              number: s.number,
              date: w.date(s.issuedOn),
            })}
            badge={awaitingSecond ? { tone: 'info', label: say('bo.ret.badge.second') } : undefined}
            period={quarterOf(s.period.start, w)}
            stage={STAGE[s.status]}
            held={reasons.length > 0}
            firm={s.firm.name}
            from={w.date(s.period.start)}
            to={w.date(s.period.end)}
            issued={w.date(s.issuedOn)}
            pdfHref={`${here}/pdf`}
            sheetHref={`${here}/tableur`}
            notice={reasons.length > 0 ? <Held s={s} w={w} /> : undefined}
            groups={s.groups.map((group) => ({
              key: group.shareClassId,
              label: say('bo.ret.class', { fund: group.fundName, code: group.classCode }),
              sub: say(`bo.ret.group.${group.base}`, {
                date: w.date(group.navDate ?? s.period.end),
                fee: bp(group.feeBp, w),
                share:
                  group.feeBp > 0 ? bp(Math.round((group.rateBp / group.feeBp) * 10_000), w) : '',
              }),
              subtotal: w.money(group.subtotal),
              lines: group.lines.map((line) => ({
                key: `${group.shareClassId}:${line.holderId}`,
                client: line.name,
                note:
                  [
                    line.via && say('bo.ret.line.via', { company: line.via }),
                    line.since && say('bo.ret.line.since', { date: w.date(line.since) }),
                  ]
                    .filter(Boolean)
                    .join(' · ') || undefined,
                base: w.money(line.baseAmount),
                rate: bp(line.rateBp, w),
                days: String(line.days),
                amount: w.money(line.amount),
              })),
            }))}
            totals={{
              net: w.money(s.amountBeforeTax),
              lines: s.lineCount,
              ...(s.vatBp > 0
                ? {
                    vat: {
                      rate: bp(s.vatBp, w, 0),
                      amount: w.money(s.vat),
                      gross: w.money(s.amountWithTax),
                    },
                  }
                : {}),
            }}
            actions={actionsOf(
              s,
              w,
              me,
              state,
              invoiceHref,
              checks.some((c) => c.result === 'look'),
              done,
            )}
            locale={locale}
          />
          {s.deposit && s.status === 'invoice_received' && (
            <InvoiceChecks
              statement={s.id}
              viewer={me}
              label={say('bo.ret.checks')}
              rows={checks}
              invoiceHref={invoiceHref}
              words={{
                ok: [say('bo.ret.checks.ok.one'), say('bo.ret.checks.ok.many')],
                look: [say('bo.ret.checks.look.one'), say('bo.ret.checks.look.many')],
                block: [say('bo.ret.checks.block.one'), say('bo.ret.checks.block.many')],
                lookText: say('bo.ret.check.look'),
                lookAction: say('bo.ret.check.look.action'),
                lookSeen: say('bo.ret.check.look.seen'),
              }}
              locale={locale}
            />
          )}
          <p className="iv-note">
            <Icon name="info" />
            <span>
              {say('bo.ret.note')}{' '}
              {s.groups
                .filter((group) => group.base === 'nav_share' && group.navValue && group.navDate)
                .map((group) => (
                  <span key={group.shareClassId}>
                    {say('bo.ret.note.nav', {
                      fund: group.fundShortName,
                      date: w.date(group.navDate),
                      nav: w.money(Math.round(Number(group.navValue) * 100)),
                    })}{' '}
                  </span>
                ))}
              {say('bo.ret.note.example')}
            </span>
          </p>
        </div>
        <aside
          className="iv-pagecols__side iv-pagecols__side--stay bo-stack"
          aria-label={say('bo.ret.side')}
        >
          <Steps s={s} w={w} me={me} invoiceHref={invoiceHref} />
          <Holds s={s} w={w} here={here} />
        </aside>
      </div>
      {panel && <Panel s={s} w={w} here={here} g={g} />}
      {paying && (
        <UrlDialog
          close={here}
          title={say('bo.ret.pay.title', { number: s.number })}
          form="bo84-pay"
          submit={say('bo.ret.pay.submit', { amount: w.money(s.amountWithTax) })}
          cancel={say('bo.ret.pay.cancel')}
          locale={locale}
        >
          <form id="bo84-pay" action={payRetro} className="bo-stack">
            <input type="hidden" name="statement" value={s.id} />
            <p>
              {say('bo.ret.pay.text', {
                amount: w.money(s.amountWithTax),
                account,
                firm: s.firm.name,
                date: w.date(s.billing.verified?.on),
              })}
            </p>
            <p className="iv-field__help">{say('bo.ret.pay.demo')}</p>
          </form>
        </UrlDialog>
      )}
      {refusing && <RefuseInvoice s={s} w={w} here={here} />}
      {done?.startsWith('retro.') && <Done s={s} w={w} done={done} here={here} g={g} />}
    </Page>
  )
}

function Back({ w }: { w: Words }) {
  return (
    <div className="bo-head">
      <Link className="iv-link iv-link--back" href="/partenaires/retrocessions">
        <Icon name="chevron-left" />
        {w.say('bo.ret.back')}
      </Link>
    </div>
  )
}

/** Why its payment waits (D3 v143 `-compte`, `-compte-refuse`): since when, and each reason. */
function Held({ s, w }: { s: StaffStatement; w: Words }) {
  const { say } = w
  const days = daysBetween(s.issuedOn)
  const title =
    days === 0
      ? say('bo.ret.held.title.today')
      : days === 1
        ? say('bo.ret.held.title.one')
        : say('bo.ret.held.title.many', { n: days })
  const lines = holds(s).map((reason) => {
    if (reason === 'bank_details_unverified')
      return s.billing.state === 'refused' && s.billing.refused
        ? say('bo.ret.held.bank_details_refused', { date: w.date(s.billing.refused.at) })
        : say('bo.ret.held.bank_details_unverified', { date: w.date(s.billing.changedOn) })
    return say(`bo.ret.held.${reason}`, { year: s.period.year })
  })
  return (
    <StatusBanner tone="warning" title={title} locale={w.locale}>
      {lines.map((line) => (
        <span key={line} className="bo84-held">
          {line}
        </span>
      ))}
    </StatusBanner>
  )
}

/** The sentence and the buttons under the totals (D3 v143, v144). */
function actionsOf(
  s: StaffStatement,
  w: Words,
  me: string | null,
  state: ReturnType<typeof approveState>,
  invoiceHref: string | null,
  lookFirst: boolean,
  done: string | undefined,
): { text: ReactNode; buttons?: ReactNode } {
  const { say } = w
  const here = `/partenaires/retrocessions/${encodeURIComponent(s.id)}`
  const account = maskedAccount(s.billing)
  const reasons = holds(s)
  const threshold = w.money(s.threshold)
  const what = reasons.map((r) => say(`bo.ret.what.${r}`)).join(say('bo.ret.and'))
  if (s.status === 'paid') {
    return {
      text: s.paid?.name
        ? say('bo.ret.act.paid', {
            date: w.date(s.paidOn),
            name: short(s.paid.name),
            amount: w.money(s.amountWithTax),
            account,
          })
        : say('bo.ret.act.paid.nobody', {
            date: w.date(s.paidOn),
            amount: w.money(s.amountWithTax),
          }),
    }
  }
  if (s.status === 'approved') {
    const last = s.approvals.second ?? s.approvals.first
    if (state.kind === 'pay' && state.disabled)
      return { text: say('bo.ret.act.approved.unverified', { date: w.date(s.approvedAt) }) }
    return {
      text: say(mine(last, me) ? 'bo.ret.act.approved.mine' : 'bo.ret.act.approved.other', {
        name: short(last?.name),
        date: w.date(last?.at),
        time: w.time(last?.at),
        amount: w.money(s.amountWithTax),
        account,
      }),
      buttons: (
        <Link
          className="iv-button iv-button--primary"
          href={`${here}?payer=1`}
          scroll={false}
          aria-haspopup="dialog"
        >
          {say('bo.ret.pay')}
        </Link>
      ),
    }
  }
  if (s.status === 'issued') {
    if (reasons.length > 0) return { text: say('bo.ret.act.issued.held', { what }) }
    return {
      text: say(done === 'retro.verified' ? 'bo.ret.act.issued.verified' : 'bo.ret.act.issued'),
    }
  }
  // « Facture reçue ».
  if (reasons.length > 0) return { text: say('bo.ret.act.received.held', { what }) }
  const first = s.approvals.first
  const received =
    s.invoice.issuer === 'firm'
      ? s.deposit?.blocks.includes('amount_read') && s.deposit.read?.amount != null
        ? say('bo.ret.act.deposited.differs', {
            date: w.date(s.invoice.receivedAt),
            number: s.invoice.number,
            read: w.money(s.deposit.read.amount),
            amount: w.money(s.amountWithTax),
          })
        : say('bo.ret.act.deposited', {
            date: w.date(s.invoice.receivedAt),
            number: s.invoice.number,
            amount: w.money(s.amountWithTax),
          })
      : say('bo.ret.act.validated', {
          name: s.invoice.receivedBy ?? '',
          date: w.date(s.invoice.receivedAt),
        })
  const off = state.kind === 'approve' && state.disabled
  const text = first
    ? say(
        mine(first, me)
          ? 'bo.ret.act.first.mine'
          : off === 'right'
            ? 'bo.ret.act.first.noright'
            : 'bo.ret.act.first.other',
        {
          name: short(first.name),
          date: w.date(first.at),
          time: w.time(first.at),
          threshold,
        },
      )
    : `${received} ${say(s.secondNeeded ? 'bo.ret.act.two' : 'bo.ret.act.one', { threshold })}`
  const blocks = s.deposit?.blocks.length ?? 0
  const why =
    off === 'mine' ? (
      // D3 v175 state 2: then who may give the second, or where the right is given.
      <Linked
        text={`${say('bo.ret.approve.mine')} ${
          s.secondRight.holders.length === 0
            ? say('bo.ret.approve.right.none')
            : secondRightHolders(s.secondRight.holders, w)
        }`}
        w={w}
      />
    ) : off === 'right' ? (
      <RightWhy s={s} w={w} />
    ) : off === 'blocked' ? (
      blocks > 1 ? (
        say('bo.ret.approve.blocked.many', { n: blocks })
      ) : (
        say('bo.ret.approve.blocked.one')
      )
    ) : null
  return {
    text,
    buttons: (
      <>
        {s.invoice.issuer === 'firm' && !first && (
          <Link
            className="iv-button iv-button--secondary"
            href={`${here}?refuser=1`}
            scroll={false}
            aria-haspopup="dialog"
          >
            {say('bo.ret.refuse')}
          </Link>
        )}
        {/* « Regarder » opens it while a control is to look at; a blocked one is refused unseen. */}
        {s.invoice.issuer === 'firm' && invoiceHref && ((blocks === 0 && !lookFirst) || first) && (
          <a aria-haspopup="dialog" className="iv-button iv-button--secondary" href={invoiceHref}>
            {say('bo.ret.view_invoice')}
          </a>
        )}
        <ApproveButton
          statement={s.id}
          viewer={me}
          action={approveRetro}
          label={say('bo.ret.approve')}
          what={say('bo.ret.approve.what', { number: s.number })}
          off={off === 'mine' || off === 'right' || off === 'blocked'}
          why={why}
          lookFirst={lookFirst && !first && s.invoice.issuer === 'firm'}
          lookWhy={say('bo.ret.approve.look')}
        />
      </>
    ),
  }
}

/**
 * Why a second approver without the right cannot approve (D3 v169 state 7): « La seconde
 * approbation … n'est pas l'un de vos droits. », then who holds it, or « Aucun autre compte ne
 * l'a : l'administration le donne dans « Utilisateurs et rôles » », a link to that page, as the
 * frame draws it.
 */
function RightWhy({ s, w }: { s: StaffStatement; w: Words }) {
  const none = s.secondRight.holders.length === 0
  const [before = '', after = ''] = secondRightHolders(s.secondRight.holders, w).split('{{where}}')
  return (
    <>
      {w.say('bo.ret.approve.right')} {before}
      {none && (
        <Link className="iv-link" href="/administration/utilisateurs-et-roles">
          {w.say('bo.ret.approve.right.where')}
        </Link>
      )}
      {after}
    </>
  )
}

/** A sentence whose `{{where}}` is the link to « Utilisateurs et rôles » (D3 v169, v175). */
function Linked({ text, w }: { text: string; w: Words }) {
  const [before = '', after] = text.split('{{where}}')
  if (after === undefined) return <>{text}</>
  return (
    <>
      {before}
      <Link className="iv-link" href="/administration/utilisateurs-et-roles">
        {w.say('bo.ret.approve.right.where')}
      </Link>
      {after}
    </>
  )
}

/** « Facture et étapes » (D3 v143, v144). */
function Steps({
  s,
  w,
  me,
  invoiceHref,
}: {
  s: StaffStatement
  w: Words
  me: string | null
  invoiceHref: string | null
}) {
  const { say } = w
  const threshold = w.money(s.threshold)
  const account = maskedAccount(s.billing)
  const act = (a: StaffStatement['approvals']['first']) =>
    a
      ? say(mine(a, me) ? 'bo.ret.kv.act.mine' : 'bo.ret.kv.act', {
          date: w.date(a.at),
          time: w.time(a.at),
          name: short(a.name),
        })
      : ''
  const firm = s.invoice.issuer === 'firm'
  const received = s.invoice.receivedAt
  const said = firm
    ? say('bo.ret.invoice.firm', {
        name: s.invoice.receivedBy ?? '',
        date: w.date(received),
        number: s.invoice.number,
        amount: w.money(s.amountWithTax),
        how: say(
          s.deposit?.asRead?.number && s.deposit.asRead.amount
            ? 'bo.ret.invoice.firm.read'
            : 'bo.ret.invoice.firm.typed',
        ),
      })
    : say(received ? 'bo.ret.invoice.ours' : 'bo.ret.invoice.ours.pending', {
        number: s.invoice.number,
        amount: w.money(s.amountWithTax),
        date: w.date(received),
      })
  const meta = s.deposit?.file
    ? say('bo.ret.invoice.with_file', { file: s.deposit.file, meta: said })
    : said
  const items: [string, ReactNode][] = [
    [
      say('bo.ret.kv.issued'),
      s.issuedBy
        ? say('bo.ret.kv.issued.by', { date: w.date(s.issuedOn), name: short(s.issuedBy) })
        : say('bo.ret.kv.issued.on', { date: w.date(s.issuedOn) }),
    ],
    [
      say('bo.ret.kv.received'),
      received ? (
        <>
          {say(firm ? 'bo.ret.kv.received.firm' : 'bo.ret.kv.received.ours', {
            date: w.date(received),
          })}
          {firm && s.deposit?.ours && (
            <span className="bo-sub">
              {say('bo.ret.kv.received.replaces', { number: s.deposit.ours })}
            </span>
          )}
        </>
      ) : (
        say('bo.ret.kv.received.awaited')
      ),
    ],
  ]
  if (s.secondNeeded) {
    if (s.approvals.first) items.push([say('bo.ret.kv.first'), act(s.approvals.first)])
    items.push([
      say('bo.ret.kv.second'),
      s.approvals.second ? (
        act(s.approvals.second)
      ) : (
        <>
          {say('bo.ret.kv.second.awaited')}
          <span className="bo-sub">
            <Linked
              text={
                secondAwaitedSub(s, me, threshold, w) ??
                say('bo.ret.kv.second.awaited.sub', { threshold })
              }
              w={w}
            />
          </span>
        </>
      ),
    ])
  } else if (s.approvals.first && s.status !== 'invoice_received') {
    items.push([say('bo.ret.kv.approved'), act(s.approvals.first)])
  } else {
    items.push([say('bo.ret.kv.second'), say('bo.ret.kv.second.none', { threshold })])
  }
  if (s.status === 'approved') items.push([say('bo.ret.kv.paid'), say('bo.ret.kv.paid.todo')])
  if (s.status === 'paid')
    items.push([
      say('bo.ret.kv.paid'),
      <>
        {s.paid ? act(s.paid) : w.date(s.paidOn)}
        <span className="bo-sub">{say('bo.ret.kv.paid.sub', { account })}</span>
      </>,
    ])
  return (
    <section className="iv-box" aria-labelledby="bo84-steps">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo84-steps">
          {say('bo.ret.steps')}
        </h2>
      </div>
      <div className="bo-stack">
        <div className="iv-docrow">
          <span className="iv-docrow__icon">
            <Icon name="document" />
          </span>
          <span className="iv-docrow__text">
            <span className="iv-docrow__title">{say('bo.ret.invoice')}</span>
            <span className="iv-docrow__meta">{meta}</span>
          </span>
          {invoiceHref && (
            <a
              aria-haspopup="dialog"
              className="iv-button iv-button--secondary iv-button--sm"
              href={invoiceHref}
              // Read in the viewer (D3 BO-41-visionneuse); 1vest's own is made on demand.
              data-doc={s.invoice.issuer === 'firm' ? '' : 'made'}
              data-title={say('bo.ret.invoice')}
            >
              {say('bo.ret.invoice.open')}
              <span className="iv-sr">{say('bo.ret.invoice.open.what')}</span>
            </a>
          )}
        </div>
        <dl className="iv-kv iv-kv--stacked">
          {items.map(([label, value]) => (
            <div key={label} className="bo84-kv">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

/** « Ce qui peut retenir le paiement » (D3 v143). */
function Holds({ s, w, here }: { s: StaffStatement; w: Words; here: string }) {
  const { say } = w
  const b = s.billing
  const account = maskedAccount(b)
  const g = b.change?.civility === 'M.' ? 'm' : 'f'
  const agreement = s.agreement
  const attestation = s.attestation
  return (
    <section className="iv-box" aria-labelledby="bo84-holds">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo84-holds">
          {say('bo.ret.holds')}
        </h2>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        <div className="bo84-kv">
          <dt>{say('bo.ret.agreement')}</dt>
          <dd>
            {!agreement
              ? say('bo.ret.agreement.none')
              : agreement.status === 'in_force'
                ? say('bo.ret.agreement.in_force', { date: w.date(agreement.startsOn) })
                : agreement.endsOn
                  ? say('bo.ret.agreement.ended', { date: w.date(agreement.endsOn) })
                  : say('bo.ret.agreement.other')}
          </dd>
        </div>
        <div className="bo84-kv">
          <dt>{say('bo.ret.attestation', { year: s.period.year })}</dt>
          <dd>
            {attestation?.signedAt
              ? say('bo.ret.attestation.received', { date: w.date(attestation.signedAt) })
              : say('bo.ret.attestation.none')}
          </dd>
        </div>
        <div className="bo84-kv">
          <dt>{say('bo.ret.account')}</dt>
          <dd>
            {b.state === 'missing' ? (
              say('bo.ret.account.none')
            ) : b.state === 'to_check' ? (
              <>
                <span className="iv-badge iv-badge--warning">{say('bo.ret.account.to_check')}</span>
                <span className="bo-sub">
                  {say('bo.ret.account.to_check.sub', { account, date: w.date(b.changedOn) })}
                </span>
                <Link
                  className="iv-button iv-button--secondary iv-button--sm bo84-verify"
                  href={`${here}?compte=1`}
                  scroll={false}
                  aria-haspopup="dialog"
                >
                  {say('bo.ret.account.verify')}
                </Link>
              </>
            ) : b.state === 'refused' && b.refused ? (
              <>
                <span className="bo84-decided">
                  <span className="iv-badge iv-badge--error">{say('bo.ret.account.refused')}</span>
                  <span className="bo-sub">
                    {say('bo.ret.account.decided', {
                      account,
                      date: w.date(b.refused.at),
                      name: short(b.refused.name),
                    })}
                  </span>
                </span>
                <span className="bo-sub">
                  {say('bo.ret.account.reason', { reason: b.refused.reason })}
                </span>
                <span className="bo-sub">{say(`bo.ret.account.refused.next.${g}`)}</span>
              </>
            ) : b.verified && b.change ? (
              <span className="bo84-decided">
                <span className="iv-badge iv-badge--success">{say('bo.ret.account.verified')}</span>
                <span className="bo-sub">
                  {say('bo.ret.account.decided', {
                    account,
                    date: w.date(b.verified.on),
                    name: short(b.verified.name),
                  })}
                </span>
              </span>
            ) : (
              say('bo.ret.account.plain', { account, date: w.date(b.verified?.on) })
            )}
          </dd>
        </div>
      </dl>
    </section>
  )
}

/** « Vérifier le compte de facturation » (D3 v143 `BO-84-releve-compte-verifier`). */
function Panel({ s, w, here, g }: { s: StaffStatement; w: Words; here: string; g: 'f' | 'm' }) {
  const { say, locale } = w
  const b = s.billing
  const account = maskedAccount(b)
  const c = b.change
  const read = c?.read
  const previous = c?.previous
  const kept = c?.asRead
  const how =
    kept === true ? 'bo.ret.acc.kept' : kept === false ? 'bo.ret.acc.changed' : 'bo.ret.acc.typed'
  const country = (code: string | null | undefined) =>
    code
      ? (new Intl.DisplayNames([locale === 'en' ? 'en-GB' : 'fr-FR'], { type: 'region' }).of(
          code,
        ) ?? code)
      : say('bo.ret.acc.none')
  const holderOk =
    !!read?.accountHolder &&
    read.accountHolder.localeCompare(s.firmName, 'fr', { sensitivity: 'base' }) === 0
  const lines: { label: string; source: string; ok: boolean }[] = [
    {
      label: say('bo.ret.acc.check.holder'),
      source: read?.accountHolder
        ? say('bo.ret.acc.check.holder.src', { read: read.accountHolder, firm: s.firmName })
        : say('bo.ret.acc.check.holder.unread', { firm: s.firmName }),
      ok: holderOk,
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
  const okCount = lines.filter((l) => l.ok).length
  const lookCount = lines.length - okCount
  return (
    <AccountPanel
      close={here}
      title={say('bo.ret.acc.title')}
      sub={
        c?.name
          ? say('bo.ret.acc.sub', {
              firm: s.firm.name,
              date: w.date(b.changedOn),
              name: c.name,
              role: say(`bo.ret.acc.role.${g}`),
              number: s.number,
            })
          : say('bo.ret.acc.sub.nobody', {
              firm: s.firm.name,
              date: w.date(b.changedOn),
              number: s.number,
            })
      }
      closeLabel={say('bo.ret.acc.close.button')}
      statement={s.id}
      firm={s.firm.id}
      iban={s.billing.iban ?? ''}
      validate={verifyRetroAccount}
      refuse={refuseRetroAccount}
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
            <dd>{say(`bo.ret.acc.if.ok.text.${g}`, { number: s.number })}</dd>
            <dt>{say('bo.ret.acc.if.ko')}</dt>
            <dd>{say(`bo.ret.acc.if.ko.text.${g}`)}</dd>
          </dl>
        </>
      }
      locale={locale}
    >
      <section className="iv-sidepanel__sec" aria-labelledby="bo84-piece">
        <h3 id="bo84-piece">{say('bo.ret.acc.piece')}</h3>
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
          {read ? (
            <>
              <AiTag locale={locale} />{' '}
              {say(kept === false ? `bo.ret.acc.read.changed.${g}` : `bo.ret.acc.read.kept.${g}`)}
            </>
          ) : (
            say('bo.ret.acc.read.none')
          )}
        </p>
      </section>
      <section className="iv-sidepanel__sec" aria-labelledby="bo84-acc">
        <h3 id="bo84-acc">{say('bo.ret.acc.accounts')}</h3>
        <Region label="bo84-acc">
          <table className="iv-datatable iv-datatable--compact">
            <caption className="iv-sr">{say('bo.ret.acc.accounts.caption')}</caption>
            <thead>
              <tr>
                <th scope="col" style={{ width: 120 }}>
                  <span className="iv-sr">{say('bo.ret.acc.col.data')}</span>
                </th>
                <th scope="col">{say('bo.ret.acc.col.old')}</th>
                <th scope="col">{say('bo.ret.acc.col.new')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{say('bo.ret.acc.holder')}</th>
                <td>{previous?.ibanEnd ? s.firmName : say('bo.ret.acc.none')}</td>
                <td>
                  {read?.accountHolder ?? s.firmName}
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
                  {b.iban ? grouped(b.iban) : account}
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
        </Region>
      </section>
      <section className="iv-sidepanel__sec" aria-labelledby="bo84-ctrl">
        <h3 id="bo84-ctrl">{say('bo.ret.acc.checks')}</h3>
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
          {lines.map((line, i) => (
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

/** « Refuser la facture » (D3 v144 `-etats-suite` 6): a reason, prefilled from what blocks. */
function RefuseInvoice({ s, w, here }: { s: StaffStatement; w: Words; here: string }) {
  const { say, locale } = w
  return (
    <UrlDialog
      close={here}
      title={say('bo.ret.refuse.title')}
      form="bo84-refuse"
      submit={say('bo.ret.refuse')}
      cancel={say('bo.ret.refuse.cancel')}
      danger
      needs={{ name: 'reason', missing: say('bo.ret.refuse.why') }}
      locale={locale}
    >
      <form id="bo84-refuse" action={refuseRetroInvoice} className="bo-stack">
        <input type="hidden" name="statement" value={s.id} />
        <p>
          {say('bo.ret.refuse.text', {
            number: s.invoice.number,
            name: s.invoice.receivedBy ?? '',
            date: w.date(s.invoice.receivedAt),
            ours: s.deposit?.ours ?? '',
          })}
        </p>
        <ReasonField
          label={say('bo.ret.refuse.reason')}
          help={say('bo.ret.refuse.reason.help')}
          value={refusalPrefill(s, w)}
          locale={locale}
        />
      </form>
    </UrlDialog>
  )
}

/** What the last act did (D3 v143 « Compte vérifié », v144 4): a toast, until closed. */
function Done({
  s,
  w,
  done,
  here,
  g,
}: {
  s: StaffStatement
  w: Words
  done: string
  here: string
  g: 'f' | 'm'
}) {
  const { say, locale } = w
  const texts: Record<string, [string, string]> = {
    'retro.approved': [
      say('bo.ret.done.approved.title'),
      say('bo.ret.done.approved', { number: s.number }),
    ],
    'retro.approved_second': [
      say('bo.ret.done.approved.title'),
      say('bo.ret.done.approved.second', { number: s.number }),
    ],
    'retro.first': [say('bo.ret.done.first.title'), say('bo.ret.done.first', { number: s.number })],
    'retro.paid': [
      say('bo.ret.done.paid.title'),
      say('bo.ret.done.paid', { amount: w.money(s.amountWithTax), firm: s.firm.name }),
    ],
    'retro.verified': [
      say('bo.ret.done.verified.title'),
      say('bo.ret.done.verified', { firm: s.firm.name, number: s.number }),
    ],
    'retro.account_refused': [
      say('bo.ret.done.refused.title'),
      say(`bo.ret.done.refused.${g}`, { number: s.number }),
    ],
    'retro.invoice_refused': [
      say('bo.ret.done.invoice_refused.title'),
      say('bo.ret.done.invoice_refused', { number: s.number }),
    ],
  }
  const said = texts[done]
  if (!said) return null
  return <EnterDone title={said[0]} text={said[1]} close={here} locale={locale} />
}

/** A wide table in the side panel: a region that takes the focus, to scroll it by keyboard. */
function Region({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap iv-flat" tabIndex={0} role="region" aria-labelledby={label}>
      {children}
    </div>
  )
}
