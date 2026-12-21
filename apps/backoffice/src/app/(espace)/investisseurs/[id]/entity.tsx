import { Badge, EmptyState, Icon } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import './entity.css'
import type {
  EntityRecord,
  EntityRecordFile,
  EntityRecordPerson,
  EntityRecordScreening,
  Seat,
} from '../../../../lib/entity-record'
import { FILE_TONE } from '../../../../lib/holders'
import { drawing } from '../../../../lib/ownership'
import { sayOr, type Words } from '../../../../lib/say'
import { Region } from '../../_parts/region'
import { EntityGraph } from './entity-graph'

/** D3 v226 `BO-33-entite-etats` 1: the file's badge, warning while it is with someone. */
const BADGE_TONE: Record<string, 'success' | 'info' | 'warning' | 'error' | 'plain'> = {
  ...FILE_TONE,
  submitted: 'warning',
  in_review: 'warning',
}

export const countryOf = (code: string | null | undefined, locale: string) => {
  if (!code) return ''
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

const seatOf = (seat: Seat | null, locale: string) =>
  seat ? [seat.city, countryOf(seat.country, locale)].filter(Boolean).join(', ') : ''

const percentOf = (bp: number, locale: string) =>
  new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'percent',
    maximumFractionDigits: 2,
  }).format(bp / 10_000)

/** « 000 000 000 » (D3 v226 2): a company number read by threes. */
export const grouped = (n: string) =>
  /^\d{9}$/.test(n) ? n.replace(/(\d{3})(?=\d)/g, '$1\u00a0') : n

const capital = (text: string) => (text ? text[0]?.toLocaleUpperCase() + text.slice(1) : text)

/** « Paris » without its day: the review is late from the day after it was due. */
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())

function Fact({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value}
        {sub && <small>{sub}</small>}
      </dd>
    </div>
  )
}

/**
 * Whether the session reads the entity's file (the middle office, compliance): sales and
 * administrators read its status and the declared identity alone (ADR entity-record-reads).
 */
export const readsFile = (record: EntityRecord) => record.ownership.state !== 'hidden'

/** « Dossier »: its state and since when, then who has it (D3 v226 1). */
export function fileFact(file: EntityRecordFile | null, w: Words) {
  const { say } = w
  if (!file) return { value: say('bo.er.file.none') }
  // A role that does not read the file reads its status alone (auth ADR).
  if (!file.since) return { value: sayOr(say, `bo.er.badge.${file.status}`, file.status) }
  const date = w.date(file.since)
  const who = file.by ?? ''
  switch (file.status) {
    case 'draft':
      return { value: say('bo.er.file.draft', { date }), sub: say('bo.er.file.draft.sub') }
    case 'submitted':
      return {
        value: say('bo.er.file.submitted', { date }),
        sub: who ? say('bo.er.file.submitted.by', { who }) : say('bo.er.file.submitted.sub'),
      }
    case 'in_review':
      return {
        value: say('bo.er.file.in_review', { date }),
        sub: who ? say('bo.er.file.in_review.sub', { who }) : undefined,
      }
    case 'info_requested':
      return {
        value: say('bo.er.file.info_requested', { date }),
        sub:
          file.asked === 1
            ? say('bo.er.file.info_requested.sub.one')
            : file.asked > 1
              ? say('bo.er.file.info_requested.sub', { n: file.asked })
              : undefined,
      }
    case 'approved':
    case 'rejected':
      return {
        value: say(`bo.er.file.${file.status}`, { date }),
        sub: who ? say(`bo.er.file.${file.status}.sub`, { who }) : undefined,
      }
    case 'restricted':
      return {
        value: say('bo.er.file.restricted', { date }),
        sub: say('bo.er.file.restricted.sub'),
      }
    case 'update_due':
      return {
        value: say('bo.er.file.update_due', { date }),
        sub: say('bo.er.file.update_due.sub'),
      }
    default:
      return { value: sayOr(say, `bo.er.badge.${file.status}`, file.status) }
  }
}

/** « Criblage »: the count and « Revoir » to compliance; to anyone else, only that it is reviewed. */
function screeningFact(s: EntityRecordScreening, fileId: string | null, w: Words) {
  const { say } = w
  if (s.state === 'never') {
    return { value: say('bo.er.screen.never'), sub: say('bo.er.screen.never.sub') }
  }
  if (s.state === 'clear') return { value: w.date(s.at), sub: say('bo.er.screen.clear') }
  if (s.hits === null) return { value: w.date(s.at), sub: say('bo.er.screen.review') }
  return {
    value: w.date(s.at),
    sub: (
      <>
        <Badge tone="warning">
          {s.hits === 1 ? say('bo.er.screen.hits.one') : say('bo.er.screen.hits', { n: s.hits })}
        </Badge>
        {s.first && fileId && (
          <>
            {' '}
            <Link
              className="iv-link"
              href={`/conformite/correspondances/${s.first}?dossier=${fileId}`}
            >
              {say('bo.er.screen.open')}
            </Link>
          </>
        )}
      </>
    ),
  }
}

/**
 * Under « Par délégation » (D3 v239 3): the delegate and their limit; with no limit recorded, the
 * delegate alone; with no delegate accepted, said so.
 */
export function delegationSub(
  sig: NonNullable<EntityRecord['holder']['signature']>,
  w: Words,
): string {
  const { say } = w
  const amount = sig.limit === null ? null : w.money(sig.limit, 'EUR', 0)
  if (sig.delegate)
    return amount
      ? say('bo.er.sig.delegation.who', { name: sig.delegate, amount })
      : say('bo.er.sig.delegation.who.unlimited', { name: sig.delegate })
  return amount ? say('bo.er.sig.delegation.sub', { amount }) : say('bo.er.sig.delegation.none')
}

/**
 * BO-42 block 5's decision under the status (D3 v239 4): confirmed and when, or not retained and
 * what the entity declared; who decided, to compliance alone (`by` is null to anyone else).
 */
export function regulatedSub(
  reg: NonNullable<EntityRecord['holder']['regulated']>,
  w: Words,
): string {
  const { say } = w
  const by = reg.by ? say('bo.er.reg.by', { who: reg.by }) : ''
  if (reg.decision === 'confirmed') {
    if (!reg.at) return say('bo.er.reg.confirmed.fixed')
    return [say('bo.er.reg.confirmed', { date: w.date(reg.at) }), by].filter(Boolean).join(' ')
  }
  if (reg.decision === 'not_retained') {
    const what = sayOr(say, `bo.er.reg.${reg.value}`, reg.value)
    const said = reg.at
      ? say('bo.er.reg.not_retained.sub', { what, date: w.date(reg.at) })
      : say('bo.er.reg.not_retained.sub.undated', { what })
    return [said, by].filter(Boolean).join(', ')
  }
  return say(`bo.er.reg.${reg.decision}`)
}

/**
 * The head of BO-33 (D3 v92 `BO-33-entite`, v226 `-etats` 1, 2, 4, 5): the entity's name and its
 * file's badge, then its facts. A company of a household reads « Foyer » and its firm in place of
 * the group and the 1vest contact.
 */
export function EntityHead({
  record,
  w,
  groupHref,
}: {
  record: EntityRecord
  w: Words
  groupHref: (id: string) => string | null
}) {
  const { say, locale } = w
  const { holder, file, screening } = record
  const status = file?.status ?? null
  const fileLine = fileFact(file, w)
  const screen = screening ? screeningFact(screening, file?.id ?? null, w) : null
  const due = status === 'update_due'
  const late = !due && file?.nextReviewAt ? file.nextReviewAt.slice(0, 10) < today() : false
  const sig = holder.signature
  const reads = readsFile(record)
  // D3 v239 7: to sales and administrators, the form and the seat as declared.
  const declared = reads ? undefined : say('bo.er.id.declared.tag')
  const household = holder.household
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{holder.name}</h2>
        {status && (
          <Badge tone={BADGE_TONE[status] ?? 'plain'}>
            {sayOr(say, `bo.er.badge.${status}`, status)}
          </Badge>
        )}
      </div>
      <dl className="iv-facts bo33-facts">
        <Fact
          label={say('bo.er.f.form')}
          value={holder.legalForm ?? say('bo.er.none')}
          sub={declared}
        />
        <Fact
          label={say('bo.er.f.seat')}
          value={seatOf(holder.seat, locale) || say('bo.er.none')}
          sub={declared}
        />
        {holder.group && (
          <Fact
            label={say('bo.er.f.group')}
            value={
              groupHref(holder.group.id) ? (
                <Link className="iv-link" href={groupHref(holder.group.id) as string}>
                  {holder.group.name}
                </Link>
              ) : (
                holder.group.name
              )
            }
          />
        )}
        {household && (
          <Fact
            label={say('bo.er.f.household')}
            value={say('bo.er.household.name', { name: household.name ?? holder.name })}
            sub={
              household.firm
                ? household.adviser
                  ? say('bo.er.household.by', { firm: household.firm, adviser: household.adviser })
                  : say('bo.er.household.by.firm', { firm: household.firm })
                : undefined
            }
          />
        )}
        {sig && (
          <Fact
            label={say('bo.er.f.signature')}
            value={sayOr(say, `bo.er.sig.${sig.rule}`, sig.rule)}
            sub={
              sig.rule === 'delegation'
                ? delegationSub(sig, w)
                : sayOr(say, `bo.er.sig.${sig.rule}.sub`, '')
            }
          />
        )}
        {reads && <Fact label={say('bo.er.f.file')} value={fileLine.value} sub={fileLine.sub} />}
        {/* D3 v226 1: a file not yet approved has no review to come; only « Dossier » changes. */}
        {file?.nextReviewAt && (
          <Fact
            label={say('bo.er.f.review')}
            value={
              late
                ? say('bo.er.review.late', { date: w.date(file.nextReviewAt) })
                : w.date(file.nextReviewAt)
            }
            sub={due ? say('bo.er.review.due') : undefined}
          />
        )}
        {screen && <Fact label={say('bo.er.f.screening')} value={screen.value} sub={screen.sub} />}
        <Fact
          label={say('bo.er.f.channel')}
          value={sayOr(say, `bo.channel.${holder.channel}`, holder.channel)}
          sub={
            household?.firm
              ? household.firm
              : holder.contact
                ? say('bo.er.channel.contact', { name: holder.contact.name })
                : undefined
          }
        />
        {holder.regulated && (
          <Fact
            label={say('bo.er.f.regulated')}
            value={
              holder.regulated.decision === 'not_retained'
                ? say('bo.er.reg.not_retained')
                : sayOr(say, `bo.er.reg.${holder.regulated.value}`, holder.regulated.value)
            }
            sub={regulatedSub(holder.regulated, w)}
          />
        )}
        {holder.category && (
          <Fact
            label={say('bo.er.f.category')}
            value={sayOr(say, `bo.cat.class.${holder.category.value}`, holder.category.value)}
            sub={
              holder.category.at
                ? say('bo.er.category.at', { date: w.date(holder.category.at) })
                : undefined
            }
          />
        )}
      </dl>
    </div>
  )
}

/** « Identité » (D3 v92; v226 2): the register's values, or the declared ones and why. */
function Identity({ record, w }: { record: EntityRecord; w: Words }) {
  const { say, locale } = w
  const id = record.identity
  const declared = id.source !== 'register'
  const tag = declared ? <span className="bo-sub">{say('bo.er.id.declared.tag')}</span> : null
  const reads = readsFile(record)
  const officers = id.officers.map((o) =>
    // A role the register names otherwise (`other`) has no label: the name alone.
    [o.name, sayOr(say, `inv.vehicle.role.${o.role}.${o.civility === 'Mme' ? 'f' : 'm'}`, '')]
      .filter(Boolean)
      .join(', '),
  )
  return (
    <section className="iv-box" aria-labelledby="bo33-id">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo33-id">
          {say('bo.er.id.title')}
        </h2>
        {id.source === 'register' && id.consultedAt && (
          <span className="iv-muted">
            {say('bo.er.id.register', { date: w.date(id.consultedAt) })}
          </span>
        )}
        {/* D3 v239 1 and 7: the declaration, and when the register is read, to whom reads it. */}
        {id.source === 'declared' && (
          <span className="iv-muted">
            {say(reads ? 'bo.er.id.declared' : 'bo.er.id.declared.short')}
          </span>
        )}
      </div>
      {id.source === 'not_found' && (
        <p className="bo-sub bo33-why">
          <Badge tone="warning">{say('bo.er.id.not_found')}</Badge> {say('bo.er.id.not_found.text')}
        </p>
      )}
      <dl className="iv-kv">
        <dt>{say('bo.er.id.name')}</dt>
        <dd>
          {id.legalName ?? record.holder.name}
          {tag}
        </dd>
        {id.legalForm && (
          <>
            <dt>{say('bo.er.id.form')}</dt>
            <dd>
              {id.legalForm}
              {tag}
            </dd>
          </>
        )}
        {id.seat && (
          <>
            <dt>{say('bo.er.id.seat')}</dt>
            <dd>
              {seatOf(id.seat, locale)}
              {tag}
            </dd>
          </>
        )}
        {reads && declared && id.registrationNumber && (
          <>
            <dt>
              {say(id.source === 'not_found' ? 'bo.er.id.number' : 'bo.er.id.number.declared')}
            </dt>
            <dd>
              {grouped(id.registrationNumber)}
              {tag}
            </dd>
          </>
        )}
        {id.shareCapital !== null && (
          <>
            <dt>{say('bo.er.id.capital')}</dt>
            <dd>{w.money(id.shareCapital)}</dd>
          </>
        )}
        {officers.length > 0 && (
          <>
            <dt>{say('bo.er.id.officers')}</dt>
            <dd>
              {officers.map((o, i) => (
                <span key={o} className="bo33-line">
                  {i > 0 && <br />}
                  {o}
                </span>
              ))}
            </dd>
          </>
        )}
        {id.beneficialOwners.length > 0 && (
          <>
            <dt>{say('bo.er.id.owners')}</dt>
            <dd>
              {id.beneficialOwners.join(', ')}
              <span className="bo-sub">{say('bo.er.id.rbe')}</span>
            </dd>
          </>
        )}
      </dl>
    </section>
  )
}

/** « 2 liens proposés et 1 déclaré par le client » (D3 v226 1): what waits for compliance. */
export function pendingWhat(proposed: number, declared: number, say: Words['say']) {
  const count = (key: string, n: number) => (n === 1 ? say(`${key}.one`) : say(key, { n }))
  if (proposed === 0) return count('bo.er.own.pending.declared.alone', declared)
  if (declared === 0) return count('bo.er.own.pending.proposed', proposed)
  return say('bo.er.own.pending.and', {
    a: count('bo.er.own.pending.proposed', proposed),
    b: count('bo.er.own.pending.declared', declared),
  })
}

/** « Détention et contrôle »: the validated graph; while it waits, the count; else, empty (v226 1). */
function Ownership({
  record,
  w,
  compliance,
}: {
  record: EntityRecord
  w: Words
  compliance: boolean
}) {
  const { say, locale } = w
  const o = record.ownership
  if (o.state === 'validated') {
    const drawn = drawing(o.view, say, locale, (c) => countryOf(c, locale))
    const records = new Map(o.view.nodes.map((n) => [n.id, n.holderId]))
    // « Chaque élément ouvre sa fiche » (v92): a holder's record; a person who is none, the row.
    const nodes = drawn.nodes.map((n) => {
      const holderId = n.id === o.view.subject ? null : records.get(n.id)
      return holderId ? { ...n, href: `/investisseurs/${holderId}` } : n
    })
    const edges = drawn.edges
    return (
      <EntityGraph
        label={say('bo.er.own.label', { name: record.holder.name })}
        nodes={nodes}
        edges={edges}
        subject={o.view.subject}
        title={say('bo.er.own.title')}
        read={
          o.validatedAt
            ? say('bo.er.own.read', { date: w.date(o.validatedAt) })
            : say('bo.er.own.read.undated')
        }
        legend={say('bo.own.legend')}
        zoomIn={say('bo.own.zoom.in')}
        zoomOut={say('bo.own.zoom.out')}
        locale={locale}
      />
    )
  }
  if (o.state === 'hidden') return null
  if (o.state === 'pending') {
    const n = o.proposed + o.declared
    return (
      <section className="iv-box" aria-labelledby="bo33-own">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo33-own">
            {say('bo.er.own.title')}
          </h2>
          <Badge tone="warning">{say('bo.er.own.pending')}</Badge>
        </div>
        <p className="bo33-plain">
          {say(n === 1 ? 'bo.er.own.pending.text.one' : 'bo.er.own.pending.text', {
            what: pendingWhat(o.proposed, o.declared, say),
          })}
        </p>
        <p className="bo-sub">
          {say('bo.er.own.pending.where')}
          {/* BO-42 is compliance's: the link to the entity's file is theirs (D3 v226 1). */}
          {compliance && record.file && (
            <>
              {' '}
              <Link className="iv-link" href={`/conformite/entites/${record.file.id}`}>
                {say('bo.er.open.file')}
              </Link>
            </>
          )}
        </p>
      </section>
    )
  }
  return (
    <section className="iv-box" aria-labelledby="bo33-own">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo33-own">
          {say('bo.er.own.title')}
        </h2>
      </div>
      <EmptyState icon="graph" title={say('bo.er.own.empty')} headingLevel="h3">
        {say('bo.er.own.empty.text')}
      </EmptyState>
    </section>
  )
}

/** One person's cells (D3 v92 « Personnes et rôles »): link, access, powers, each a line and a sub. */
export function personCells(p: EntityRecordPerson, w: Words) {
  const { say, locale } = w
  const g = p.civility === 'Mme' ? 'f' : 'm'
  const fns = p.functions.map((r) => sayOr(say, `inv.vehicle.role.${r}.${g}`, r))
  if (p.representative) {
    fns.push(say(g === 'f' ? 'bo.er.people.representative.f' : 'bo.er.people.representative'))
  }
  const owner = p.owner
    ? p.owner.shareBp !== null
      ? say(g === 'f' ? 'bo.er.people.owner.f' : 'bo.er.people.owner', {
          pct: percentOf(p.owner.shareBp, locale),
        })
      : say(g === 'f' ? 'bo.er.people.owner.nopct.f' : 'bo.er.people.owner.nopct')
    : null
  const role = capital(fns.join(', ')) || p.position || null
  const link = role
    ? { value: role, sub: owner }
    : owner
      ? { value: owner, sub: p.owner?.via ? say('bo.er.people.via', { name: p.owner.via }) : null }
      : { value: null, sub: null }
  const access = p.access.map((a) => ({
    scope: a.scope,
    reference: a.reference,
    role: a.role,
    value:
      a.scope === 'subscription'
        ? a.reference
          ? say('bo.er.people.scope.subscription', { ref: a.reference })
          : say('bo.er.people.scope.subscription.noref')
        : say(`bo.er.people.scope.${a.scope}`),
    sub: a.endsAt
      ? say('bo.er.people.until', {
          role: sayOr(say, `bo.er.people.role.${a.role}`, a.role),
          date: w.date(a.endsAt),
        })
      : sayOr(say, `bo.er.people.role.${a.role}`, a.role),
  }))
  // `core` serves only the powers compliance accepted.
  const powers = p.powers?.validatedAt
    ? {
        value: say('bo.er.people.powers'),
        sub: p.powers.document
          ? say('bo.er.people.powers.on', {
              date: w.date(p.powers.validatedAt),
              doc: p.powers.document,
            })
          : say('bo.er.people.powers.at', { date: w.date(p.powers.validatedAt) }),
      }
    : null
  return { link, access, powers }
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="iv-muted">{children}</span>
}

/** « Personnes et rôles »: a table from 600 px, cards under it (D3 v174 `BO-33-entite-390`). */
function People({
  people,
  powersRead,
  w,
}: {
  people: EntityRecordPerson[]
  /** Sales and administrators do not read the powers: no column rather than a false « Sans objet ». */
  powersRead: boolean
  w: Words
}) {
  const { say } = w
  const rows = people.map((p) => ({ p, ...personCells(p, w) }))
  const none = say('bo.er.people.no_account')
  const moot = say('bo.er.people.powers.none')
  return (
    <>
      <Region cls="iv-datatable-wrap bo33-wide" by="bo33-pers">
        <table className="iv-datatable iv-datatable--compact">
          <caption id="bo33-pers">
            {say('bo.er.people.caption')}
            <small>
              {say(powersRead ? 'bo.er.people.sub' : 'bo.er.people.sub.team', {
                date: w.date(new Date().toISOString()),
              })}
            </small>
          </caption>
          <thead>
            <tr>
              <th scope="col">{say('bo.er.people.col.person')}</th>
              <th scope="col">
                {say(powersRead ? 'bo.er.people.col.link' : 'bo.er.people.col.function')}
              </th>
              <th scope="col">{say('bo.er.people.col.access')}</th>
              {powersRead && <th scope="col">{say('bo.er.people.col.powers')}</th>}
            </tr>
          </thead>
          <tbody>
            {/* D3 v239 5: the table keeps its caption and columns, the kit's empty state under. */}
            {rows.length === 0 && (
              <tr>
                <td colSpan={powersRead ? 4 : 3}>
                  <EmptyState icon="group" title={say('bo.er.people.empty')} headingLevel="h3">
                    {say('bo.er.people.empty.text')}
                  </EmptyState>
                </td>
              </tr>
            )}
            {rows.map(({ p, link, access, powers }) => (
              <tr key={p.personId} id={`bo33-p-${p.personId}`} tabIndex={-1}>
                <td>
                  <b>{p.name}</b>
                </td>
                <td>
                  {link.value ?? <Muted>{say('bo.rec.dash')}</Muted>}
                  {link.sub && <small>{link.sub}</small>}
                </td>
                <td>
                  {access.length === 0 ? (
                    <Muted>{none}</Muted>
                  ) : (
                    access.map((a) => (
                      <span key={`${a.scope}-${a.reference}-${a.role}`} className="bo33-line">
                        {a.value}
                        <small>{a.sub}</small>
                      </span>
                    ))
                  )}
                </td>
                {powersRead && (
                  <td>
                    {powers ? (
                      <>
                        {powers.value}
                        {powers.sub && <small>{powers.sub}</small>}
                      </>
                    ) : (
                      <Muted>{moot}</Muted>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Region>
      <div className="bo33-phone">
        {rows.length > 0 && (
          <h2 className="bo-fgroup">{say('bo.er.people.phone', { n: rows.length })}</h2>
        )}
        {rows.length === 0 && (
          <EmptyState icon="group" title={say('bo.er.people.empty')} headingLevel="h3" box>
            {say('bo.er.people.empty.text')}
          </EmptyState>
        )}
        <ul
          className="bo-flist"
          aria-label={say('bo.er.people.caption')}
          hidden={rows.length === 0}
        >
          {rows.map(({ p, link, access, powers }) => (
            <li key={p.personId} id={`bo33-pp-${p.personId}`} tabIndex={-1}>
              <b>{p.name}</b>
              {(link.value || link.sub) && (
                <small>{[link.value, link.sub].filter(Boolean).join(' · ')}</small>
              )}
              <dl className="bo-flist__kv">
                <div>
                  <dt>{say('bo.er.people.col.access')}</dt>
                  <dd>
                    {access.length === 0
                      ? none
                      : access.map((a) => (
                          <span key={`${a.scope}-${a.reference}-${a.role}`} className="bo33-line">
                            {a.value}
                            <small>{a.sub}</small>
                          </span>
                        ))}
                  </dd>
                </div>
                {powersRead && (
                  <div>
                    <dt>{say('bo.er.people.col.powers')}</dt>
                    <dd>
                      {powers ? powers.value : moot}
                      {powers?.sub && <small>{powers.sub}</small>}
                    </dd>
                  </div>
                )}
              </dl>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

/** The household's card beside the synthesis (D3 v226 4), as BO-31's. */
export function HouseholdCard({ record, w }: { record: EntityRecord; w: Words }) {
  const { say } = w
  const h = record.holder.household
  if (!h) return null
  return (
    <section className="iv-box" aria-labelledby="bo33-hh">
      <div className="iv-box__head">
        <h3 className="iv-box__title" id="bo33-hh">
          {say('bo.er.household.name', { name: h.name ?? record.holder.name })}
        </h3>
      </div>
      <dl className="iv-kv iv-kv--stacked">
        {h.members.length > 0 && (
          <>
            <dt>{say('bo.er.household.members')}</dt>
            <dd>
              {h.members.map((m, i) => (
                <span key={m.holderId}>
                  {i > 0 && ', '}
                  <Link className="iv-link" href={`/investisseurs/${m.holderId}`}>
                    {m.name}
                  </Link>
                </span>
              ))}
            </dd>
          </>
        )}
        {h.companies.length > 0 && (
          <>
            <dt>{say('bo.er.household.companies')}</dt>
            <dd>{h.companies.join(', ')}</dd>
          </>
        )}
        {h.adviser && h.firm && (
          <>
            <dt>{say('bo.er.household.adviser')}</dt>
            <dd>{say('bo.er.household.adviser.value', { adviser: h.adviser, firm: h.firm })}</dd>
          </>
        )}
      </dl>
    </section>
  )
}

/** « Synthèse » of BO-33: identity, ownership, the note, the people (D3 v92). */
export function EntitySummary({
  record,
  w,
  compliance,
}: {
  record: EntityRecord
  w: Words
  compliance: boolean
}) {
  const { say } = w
  return (
    <div className="bo-stack">
      <Identity record={record} w={w} />
      <Ownership record={record} w={w} compliance={compliance} />
      {readsFile(record) && (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.er.own.note')}</span>
        </p>
      )}
      <People people={record.people} powersRead={readsFile(record)} w={w} />
      {!readsFile(record) && (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.er.people.who.reads')}</span>
        </p>
      )}
    </div>
  )
}
