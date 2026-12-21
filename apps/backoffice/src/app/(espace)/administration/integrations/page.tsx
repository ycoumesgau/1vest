import { Badge, type BadgeTone, ButtonLink, EmptyState, Icon, StatusBanner } from '@1vest/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { bo, type IntegrationLink, type Integrations } from '../../../../lib/core'
import { short, type Words, words } from '../../../../lib/say'
import { RecordTabs } from '../../_parts/client'
import { Page, type Query } from '../../_parts/frame'
import { Region } from '../../_parts/region'
import { SimulatedToast } from '../../operations/simulated-toast'
import { adminTabs, isAdmin } from '../tabs'
import { resyncLink, resyncSalesforce } from './actions'
import { ResyncButton } from './resync'

export const dynamic = 'force-dynamic'

const TONE = {
  connected: 'success',
  failed: 'warning',
  simulated: 'plain',
  limited: 'info',
} as const

const PAGE = '/administration/integrations'
/** The links « Resynchroniser » is pressed on; any other `?lien=` reads as Salesforce's. */
const RESYNC_ON = ['salesforce', 'screening', 'register', 'push'] as const

/** What « Resynchroniser » last answered, from the page's address (`?fait=`, `?erreur=`). */
type Pressed = 'asked' | 'limit' | 'refused' | null

/**
 * A line's state, words and button once « Resynchroniser » was pressed (D3 v226
 * `BO-93-integrations-etats`, state 1): refused, the « Refusée » badge, and the button offered
 * again; asked and not yet read, the line says it and the button waits; the day's limit
 * reached, the information badge and the button held. Otherwise the link's own state.
 */
function resyncState(link: IntegrationLink, pressed: Pressed, w: Words) {
  const { say } = w
  if (pressed === 'refused')
    return {
      tone: 'error' as BadgeTone,
      state: say('bo.int.state.refused'),
      line: say('bo.int.sub.refused'),
      held: null,
    }
  if (link.requested)
    return {
      tone: TONE[link.state] as BadgeTone,
      state: say(`bo.int.state.${link.state}`),
      line: link.requested.by
        ? say('bo.int.resync.asked', { by: short(link.requested.by) })
        : say('bo.int.resync.asked.anonymous'),
      held: say('bo.int.resync.held.asked'),
    }
  if (link.capped)
    return {
      tone: 'info' as BadgeTone,
      state: say('bo.int.state.capped'),
      line: say('bo.int.sub.capped'),
      held: say('bo.int.resync.held.limit'),
    }
  return null
}

const at = (w: Words, iso: string) => w.say('bo.int.at', { date: w.date(iso), time: w.time(iso) })

/** The small line under a link's last exchange (D3 `BO-93-integrations`, the `bo-sub`). */
function sub(link: IntegrationLink, w: Words): string {
  const { say } = w
  const success = link.lastSuccessAt ? at(w, link.lastSuccessAt) : null
  const n = (key: string) => Number(link.detail[key] ?? 0)
  switch (link.key) {
    case 'salesforce': {
      if (link.state === 'failed')
        return success
          ? say('bo.int.sub.salesforce.silent', { at: success })
          : say('bo.int.sub.salesforce.never')
      const items = n('items')
      return items === 0
        ? say('bo.int.sub.salesforce.none')
        : say(items === 1 ? 'bo.int.sub.salesforce.one' : 'bo.int.sub.salesforce', { n: items })
    }
    case 'screening': {
      if (link.state === 'failed')
        return success
          ? say('bo.int.sub.screening.failed', { at: success })
          : say('bo.int.sub.screening.failed.never')
      const lists = link.detail.listsAsOf
      return typeof lists === 'string'
        ? say('bo.int.sub.screening', { date: w.date(lists) })
        : say('bo.int.sub.screening.nolists')
    }
    case 'register':
      if (link.state === 'failed')
        return success
          ? say('bo.int.sub.register.failed', { at: success })
          : say('bo.int.sub.register.failed.never')
      return link.lastAt ? say('bo.int.sub.register.ok') : ''
    case 'payments': {
      const received = n('received')
      return received === 0
        ? say('bo.int.sub.payments.none')
        : say(received === 1 ? 'bo.int.sub.payments.one' : 'bo.int.sub.payments', { n: received })
    }
    case 'push': {
      const sent = n('sent')
      const failed = n('failed')
      if (failed > 0) return say('bo.int.sub.push.failed', { n: sent, failed })
      return sent === 0
        ? say('bo.int.sub.push.none')
        : say(sent === 1 ? 'bo.int.sub.push.one' : 'bo.int.sub.push', { n: sent })
    }
  }
}

/** An exchange's words: what happened, with who asked it when a person did. */
function exchange(e: Integrations['exchanges'][number], w: Words): string {
  const { say } = w
  const key = `bo.int.ex.${e.what}`
  if (e.what === 'salesforce_read' || e.what === 'salesforce_contacts')
    return e.n === 1 ? say(`${key}.one`) : say(key, { n: e.n ?? 0 })
  if (e.what === 'salesforce_resync' || e.what === 'resync' || e.what.startsWith('payment_'))
    return e.by ? say(key, { by: short(e.by) }) : say(`${key}.anonymous`)
  return say(key)
}

/**
 * BO-93 « Intégrations » (back-office PRD, section 10; D3 v172 `BO-93-integrations`, its states in v226 `docs/design/frames/backoffice-d3-v226/`), the
 * administrator's, under « Administration »: one line per link with its state, its last exchange
 * and what it counts, then the last exchanges of all links. « Resynchroniser » on the four links
 * the frame draws (the owner, 14 December 2026): Salesforce reads again at its next call; the
 * screening, the register and push are asked by `core` at once (`integrations/{link}/resync`).
 * Beside the journal, the box « Documentation de l'API » opens BO-93's documentation (D3 v152).
 */
export default async function IntegrationsPage({ searchParams }: { searchParams: Query }) {
  const w = await words()
  const { say, locale } = w
  if (!isAdmin(w)) redirect('/administration/demonstration')
  const [tabs, data, query] = await Promise.all([
    adminTabs(w, 'integrations'),
    bo.integrations(),
    searchParams,
  ])
  const error = typeof query.erreur === 'string' ? query.erreur : null
  const pressed: Pressed = error
    ? error === 'limit'
      ? 'limit'
      : 'refused'
    : query.fait === 'resync'
      ? 'asked'
      : null
  // The line « Resynchroniser » was pressed on: Salesforce's, unless the address names another.
  const on = RESYNC_ON.find((l) => l === query.lien) ?? ('salesforce' as (typeof RESYNC_ON)[number])
  const linkName = say(`bo.int.link.${on}`)
  const n = Number(typeof query.n === 'string' ? query.n : 0)
  // Owed files the provider's night quota left for the next night (screening only).
  const left = Number(typeof query.reste === 'string' ? query.reste : 0) || 0
  // What a resynchronisation `core` did at once says: Salesforce's is read at its next call.
  const asked =
    on === 'salesforce'
      ? { title: say('bo.int.asked.title'), text: say('bo.int.asked.text') }
      : {
          title: say(`bo.int.done.${on}.title`),
          text:
            on === 'register'
              ? say('bo.int.done.register')
              : on === 'screening' && left > 0
                ? say('bo.int.done.screening.left', { n, left })
                : n === 0
                  ? say(`bo.int.done.${on}.none`)
                  : say(n === 1 ? `bo.int.done.${on}.one` : `bo.int.done.${on}`, { n }),
        }
  return (
    <Page>
      <RecordTabs label={say('bo.admin.tabs')} locale={locale} tabs={tabs} />
      {pressed === 'limit' && (
        <StatusBanner tone="info" wide locale={locale} title={say('bo.int.limit.title')}>
          {say('bo.int.limit.text')}
        </StatusBanner>
      )}
      {pressed === 'refused' && (
        <StatusBanner tone="error" wide locale={locale} title={say('bo.int.refused.title')}>
          {say('bo.int.refused.text', { link: linkName })}
        </StatusBanner>
      )}
      {pressed === 'asked' && (
        <SimulatedToast title={asked.title} text={asked.text} page={PAGE} locale={locale} />
      )}
      {!data ? (
        <StatusBanner tone="error" wide locale={locale}>
          {say('bo.int.unavailable')}
        </StatusBanner>
      ) : (
        <>
          <Region cls="iv-datatable-wrap" by="bo93-liste">
            <table className="iv-datatable iv-datatable--stack">
              <caption id="bo93-liste">
                {say('bo.int.caption')}
                <small>
                  {say('bo.int.note', { date: w.date(data.at), time: w.time(data.at) })}
                </small>
              </caption>
              <thead>
                <tr>
                  <th scope="col" style={{ width: 190 }}>
                    {say('bo.int.col.link')}
                  </th>
                  <th scope="col">{say('bo.int.col.what')}</th>
                  <th scope="col" style={{ width: 130 }}>
                    {say('bo.int.col.state')}
                  </th>
                  <th scope="col" style={{ width: 290 }}>
                    {say('bo.int.col.last')}
                  </th>
                  <th scope="col" style={{ width: 150 }}>
                    <span className="iv-sr">{say('bo.int.col.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.links.map((link) => {
                  const pressedHere = link.resync
                    ? resyncState(link, link.key === on ? pressed : null, w)
                    : null
                  const line = pressedHere?.line ?? sub(link, w)
                  return (
                    <tr key={link.key}>
                      <td data-label={say('bo.int.col.link')}>
                        <b>{say(`bo.int.link.${link.key}`)}</b>
                      </td>
                      <td data-label={say('bo.int.col.what')}>
                        {say(`bo.int.what.${link.key}`, {
                          provider: String(link.detail.provider ?? ''),
                        })}
                      </td>
                      <td data-label={say('bo.int.col.state')}>
                        <Badge tone={pressedHere?.tone ?? TONE[link.state]}>
                          {pressedHere?.state ?? say(`bo.int.state.${link.state}`)}
                        </Badge>
                      </td>
                      <td data-label={say('bo.int.col.last')}>
                        {link.lastAt ? at(w, link.lastAt) : say('bo.int.never')}
                        {line && <span className="bo-sub">{line}</span>}
                      </td>
                      <td data-label={say('bo.int.col.actions')}>
                        {link.resync && (
                          <form action={link.key === 'salesforce' ? resyncSalesforce : resyncLink}>
                            {link.key !== 'salesforce' && (
                              <input type="hidden" name="link" value={link.key} />
                            )}
                            <ResyncButton
                              label={say('bo.int.resync')}
                              busy={say('bo.int.resync.busy')}
                              of={say(`bo.int.link.${link.key}`)}
                              held={pressedHere?.held ?? null}
                            />
                          </form>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Region>
          <div className="iv-pagecols">
            <div className="iv-pagecols__main">
              {data.exchanges.length === 0 ? (
                <section className="iv-box" aria-labelledby="bo93-journal">
                  <h2 className="iv-box__title" id="bo93-journal">
                    {say('bo.int.journal')}
                  </h2>
                  <EmptyState icon="swap" title={say('bo.int.journal.empty')} headingLevel="h3">
                    {say('bo.int.journal.empty.text')}
                  </EmptyState>
                </section>
              ) : (
                <Region cls="iv-datatable-wrap" by="bo93-journal">
                  <table className="iv-datatable iv-datatable--compact iv-datatable--stack">
                    <caption id="bo93-journal">
                      {say('bo.int.journal')}
                      <small>{say('bo.int.journal.note')}</small>
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: 150 }}>
                          {say('bo.int.journal.col.date')}
                        </th>
                        <th scope="col" style={{ width: 180 }}>
                          {say('bo.int.journal.col.link')}
                        </th>
                        <th scope="col">{say('bo.int.journal.col.what')}</th>
                        <th scope="col" style={{ width: 110 }}>
                          {say('bo.int.journal.col.result')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.exchanges.map((e) => (
                        <tr key={`${e.at}-${e.link}-${e.what}-${e.ok}`}>
                          <td data-label={say('bo.int.journal.col.date')} className="iv-nowrap">
                            {at(w, e.at)}
                          </td>
                          <td data-label={say('bo.int.journal.col.link')}>
                            {say(`bo.int.link.${e.link}`)}
                          </td>
                          <td data-label={say('bo.int.journal.col.what')}>{exchange(e, w)}</td>
                          <td data-label={say('bo.int.journal.col.result')}>
                            {e.ok ? (
                              say('bo.int.ok')
                            ) : (
                              <span className="iv-result iv-result--look">
                                <Icon name="warning" />
                                {say('bo.int.failed')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Region>
              )}
            </div>
            <ApiBox w={w} />
          </div>
        </>
      )}
    </Page>
  )
}

/** « Documentation de l'API » (D3 v172 `BO-93-integrations`, the side box): what it is, who reads it. */
function ApiBox({ w }: { w: Words }) {
  const { say } = w
  return (
    <aside className="iv-pagecols__side" aria-label={say('bo.api.box.title')}>
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.api.box.title')}</h2>
          <Badge tone="plain">{say('bo.api.readonly')}</Badge>
        </div>
        <div className="bo-stack">
          <p>{say('bo.api.box.text')}</p>
          <dl className="iv-kv iv-kv--stacked">
            <dt>{say('bo.api.box.who')}</dt>
            <dd>{say('bo.api.box.who.value')}</dd>
            <dt>{say('bo.api.box.partner')}</dt>
            <dd>{say('bo.api.box.partner.value')}</dd>
          </dl>
        </div>
        <div className="iv-box__foot">
          <ButtonLink as={Link} variant="secondary" href={`${PAGE}/documentation-api`}>
            {say('bo.api.box.open')}
          </ButtonLink>
        </div>
      </div>
    </aside>
  )
}
