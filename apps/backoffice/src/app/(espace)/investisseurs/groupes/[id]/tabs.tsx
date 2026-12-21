import { Badge, ButtonLink, ContactCard, Icon, Select } from '@1vest/ui'
import Link from 'next/link'
import {
  byIs,
  type GrantRole,
  type GroupContact,
  type GroupRecord,
  HISTORY_BY,
  HISTORY_FAMILIES,
  type HistoryLine,
} from '../../../../../lib/groups'
import { FILE_TONE } from '../../../../../lib/holders'
import type { HolderOrder } from '../../../../../lib/records'
import { opportunityUrl } from '../../../../../lib/salesforce'
import { short, type Words } from '../../../../../lib/say'
import { statusTone } from '../../../../../lib/states'
import { FilterForm, Pager } from '../../../_parts/client'
import { Region } from '../../../_parts/region'
import { ContactForm } from './contact'
import { groupHref, roleWords } from './head'

/** « Entités » (D3 v226 `BO-32-groupe-etats` 1): each entity, its form, file, orders, funds. */
export function EntitiesTab({ record, w }: { record: GroupRecord; w: Words }) {
  const { say } = w
  return (
    <Region cls="iv-datatable-wrap" by="bo32e-cap">
      <table className="iv-datatable">
        <caption id="bo32e-cap">
          {say('bo.grp.ent.caption')}
          <small>{say('bo.grp.ent.caption.sub', { date: w.date(new Date().toISOString()) })}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.grp.ent.col.name')}</th>
            <th scope="col">{say('bo.grp.ent.col.form')}</th>
            <th scope="col">{say('bo.grp.ent.col.file')}</th>
            <th scope="col">{say('bo.grp.ent.col.subs')}</th>
            <th scope="col">{say('bo.grp.ent.col.positions')}</th>
          </tr>
        </thead>
        <tbody>
          {record.entities.length === 0 && (
            <tr>
              <td colSpan={5}>{say('bo.grp.ent.empty')}</td>
            </tr>
          )}
          {record.entities.map((e) => (
            <tr key={e.holderId}>
              <td>
                <Link className="iv-link" href={`/investisseurs/${e.holderId}`}>
                  {e.name}
                </Link>
              </td>
              <td>
                {e.legalForm
                  ? say(`inv.ed.form.${e.legalForm.toLowerCase()}`) ||
                    say(`bo.firm.profile.form.${e.legalForm}`) ||
                    e.legalForm
                  : ''}
              </td>
              <td>
                {e.file ? (
                  <>
                    <Badge tone={FILE_TONE[e.file.status] ?? 'neutral'}>
                      {say(`bo.file.status.${e.file.status}`)}
                    </Badge>
                    {e.file.approvedAt && (
                      <span className="bo-sub">
                        {say('bo.grp.ent.file.on', { date: w.date(e.file.approvedAt) })}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="iv-muted">{say('bo.grp.ent.none')}</span>
                )}
              </td>
              <td>
                {e.subscriptions.open > 0 ? (
                  <>
                    {say('bo.grp.ent.subs.open', { n: e.subscriptions.open })}
                    {e.subscriptions.done > 0 && (
                      <span className="bo-sub">
                        {say(
                          e.subscriptions.done === 1
                            ? 'bo.grp.ent.subs.done.one'
                            : 'bo.grp.ent.subs.done',
                          { n: e.subscriptions.done },
                        )}
                      </span>
                    )}
                  </>
                ) : e.subscriptions.done > 0 ? (
                  say(
                    e.subscriptions.done === 1
                      ? 'bo.grp.ent.subs.done.one'
                      : 'bo.grp.ent.subs.done',
                    { n: e.subscriptions.done },
                  )
                ) : (
                  <span className="iv-muted">{say('bo.grp.ent.none')}</span>
                )}
              </td>
              <td>
                {e.funds > 0 ? (
                  say(e.funds === 1 ? 'bo.grp.ent.positions.one' : 'bo.grp.ent.positions', {
                    n: e.funds,
                  })
                ) : (
                  <span className="iv-muted">{say('bo.grp.ent.none')}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Region>
  )
}

/** « Souscriptions »: every entity's orders, newest first (D3 v226 1). */
export function OrdersTab({
  orders,
  names,
  w,
}: {
  orders: HolderOrder[]
  names: Map<string, string>
  w: Words
}) {
  const { say } = w
  const shown = orders
    .filter((o) => o.status !== 'draft')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return (
    <Region cls="iv-datatable-wrap" by="bo32s-cap">
      <table className="iv-datatable iv-datatable--dense">
        <caption id="bo32s-cap">
          {say('bo.grp.sub.caption')}
          <small>{say('bo.grp.sub.caption.sub')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col" style={{ width: 188 }}>
              {say('bo.grp.sub.col.ref')}
            </th>
            <th scope="col">{say('bo.grp.sub.col.holder')}</th>
            <th scope="col">{say('bo.grp.sub.col.fund')}</th>
            <th scope="col" className="is-num" style={{ width: 170 }}>
              {say('bo.grp.sub.col.amount')}
            </th>
            <th scope="col" style={{ width: 150 }}>
              {say('bo.grp.sub.col.status')}
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.length === 0 && (
            <tr>
              <td colSpan={5}>{say('bo.grp.sub.empty')}</td>
            </tr>
          )}
          {shown.map((s) => (
            <tr key={s.id}>
              <td>
                <Link className="iv-link" href={`/souscriptions/${s.id}`}>
                  <span className="iv-nowrap">{s.reference}</span>
                </Link>
              </td>
              <td>{s.holderId ? (names.get(s.holderId) ?? '') : ''}</td>
              <td>
                {s.fund?.name ?? ''}
                {s.shareClass?.code && (
                  <small>{say('bo.rec.class', { class: s.shareClass.code })}</small>
                )}
              </td>
              <td className="is-num">{w.money(s.amount, s.currency)}</td>
              <td>
                <Badge tone={statusTone(s.status)}>{say(`status.backoffice.${s.status}`)}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Region>
  )
}

/**
 * Where the contact's values come from (D3 v226 `BO-32-groupe-etats` 3, v240
 * `BO-32-contact-etats` 1 and 3): « Repris de Salesforce le … », « Repris de Salesforce le …,
 * corrigé le … par Sarah B. », « Corrigé le … par … » for a group with no account, or the
 * salesperson who follows such a group.
 */
export function contactOrigin(contact: GroupContact, w: Words): string {
  const { say } = w
  if (contact.source === 'corrected') {
    const date = w.date(contact.at)
    // « Sarah B. » ends the sentence: its own full stop is the sentence's.
    const name = contact.by ? short(contact.by).replace(/\.$/, '') : null
    if (contact.syncedAt) {
      const synced = w.date(contact.syncedAt)
      return name
        ? say('bo.grp.sf.contact.synced.corrected', { synced, date, name })
        : say('bo.grp.sf.contact.synced.corrected.anonymous', { synced, date })
    }
    return name
      ? say('bo.grp.sf.contact.corrected', { name, date })
      : say('bo.grp.sf.contact.corrected.anonymous', { date })
  }
  if (contact.source === 'house') return say('bo.grp.sf.contact.house')
  return contact.at
    ? say('bo.grp.sf.contact.synced', { date: w.date(contact.at) })
    : say('bo.grp.sf.contact.origin')
}

/**
 * « Ce que voit l'équipe du groupe » (D3 v92 `BO-32-contact`, v240 `BO-32-contact-etats` 5): the
 * client's card with the SAVED values, not the typing; no « Fonction », « Relations
 * investisseurs »; no phone, no line; no contact, no card but the sentence that says so.
 */
export function ContactPreview({ contact, w }: { contact: GroupContact | null; w: Words }) {
  const { say } = w
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.grp.sf.preview.title')}</h2>
      </div>
      {contact ? (
        <div className="bo-stack">
          <ContactCard
            plain
            contact={{
              name: contact.name,
              role: contact.position || say('bo.grp.sf.contact.position.card'),
              email: contact.email,
              phone: contact.phone ?? '',
              tel: contact.phone ? `+33${contact.phone.replace(/\D/g, '').slice(1)}` : '',
            }}
            locale={w.locale}
          />
          <p className="bo-sub">{say('bo.grp.sf.preview.note')}</p>
        </div>
      ) : (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.grp.sf.contact.none')}</span>
        </p>
      )}
    </div>
  )
}

/**
 * « Salesforce » (D3 v226 3, v92 `BO-32-contact`, v240 `BO-32-contact-etats`): the account and
 * its exchanges, then the contact 1vest, in the main column; the client's card beside them,
 * under them at 390 px.
 */
export function SalesforceTab({ record, w }: { record: GroupRecord; w: Words }) {
  const { say } = w
  const sf = record.salesforce
  const owner = record.owner
  const contact = record.contact
  return (
    <div className="iv-pagecols">
      <div className="iv-pagecols__main">
        <div className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{say('bo.grp.sf.account')}</h2>
            <Badge
              tone={sf.state === 'synced' ? 'success' : sf.state === 'failed' ? 'error' : 'plain'}
            >
              {say(`bo.grp.sf.${sf.state}`)}
            </Badge>
          </div>
          {sf.state === 'none' ? (
            <p>{say('bo.grp.sf.none.text')}</p>
          ) : (
            <div className="bo-stack">
              <dl className="iv-kv">
                <dt>{say('bo.grp.sf.account.name')}</dt>
                <dd>{record.group.name}</dd>
                <dt>{say('bo.grp.sf.owner')}</dt>
                <dd>{owner?.name ?? say('bo.grp.kv.contact.none')}</dd>
                <dt>{say('bo.grp.sf.opportunities')}</dt>
                <dd>
                  {sf.opportunities.length === 0
                    ? say('bo.grp.sf.opportunities.none')
                    : sf.opportunities.map((o) => {
                        const url = opportunityUrl(o.salesforceId)
                        const text = say('bo.grp.sf.opportunity', {
                          fund: o.fund,
                          amount: w.money(o.amount, o.currency),
                        })
                        return (
                          <span key={o.subscriptionId} className="bo-sub">
                            {url ? (
                              <a className="iv-link" href={url} target="_blank" rel="noreferrer">
                                {text}
                                <span className="iv-sr">{say('bo.grp.kv.salesforce.open.sr')}</span>
                              </a>
                            ) : (
                              <Link className="iv-link" href={`/souscriptions/${o.subscriptionId}`}>
                                {text}
                              </Link>
                            )}
                          </span>
                        )
                      })}
                </dd>
                <dt>{say('bo.grp.sf.last')}</dt>
                <dd>
                  {sf.state === 'failed' ? (
                    <>
                      <Badge tone="error">{say('bo.grp.sf.failed')}</Badge>
                      <span className="bo-sub">
                        {sf.lastAt && sf.lastSuccessAt
                          ? say('bo.grp.sf.last.failed', {
                              date: w.dateTime(sf.lastAt),
                              last: w.dateTime(sf.lastSuccessAt),
                            })
                          : sf.lastAt
                            ? say('bo.grp.sf.last.failed.never', { date: w.dateTime(sf.lastAt) })
                            : say('bo.grp.sf.last.never')}
                      </span>
                    </>
                  ) : sf.lastAt ? (
                    say('bo.grp.sf.last.ok', { date: w.dateTime(sf.lastAt) })
                  ) : (
                    say('bo.grp.sf.last.never')
                  )}
                </dd>
              </dl>
              {sf.state === 'failed' && (
                <p className="iv-note">
                  <Icon name="warning" />
                  <span>
                    {say('bo.grp.sf.stale')}{' '}
                    <Link className="iv-link" href="/administration/integrations">
                      {say('bo.grp.sf.integrations')}
                    </Link>
                  </span>
                </p>
              )}
            </div>
          )}
        </div>
        {record.mayCorrect ? (
          <ContactForm
            // Saved or taken back, the page comes again with other values: a new form, not the
            // last one's entry (nor its dialog).
            key={JSON.stringify(contact)}
            groupId={record.group.id}
            contact={contact}
            fromSalesforce={record.fromSalesforce}
            hasAccount={Boolean(record.group.salesforceId)}
            origin={contact ? contactOrigin(contact, w) : null}
            locale={w.locale}
          />
        ) : (
          <div className="iv-box">
            <div className="iv-box__head">
              <h2 className="iv-box__title">{say('bo.grp.sf.contact')}</h2>
            </div>
            {contact ? (
              <div className="bo-stack">
                <dl className="iv-kv">
                  <dt>{say('bo.grp.sf.contact.name')}</dt>
                  <dd>{contact.name}</dd>
                  {contact.position && (
                    <>
                      <dt>{say('bo.grp.sf.contact.position')}</dt>
                      <dd>{contact.position}</dd>
                    </>
                  )}
                  <dt>{say('bo.grp.sf.contact.email')}</dt>
                  <dd>{contact.email}</dd>
                  {contact.phone && (
                    <>
                      <dt>{say('bo.grp.sf.contact.phone')}</dt>
                      <dd>{contact.phone}</dd>
                    </>
                  )}
                </dl>
                <p className="iv-note">
                  <Icon name="info" />
                  <span>{contactOrigin(contact, w)}</span>
                </p>
              </div>
            ) : (
              <p>{say('bo.grp.sf.contact.none')}</p>
            )}
          </div>
        )}
      </div>
      <aside className="iv-pagecols__side" aria-label={say('bo.grp.sf.preview.title')}>
        <ContactPreview contact={contact} w={w} />
      </aside>
    </div>
  )
}

const PER_PAGE = 25
const PERIODS = ['all', '30', '365'] as const

/** The query a history page keeps. */
export type HistoryQuery = { family: string; by: string; period: string; q: string; page: number }

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** A line's words: what happened, its detail, who acted, from where. */
export function lineText(line: HistoryLine, w: Words) {
  const { say } = w
  const person = line.person ?? say('bo.grp.hist.someone')
  const house = line.actorSide === 'staff'
  const key =
    house && line.action === 'invitation.sent'
      ? 'house.invited'
      : house && (line.action === 'team.right_ended' || line.action === 'team.right_revoked')
        ? 'house.revoked'
        : (house && line.action === 'team.right_changed') ||
            (line.action === 'team.changed_by_house' && line.before)
          ? 'house.changed'
          : line.action === 'team.changed_by_house'
            ? 'house.revoked'
            : line.action === 'client_group.created' && line.source !== 'salesforce'
              ? 'client_group.created.house'
              : line.action
  const named =
    say(`bo.grp.hist.ev.${key}`, {
      person,
      fund: line.subscription?.fund ?? '',
      entity: line.scope?.name ?? '',
    }) || line.action
  // « Accès modifié : Paul Estève, préparateur devient administrateur de l'équipe » (D3 v226 5).
  const event =
    line.before?.role && line.role && line.before.role !== line.role
      ? say('bo.grp.hist.becomes', {
          event: named,
          from: roleWords(line.before.role as GrantRole, w).toLowerCase(),
          to: roleWords(line.role, w).toLowerCase(),
        })
      : named
  const detail = [
    line.role && line.scope
      ? say('bo.grp.hist.roleOn', { role: roleWords(line.role, w), scope: line.scope.name })
      : null,
    line.subscription?.amount != null
      ? say('bo.grp.hist.amount', { amount: w.money(line.subscription.amount) })
      : null,
    line.onRequest ? say('bo.grp.hist.onRequest') : null,
    line.reason ? say('bo.grp.hist.reason', { reason: line.reason }) : null,
  ]
    .filter(Boolean)
    .join('. ')
  const by = line.actorName ? short(line.actorName) : say('bo.grp.hist.auto')
  const side = line.actorName && line.actorSide ? say(`bo.grp.hist.side.${line.actorSide}`) : ''
  const source =
    say(`bo.grp.hist.src.${line.source}`) || say(`bo.source.${line.source}`) || line.source
  return { event, detail, by, side, source }
}

/** The lines a query keeps: « Événement », « Par », « Période », the search. */
export function keptLines(lines: HistoryLine[], query: HistoryQuery, w: Words, now = Date.now()) {
  const q = fold(query.q.trim())
  const since =
    query.period === '30'
      ? now - 30 * 86_400_000
      : query.period === '365'
        ? now - 365 * 86_400_000
        : 0
  return lines.filter((l) => {
    if (query.family && l.family !== query.family) return false
    if (!byIs(l, query.by)) return false
    if (since && Date.parse(l.at) < since) return false
    if (q.length >= 2) {
      const t = lineText(l, w)
      if (!fold(`${t.event} ${t.detail} ${t.by} ${l.person ?? ''}`).includes(q)) return false
    }
    return true
  })
}

/** « Historique » (D3 v174 `BO-32-historique`): newest first, filtered, 25 a page. */
export function HistoryTab({
  id,
  lines,
  createdAt,
  query,
  w,
}: {
  id: string
  lines: HistoryLine[] | null
  createdAt: string | null
  query: HistoryQuery
  w: Words
}) {
  const { say, locale } = w
  const kept = keptLines(lines ?? [], query, w)
  const pages = Math.max(1, Math.ceil(kept.length / PER_PAGE))
  const page = Math.min(pages, Math.max(1, query.page))
  const shown = kept.slice((page - 1) * PER_PAGE, page * PER_PAGE)
  const keep = new URLSearchParams({ onglet: 'historique' })
  if (query.family) keep.set('evenement', query.family)
  if (query.by) keep.set('par', query.by)
  if (query.period !== 'all') keep.set('periode', query.period)
  if (query.q) keep.set('q', query.q)
  const hidden = (skip: string) =>
    [...keep.entries()]
      .filter(([k]) => k !== skip)
      .map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)
  return (
    <>
      <div className="bo-head">
        <p className="bo-lede">{say('bo.grp.hist.lede')}</p>
        <div className="bo-actions bo-actions--nowrap">
          <form method="get" className="iv-field bo-headsearch">
            <label className="iv-sr" htmlFor="bo32h-q">
              {say('bo.grp.hist.search')}
            </label>
            <div className="iv-input iv-input--search">
              <Icon name="search" size="sm" />
              <input
                id="bo32h-q"
                type="search"
                name="q"
                defaultValue={query.q}
                placeholder={say('bo.grp.hist.search')}
              />
            </div>
            {hidden('q')}
          </form>
          <ButtonLink
            variant="secondary"
            icon="download"
            href={`${groupHref(id)}/historique/export`}
            download
          >
            {say('bo.grp.hist.export')}
          </ButtonLink>
        </div>
      </div>
      <FilterForm className="bo-filters bo-filters--dense">
        <input type="hidden" name="onglet" value="historique" />
        {query.q && <input type="hidden" name="q" value={query.q} />}
        <Select
          className="bo-grp-family"
          name="evenement"
          label={say('bo.grp.hist.filter.family')}
          defaultValue={query.family}
          options={[
            { value: '', label: say('bo.grp.hist.filter.family.all') },
            ...HISTORY_FAMILIES.map((f) => ({ value: f, label: say(`bo.grp.hist.family.${f}`) })),
          ]}
          locale={locale}
        />
        <Select
          className="bo-grp-by"
          name="par"
          label={say('bo.grp.hist.filter.by')}
          defaultValue={query.by}
          options={[
            { value: '', label: say('bo.grp.hist.by.all') },
            ...HISTORY_BY.map((b) => ({ value: b, label: say(`bo.grp.hist.by.${b}`) })),
          ]}
          locale={locale}
        />
        <Select
          className="bo-grp-period"
          name="periode"
          label={say('bo.grp.hist.filter.period')}
          defaultValue={query.period}
          options={PERIODS.map((p) => ({ value: p, label: say(`bo.grp.hist.period.${p}`) }))}
          locale={locale}
        />
      </FilterForm>
      <Region cls="iv-datatable-wrap" by="bo32h-cap">
        <table className="iv-datatable iv-datatable--compact iv-datatable--dense">
          <caption id="bo32h-cap">
            {say('bo.grp.hist.caption')}
            {createdAt && (
              <small>
                {say(
                  (lines?.length ?? 0) === 1
                    ? 'bo.grp.hist.caption.sub.one'
                    : 'bo.grp.hist.caption.sub',
                  { n: lines?.length ?? 0, date: w.date(createdAt) },
                )}
              </small>
            )}
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 112 }}>
                {say('bo.grp.hist.col.at')}
              </th>
              <th scope="col">{say('bo.grp.hist.col.event')}</th>
              <th scope="col" style={{ width: 248 }}>
                {say('bo.grp.hist.col.by')}
              </th>
              <th scope="col" style={{ width: 200 }}>
                {say('bo.grp.hist.col.source')}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines === null && (
              <tr>
                <td colSpan={4}>{say('bo.grp.unavailable')}</td>
              </tr>
            )}
            {lines !== null && shown.length === 0 && (
              <tr>
                <td colSpan={4}>{say('bo.grp.hist.empty')}</td>
              </tr>
            )}
            {shown.map((l) => {
              const t = lineText(l, w)
              return (
                <tr key={l.id}>
                  <td className="iv-nowrap">
                    {w.date(l.at)}
                    <span className="bo-sub">{w.time(l.at)}</span>
                  </td>
                  <td>
                    {l.subscription ? (
                      <Link className="iv-link" href={`/souscriptions/${l.subscription.id}`}>
                        {t.event}
                      </Link>
                    ) : (
                      t.event
                    )}
                    {t.detail && <span className="bo-sub">{t.detail}</span>}
                  </td>
                  <td>
                    {t.by}
                    {t.side && <span className="bo-sub">{t.side}</span>}
                  </td>
                  <td>{t.source}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Region>
      <div className="bo-pager">
        <p className="iv-t-footnote iv-muted">
          {kept.length > 0 &&
            say('bo.grp.hist.count', {
              from: (page - 1) * PER_PAGE + 1,
              to: (page - 1) * PER_PAGE + shown.length,
              n: kept.length,
            })}{' '}
          {pages === 1 && say('bo.grp.hist.count.more')}
        </p>
        {pages > 1 && (
          <Pager
            label={say('bo.grp.hist.pages')}
            current={page}
            total={pages}
            query={keep.toString()}
            locale={locale}
          />
        )}
      </div>
      <div className="bo-cols bo-cols--2">
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.grp.hist.note')}</span>
        </p>
        <p className="iv-note">
          <Icon name="lock" />
          <span>{say('bo.grp.hist.note.lp')}</span>
        </p>
      </div>
    </>
  )
}

export { PER_PAGE, PERIODS }
