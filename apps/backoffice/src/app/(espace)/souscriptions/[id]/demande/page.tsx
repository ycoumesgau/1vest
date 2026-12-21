import { Icon } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { draftFor } from '../../../../../lib/copilot'
import { bo, holderName, holderOf, subscriptionOf } from '../../../../../lib/core'
import { dueFieldError } from '../../../../../lib/emailed'
import { words } from '../../../../../lib/say'
import { adviserOf, fundWords } from '../../../../../lib/subjects'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { RequestComposer } from '../../../_parts/request'

export const dynamic = 'force-dynamic'

/** The 14 lines of the control (foundations 7.3), named when `core` gives no lines yet. */
const LINES = Array.from({ length: 14 }, (_, i) => i + 1)

/** BO-24 on a subscription: the middle office asks the investor or the adviser for an element. */
export default async function SubscriptionRequest({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say } = w
  const s = await subscriptionOf(id)
  if (!s?.actions.includes('request_info')) notFound()
  const [holder, checks, requests, adviser, fund, dueDefault] = await Promise.all([
    s.holderId ? holderOf(s.holderId) : null,
    bo.checks(id),
    bo.requests(id),
    adviserOf(s),
    fundWords(s, w),
    bo.requestDueDefault(),
  ])
  // A refused due date is said under its field (D3 v209 `BO-24-dossier-etats` 3).
  const dueError = dueFieldError(one(query.erreur), w)
  const name = s.holderName ?? holderName(holder)
  const base = `/souscriptions/${id}`
  const lines = (checks?.lines.map((l) => l.n) ?? LINES)
    .sort((a, b) => a - b)
    .map((n) => ({ n, label: say(`bo.check.${n}`) }))
  return (
    <Page title={say('bo.compose.page')}>
      <Outcome query={dueError ? { ...query, erreur: undefined } : query} w={w} />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href={`${base}?onglet=demandes`}>
          <Icon name="chevron-left" />
          {say('bo.compose.back', { reference: s.reference })}
        </Link>
      </div>
      <RequestComposer
        target="subscription"
        id={id}
        back={`${base}/demande`}
        cancel={`${base}?onglet=${s.paperSignature ? 'declarations' : 'controle'}`}
        context={say('bo.compose.context', { name, fund: fund.name })}
        investor={name}
        adviser={
          s.channel === 'advised' && adviser.name
            ? adviser.firm
              ? say('bo.compose.adviser', { name: adviser.name, firm: adviser.firm })
              : adviser.name
            : null
        }
        lines={lines}
        open={(requests ?? []).filter((r) => r.status === 'open')}
        adviserOnly={!!s.paperSignature}
        adviserName={adviser.name}
        draft={await draftFor(one(query.brouillon), 'subscription', id)}
        dueDefault={dueDefault}
        dueError={dueError}
        w={w}
      />
    </Page>
  )
}
