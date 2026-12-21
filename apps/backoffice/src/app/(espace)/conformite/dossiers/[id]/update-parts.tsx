import { AiTag, Gate, Icon, OwnerBadge } from '@1vest/ui'
import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'
import type { Block, InvestorFile, Requirement, Subscription } from '../../../../../lib/core'
import { short, type Words } from '../../../../../lib/say'
import {
  changedBlocks,
  countryName,
  sentUpdateOf,
  unchangedBlocks,
  updatePieces,
} from '../../../../../lib/update-review'
import { SubmitOnce } from '../../../_parts/client'
import { Region } from '../../../_parts/region'
import { fileAction } from '../../../actions'
import { pendingHits, ScreeningValue, toDecide } from './parts'
import { DeclaredChangeCard, ResidenceProofBox, ResidenceProofRow } from './residence-proof'

/**
 * BO-41 on an update the holder sent (D3 v172 `BO-41-mise-a-jour`): the head of the update, then
 * « Ce qui a changé »: the changed blocks before and after, each validated on its own; the
 * blocks confirmed unchanged; the pieces of the update.
 */

type Names = Map<string, { name: string; role: string }>

/** How a block's name agrees in French (« Coordonnées … saisies », « Statut … saisi »). */
const AGREE: Record<string, 'm' | 'f' | 'mp' | 'fp'> = {
  identity: 'f',
  contact: 'fp',
  tax_residence: 'f',
  wealth_and_source_of_funds: 'm',
  suitability: 'f',
  bank_details: 'fp',
  pep_status: 'm',
  beneficial_owners: 'mp',
}
const agree = (kind: string) => AGREE[kind] ?? 'm'

/**
 * What remains before the decision (D3 v100, v172): the screening's matches, the pieces to
 * check, the open requests, an entity's open register points and, on an update, its changed
 * blocks still to validate. The decision is locked while a match, a request, a point or a
 * changed block waits; a piece to check is
 * counted but decided in « Pièces ».
 */
export function reviewCounts(
  file: InvestorFile,
  open: { pending: number; pieces: number; requests: number },
) {
  const toValidate = sentUpdateOf(file) ? blocksToValidate(file) : 0
  // A screening owed since the last one failed is one action, and locks the decision (D3 v187
  // `BO-44-direct-etats` states 3 and 4).
  const owed = file.screeningOwed ? 1 : 0
  // An entity's register points still open (D3 v174 `BO-42-entite`, « Avant la décision »): each
  // one an action, closed in BO-42; the decision waits for them.
  const points = file.registers?.open ?? 0
  // Its « 5. Catégorie d'investisseur » still open (a declared status to decide, no class
  // retained): `core` refuses the approval until then, so the decision waits too (#889, #897).
  const category = file.review?.open.category ?? 0
  // Its « 1. Détention et contrôle » and « 2. Bénéficiaires effectifs » still open (a proposal of
  // the graph, a candidate owner undecided): refused by `core` likewise (#889).
  const ownership = file.review?.open.ownership ?? 0
  // Its « 4. Pouvoirs » (D3 v216): powers to decide, or a rule the accepted ones do not meet;
  // `core` refuses the approval likewise (409 `signature_rule_unmet`, #1054).
  const powers = file.review?.open.powers ?? 0
  const blocks = points + category + ownership + powers
  return {
    toValidate,
    owed,
    points,
    category,
    ownership,
    powers,
    actions: owed + blocks + open.pending + open.pieces + open.requests + toValidate,
    locked: owed + blocks + open.pending + open.requests + toValidate > 0,
  }
}

/** The head: the update, who sent it and when, the file still valid, what remains to do. */
export function UpdateHead({
  file,
  name,
  adviser,
  order,
  orderWords,
  reviewer,
  names,
  she,
  todo,
  w,
}: {
  file: InvestorFile
  name: string
  adviser: string | null
  order: Subscription | null
  /** « VCE 3, 30 000,00 € ». */
  orderWords: string
  /** Who started the review (`file.review_started`), if anyone. */
  reviewer: string | null
  names: Names
  she: boolean
  todo: ReactNode
  w: Words
}) {
  const { say, locale } = w
  const update = sentUpdateOf(file)
  if (!update) return null
  const f = (key: string) => (she ? `${key}.f` : key)
  const change = update.change
  const sameDay = change ? w.date(change.declaredOn) === w.date(update.since) : false
  const lead = change
    ? say(
        f(
          `bo.update.lead.${change.kind === 'country' ? 'country' : 'address'}${sameDay ? '.same' : ''}`,
        ),
        {
          date: w.date(update.since),
          country: countryName(change.residenceCountry, w),
          declared: w.date(change.declaredOn),
        },
      )
    : say('bo.update.lead', { date: w.date(update.since) })
  const mine =
    file.status === 'in_review' || pendingHits(file).length > 0
      ? ((w.me?.staffRoles as string[] | undefined)?.includes('compliance') ?? false)
      : false
  const who = file.status === 'in_review' ? whoOf(names, reviewer, w) : ''
  // The update's submission cleared the approval's columns: its date is the history's.
  const approvedAt = update.approvedAt ?? file.approvedAt
  // The latest run, and whether it ran when she sent the update (« à l'envoi de la mise à jour »).
  const run = [...(file.screening ?? [])].sort((a, b) => b.ranAt.localeCompare(a.ranAt))[0]
  const atSending =
    run &&
    Date.parse(run.ranAt) >= Date.parse(update.sentAt ?? update.since) - 60_000 &&
    run.trigger !== 'subscription'
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{name}</h2>
        <span className="iv-badge iv-badge--info">{say('bo.update.badge')}</span>
        {mine && <OwnerBadge owner="me" label="" icon="person" locale={locale} />}
      </div>
      <p className="bo-sub">{lead}</p>
      <div className="bo-cols bo-cols--2">
        <dl className="iv-kv">
          <dt>{say('bo.update.sent')}</dt>
          <dd>
            {say(f('bo.update.sent.value'), {
              date: w.date(update.sentAt),
              time: w.time(update.sentAt),
            })}
          </dd>
          {adviser && (
            <>
              <dt>{say('bo.file.adviser')}</dt>
              <dd>{adviser}</dd>
            </>
          )}
          {approvedAt && (
            <>
              <dt>{say('bo.update.approved')}</dt>
              <dd>
                {file.vigilanceLevel
                  ? say('bo.update.approved.value', {
                      date: w.date(approvedAt),
                      level: say(`bo.vigilance.${file.vigilanceLevel}`).toLocaleLowerCase(locale),
                      next: w.date(file.nextReviewAt),
                    })
                  : say('bo.update.approved.value.nolevel', {
                      date: w.date(approvedAt),
                      next: w.date(file.nextReviewAt),
                    })}
              </dd>
            </>
          )}
          <dt>{say('bo.file.order')}</dt>
          <dd>
            {order ? (
              <>
                <Link className="iv-link" href={`/souscriptions/${order.id}`}>
                  {order.reference}
                </Link>
                {orderWords && say('bo.file.order.words', { words: orderWords })}
              </>
            ) : (
              say('bo.update.order.none')
            )}
          </dd>
          <dt>{say('bo.file.screening')}</dt>
          <dd>
            {file.screening !== null && run && (
              <>
                {say(atSending ? 'bo.update.screening.sent' : 'bo.update.screening.on', {
                  date: w.date(run.ranAt),
                })}{' '}
              </>
            )}
            <ScreeningValue file={file} w={w} />
          </dd>
        </dl>
        <div className="iv-gates">
          <Gate
            name={say('bo.update.gate')}
            state={file.status === 'in_review' ? 'progress' : 'todo'}
            locale={locale}
            by={say('bo.gate.by.since', {
              team: who ? `${say('bo.owner.compliance')}, ${who}` : say('bo.owner.compliance'),
              date: w.date(file.updatedAt),
            })}
          />
          <Gate
            name={say('bo.update.gate.file')}
            state={approvedAt ? 'ok' : 'todo'}
            locale={locale}
            by={say(
              file.escalationState === 'restricted'
                ? 'bo.update.gate.file.restricted'
                : 'bo.update.gate.file.by',
            )}
          />
        </div>
      </div>
      {todo}
    </div>
  )
}

const whoOf = (names: Names, id: string | null | undefined, w: Words) => {
  if (!id) return ''
  const n = short(names.get(id)?.name)
  return id === w.me?.user.id ? w.say('bo.queue.you', { name: n }) : n
}

/** What the head's « Avant la décision » counts on an update: the blocks still to validate. */
export const blocksToValidate = (file: InvestorFile) =>
  file.blocks.filter((b) => b.status === 'pending_validation').length

/**
 * « Avant la décision » on an update (D3 v172): what remains, the pieces linked to « Pièces »;
 * once nothing remains, « Reste la décision. » and what was done, by whom and when.
 */
export function UpdateTodo({
  file,
  open,
  piecesHref,
  names,
  w,
}: {
  file: InvestorFile
  open: { pending: number; pieces: number; requests: number }
  piecesHref: string
  names: Names
  w: Words
}) {
  const { say } = w
  const { toValidate, owed, points, actions } = reviewCounts(file, open)
  if (actions === 0) {
    return (
      <p className="iv-todo bo-todo-sep">
        <Icon name="check-circle" className="iv-todo__icon" />
        <span>
          <b>{say('bo.update.todo.none')}</b> {doneText(file, names, w)}
        </span>
      </p>
    )
  }
  const parts: ReactNode[] = [
    owed > 0 && say('bo.file.todo.owed'),
    points > 0 && say(`bo.file.todo.points.${points === 1 ? 'one' : 'many'}`, { n: points }),
    toValidate > 0 &&
      say(toValidate === 1 ? 'bo.update.todo.blocks.one' : 'bo.update.todo.blocks.many', {
        n: toValidate,
      }),
    open.pieces > 0 && (
      <>
        {say(open.pieces === 1 ? 'bo.update.todo.pieces.one' : 'bo.update.todo.pieces.many', {
          n: open.pieces,
        })}{' '}
        <Link className="iv-link" href={piecesHref}>
          {say('bo.update.todo.pieces.link')}
        </Link>
      </>
    ),
    open.requests > 0 &&
      say(`bo.file.todo.requests.${open.requests === 1 ? 'one' : 'many'}`, { n: open.requests }),
    open.pending > 0 &&
      say(`bo.file.todo.hits.${open.pending === 1 ? 'one' : 'many'}`, { n: open.pending }),
  ].filter(Boolean)
  return (
    <p className="iv-todo bo-todo-sep">
      <Icon name="flag" className="iv-todo__icon" />
      <span>
        <b>{say(actions === 1 ? 'bo.update.todo.one' : 'bo.update.todo.many', { n: actions })}</b>{' '}
        {parts.map((p, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts keep their order.
          <Fragment key={i}>
            {i > 0 && ', '}
            {p}
          </Fragment>
        ))}
        {'.'}
      </span>
    </p>
  )
}

/** « Les 2 blocs modifiés sont validés et la pièce acceptée, par vous, le 12/11/2026. » */
function doneText(file: InvestorFile, names: Names, w: Words) {
  const { say } = w
  const blocks = file.blocks.filter(
    (b) => b.previous !== undefined && b.status !== 'pending_validation' && b.validatedAt,
  )
  if (blocks.length === 0) return ''
  const pieces = updatePieces(file).filter((r) => r.status === 'accepted' && r.decidedAt)
  const acts = [
    ...blocks.map((b) => ({ by: b.validatedBy ?? null, at: b.validatedAt as string })),
    ...pieces.map((r) => ({ by: r.decidedBy ?? null, at: r.decidedAt as string })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  const last = acts[0]
  const who = whoOf(names, last?.by, w)
  return [
    say(blocks.length === 1 ? 'bo.update.done.blocks.one' : 'bo.update.done.blocks.many', {
      n: blocks.length,
    }),
    pieces.length > 0
      ? say(pieces.length === 1 ? 'bo.update.done.pieces.one' : 'bo.update.done.pieces.many', {
          n: pieces.length,
        })
      : '',
    who && last ? say('bo.update.done.by', { name: who, date: w.date(last.at) }) : '.',
  ].join('')
}

/** « Téléphone et e-mail inchangés. »; one field, « Inchangé : Téléphone. » */
function sameText(fields: string[], w: Words) {
  if (fields.length === 0) return ''
  if (fields.length === 1) return w.say('bo.update.same', { fields: fields[0] ?? '' })
  // « E-mail » reads « e-mail » inside the sentence; an acronym (« IBAN ») keeps its case.
  const lower = (s: string) =>
    /^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLocaleLowerCase(w.locale) + s.slice(1)
  const [first, ...rest] = fields
  const last = rest.pop() as string
  const listed = [first, ...rest.map(lower)].join(', ') + w.say('bo.update.and') + lower(last)
  return w.say('bo.update.same.many', { fields: listed })
}

/** Who entered a changed block, who confirmed it, who validated it: the note under its table. */
function blockNote(
  block: Block,
  rows: { key: string }[],
  same: string[],
  read: boolean,
  names: Names,
  she: boolean,
  w: Words,
) {
  const { say } = w
  const f = (key: string) => (she ? `${key}.f` : key)
  const agr = agree(block.kind)
  const entered = say(`bo.update.entered.${agr}`)
  const by =
    block.source === 'holder'
      ? say(f(read ? 'bo.update.by.holder.read' : 'bo.update.by.holder'), {
          entered,
          date: w.date(block.createdAt),
        })
      : block.enteredByName
        ? say(f('bo.update.by.other'), {
            entered,
            name: block.enteredByName,
            date: w.date(block.createdAt),
          })
        : say(f('bo.update.by.unnamed'), { entered, date: w.date(block.createdAt) })
  // A new tax residence is confirmed with its self-certification signed (D3 v172).
  const signs = block.kind === 'tax_residence' && block.data.selfCertification === true
  const confirmed =
    block.source !== 'holder' && block.confirmedByHolderAt
      ? say(f('bo.update.by.confirmed'), {
          confirmed: say(`bo.update.${signs ? 'signed' : 'confirmed'}.${agr}`),
          date: w.date(block.confirmedByHolderAt),
          time: w.time(block.confirmedByHolderAt),
        })
      : ''
  const validated =
    block.status !== 'pending_validation' && block.validatedAt
      ? say('bo.update.by.validated', {
          validated: say(`bo.update.validated.${agr}`),
          name: whoOf(names, block.validatedBy, w),
          date: w.date(block.validatedAt),
        })
      : ''
  // Rule 9: the tax numbers shown are the demo's own.
  const fictitious = rows.some((r) => r.key === 'tins') ? say('bo.update.fictitious') : ''
  return [by, confirmed, validated, sameText(same, w), fictitious].filter(Boolean).join(' ')
}

const pieceTone = (status: string) =>
  status === 'accepted' || status === 'waived'
    ? 'success'
    : status === 'rejected' || status === 'expired'
      ? 'error'
      : 'warning'

/** « Facture d'énergie du 28/10/2026 », or « Signée dans son espace » for a self-certification. */
/** A self-certification signed in the holder's space, with no piece behind it. */
const signedInSpace = (r: Requirement) => r.kind === 'tax_self_certification' && !r.documentId

function pieceLine(r: Requirement, file: InvestorFile, w: Words) {
  if (signedInSpace(r)) {
    // D3 v181 `BO-41-mise-a-jour`: « Résidence fiscale en Belgique », what it certifies.
    const tax = file.blocks.find((b) => b.kind === 'tax_residence')?.data as
      | { residences?: { country?: unknown }[] }
      | undefined
    const countries = (Array.isArray(tax?.residences) ? tax.residences : [])
      .map((x) => countryName(x?.country, w))
      .filter(Boolean)
    return countries.length > 0
      ? w.say('bo.update.piece.residence', { country: countries.join(', ') })
      : ''
  }
  const facts = r.reading?.facts
  const type = facts?.type ? w.say(`bo.update.piece.type.${facts.type}`) : ''
  const date = facts?.documentDate ?? facts?.issuedOn ?? null
  return type && date ? w.say('bo.update.piece.dated', { type, date: w.date(date) }) : type
}

/** « 11/11/2026, par la cliente »: when the piece came, and from which side. */
function addedText(r: Requirement, file: InvestorFile, she: boolean, w: Words) {
  if (r.piece) {
    const side = r.piece.addedBy ?? 'investor'
    return w.say(`bo.update.added.${side}${side === 'investor' && she ? '.f' : ''}`, {
      date: w.date(r.piece.addedAt),
    })
  }
  // A self-certification signed in her space has no piece: the day she signed her tax block.
  const tax = file.blocks.find((b) => b.kind === 'tax_residence')
  const signed = tax ? (tax.source === 'holder' ? tax.createdAt : tax.confirmedByHolderAt) : null
  if (r.kind === 'tax_self_certification' && r.status !== 'requested' && signed) {
    return w.say(`bo.update.added.investor${she ? '.f' : ''}`, { date: w.date(signed) })
  }
  return w.say('bo.update.added.none')
}

/** « Lecture automatique : propose d'accepter » (D3 v123, v172), beside a piece to check. */
function readingLine(r: Requirement, w: Words) {
  // D3 v181: « À contrôler », « Signée dans son espace »: compliance still accepts it.
  if (signedInSpace(r)) return <span className="bo-sub">{w.say('bo.update.piece.signed')}</span>
  const reading = r.reading
  if (!reading || !toDecide(r)) return null
  const key =
    reading.state === 'running'
      ? 'bo.update.reading.running'
      : reading.state === 'proposed' && reading.decision
        ? `bo.update.reading.${reading.decision}`
        : 'bo.update.reading.unread'
  return (
    <span className="bo-sub">
      <AiTag locale={w.locale} /> {w.say(key)}
    </span>
  )
}

/** « Ce qui a changé »: the changed blocks, the unchanged ones, the pieces of the update. */
export function UpdateChanges({
  file,
  name: holder,
  she,
  here,
  canDecide,
  canAsk = canDecide,
  compliance = canDecide,
  piecesHref,
  names,
  w,
}: {
  file: InvestorFile
  /** The holder's name, as the proof's gap banner names her (D3 v196). */
  name: string
  she: boolean
  here: string
  canDecide: boolean
  /** « Demander un élément » on her declaration: compliance, on a file due or in review. */
  canAsk?: boolean
  /** The reader is compliance (the declaration's disabled « Valider le bloc »). */
  compliance?: boolean
  piecesHref: string
  names: Names
  w: Words
}) {
  const { say } = w
  const all = changedBlocks(file, w, { she })
  // She declared a new country and has not signed her new self-certification: `core` reopened her
  // block with the certification due (`certificationDue`). Her declaration, what is left to do and
  // the adviser's proof read in a card of their own, in place of that block (D3 v196 state 1).
  const change = file.update?.change
  const due = file.blocks.some(
    (b) =>
      b.kind === 'tax_residence' &&
      (b.data as Record<string, unknown> | null)?.certificationDue === true,
  )
  const declared = change?.kind === 'country' && due ? change : null
  const changed = declared ? all.filter((c) => c.block.kind !== 'tax_residence') : all
  const unchanged = unchangedBlocks(file)
  const pieces = updatePieces(file)
  // The adviser's proof is checked with her block: validating her new tax residence closes it.
  const proofChecked = all.some(
    (c) =>
      c.block.kind === 'tax_residence' &&
      c.block.status !== 'pending_validation' &&
      Boolean(c.block.validatedAt),
  )
  // « 3 à contrôler » (D3 v196 state 4): the pieces received and not yet decided, the adviser's
  // proof among them while her block waits.
  const toCheck =
    pieces.filter((r) => r.status === 'received' || r.status === 'in_review').length +
    (file.residenceProof && !proofChecked ? 1 : 0)
  // The update's submission cleared the approval's columns: its date is the history's.
  const approvedAt = file.update?.approvedAt ?? file.approvedAt
  const waiting = changed.filter((c) => c.block.status === 'pending_validation').length
  // `core` validates a block only on an update in review, not while an item it asked waits.
  const canValidate = canDecide && file.status === 'in_review'
  // The new address read on the proof of address the update asked (D3 v172).
  const addressRead = pieces.some(
    (r) => r.kind === 'proof_of_address' && r.reading?.state === 'proposed',
  )
  const f = (key: string) => (she ? `${key}.f` : key)
  return (
    <>
      <section className="iv-box" aria-labelledby="bo41m-s1">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo41m-s1">
            {say('bo.update.changed.title')}
          </h2>
          {waiting > 0 ? (
            <span className="iv-badge iv-badge--warning">
              {say(waiting === 1 ? 'bo.update.changed.count.one' : 'bo.update.changed.count.many', {
                n: waiting,
              })}
            </span>
          ) : (
            declared && (
              <span className="iv-badge iv-badge--neutral">
                {say(f('bo.resproof.declared.at'))}
              </span>
            )
          )}
        </div>
        {(changed.length > 0 || !declared) && (
          <p className="bo-sub">
            {changed.length ? say('bo.update.changed.lead') : say(f('bo.update.changed.none'))}
          </p>
        )}
        {changed.map(({ block, rows, same }) => {
          const title = say(`bo.reviews.block.${block.kind}`) || block.kind
          const id = `bo41m-${block.kind}`
          const pending = block.status === 'pending_validation'
          const read =
            block.kind === 'contact' && addressRead && rows.some((r) => r.key === 'address')
          return (
            <div key={block.id} className="bo-subcard bo-stack">
              <div className="iv-box__head">
                <h3 className="bo-subcard__title" id={id}>
                  {title}
                </h3>
                <span className={`iv-badge iv-badge--${pending ? 'warning' : 'success'}`}>
                  {say(
                    pending
                      ? 'bo.update.block.pending'
                      : // Saved again with no validation to wait for (a phone only): up to date,
                        // never « Validé » when nobody validated it.
                        block.validatedAt
                        ? 'bo.update.block.validated'
                        : 'bo.update.block.current',
                  )}
                </span>
              </div>
              {rows.length > 0 ? (
                <Region cls="iv-datatable-wrap iv-flat" by={id}>
                  <table className="iv-datatable iv-datatable--compact">
                    <caption className="iv-sr">
                      {say('bo.update.block.caption', { block: title })}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: '30%' }}>
                          {say('bo.update.col.field')}
                        </th>
                        <th scope="col">{say('bo.update.col.before')}</th>
                        <th scope="col">{say('bo.update.col.after')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.key}>
                          <th scope="row">{r.label}</th>
                          <td>{r.before || say('bo.field.empty')}</td>
                          <td>
                            <b>{r.after || say('bo.field.empty')}</b>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Region>
              ) : (
                <p className="bo-sub">{say('bo.update.changed.empty')}</p>
              )}
              <p className="bo-sub">{blockNote(block, rows, same, read, names, she, w)}</p>
              {block.kind === 'tax_residence' && file.residenceProof && (
                <ResidenceProofBox
                  proof={file.residenceProof}
                  checked={proofChecked}
                  name={holder}
                  she={she}
                  id={`${id}-proof`}
                  w={w}
                />
              )}
              {pending && canValidate && (
                <form action={fileAction} className="bo-actions">
                  <input type="hidden" name="file" value={file.id} />
                  <input type="hidden" name="action" value="validate_block" />
                  <input type="hidden" name="kind" value={block.kind} />
                  <input type="hidden" name="version" value={String(block.version)} />
                  <input type="hidden" name="back" value={here} />
                  <Link
                    className="iv-button iv-button--tertiary iv-button--sm"
                    href={`/conformite/dossiers/${file.id}/demande`}
                  >
                    {say('bo.update.ask')}
                  </Link>
                  <SubmitOnce
                    className="iv-button iv-button--secondary iv-button--sm"
                    label={say('bo.update.validate')}
                  />
                </form>
              )}
            </div>
          )
        })}
        {declared && (
          <DeclaredChangeCard
            change={declared}
            proof={file.residenceProof ?? null}
            reminded={file.reminded ?? null}
            name={holder}
            she={she}
            askHref={`/conformite/dossiers/${file.id}/demande`}
            canAsk={canAsk}
            compliance={compliance}
            w={w}
          />
        )}
      </section>
      <section className="iv-box" aria-labelledby="bo41m-s2">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo41m-s2">
            {say('bo.update.unchanged.title')}
          </h2>
          {unchanged.length > 0 && (
            <span className="iv-badge iv-badge--success">{say('bo.update.unchanged.badge')}</span>
          )}
        </div>
        {unchanged.length === 0 ? (
          <p className="bo-sub">{say('bo.update.unchanged.none')}</p>
        ) : (
          <>
            <p className="bo-sub">{say('bo.update.unchanged.lead')}</p>
            <Region cls="iv-datatable-wrap iv-flat" by="bo41m-inch">
              <table className="iv-datatable iv-datatable--compact">
                <caption id="bo41m-inch" className="iv-sr">
                  {say('bo.update.unchanged.caption')}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{say('bo.update.col.block')}</th>
                    <th scope="col">{say('bo.update.col.state')}</th>
                  </tr>
                </thead>
                <tbody>
                  {unchanged.map((b) => (
                    <tr key={b.id}>
                      <td>{say(`bo.reviews.block.${b.kind}`) || b.kind}</td>
                      <td>
                        {b.confirmedByHolderAt
                          ? say('bo.update.unchanged.confirmed', {
                              date: w.date(b.confirmedByHolderAt),
                            })
                          : say('bo.update.unchanged.notconfirmed')}
                        {b.confirmedByHolderAt && (
                          <span className="bo-sub">{say(f('bo.update.unchanged.by'))}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Region>
          </>
        )}
      </section>
      <section className="iv-box" aria-labelledby="bo41m-s3">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="bo41m-s3">
            {say('bo.update.pieces.title')}
          </h2>
          {toCheck > 0 && (
            <span className="iv-badge iv-badge--warning">
              {say('bo.resproof.pieces.tocheck', { n: toCheck })}
            </span>
          )}
        </div>
        {pieces.length === 0 && !file.residenceProof ? (
          <p className="bo-sub">{say('bo.update.pieces.none')}</p>
        ) : (
          <Region cls="iv-datatable-wrap iv-flat" by="bo41m-p">
            <table className="iv-datatable iv-datatable--compact iv-datatable--rowlink">
              <caption id="bo41m-p" className="iv-sr">
                {say('bo.update.pieces.caption')}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{say('bo.update.col.piece')}</th>
                  <th scope="col">{say('bo.update.col.added')}</th>
                  <th scope="col">{say('bo.update.col.state')}</th>
                </tr>
              </thead>
              <tbody>
                {pieces.map((r) => {
                  const line = pieceLine(r, file, w)
                  return (
                    <tr key={r.id}>
                      <td>
                        <Link className="iv-link iv-rowlink" href={`${piecesHref}&piece=${r.id}`}>
                          {/* D3 v181 names it as the changed block's row does. */}
                          {signedInSpace(r)
                            ? say('bo.update.field.selfCertification')
                            : say(`bo.req.kind.${r.kind}`) || r.kind}
                        </Link>
                        {line && <span className="bo-sub">{line}</span>}
                      </td>
                      <td>{addedText(r, file, she, w)}</td>
                      <td>
                        <span className={`iv-badge iv-badge--${pieceTone(r.status)}`}>
                          {say(`bo.piece.state.${r.status}`)}
                        </span>
                        {readingLine(r, w)}
                      </td>
                    </tr>
                  )
                })}
                {file.residenceProof && (
                  <ResidenceProofRow proof={file.residenceProof} checked={proofChecked} w={w} />
                )}
              </tbody>
            </table>
          </Region>
        )}
        {approvedAt && (
          <p className="bo-sub">
            <Icon name="info" /> {say('bo.update.pieces.note', { date: w.date(approvedAt) })}
          </p>
        )}
      </section>
    </>
  )
}
