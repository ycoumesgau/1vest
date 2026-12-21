import { Icon } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { bo } from '../../../../lib/core'
import { INVITE_PAGE, typedOfMinor } from '../../../../lib/lp-invitations'
import { words } from '../../../../lib/say'
import { one, Page, type Query } from '../../_parts/frame'
import { SimulatedToast } from '../../operations/simulated-toast'
import { InviteForm, type Prefill } from './form'
import { InvitationsList } from './list'
import './inviter.css'

export const dynamic = 'force-dynamic'

const DONE = ['sent', 'sent.access', 'resent', 'revoked'] as const

/**
 * BO-23 « Inviter un investisseur institutionnel » (D3 v152 `BO-23-nouvelle`, v226
 * `BO-23-invitation-etats` and `-390`), the sales side's, from BO-20's head: the form, what
 * happens after it, and « Invitations envoyées ». `?souscription=` fills the form from an « À
 * inviter » row; `?fait=` and `?ligne=` say what was just done and on which row.
 */
export default async function InviteInstitutional({ searchParams }: { searchParams: Query }) {
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  if (!w.me?.staffRoles.includes('sales')) notFound()
  const read = await bo.lpInvitations()
  // Core not answering is said, as on BO-20; the page itself is the sales side's.
  if (!read)
    return (
      <Page>
        <div className="bo-head">
          <Link className="iv-link iv-link--back" href="/souscriptions">
            <Icon name="chevron-left" />
            {say('bo.lpi.back')}
          </Link>
        </div>
        <p className="iv-note">{say('bo.lpi.unavailable')}</p>
      </Page>
    )
  const from = read.rows.find(
    (r) => r.subscriptionId === one(query.souscription) && r.state === 'to_invite',
  )
  const prefill: Prefill | null = from
    ? {
        subscriptionId: from.subscriptionId,
        groupId: from.group.id,
        fundId: from.fund.id,
        amount: from.amount ? typedOfMinor(from.amount, locale) : '',
      }
    : null
  const line = one(query.ligne) ?? null
  const done = DONE.find((d) => d === one(query.fait))
  const row = read.rows.find((r) => r.subscriptionId === line)
  const toast =
    done && row
      ? {
          title: say(`bo.lpi.done.${done}`),
          text: say(`bo.lpi.done.${done}.text`, {
            contact: row.invitation?.contact ?? '',
            group: row.group.name,
            fund: row.fund.name,
          }),
        }
      : null
  return (
    <Page>
      {toast && (
        <SimulatedToast title={toast.title} text={toast.text} page={INVITE_PAGE} locale={locale} />
      )}
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href="/souscriptions">
          <Icon name="chevron-left" />
          {say('bo.lpi.back')}
        </Link>
      </div>
      <div className="bo-cols bo23-cols">
        <InviteForm
          key={prefill?.subscriptionId ?? (done ? `${done}-${line}` : 'form')}
          read={read}
          prefill={prefill}
          locale={locale}
        />
        <div className="iv-box bo23-after">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{say('bo.lpi.after')}</h2>
          </div>
          <div className="bo-stack">
            <p className="iv-note">
              <Icon name="mail" />
              <span>{say('bo.lpi.after.mail')}</span>
            </p>
            <p className="iv-note">
              <Icon name="refresh" />
              <span>{say('bo.lpi.after.link')}</span>
            </p>
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.lpi.after.salesforce')}</span>
            </p>
          </div>
        </div>
      </div>
      <InvitationsList rows={read.rows} asOf={read.asOf} highlight={line} locale={locale} />
    </Page>
  )
}
