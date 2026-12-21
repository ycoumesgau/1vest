import './overview.css'
import { Badge, ButtonLink, Icon } from '@1vest/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Fragment, type ReactNode } from 'react'
import { actorLines, auditPage } from '../../../lib/audit'
import { bo, type IntegrationLink } from '../../../lib/core'
import { delayChanges, TASK_DELAYS } from '../../../lib/delays'
import { one, periodStart, readAll } from '../../../lib/mails'
import { failedMails, mailCounts, weekStart } from '../../../lib/overview'
import { short, type Words, words } from '../../../lib/say'
import { adminsText, rolesHeld, type StaffAccount } from '../../../lib/staff'
import { RecordTabs } from '../_parts/client'
import { Page } from '../_parts/frame'
import { adminParameters, adminTabs, isAdmin, readsAudit } from './tabs'

export const dynamic = 'force-dynamic'

/** « 3 connectées, 1 simulée, 1 en échec » (D3 `BO-90-administration`, card « Intégrations »). */
function integrationStates(links: IntegrationLink[], say: Words['say']) {
  const count = (state: IntegrationLink['state']) => links.filter((l) => l.state === state).length
  return (['connected', 'simulated', 'failed', 'limited'] as const)
    .filter((state) => count(state) > 0)
    .map((state) => {
      const n = count(state)
      return say(n === 1 ? `bo.overview.int.${state}.one` : `bo.overview.int.${state}`, { n })
    })
    .join(', ')
}

/** The three checkpoints of BO-94 « Démonstration » (`core`'s `demo/checkpoints/{key}`). */
const CHECKPOINTS = 3

function Card({
  id,
  title,
  text,
  facts,
  href,
  w,
}: {
  id: string
  title: string
  text: string
  facts: [string, ReactNode][]
  href: string
  w: Words
}) {
  return (
    <section className="iv-box" aria-labelledby={id}>
      <div className="iv-box__head">
        <h2 className="iv-box__title" id={id}>
          {title}
        </h2>
      </div>
      <p>{text}</p>
      <dl className="iv-kv iv-kv--stacked bo-admin-kv">
        {facts.map(([term, value]) => (
          <Fragment key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
      <div className="iv-box__foot">
        <ButtonLink as={Link} variant="secondary" href={href}>
          {w.say('bo.overview.open')}
          <span className="iv-sr">{` ${title}`}</span>
        </ButtonLink>
      </div>
    </section>
  )
}

/**
 * BO-90 « Vue d'ensemble » (D3 `BO-90-administration`): what waits on the administrator, then
 * one card per part of « Administration » that this back office serves, each with what its
 * screen holds and « Ouvrir ». « Intégrations » (BO-93) adds its card and, in « À regarder », a
 * line for each link that fails. Another role goes to « Démonstration », as the menu led every role before.
 */
export default async function Overview() {
  const w = await words()
  const { say, locale } = w
  const tabs = await adminTabs(w, 'overview')
  if (!isAdmin(w)) redirect('/administration/demonstration')
  const now = new Date()
  const [staff, parameters, history, audit, newest, mails, failedLines, restore, links] =
    await Promise.all([
      bo.staffAccounts(),
      adminParameters(),
      bo.parameterHistory(TASK_DELAYS),
      readsAudit(w) ? auditPage({ since: weekStart(now).toISOString(), perPage: '1' }) : null,
      // « Le dernier »: the newest event, whatever its week (the frame does not bound it).
      readsAudit(w) ? auditPage({ perPage: '1' }) : null,
      readAll(bo.outbox, { since: periodStart('hier', now).toISOString() }, 5),
      // The e-mail log itself (`channel` e-mail): the tab's count also holds failed pushes.
      readAll(bo.outbox, { status: 'failed' }, 5),
      bo.lastRestore(),
      bo.integrations(),
    ])
  const accounts: StaffAccount[] = staff?.items ?? []
  const nameOf = (id: string | null | undefined) => {
    const account = accounts.find((a) => a.id === id)
    if (!account) return null
    return account.you ? say('bo.overview.by.you') : short(account.name)
  }
  const none = <span className="iv-muted">{say('bo.none.mark')}</span>
  // A figure that cannot be read says so, in grey (D3 v168 `BO-90-etats`, state 3).
  const unread = <span className="iv-muted">{say('bo.overview.unread')}</span>
  const muted = (key: string) => <span className="iv-muted">{say(key)}</span>
  // The e-mails not delivered, from the e-mail log itself, as the tab's count (`reads/counts.ts`).
  const failedRead = failedLines?.items ?? []
  // Every e-mail not delivered, read whole up to 5 pages (500): past that, a count the demo's
  // daily cap of 150 does not reach before BO-94's reset.
  const failed = failedMails(failedRead.length, failedRead, say, locale)
  const work = parameters.find((p) => p.key === TASK_DELAYS)
  // « Dernier changement »: the parameter changed last, named as BO-94's « Derniers changements ».
  const change = history ? delayChanges(history, 1)[0] : undefined
  const changedBy = change?.by
    ? (nameOf(change.by.id) ?? (change.by.name ? short(change.by.name) : null))
    : null
  // « File de travail, le 02/11/2026 par vous » (D3 v168, state 4): the family, its date, who.
  const changed =
    history === null
      ? unread
      : change
        ? say('bo.overview.params.change', {
            what: say('bo.params.family.work'),
            date: w.date(change.at),
            who: changedBy ?? say('bo.demo.last.someone'),
          })
        : muted('bo.overview.params.never')
  // BO-93's links failing: one line each in « À regarder » (D3 `BO-90-administration`).
  const failing = links?.links.filter((l) => l.state === 'failed') ?? []
  const states = links ? integrationStates(links.links, say) : null
  const lastExchange = links?.exchanges[0]
  const latest = newest?.items[0]
  const last = restore?.lastRestore ?? null
  // A reset from a journey's card has no administrator: the « par » of D3 v233's line names a
  // visitor (the text is in issue #1229, to be drawn).
  const lastBy = last
    ? (nameOf(last.by?.id) ??
      say(last.kind === 'reset' && last.soft ? 'bo.demo.last.visitor' : 'bo.demo.last.someone'))
    : null
  return (
    <Page>
      <RecordTabs label={say('bo.admin.tabs')} locale={locale} tabs={tabs} />
      {/* D3 v168 `BO-90-etats`, state 1: the box stays, whatever it holds. */}
      <section className="iv-box" aria-labelledby="bo90-watch">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo90-watch">
            {say('bo.overview.watch')}
          </h2>
          <Badge tone="plain">
            {say('bo.overview.at', {
              date: w.date(now.toISOString()),
              time: w.time(now.toISOString()),
            })}
          </Badge>
        </div>
        {failing.map((l) => (
          <p className="iv-todo" key={l.key}>
            <Icon name="warning" className="iv-todo__icon" />
            <span>
              <b>
                {(() => {
                  // « depuis » the last success (« à » the failure, for a push); dated when not today.
                  const since = l.key === 'push' ? l.lastAt : (l.lastSuccessAt ?? l.lastAt)
                  if (!since)
                    return (
                      say(`bo.overview.int.failed.${l.key}.never`) ||
                      say(`bo.overview.int.failed.${l.key}`, { time: '' })
                    )
                  const today = w.date(since) === w.date(now.toISOString())
                  return say(`bo.overview.int.failed.${l.key}`, {
                    time: today ? w.time(since) : `${w.date(since)}, ${w.time(since)}`,
                  })
                })()}
              </b>{' '}
              <Link className="iv-link" href="/administration/integrations">
                {say('bo.overview.int.see')}
              </Link>
            </span>
          </p>
        ))}
        {failedLines === null ? (
          // State 3: what cannot be read says so, in grey.
          <p className="iv-todo">
            <Icon name="mail" className="iv-todo__icon" />
            <span className="iv-muted">{say('bo.overview.mails.unread')}</span>
          </p>
        ) : failed ? (
          <p className="iv-todo">
            <Icon name="mail" className="iv-todo__icon" />
            <span>
              <b>{failed.lead}</b>
              {failed.reason && ` ${failed.reason}`}{' '}
              <Link
                className="iv-link"
                href="/administration/journal-des-e-mails?etat=non-distribue&periode=autre"
              >
                {say('bo.overview.mails.see')}
              </Link>
            </span>
          </p>
        ) : failing.length > 0 ? null : (
          // D3 v168 `BO-90-etats`, state 1: the box stays, with a done line.
          <p className="iv-todo iv-todo--done">
            <Icon name="check-circle" className="iv-todo__icon" />
            <span>
              <b>{say('bo.overview.done')}</b> {say('bo.overview.done.text')}
            </span>
          </p>
        )}
      </section>
      <div className="bo-cols bo-cols--3 bo-cols--stretch">
        <Card
          id="bo90-users"
          title={say('bo.admin.tab.users')}
          text={say('bo.overview.users.text')}
          facts={[
            [
              say('bo.overview.users.accounts'),
              staff
                ? say('bo.overview.users.count', {
                    n: accounts.length,
                    roles: rolesHeld(accounts, say, locale),
                  })
                : unread,
            ],
            [say('bo.overview.users.admins'), staff ? adminsText(accounts, say) : unread],
          ]}
          href="/administration/utilisateurs-et-roles"
          w={w}
        />
        {/* The card stays when the parameters cannot be read: its figures say so (state 3). */}
        <Card
          id="bo90-params"
          title={say('bo.admin.tab.params')}
          text={say('bo.overview.params.text')}
          facts={[
            [
              say('bo.overview.params.families'),
              work
                ? say('bo.overview.params.families.one', {
                    n: 1,
                    name: say('bo.params.family.work'),
                  })
                : unread,
            ],
            [say('bo.overview.params.last'), changed],
          ]}
          href="/administration/parametres/file-de-travail"
          w={w}
        />
        <Card
          id="bo90-integrations"
          title={say('bo.admin.tab.integrations')}
          text={say('bo.overview.int.text')}
          facts={[
            [say('bo.overview.int.state'), states ?? unread],
            [
              say('bo.overview.int.last'),
              links === null
                ? unread
                : lastExchange
                  ? say('bo.overview.int.last.value', {
                      date: w.date(lastExchange.at),
                      time: w.time(lastExchange.at),
                      // A brand keeps its capital (« Salesforce »); a common name is lowered.
                      link:
                        lastExchange.link === 'salesforce'
                          ? say('bo.int.link.salesforce')
                          : say(`bo.int.link.${lastExchange.link}`).toLocaleLowerCase(locale),
                    })
                  : muted('bo.int.never'),
            ],
          ]}
          href="/administration/integrations"
          w={w}
        />
        {readsAudit(w) && (
          <Card
            id="bo90-audit"
            title={say('bo.admin.tab.audit')}
            text={say('bo.overview.audit.text')}
            facts={[
              [
                say('bo.overview.audit.week'),
                audit
                  ? say(
                      one(audit.total, locale)
                        ? 'bo.overview.audit.events.one'
                        : 'bo.overview.audit.events',
                      { n: audit.total },
                    )
                  : unread,
              ],
              [
                say('bo.overview.audit.last'),
                latest
                  ? say('bo.overview.audit.line', {
                      date: w.date(latest.occurredAt),
                      time: w.time(latest.occurredAt),
                      who: actorLines(latest.actor, say).name,
                    })
                  : newest
                    ? none
                    : unread,
              ],
            ]}
            href="/administration/journal-d-audit"
            w={w}
          />
        )}
        <Card
          id="bo90-mails"
          title={say('bo.admin.tab.mails')}
          text={say('bo.overview.mails.text')}
          facts={[
            [
              say('bo.overview.mails.since'),
              // Past the pages read, no count is said of a part of the log (BO-92's rule).
              mails === null ? unread : mails.more ? none : mailCounts(mails.items, say, locale),
            ],
            [
              say('bo.overview.mails.where'),
              <>
                {say('bo.overview.mails.box')}
                <span className="bo-sub">{say('bo.overview.mails.box.own')}</span>
              </>,
            ],
          ]}
          href="/administration/journal-des-e-mails"
          w={w}
        />
        <Card
          id="bo90-demo"
          title={say('bo.admin.tab.demo')}
          text={say('bo.overview.demo.text')}
          facts={[
            [
              say('bo.overview.demo.last'),
              restore === null ? (
                unread
              ) : !last ? (
                muted('bo.overview.demo.none')
              ) : last.kind === 'checkpoint' && last.checkpoint ? (
                // D3 v168 `BO-90-etats`, state 5: a checkpoint by its name, its time under it.
                <>
                  {say('bo.overview.demo.point', {
                    point: say(`bo.demo.point.${last.checkpoint}`) || last.checkpoint,
                  })}
                  <span className="bo-sub">
                    {say('bo.overview.demo.point.when', {
                      date: w.date(last.at),
                      time: w.time(last.at),
                      who: lastBy ?? '',
                    })}
                  </span>
                </>
              ) : (
                say(last.soft ? 'bo.overview.demo.when.demo' : 'bo.overview.demo.when.full', {
                  date: w.date(last.at),
                  time: w.time(last.at),
                  who: lastBy ?? '',
                })
              ),
            ],
            [say('bo.overview.demo.points'), String(CHECKPOINTS)],
          ]}
          href="/administration/demonstration"
          w={w}
        />
      </div>
    </Page>
  )
}
