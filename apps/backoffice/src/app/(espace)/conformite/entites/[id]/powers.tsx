import { Badge, Button, Disclosure, Icon, Select, TextArea } from '@1vest/ui'
import Link from 'next/link'
import {
  genderOfCivility,
  type Powers,
  powersState,
  roleWords,
  ruleWords,
  type Signatory,
  unmetWords,
} from '../../../../../lib/powers'
import type { Words } from '../../../../../lib/say'
import { one, type Query } from '../../../_parts/frame'
import { UrlPanel } from '../../../_parts/overlay'
import { Region } from '../../../_parts/region'
import { ownershipAction } from './actions'
import { Gesture, Opens, panelHref } from './ownership'
import './powers.css'
import { ReportedMark } from './person-reports'

type Who = (user: { id: string; name: string | null } | null) => string

/** A document's piece of the file (requirement), by the document's id. */
type Pieces = ReadonlyMap<string, string>

/** BO-24 from the file: « Demander un élément », « Demander un document » (v216 states 4 to 8). */
const askHref = (fileId: string) => `/conformite/dossiers/${fileId}/demande`

/**
 * A document behind a power (v216: its title a link): opened as a piece of the file in « Pièces »
 * when it is one, else its title alone.
 */
function DocumentCell({
  s,
  fileId,
  piece,
  w,
}: {
  s: Signatory
  fileId: string
  piece: Pieces
  w: Words
}) {
  // A representative the team declared with no piece: « Sans pièce » (D3 v228 1).
  if (!s.document)
    return (
      <span className="iv-muted">{w.say(s.declared ? 'bo.pow.nopiece' : 'bo.pow.nodocument')}</span>
    )
  const requirement = piece.get(s.document.documentId)
  const page = s.document.page ? (
    <span className="bo-sub">{w.say('bo.pow.page', { page: s.document.page })}</span>
  ) : null
  if (!requirement)
    return (
      <>
        <span>{s.document.title}</span>
        {page}
      </>
    )
  return (
    <>
      <Link
        className="iv-link"
        href={`/conformite/dossiers/${fileId}?onglet=pieces&piece=${requirement}`}
      >
        {s.document.title}
      </Link>
      {page}
    </>
  )
}

/**
 * Who declared a representative and when (D3 v228): in full with their part of the team while it
 * waits, « Corrigée par … » once corrected; once decided, where it came from.
 */
function declaredLine(s: Signatory, w: Words): string | null {
  const d = s.declared
  if (!d) return null
  const name = d.by?.name ?? ''
  if (s.decision === 'to_decide') {
    if (d.corrected)
      return w.say('bo.pow.declared.corrected', {
        who: d.corrected.by?.name ?? name,
        at: w.dateTime(d.corrected.at),
      })
    const role = d.by?.role === 'preparer' || d.by?.role === 'signatory' ? d.by.role : 'other'
    return w.say(`bo.pow.declared.by.${role}`, { who: name, at: w.dateTime(d.at) })
  }
  if (s.decision === 'accepted')
    return d.corrected
      ? w.say('bo.pow.declared.history.corrected', {
          who: name,
          date: w.date(d.at),
          on: w.date(d.corrected.at),
        })
      : w.say('bo.pow.declared.history', { who: name, date: w.date(d.at) })
  return null
}

/** « Avant la correction »: the piece and the refusal of the version the team corrected (v228 3). */
function BeforeCorrection({ s, who, w }: { s: Signatory; who: Who; w: Words }) {
  const before = s.declared?.corrected?.before
  if (!before || s.decision !== 'to_decide') return null
  const doc = before.document
  const title = doc
    ? w.say('bo.pow.panel.document', { title: doc.title, date: w.date(doc.date) })
    : null
  return (
    <Disclosure summary={w.say('bo.own.beforeCorrection')}>
      <p>
        {title
          ? w.say(before.page ? 'bo.pow.before.piece.page' : 'bo.pow.before.piece', {
              piece: `${title.charAt(0).toLowerCase()}${title.slice(1)}`,
              page: before.page ?? '',
            })
          : w.say('bo.pow.before.nopiece')}{' '}
        {before.refusedAt &&
          w.say('bo.pow.before.refused', {
            who: who(before.refusedBy ?? null),
            date: w.date(before.refusedAt),
            reason: before.reason ?? '',
          })}
      </p>
    </Disclosure>
  )
}

/** The decision of one power, told in its cell (v216 states 1, 2, 9 and 10). */
function DecisionCell({
  p,
  s,
  fileId,
  ended,
  who,
  w,
}: {
  p: Powers
  s: Signatory
  fileId: string
  ended: boolean
  who: Who
  w: Words
}) {
  const { say } = w
  const at = { who: who(s.decidedBy), date: w.date(s.decidedAt) }
  // « Annuler », without a reason, while the file is in review; never on a representative
  // compliance added in block 1, corrected there (v216 state 10).
  const cancel =
    p.decidable && !s.addedInBlock1 ? (
      <Gesture
        fileId={fileId}
        action="cancel_power_decision"
        field="linkId"
        value={s.linkId}
        label={say('bo.own.cancel')}
        variant="tertiary"
      />
    ) : null
  // Added in block 1 with its piece (v216 state 10): corrected there, by block 1's « Retirer ».
  const added = s.addedInBlock1 ? (
    <span className="bo-sub">
      {say('bo.pow.block1')}
      {p.decidable && (
        <>
          {' '}
          <Link className="iv-link" href={panelHref(fileId, `retirer=${s.linkId}`)} scroll={false}>
            {say('bo.pow.block1.fix')}
          </Link>
        </>
      )}
    </span>
  ) : null
  // A representative the team declared (D3 v228): « Acceptée », « Refusée …, chez le client »,
  // said of the declaration; the line keeps where it came from.
  const team = Boolean(s.declared)
  const origin = declaredLine(s, w)
  if (s.decision === 'accepted') {
    return (
      <>
        <span className="bo-row">
          <Icon name="check-circle" />
          <span>
            {say(
              p.decidable
                ? team
                  ? 'bo.pow.declared.accepted'
                  : 'bo.pow.accepted'
                : team
                  ? 'bo.pow.declared.accepted.ended'
                  : 'bo.pow.accepted.ended',
              at,
            )}
          </span>
          {cancel}
        </span>
        {origin && <span className="bo-sub">{origin}</span>}
        {added}
      </>
    )
  }
  if (s.decision === 'refused') {
    const client = team && s.declared?.withClient
    return (
      <>
        <span className="bo-row">
          {/* The team's declaration refused: the error mark (D3 v228 2). */}
          <Icon name={client ? 'error' : 'remove'} />
          <span>
            {say(
              client
                ? p.decidable
                  ? 'bo.pow.declared.refused.client'
                  : 'bo.pow.declared.refused.client.ended'
                : p.decidable
                  ? 'bo.pow.refused'
                  : 'bo.pow.refused.ended',
              at,
            )}
          </span>
          {cancel}
        </span>
        {s.reason && (
          <span className="bo-sub">
            {say(team ? 'bo.pow.reason.quoted' : 'bo.pow.reason', { reason: s.reason })}
          </span>
        )}
        {added}
      </>
    )
  }
  // To decide: « Accepter » sends at once when a document stands behind the power; without one
  // it opens the panel that attaches a piece of the file (v216 state 4). Out of review, it says
  // it was left undecided (state 9).
  const c = s.cancelled
  return (
    <>
      {origin && <span className="bo-sub">{origin}</span>}
      {p.decidable ? (
        <span className="bo-row">
          {s.document ? (
            <Gesture
              fileId={fileId}
              action="accept_power"
              field="linkId"
              value={s.linkId}
              label={say('bo.pow.accept')}
            />
          ) : (
            <Opens
              href={panelHref(fileId, `accepter-pouvoir=${s.linkId}`)}
              label={say('bo.pow.accept')}
            />
          )}
          <Opens
            href={panelHref(fileId, `refuser-pouvoir=${s.linkId}`)}
            label={say('bo.pow.refuse')}
          />
        </span>
      ) : (
        ended && (
          <span className="bo-row">
            <Icon name="clock" />
            <span>{say('bo.pow.undecided')}</span>
          </span>
        )
      )}
      {c && (
        <span className="bo-sub">
          {say(`bo.pow.cancelled.${c.decision}`, {
            date: w.date(c.decidedAt),
            by: who(c.by),
            on: w.date(c.at),
          })}
        </span>
      )}
      <BeforeCorrection s={s} who={who} w={w} />
      {added}
    </>
  )
}

/**
 * BO-42 « 4. Pouvoirs » (D3 v174 `BO-42-entite`, v216 `BO-42-pouvoirs-etats`): the entity's
 * signature rule, its justification, and each signatory's power, accepted or refused by
 * compliance. Only an accepted power lets its holder sign for the entity (BO-34 rule 2).
 */
export function PowersBlock({
  powers: p,
  fileId,
  piece,
  ended,
  who,
  marks,
  w,
}: {
  powers: Powers
  fileId: string
  /** The file's pieces by their document: where a power's document opens. */
  piece: Pieces
  /** The review ended (approved or rejected): what was left undecided says so (v216 state 9). */
  ended: boolean
  who: Who
  /** The open reports on people's cards, by person (D3 v221 state 2). */
  marks?: ReadonlyMap<string, string>
  w: Words
}) {
  const { say } = w
  const state = powersState(p)
  // People, never links: one officer with two powers is one signatory (as `core` counts).
  const accepted = new Set(
    p.signatories.filter((s) => s.decision === 'accepted').map((s) => s.personId),
  ).size
  // « Personne ne peut signer pour l'entité. » once everything is decided (v216 state 8).
  const unmet =
    p.decidable && state.badge === 'unmet'
      ? unmetWords({ rule: p.rule, accepted }, w, 'banner')
      : null
  return (
    <section className="iv-box" aria-labelledby="bo42-s4">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo42-s4">
          {say('bo.pow.title')}
        </h2>
        {state.badge === 'done' && (
          <span className="iv-muted bo-right">
            {say(`bo.pow.accepted.count.${state.accepted === 1 ? 'one' : 'many'}`, {
              n: state.accepted,
            })}
          </span>
        )}
        {state.badge === 'client' && (
          <span className="iv-muted bo-right">
            {say(`bo.pow.accepted.count.${state.accepted === 1 ? 'one' : 'many'}`, {
              n: state.accepted,
            })}
          </span>
        )}
        {state.badge === 'toDecide' && (
          <Badge tone="warning">{say('bo.pow.badge.toDecide', { n: state.n })}</Badge>
        )}
        {/* « 1 chez le client », information, never « Fait » (D3 v228 2). */}
        {((state.badge === 'toDecide' && state.client > 0) || state.badge === 'client') && (
          <Badge tone="info">
            {say('bo.own.declarations.client', {
              n: String(state.badge === 'client' ? state.n : state.client),
            })}
          </Badge>
        )}
        {state.badge === 'empty' && <Badge tone="warning">{say('bo.pow.badge.empty')}</Badge>}
        {state.badge === 'unmet' && <Badge tone="warning">{say('bo.pow.badge.unmet')}</Badge>}
        {state.badge === 'done' && <Badge tone="success">{say('bo.own.done')}</Badge>}
      </div>
      <dl className="iv-kv">
        <dt>{say('bo.pow.rule')}</dt>
        <dd>{ruleWords(p, w)}</dd>
        <dt>{say('bo.pow.source')}</dt>
        {p.ruleSource ? (
          <dd>
            {say(p.ruleSource.reference ? 'bo.pow.source.at' : 'bo.pow.source.doc', {
              title: p.ruleSource.title,
              reference: p.ruleSource.reference ?? '',
            })}{' '}
            <a
              aria-haspopup="dialog"
              className="iv-link"
              href={`/piece/${encodeURIComponent(p.ruleSource.documentId)}`}
            >
              {say('bo.pow.source.open')}
            </a>
          </dd>
        ) : (
          <dd>
            {/* No justification (v216 state 5): said, with the way to ask for one. */}
            <span className="iv-muted">{say('bo.pow.source.none')}</span>
            {p.signatories.length > 0 && (
              <>
                <span className="bo-sub">{say('bo.pow.source.hint')}</span>
                {/* One « Demander un élément »: the banner of state 8 carries its own. */}
                {p.decidable && !unmet && (
                  <span className="bo-row bo-pow-ask">
                    <Link
                      className="iv-button iv-button--secondary iv-button--sm"
                      href={askHref(fileId)}
                    >
                      {say('bo.pow.ask')}
                    </Link>
                  </span>
                )}
              </>
            )}
          </dd>
        )}
      </dl>
      <Region cls="iv-datatable-wrap bo-pow-table" by="bo42-pow">
        <table className="iv-datatable iv-datatable--compact iv-datatable--dense">
          <caption id="bo42-pow">
            {say('bo.pow.caption')}
            <small>{say('bo.pow.caption.sub')}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" className="bo-pow-who">
                {say('bo.pow.col.signatory')}
              </th>
              <th scope="col">{say('bo.pow.col.document')}</th>
              <th scope="col" className="bo-pow-decision">
                {say('bo.pow.col.decision')}
              </th>
            </tr>
          </thead>
          <tbody>
            {p.signatories.length === 0 && (
              <tr>
                <td colSpan={3}>
                  <div className="iv-empty bo-pow-empty">
                    <p className="iv-empty__title">
                      <b>{say('bo.pow.empty.title')}</b>
                    </p>
                    <p className="bo-sub">{say('bo.pow.empty')}</p>
                    {p.decidable && (
                      <Link
                        className="iv-button iv-button--secondary iv-button--sm"
                        href={askHref(fileId)}
                      >
                        {say('bo.pow.ask')}
                      </Link>
                    )}
                  </div>
                </td>
              </tr>
            )}
            {p.signatories.map((s) => (
              <tr key={s.linkId}>
                <td>
                  <b>{s.name}</b>
                  <span className="bo-sub">{roleWords(s, w)}</span>
                  {/* « Déclaré par le client » until accepted (D3 v228): the team's icon, as v224. */}
                  {s.declared && s.decision !== 'accepted' && (
                    <Badge tone="info">
                      <Icon name="group" />
                      {say('bo.own.card.declared')}
                    </Badge>
                  )}
                  <ReportedMark reportId={marks?.get(s.personId)} w={w} />
                </td>
                <td>
                  <DocumentCell s={s} fileId={fileId} piece={piece} w={w} />
                  {s.delegate && p.limit !== null && (
                    <span className="bo-sub">
                      {say(`bo.pow.limit.${genderOfCivility(s.civility)}`, {
                        limit: w.money(p.limit, 'EUR', 0),
                      })}
                    </span>
                  )}
                </td>
                <td>
                  <DecisionCell p={p} s={s} fileId={fileId} ended={ended} who={who} w={w} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Region>
      {unmet && (
        <>
          <div className="iv-banner iv-banner--warning bo-pow-banner" role="note">
            <Icon name="warning" />
            <div className="iv-banner__body">
              <b>{say('bo.pow.unmet.title')}</b> {unmet}
            </div>
          </div>
          <div className="iv-box__foot">
            <Link className="iv-button iv-button--secondary iv-button--sm" href={askHref(fileId)}>
              {say('bo.pow.ask')}
            </Link>
          </div>
        </>
      )}
    </section>
  )
}

/**
 * « Représentante légale », lower case after the name (« Aurélie Montclar, représentante … »);
 * a representative the team declared: « Ombeline Castérac, déclarée par l'équipe » (D3 v228).
 */
const subOf = (s: Signatory, w: Words) => {
  const g = genderOfCivility(s.civility)
  if (s.declared) return w.say(`bo.pow.panel.sub.declared.${g}`, { name: s.name })
  return w.say('bo.pow.panel.sub', {
    name: s.name,
    role: w.say(`bo.pow.role.lower.${s.role}.${g}`),
  })
}

/** The panels' title: the power, or the representative the team declared (D3 v228). */
const titleOf = (s: Signatory, gesture: 'accept' | 'refuse', w: Words) =>
  w.say(s.declared ? `bo.pow.panel.${gesture}.title.declared` : `bo.pow.panel.${gesture}.title`)

/**
 * Block 4's panels (v216 states 1 and 4), the kit's side panel without its scrim, opened by the
 * page's address: « Refuser le pouvoir » (`?refuser-pouvoir=`), and « Accepter le pouvoir »
 * (`?accepter-pouvoir=`) for a power with no document. None out of review.
 */
export function PowersPanels({
  powers: p,
  query,
  fileId,
  name,
  w,
}: {
  powers: Powers
  query: Awaited<Query>
  fileId: string
  /** The entity's name: « Les pièces acceptées du dossier de Corbélie Participations SAS. » */
  name: string
  w: Words
}) {
  if (!p.decidable) return null
  const { say, locale } = w
  const base = `/conformite/entites/${fileId}`
  const find = (id: string | undefined) =>
    id
      ? p.signatories.find(
          // A representative added in block 1 is decided here only while it waits, with no
          // piece chosen there (v216 state 10: « il arrive à décider, comme l'état 4 »).
          (s) => s.linkId === id && (!s.addedInBlock1 || s.decision === 'to_decide'),
        )
      : undefined
  const refusing = find(one(query['refuser-pouvoir']))
  if (refusing && refusing.decision !== 'refused') {
    const back = `${base}?refuser-pouvoir=${refusing.linkId}`
    return (
      <UrlPanel
        close={base}
        title={titleOf(refusing, 'refuse', w)}
        sub={subOf(refusing, w)}
        form="bo42-refuse-power"
        submit={say('bo.pow.refuse')}
        needs={['reason']}
        clear
        locale={locale}
      >
        <form id="bo42-refuse-power" action={ownershipAction} className="bo-stack bo-stack--lg">
          <input type="hidden" name="file" value={fileId} />
          <input type="hidden" name="action" value="refuse_power" />
          <input type="hidden" name="linkId" value={refusing.linkId} />
          <input type="hidden" name="back" value={back} />
          {refusing.declared ? (
            // The declaration recalled (D3 v228 2): its piece and page, who declared it, when.
            <dl className="iv-kv iv-kv--stacked">
              <dt>{say('bo.pow.panel.piece.short')}</dt>
              <dd>
                {refusing.document
                  ? say(
                      refusing.document.page
                        ? 'bo.pow.panel.document.page'
                        : 'bo.pow.panel.document',
                      {
                        title: refusing.document.title,
                        date: w.date(refusing.document.date),
                        page: refusing.document.page ?? '',
                      },
                    )
                  : say('bo.pow.nopiece')}
              </dd>
              <dt>{say('bo.pow.panel.declared.term')}</dt>
              <dd>
                {say('bo.pow.panel.declared', {
                  who: refusing.declared.by?.name ?? '',
                  date: w.date(refusing.declared.at),
                })}
              </dd>
            </dl>
          ) : (
            <dl className="iv-kv iv-kv--stacked">
              <dt>{say('bo.pow.col.document')}</dt>
              <dd>
                {refusing.document
                  ? say('bo.pow.panel.document', {
                      title: refusing.document.title,
                      date: w.date(refusing.document.date),
                    })
                  : say('bo.pow.nodocument')}
              </dd>
              <dt>{say('bo.pow.panel.rule')}</dt>
              <dd>{ruleWords(p, w)}</dd>
            </dl>
          )}
          <TextArea
            name="reason"
            label={say('bo.own.panel.reason')}
            help={
              refusing.declared
                ? say('bo.pow.panel.reason.hint.declared', {
                    who: refusing.declared.by?.name ?? '',
                  })
                : say('bo.pow.panel.reason.hint')
            }
            required
            maxLength={2000}
            locale={locale}
          />
          <p className="iv-note">
            <Icon name="info" />
            <span>
              {say(
                refusing.declared
                  ? 'bo.pow.panel.refuse.note.declared'
                  : 'bo.pow.panel.refuse.note',
              )}
            </span>
          </p>
        </form>
      </UrlPanel>
    )
  }
  const accepting = find(one(query['accepter-pouvoir']))
  if (accepting && accepting.decision === 'to_decide' && !accepting.document) {
    const back = `${base}?accepter-pouvoir=${accepting.linkId}`
    if (p.pieces.length === 0) {
      // No piece to attach (v216 state 4, second panel): « Demander un document », and
      // « Accepter » held with its reason, never a click that ends in an error (#897).
      return (
        <UrlPanel
          close={base}
          title={titleOf(accepting, 'accept', w)}
          sub={subOf(accepting, w)}
          form="bo42-accept-power"
          clear
          actions={
            <div className="bo-actions">
              <Link className="iv-button iv-button--tertiary" href={base} scroll={false}>
                {say('bo.pow.panel.close')}
              </Link>
              <Button type="button" disabled aria-describedby="bo42-accept-why">
                {say('bo.pow.accept')}
              </Button>
              <span className="iv-sr" id="bo42-accept-why">
                {say('bo.pow.panel.accept.why')}
              </span>
            </div>
          }
          locale={locale}
        >
          <div className="bo-stack bo-stack--lg">
            <p className="iv-note">
              <Icon name="warning" />
              <span>{say('bo.pow.panel.accept.nopiece')}</span>
            </p>
            <div>
              <Link className="iv-button iv-button--secondary" href={askHref(fileId)}>
                {say('bo.pow.panel.askDocument')}
              </Link>
            </div>
          </div>
        </UrlPanel>
      )
    }
    return (
      <UrlPanel
        close={base}
        title={titleOf(accepting, 'accept', w)}
        sub={subOf(accepting, w)}
        form="bo42-accept-power"
        submit={say('bo.pow.accept')}
        needs={['documentId']}
        clear
        locale={locale}
      >
        <form id="bo42-accept-power" action={ownershipAction} className="bo-stack bo-stack--lg">
          <input type="hidden" name="file" value={fileId} />
          <input type="hidden" name="action" value="accept_power" />
          <input type="hidden" name="linkId" value={accepting.linkId} />
          <input type="hidden" name="back" value={back} />
          <p className="iv-note">
            <Icon name="info" />
            <span>
              {say(
                accepting.declared
                  ? 'bo.pow.panel.accept.note.declared'
                  : 'bo.pow.panel.accept.note',
              )}
            </span>
          </p>
          <Select
            name="documentId"
            label={say('bo.pow.panel.piece')}
            help={say('bo.pow.panel.piece.hint', { name })}
            options={p.pieces.map((d) => ({
              value: d.documentId,
              label: say('bo.pow.panel.document', { title: d.title, date: w.date(d.date) }),
            }))}
            defaultValue={p.pieces[0]?.documentId}
            required
            locale={locale}
          />
        </form>
      </UrlPanel>
    )
  }
  return null
}
