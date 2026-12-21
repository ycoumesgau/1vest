import { Badge, Icon, InfoTip } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import '../firms.css'
import { AGREEMENT_TONE, assetsText, heldText, type StaffFirm } from '../../../../lib/firms'
import type { Words } from '../../../../lib/say'
import { RecordTabs } from '../../_parts/client'
import { Outcome, Page, type Query } from '../../_parts/frame'
import { Down } from '../retrocessions/down'

/**
 * BO-51, the firm's record (D3 v176): the head of the record and its tabs, each a page of its
 * own. « Rémunération » is the retrocession staff's, as BO-84 (D3 v145); « Historique » last (D3
 * v180); « Suspendre le cabinet » (P1) has no panel built: no button.
 */
export type FirmTab =
  | 'profile'
  | 'advisers'
  | 'clients'
  | 'subscriptions'
  | 'agreement'
  | 'remuneration'
  | 'history'

const PATHS: Record<FirmTab, string> = {
  profile: '',
  advisers: '/conseillers',
  clients: '/clients',
  subscriptions: '/souscriptions',
  agreement: '/convention',
  remuneration: '/remuneration',
  history: '/historique',
}

export const tabHref = (id: string, tab: FirmTab) => `/partenaires/${id}${PATHS[tab]}`

/** `core` answers 404 (not a firm, not the caller's) or 400 (not an id): the page is not found. */
export function refused(status: number) {
  if (status === 404 || status === 400) notFound()
}

/** The block of who the firm is, its book and its agreement (D3 v145, v176). */
function Head({ f, w }: { f: StaffFirm; w: Words }) {
  const { say } = w
  const g = f.head?.civility === 'Mme' ? 'f' : f.head?.civility === 'M.' ? 'm' : 'x'
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{f.name}</h2>
        <Badge tone={AGREEMENT_TONE[f.agreement.status]}>
          {say(`bo.firm.state.${f.agreement.status}`)}
        </Badge>
      </div>
      <div className="bo-cols bo-cols--2">
        <dl className="iv-kv">
          {f.head && (
            <>
              <dt>{say(`bo.firm.head.${g}`)}</dt>
              <dd>{f.head.name}</dd>
            </>
          )}
          {f.regulatoryNumber && (
            <>
              <dt>{say('bo.firm.registration')}</dt>
              <dd>{say('bo.firm.registration.orias', { number: f.regulatoryNumber })}</dd>
            </>
          )}
          <dt>{say('bo.firm.advisers')}</dt>
          <dd>{f.advisers}</dd>
        </dl>
        <dl className="iv-kv">
          <dt>
            {say('bo.firm.clients')}
            {/* Persons here, holders for compliance: the (i) follows the label (D3 v231). */}
            {f.clients > 0 && (
              <InfoTip
                label={say('bo.firm.clients.info.label')}
                text={say(
                  f.holders === 1
                    ? 'bo.firm.clients.info.text.one'
                    : 'bo.firm.clients.info.text.many',
                  { n: f.holders },
                )}
              />
            )}
          </dt>
          <dd>
            {/* « Aucun », « Aucun » for a firm with no client yet (D3 v187 `BO-51-convention-etats`, 1). */}
            {f.clients === 0
              ? say('bo.firm.record.none')
              : f.households > 0
                ? say(
                    f.households === 1
                      ? 'bo.firm.clients.households.one'
                      : 'bo.firm.clients.households.many',
                    { clients: f.clients, n: f.households },
                  )
                : f.clients}
          </dd>
          <dt>{say('bo.firm.assets')}</dt>
          <dd>{f.clients === 0 && !f.assets ? say('bo.firm.record.none') : assetsText(f, w)}</dd>
          {f.held !== null && (
            <>
              <dt>{say('bo.firm.remuneration')}</dt>
              {/* « Compte à vérifier » when only the account waits (D3 v182 `BO-51-compte-seul`). */}
              <dd>
                {f.held === 0 && f.accountToCheck
                  ? say('bo.firm.record.account_to_check')
                  : heldText(f.held, w)}
              </dd>
            </>
          )}
        </dl>
      </div>
    </div>
  )
}

/**
 * A tab of the record. `firm` is the record's read, null when `core` failed it; `readable` is
 * false when the record or the tab's own read failed: then no figure is shown, not even those of
 * before, and BO-84's « indisponible » block takes the tab's place. The firm's name and the tabs
 * stay (D3 v176 `BO-51-onglets-etats`, states 2, 4, 7 and 10).
 */
export function FirmRecord({
  id,
  firm,
  tab,
  readable,
  down,
  query,
  w,
  children,
}: {
  id: string
  firm: StaffFirm | null
  tab: FirmTab
  readable: boolean
  down: string
  query: Awaited<Query>
  w: Words
  children?: ReactNode
}) {
  const { say, locale } = w
  const label: Record<FirmTab, string> = {
    profile: say('bo.firm.tab.profile'),
    advisers: say('bo.firm.tab.advisers'),
    clients: say('bo.firm.tab.clients'),
    subscriptions: say('bo.firm.tab.subscriptions'),
    agreement: say('bo.firm.tab.agreement'),
    remuneration: say('bo.firm.tab.remuneration'),
    history: say('bo.firm.tab.history'),
  }
  // « Rémunération » to the staff `core` serves the statements to (`held` is theirs only).
  const shown = (Object.keys(PATHS) as FirmTab[]).filter(
    (t) => t !== 'remuneration' || tab === t || (firm?.held ?? null) !== null,
  )
  const held = firm?.held ?? 0
  // The count: the statements held, or the account alone to check (D3 v182 `BO-51-compte-seul`).
  const count = held > 0 ? held : firm?.accountToCheck ? 1 : 0
  const said =
    held > 0 ? `, ${heldText(held, w)}` : `, ${say('bo.firm.record.account_to_check.said')}`
  return (
    <Page title={firm?.name ?? say('bo.part.tabs')}>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href="/partenaires">
          <Icon name="chevron-left" />
          {say('bo.part.tabs')}
        </Link>
      </div>
      {readable && firm && <Head f={firm} w={w} />}
      <RecordTabs
        label={say('bo.firm.tabs')}
        locale={locale}
        tabs={shown.map((t) =>
          t === 'remuneration' && count > 0
            ? {
                href: tabHref(id, t),
                label: label[t],
                current: t === tab,
                count,
                // Sales reads it as a count, not as its task (D3 v180, state 8).
                todo: firm?.runsRemuneration === true,
                said,
              }
            : { href: tabHref(id, t), label: label[t], current: t === tab },
        )}
      />
      {readable ? children : <Down title={down} href={tabHref(id, tab)} w={w} />}
    </Page>
  )
}
