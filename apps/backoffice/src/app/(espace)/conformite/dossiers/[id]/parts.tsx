import { Badge, Gate, type GateState, Icon, OwnerBadge } from '@1vest/ui'
import Link from 'next/link'
import type { ReactNode } from 'react'
import type { Block, InvestorFile, Requirement, Subscription } from '../../../../../lib/core'
import {
  beforeOriginWords,
  type Namer,
  originWords,
  type Risk,
  type RiskFactor,
  screeningParts,
  updateOriginWords,
} from '../../../../../lib/risk'
import { short, type Words } from '../../../../../lib/say'
import { fileGate, subscriptionGate } from '../../../../../lib/states'
import { SubmitOnce } from '../../../_parts/client'
import { PieceDoc } from '../../../_parts/piece-preview'
import { pieceTexts } from '../../../_parts/piece-texts'
import { Region } from '../../../_parts/region'
import { requirementAction } from '../../../actions'
import { HeldNote, WaiverDecision, WaiverPage, waiverState } from './waiver'

/**
 * The parts of BO-41 (D3 v92, `BO-41-piece`, `-decision`, `-historique`): the head of the file
 * with its two gates, the pieces beside the fields they carry, the points, the risk, the decision.
 */

/** The pieces by family, in the order of the canvas (« Identité », « Domicile », …). */
export const FAMILIES: { key: string; kinds: string[] }[] = [
  { key: 'identity', kinds: ['identity_document', 'second_identity_document'] },
  { key: 'address', kinds: ['proof_of_address'] },
  { key: 'tax_bank', kinds: ['tax_self_certification', 'bank_statement_header'] },
  { key: 'funds', kinds: ['source_of_funds_statement', 'wealth_origin_evidence'] },
]

/**
 * A requirement still to decide: received, or in review, or a waiver the team asked (D3 v210
 * `BO-42-dispense-etats` 2: « Le compteur de l'onglet compte la dispense comme une pièce à
 * faire »); not one whose INV-66 section is « à revoir » (its review withdrawn until the client
 * sends it again, v46 2; D3 v227 `BO-41-piece-section-revue-etats`).
 */
export const toDecide = (r: Requirement) =>
  (r.status === 'received' || r.status === 'in_review' || r.status === 'waiver_requested') &&
  !r.held

/**
 * The piece « Accepter » leads to: the next one still to decide in the list's order, then the
 * first one above it; none left, the piece just decided stays shown.
 */
export function nextToDecide(ordered: Requirement[], current: string): string {
  const at = ordered.findIndex((r) => r.id === current)
  const after = ordered.slice(at + 1).find(toDecide)
  const before = ordered.slice(0, Math.max(at, 0)).find(toDecide)
  return (after ?? before)?.id ?? current
}

/** The open matches of the file's screening runs. */
export const pendingHits = (file: InvestorFile) =>
  (file.screening ?? []).filter((h) => h.hitId && h.decision === 'pending')

const STATE_ICON: Record<
  string,
  { icon: 'hourglass' | 'check-circle' | 'cancel' | 'history'; tone: string | null }
> = {
  requested: { icon: 'hourglass', tone: 'wait' },
  received: { icon: 'hourglass', tone: 'wait' },
  in_review: { icon: 'hourglass', tone: 'wait' },
  accepted: { icon: 'check-circle', tone: 'ok' },
  waived: { icon: 'check-circle', tone: 'ok' },
  rejected: { icon: 'cancel', tone: 'ko' },
  expired: { icon: 'cancel', tone: 'ko' },
}

/** The head of the file: who, when, the adviser, the order, the screening, the two gates. */
export function FileHead({
  file,
  name,
  adviser,
  order,
  orderWords,
  names,
  w,
  todo,
  she,
  note,
  deposit,
}: {
  file: InvestorFile
  name: string
  /** The holder is a woman (« Cliente rencontrée le »). */
  she?: boolean
  /** Compliance's line « Note du conseiller » (D3 v100), once the adviser sent the file. */
  note?: { href: string | null } | null
  /** D3 v100: when the file was submitted, and whether its adviser did it for the client. */
  deposit?: { at: string; byAdviser: boolean } | null
  adviser: string | null
  order: Subscription | null
  /** « VCE 3, part A, 30 000,00 € ». */
  orderWords: string
  names: Map<string, { name: string; role: string }>
  w: Words
  todo: ReactNode
}) {
  const { say, locale } = w
  const meId = w.me?.user.id
  const who = (id: string | null | undefined) => {
    if (!id) return ''
    const n = short(names.get(id)?.name)
    return id === meId ? say('bo.queue.you', { name: n }) : n
  }
  const fileState: GateState = fileGate(file)
  const subState = order ? subscriptionGate(order) : null
  const hits = (file.screening ?? []).filter((h) => h.hitId)
  const pending = pendingHits(file)
  const decided = hits.filter((h) => h.decision !== 'pending')
  const mine =
    ['submitted', 'in_review'].includes(file.status) || pending.length > 0
      ? (w.me?.staffRoles as string[] | undefined)?.includes('compliance')
      : false
  const tone =
    file.status === 'approved' ? 'success' : file.status === 'rejected' ? 'error' : 'info'
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{name}</h2>
        <span className={`iv-badge iv-badge--${tone}`}>{say(`bo.file.status.${file.status}`)}</span>
        {mine && <OwnerBadge owner="me" label="" icon="person" locale={locale} />}
      </div>
      <div className="bo-cols bo-cols--2">
        <dl className="iv-kv">
          {deposit ? (
            <>
              <dt>{say('bo.file.deposited')}</dt>
              <dd>
                {deposit.byAdviser
                  ? say('bo.file.deposited.adviser', { date: w.date(deposit.at) })
                  : w.date(deposit.at)}
              </dd>
            </>
          ) : (
            <>
              <dt>{say('bo.file.created')}</dt>
              <dd>{w.date(file.createdAt)}</dd>
            </>
          )}
          {adviser && (
            <>
              <dt>{say('bo.file.adviser')}</dt>
              <dd>{adviser}</dd>
            </>
          )}
          {file.metInPersonOn && (
            <>
              <dt>{say(she ? 'bo.file.met.f' : 'bo.file.met')}</dt>
              <dd>{say('bo.file.met.value', { date: w.date(file.metInPersonOn) })}</dd>
            </>
          )}
          {note && (
            <>
              <dt>{say('bo.file.note')}</dt>
              <dd>
                {note.href ? (
                  <Link className="iv-link" href={note.href}>
                    {say('bo.file.note.read')}
                  </Link>
                ) : (
                  say('bo.file.note.none')
                )}
              </dd>
            </>
          )}
          {order && (
            <>
              <dt>{say('bo.file.order')}</dt>
              <dd>
                <Link className="iv-link" href={`/souscriptions/${order.id}`}>
                  {order.reference}
                </Link>
                {orderWords && say('bo.file.order.words', { words: orderWords })}
              </dd>
            </>
          )}
          <dt>{say('bo.file.screening')}</dt>
          <dd>
            <ScreeningValue file={file} w={w} />
          </dd>
        </dl>
        <div className="iv-gates">
          <Gate
            name={say('bo.gate.file.long')}
            state={fileState}
            locale={locale}
            by={
              fileState === 'ok' && file.approvedAt
                ? say('bo.gate.by.team.done', {
                    team: say('bo.owner.compliance'),
                    who: who(file.approvedBy),
                    date: w.date(file.approvedAt),
                  })
                : say('bo.gate.by.since', {
                    team: say('bo.owner.compliance'),
                    date: w.date(file.updatedAt),
                  })
            }
          />
          {order && subState && (
            <Gate
              name={say('bo.gate.subscription')}
              state={subState}
              locale={locale}
              by={
                subState === 'ok' && order.middleOfficeCheckedAt
                  ? say('bo.gate.by.team.done', {
                      team: say('bo.owner.middle_office'),
                      who: who(order.middleOfficeCheckedBy),
                      date: w.date(order.middleOfficeCheckedAt),
                    })
                  : say('bo.gate.by.since', {
                      team: say('bo.owner.middle_office'),
                      date: w.date(order.statusChangedAt),
                    })
              }
            />
          )}
        </div>
      </div>
      {todo}
    </div>
  )
}

/**
 * The head's screening line: what the screening found, linked to a match still to decide or the
 * one match cleared (D3 v104). Not this reader's to see (the screening is compliance's): a mark,
 * never « none ».
 */
export function ScreeningValue({ file, w }: { file: InvestorFile; w: Words }) {
  const { say } = w
  const hits = (file.screening ?? []).filter((h) => h.hitId)
  const pending = pendingHits(file)
  const decided = hits.filter((h) => h.decision !== 'pending')
  // D3 v187 `BO-44-direct-etats` state 3: « À refaire », why, and what to do. A ceiling reached
  // resumes at the night's pass (« Voir le criblage »); a provider that did not answer may be
  // asked again at once.
  const owed = file.screeningOwed
  if (owed) {
    const quota = owed.reason === 'quota'
    const people = owed.people ?? []
    return (
      <>
        <Badge tone="warning">{say('bo.file.screening.owed')}</Badge>
        <span className="bo-sub">
          {owed.reason === 'added'
            ? // « Une personne a été ajoutée au dossier le …, après le criblage du … : Bastien
              // Montclar, bénéficiaire effectif. »
              say(`bo.file.screening.owed.added.${people.length > 1 ? 'many' : 'one'}`, {
                date: w.date(owed.at),
                since: w.date(owed.since ?? null),
                people: people
                  .map((p) =>
                    [p.name, ...p.roles.map((r) => say(`bo.screening.role.${r}`) || r)].join(', '),
                  )
                  .join(' ; '),
              })
            : say(quota ? 'bo.file.screening.owed.quota' : 'bo.file.screening.owed.failed', {
                date: w.date(owed.at),
              })}
        </span>
        <Link
          className="iv-link"
          href={
            quota
              ? '/conformite/criblage'
              : `/conformite/criblage?relancer=1&titulaire=${file.holderId}`
          }
        >
          {say(quota ? 'bo.file.screening.see' : 'bo.file.screening.relaunch')}
        </Link>
      </>
    )
  }
  return (
    <>
      {/* Not this reader's to see (the screening is compliance's): a mark, never « none ». */}
      {file.screening === null ? (
        say('bo.none.mark')
      ) : pending.length > 0 ? (
        <Link
          className="iv-link"
          href={`/conformite/correspondances/${pending[0]?.hitId}?dossier=${file.id}`}
        >
          {say(pending.length === 1 ? 'bo.file.screening.one' : 'bo.file.screening.many', {
            n: pending.length,
          })}
        </Link>
      ) : decided.length === 1 && decided[0]?.decision === 'confirmed' ? (
        // D3 v185 `BO-41-escalade-etats`, 4: the one match confirmed, dated, leads to BO-43.
        <Link
          className="iv-link"
          href={`/conformite/correspondances/${decided[0].hitId}?dossier=${file.id}`}
        >
          {decided[0].decidedAt
            ? say('bo.file.screening.confirmed.one.on', { date: w.date(decided[0].decidedAt) })
            : say('bo.file.screening.confirmed.one')}
        </Link>
      ) : decided.length === 1 && decided[0]?.decision === 'cleared' ? (
        // D3 v104: « 1 correspondance possible, écartée » leads to BO-43-ecartee.
        <Link
          className="iv-link"
          href={`/conformite/correspondances/${decided[0].hitId}?dossier=${file.id}`}
        >
          {say('bo.file.screening.cleared.one')}
        </Link>
      ) : decided.length > 0 ? (
        say(
          decided.every((h) => h.decision === 'cleared')
            ? 'bo.file.screening.cleared'
            : 'bo.file.screening.confirmed',
          { n: decided.length },
        )
      ) : (
        <CleanScreening file={file} w={w} />
      )}
    </>
  )
}

/**
 * State 3's clean case (D3 v187 `BO-44-direct-etats`): « Aucune correspondance sur l'entité et
 * sur 3 personnes », and below it « Criblage du …, en direct »: who the last screening covered.
 */
function CleanScreening({ file, w }: { file: InvestorFile; w: Words }) {
  const { say } = w
  const runs = file.screening ?? []
  const last = runs.reduce<string | null>((m, r) => (m && m > r.ranAt ? m : r.ranAt), null)
  if (!last) return <>{say('bo.file.screening.none')}</>
  const round = runs.filter((r) => r.ranAt === last)
  const entity = round.some((r) => r.organisationId)
  const people = new Set(round.flatMap((r) => (r.personId ? [r.personId] : []))).size
  const live = round.some((r) => r.provider === 'opensanctions')
  return (
    <>
      {entity
        ? people === 0
          ? say('bo.file.screening.none.entity')
          : say(`bo.file.screening.none.entity.${people === 1 ? 'one' : 'many'}`, { n: people })
        : say('bo.file.screening.none')}
      <span className="bo-sub">
        {say(live ? 'bo.file.screening.ran.live' : 'bo.file.screening.ran', { date: w.date(last) })}
      </span>
    </>
  )
}

const country = (code: string | undefined, w: Words) => {
  if (!code) return ''
  try {
    return new Intl.DisplayNames([w.locale], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

/** The fields of the file a piece carries, with their value as declared and who entered it. */
function fieldsOf(kind: string, blocks: Block[], w: Words) {
  const { say } = w
  const block = (k: string) => blocks.find((b) => b.kind === k)
  const data = (k: string) => (block(k)?.data ?? {}) as Record<string, unknown>
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const rows: { label: string; value: string; block?: Block }[] = []
  if (kind === 'identity_document' || kind === 'second_identity_document') {
    const d = data('identity')
    const doc = (d.idDocument ?? {}) as Record<string, unknown>
    rows.push(
      { label: say('bo.field.lastName'), value: str(d.lastName), block: block('identity') },
      { label: say('bo.field.firstNames'), value: str(d.firstNames), block: block('identity') },
      {
        label: say('bo.field.birthDate'),
        value: w.date(str(d.birthDate) || null),
        block: block('identity'),
      },
      {
        label: say('bo.field.idExpires'),
        value: w.date(str(doc.expiresOn) || null),
        block: block('identity'),
      },
    )
  } else if (kind === 'proof_of_address') {
    const a = (data('contact').address ?? {}) as Record<string, unknown>
    rows.push({
      label: say('bo.field.address'),
      value: [str(a.line1), [str(a.postalCode), str(a.city)].filter(Boolean).join(' ')]
        .filter(Boolean)
        .join(', '),
      block: block('contact'),
    })
  } else if (kind === 'bank_statement_header') {
    const d = data('bank_details')
    rows.push(
      {
        label: say('bo.field.accountHolder'),
        value: str(d.accountHolder),
        block: block('bank_details'),
      },
      { label: say('bo.field.iban'), value: str(d.iban), block: block('bank_details') },
    )
  } else if (kind === 'tax_self_certification') {
    const d = data('tax_residence')
    const residences = (d.residences ?? []) as { country?: string; tin?: string }[]
    rows.push({
      label: say('bo.field.taxResidence'),
      value: residences
        .map((r) => [country(r.country, w), r.tin].filter(Boolean).join(', '))
        .join(' ; '),
      block: block('tax_residence'),
    })
  } else {
    const d = data('wealth_and_source_of_funds')
    const sources = (d.sourceOfFunds ?? []) as string[]
    rows.push({
      label: say('bo.field.sourceOfFunds'),
      value: sources.map((s) => say(`bo.field.source.${s}`) || s).join(', '),
      block: block('wealth_and_source_of_funds'),
    })
  }
  return rows
}

/** « Pièces »: the list by family, the piece, the fields it carries and the decision on it. */
export function Pieces({
  file,
  selected,
  here,
  canDecide,
  canWaive,
  conflict,
  entity,
  namer,
  w,
}: {
  file: InvestorFile
  selected: Requirement | undefined
  here: string
  canDecide: boolean
  /** Compliance decides a waiver the team asked, whatever the file's status (#1000). */
  canWaive: boolean
  /** `core` refused the last decision: the piece's section went back « à revoir » (#1192). */
  conflict: boolean
  /** The holder's name, as the team's ask names its entity. */
  entity: string
  namer: Namer
  w: Words
}) {
  const { say } = w
  const reqs = file.requirements
  if (reqs.length === 0) {
    return <p className="iv-note">{say('bo.piece.none')}</p>
  }
  const known = FAMILIES.flatMap((f) => f.kinds)
  const families = [
    ...FAMILIES,
    {
      key: 'other',
      kinds: [...new Set(reqs.map((r) => r.kind).filter((k) => !known.includes(k)))],
    },
  ]
  const left = reqs.filter(toDecide).length
  // The pieces of a section the client reviews (D3 v227): out of the count, named apart.
  const held = reqs.filter((r) => r.held).length
  // A waiver the team asked, and what became of it (D3 v210); a piece compliance waived on its
  // own keeps its fields.
  // A piece its section holds says so first (D3 v227), a waiver asked on it included.
  const waiver =
    !selected?.held && (selected?.waiver || selected?.status === 'waiver_requested')
      ? waiverState(selected)
      : null
  const ordered = families.flatMap((f) => reqs.filter((r) => f.kinds.includes(r.kind)))
  const fields = selected ? fieldsOf(selected.kind, file.blocks, w) : []
  const open = selected && toDecide(selected) && !waiver && canDecide
  return (
    <>
      <div className="iv-review">
        <nav className="iv-review__items" aria-label={say('bo.piece.list')}>
          {families.map((family) => {
            const items = reqs.filter((r) => family.kinds.includes(r.kind))
            if (items.length === 0) return null
            return (
              <div key={family.key}>
                <p className="iv-review__group">{say(`bo.piece.family.${family.key}`)}</p>
                {items.map((r) => {
                  // D3 v227: the history icon, with no colour, while the client reviews it.
                  const state = r.held
                    ? { icon: 'history' as const, tone: null }
                    : (STATE_ICON[r.status] ?? { icon: 'hourglass', tone: 'wait' })
                  return (
                    <Link
                      key={r.id}
                      className="iv-review__item"
                      href={`${here}&piece=${r.id}`}
                      aria-current={r.id === selected?.id ? 'true' : undefined}
                      // A piece still to decide, for the guide of a journey: the next one to open
                      // once the one shown is accepted (J2, J3, the replay after #1033).
                      // A waiver asked has no piece to accept: never the guide's next one.
                      data-open={(toDecide(r) && r.status !== 'waiver_requested') || undefined}
                      scroll={false}
                    >
                      <Icon
                        name={state.icon}
                        className={state.tone ? `is-${state.tone}` : undefined}
                      />
                      <span>
                        {say(`bo.req.kind.${r.kind}`) || r.kind}
                        <small>
                          {r.returnedAt && r.status === 'in_review' && !r.held
                            ? say('bo.piece.state.returned', { date: w.date(r.returnedAt) })
                            : say(
                                r.held
                                  ? 'bo.piece.state.held'
                                  : waiverState(r) === 'again'
                                    ? 'bo.piece.state.asked_again'
                                    : `bo.piece.state.${r.status}`,
                              )}
                        </small>
                      </span>
                    </Link>
                  )
                })}
              </div>
            )
          })}
        </nav>
        <PieceDoc
          name={
            waiver && !selected?.documentId
              ? say('bo.waiver.nofile')
              : selected
                ? say(`bo.req.kind.${selected.kind}`)
                : say('bo.piece.choose')
          }
          title={
            selected ? say(`bo.req.kind.${selected.kind}`) || selected.kind : say('bo.piece.choose')
          }
          documentId={selected?.documentId ?? undefined}
          open={
            selected?.documentId && (
              <a
                aria-haspopup="dialog"
                className="iv-iconbtn"
                href={`/piece/${selected.documentId}`}
                data-title={say(`bo.req.kind.${selected.kind}`)}
                aria-label={say('bo.piece.open')}
                title={say('bo.piece.open')}
              >
                <Icon name="fullscreen" />
              </a>
            )
          }
          region={say('bo.piece.page')}
          none={say('bo.piece.nodoc')}
          texts={pieceTexts(w)}
          locale={w.locale}
        >
          {selected && waiver ? (
            <WaiverPage r={selected} entity={entity} namer={namer} w={w} />
          ) : undefined}
        </PieceDoc>
        <aside className="iv-review__fields" aria-label={say('bo.piece.fields')}>
          {selected && waiver && (
            <WaiverDecision
              r={selected}
              canWaive={canWaive}
              here={here}
              namer={namer}
              meId={w.me?.user.id}
              w={w}
            />
          )}
          {selected && !waiver && (
            <>
              <h3>{say('bo.piece.fields')}</h3>
              {fields.map((f) => (
                <div key={f.label} className="iv-readfield">
                  <span className="iv-readfield__label">{f.label}</span>
                  <span className="iv-readfield__val">{f.value || say('bo.field.empty')}</span>
                  {f.block && (
                    <span className="iv-readfield__decl">
                      {say(`bo.field.by.${f.block.source}`) || say('bo.field.by.other')}
                      {f.block.confirmedByHolderAt &&
                        say('bo.field.confirmed', { date: w.date(f.block.confirmedByHolderAt) })}
                    </span>
                  )}
                </div>
              ))}
              {selected.rejectionReason && (
                <p className="iv-note">
                  <Icon name="info" />
                  <span>{say('bo.piece.rejected', { reason: selected.rejectionReason })}</span>
                </p>
              )}
              {selected.held && (
                <HeldNote r={selected} fileId={file.id} conflict={conflict} w={w} />
              )}
              {open && (
                <form action={requirementAction} className="bo-stack">
                  <input type="hidden" name="requirement" value={selected.id} />
                  <input type="hidden" name="back" value={`${here}&piece=${selected.id}`} />
                  <input
                    type="hidden"
                    name="next"
                    value={`${here}&piece=${nextToDecide(ordered, selected.id)}`}
                  />
                  <div className="iv-review__decide">
                    <SubmitOnce
                      name="action"
                      value="accept"
                      className="iv-button iv-button--primary iv-button--sm"
                      label={say('bo.piece.accept')}
                    />
                    <Link
                      className="iv-button iv-button--secondary iv-button--sm"
                      href={`${here}&piece=${selected.id}&refuser=piece`}
                      scroll={false}
                    >
                      {say('bo.piece.reject')}
                    </Link>
                    <Link
                      className="iv-button iv-button--tertiary iv-button--sm"
                      href={`${here}&piece=${selected.id}&refuser=dispense`}
                      scroll={false}
                    >
                      {say('bo.piece.waive')}
                    </Link>
                  </div>
                  <p className="iv-note">
                    <Icon name="info" />
                    <span>{say('bo.piece.waive.note')}</span>
                  </p>
                </form>
              )}
            </>
          )}
        </aside>
      </div>
      <p className="iv-note">
        <Icon name="info" />
        <span>
          {held > 0
            ? [
                left > 0 &&
                  say(left === 1 ? 'bo.held.left.one' : 'bo.held.left.many', {
                    n: left,
                    total: reqs.length,
                  }),
                say(held === 1 ? 'bo.held.wait.one' : 'bo.held.wait.many', { n: held }),
              ]
                .filter(Boolean)
                .join(' ')
            : left === 0
              ? say('bo.piece.left.none')
              : say(left === 1 ? 'bo.piece.left.one' : 'bo.piece.left.many', {
                  n: left,
                  total: reqs.length,
                })}
        </span>
      </p>
    </>
  )
}

/** The screening in words, as the file's head says it, without its links. */
export function screeningText(file: InvestorFile, say: Words['say']): string {
  const hits = (file.screening ?? []).filter((h) => h.hitId)
  const pending = pendingHits(file)
  const decided = hits.filter((h) => h.decision !== 'pending')
  if (pending.length > 0)
    return say(pending.length === 1 ? 'bo.file.screening.one' : 'bo.file.screening.many', {
      n: pending.length,
    })
  if (decided.length === 1 && decided[0]?.decision === 'confirmed')
    return say('bo.file.screening.confirmed.one')
  if (decided.length === 1 && decided[0]?.decision === 'cleared')
    return say('bo.file.screening.cleared.one')
  if (decided.length > 0)
    return say(
      decided.every((h) => h.decision === 'cleared')
        ? 'bo.file.screening.cleared'
        : 'bo.file.screening.confirmed',
      { n: decided.length },
    )
  return say('bo.file.screening.none')
}

/** The screening in the short box: a single match cleared names its date (D3 v145). */
function shortScreening(file: InvestorFile, w: Words): string {
  const hits = (file.screening ?? []).filter((h) => h.hitId)
  const [only] = hits
  if (hits.length === 1 && only?.decision === 'cleared' && only.decidedAt)
    return w.say('bo.copilot.short.screening.cleared.one', { date: w.date(only.decidedAt) })
  return screeningText(file, w.say)
}

/**
 * BO-41's « Décision » with the copilot open (D3 v145 `BO-46-copilote`, v149): the only tab that
 * shortens. The points stay; the pieces and the screening take two lines in place of the risk and
 * the decision, which come back when the copilot closes.
 */
export function PiecesAndScreening({ file, w }: { file: InvestorFile; w: Words }) {
  const { say } = w
  const asked = file.requirements
  // A piece waived is closed and not expected: left out, so a file with nothing left never
  // reads as missing one.
  const counted = asked.filter((r) => r.status !== 'waived')
  const accepted = counted.filter((r) => r.status === 'accepted').length
  const last = (file.screening ?? [])
    .map((l) => l.ranAt)
    .sort()
    .at(-1)
  return (
    <div className="iv-box">
      <div className="iv-box__head">
        <h2 className="iv-box__title">{say('bo.copilot.short.title')}</h2>
      </div>
      <dl className="iv-kv">
        <dt>{say('bo.copilot.short.pieces')}</dt>
        <dd>
          {counted.length
            ? say(accepted === 1 ? 'bo.copilot.short.pieces.one' : 'bo.copilot.short.pieces.many', {
                n: accepted,
                total: counted.length,
              })
            : say('bo.none.mark')}
        </dd>
        <dt>
          {last
            ? say('bo.copilot.short.screening', { date: w.date(last) })
            : say('bo.file.screening')}
        </dt>
        {/* Not this reader's to see (the screening is compliance's): a mark, never « none ». */}
        <dd>{file.screening === null ? say('bo.none.mark') : shortScreening(file, w)}</dd>
      </dl>
    </div>
  )
}

/** « 1. Points à vérifier »: the matches of the screening and the requests of the file. */
export function Points({
  file,
  w,
  short = false,
}: {
  file: InvestorFile
  w: Words
  short?: boolean
}) {
  const { say } = w
  const hits = (file.screening ?? []).filter((h) => h.hitId)
  const open = pendingHits(file).length + file.requests.filter((r) => r.status === 'open').length
  const total = hits.length + file.requests.length
  const pointOf = (requestId: string) =>
    file.registers?.gaps.find((g) => g.requestId === requestId)?.element ?? null
  const pointLabel = (element: string) =>
    element === 'company' ? say('bo.reg.point.company') : say(`bo.reg.el.${element}`)
  return (
    <section className="iv-box" aria-labelledby="bo41-s1">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo41-s1">
          {short ? (
            // Beside the copilot the tab holds no second or third box: no number (D3 v145).
            <>
              <span className="bo-review-alone">{say('bo.points.title')}</span>
              <span className="bo-review-beside">{say('bo.copilot.short.points')}</span>
            </>
          ) : (
            say('bo.points.title')
          )}
        </h2>
        {total > 0 && (
          <span className={`iv-badge iv-badge--${open > 0 ? 'warning' : 'success'}`}>
            {open > 0 ? say('bo.points.open', { n: open, total }) : say('bo.points.closed')}
          </span>
        )}
      </div>
      <p className="bo-sub">{say('bo.points.lead')}</p>
      {total === 0 ? (
        <p>{say('bo.points.none')}</p>
      ) : (
        // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
        <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo41-pts">
          <table className="iv-datatable iv-datatable--compact iv-datatable--rowlink">
            <caption id="bo41-pts" className="iv-sr">
              {say('bo.points.title')}
            </caption>
            <thead>
              <tr>
                <th scope="col">{say('bo.points.col.point')}</th>
                <th scope="col">{say('bo.points.col.what')}</th>
                <th scope="col">{say('bo.points.col.state')}</th>
              </tr>
            </thead>
            <tbody>
              {hits.map((h) => (
                <tr key={h.hitId}>
                  <td className="iv-nowrap">
                    <Link
                      className="iv-link iv-rowlink"
                      href={`/conformite/correspondances/${h.hitId}?dossier=${file.id}`}
                    >
                      {say('bo.points.hit')}
                    </Link>
                  </td>
                  <td>
                    {say('bo.points.hit.what', {
                      name: h.name ?? '',
                      score: Math.round((h.scoreBp ?? 0) / 100),
                      topics: (h.topics ?? []).map((t) => say(`bo.topic.${t}`) || t).join(', '),
                    })}
                    <small>{say('bo.points.hit.run', { date: w.date(h.ranAt) })}</small>
                  </td>
                  <td className="iv-nowrap">
                    <span
                      className={`iv-badge iv-badge--${h.decision === 'pending' ? 'warning' : h.decision === 'confirmed' ? 'error' : 'success'}`}
                    >
                      {say(`bo.points.hit.${h.decision}`)}
                    </span>
                  </td>
                </tr>
              ))}
              {file.requests.map((r) => (
                <tr key={r.id}>
                  <td className="iv-nowrap">{say('bo.points.request')}</td>
                  <td>
                    {r.subject}
                    <small>{say('bo.points.request.sent', { date: w.date(r.createdAt) })}</small>
                    {pointOf(r.id) && (
                      // BO-42's point the request answers, with the way back (D3 v187 state 5).
                      <small>
                        <Link className="iv-link" href={`/conformite/entites/${file.id}`}>
                          {say('bo.points.request.point', {
                            element: pointLabel(pointOf(r.id) as string),
                          })}
                        </Link>
                      </small>
                    )}
                  </td>
                  <td className="iv-nowrap">
                    <span
                      className={`iv-badge iv-badge--${r.status === 'open' ? 'warning' : 'success'}`}
                    >
                      {say(`bo.req.state.${r.status}`)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/**
 * « 2. Risque » (D3 v150, v185): read only, the grid's factors when `core` gives them, each with
 * its origin, else the level and score held. On an update, « 1. Risque, avant et après » (D3
 * v181): the approved file's column beside the update's, and the level each proposes.
 */
export function RiskBox({
  file,
  risk,
  w,
  update,
  name,
  hitHref,
}: {
  file: InvestorFile
  risk: Risk | null
  w: Words
  /** On an update the holder sent. */
  update?: boolean
  name: Namer
  /** BO-43 of the match the screening's line names. */
  hitHref?: string | null
}) {
  const { say } = w
  // No level is shown that `core` does not hold.
  const proposed = risk?.proposed ?? file.vigilanceLevel ?? null
  const level = (l: string) => say(`bo.vigilance.${l}`)
  const result = (raised: boolean, strong = raised) => {
    const text = say(raised ? 'bo.risk.raised' : 'bo.risk.not')
    return strong ? <b>{text}</b> : text
  }
  const effect = (f: RiskFactor) =>
    f.effect === 'one_up' ? (
      <>
        {say('bo.grid.effect.one_up.lead')}{' '}
        <span className="iv-nowrap">{say('bo.grid.effect.one_up.end')}</span>
      </>
    ) : (
      say(`bo.grid.effect.${f.effect}`) || say('bo.none.mark')
    )
  const screening = (f: RiskFactor, after: boolean): ReactNode => {
    if (f.origin.kind !== 'screening') return null
    const { main, by } = screeningParts(f.origin, w, name, after)
    return (
      <>
        {hitHref && f.origin.possible > 0 && !after ? (
          <Link className="iv-link" href={hitHref}>
            {main}
          </Link>
        ) : (
          main
        )}
        {by}
      </>
    )
  }
  const before = update ? risk?.before : null
  const id = before ? 'bo41m-r' : 'bo41-s2'
  return (
    <section className="iv-box" aria-labelledby={id}>
      <div className="iv-box__head">
        <h2 className="iv-box__title" id={id}>
          {say(before ? 'bo.grid.update.title' : update ? 'bo.update.risk.title' : 'bo.risk.title')}
        </h2>
        <span className="iv-badge iv-badge--plain">{say('bo.risk.never')}</span>
      </div>
      {before && risk ? (
        <>
          <p className="bo-sub" style={{ marginBottom: 8 }}>
            {say('bo.grid.update.lead')} <b>{level(risk.proposed)}</b>
            {risk.proposed === before.proposed
              ? say('bo.grid.update.same', { date: w.date(before.asOf) })
              : say('bo.grid.update.other', {
                  level: level(before.proposed),
                  date: w.date(before.asOf),
                })}
          </p>
          <Region cls="iv-datatable-wrap iv-flat" by="bo41m-rt">
            <table className="iv-datatable iv-datatable--compact">
              <caption id="bo41m-rt" className="iv-sr">
                {say('bo.grid.update.caption')}
              </caption>
              <thead>
                <tr>
                  <th scope="col" style={{ width: '34%' }}>
                    {say('bo.risk.col.factor')}
                  </th>
                  <th scope="col">{say('bo.grid.col.at', { date: w.date(before.asOf) })}</th>
                  <th scope="col">{say('bo.grid.col.update')}</th>
                  <th scope="col" style={{ width: 170 }}>
                    {say('bo.risk.col.effect')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {risk.factors.map((f) => {
                  const then = before.factors.find((b) => b.code === f.code)
                  const was = then ? beforeOriginWords(then, f, w) : null
                  return (
                    <tr key={f.code}>
                      <td>{say(`bo.grid.factor.${f.code}`) || say('bo.none.mark')}</td>
                      <td>
                        {then ? result(then.raised) : say('bo.none.mark')}
                        {was && <span className="bo-sub">{was}</span>}
                      </td>
                      <td>
                        {result(f.raised, f.raised || !!f.changed)}
                        <span className="bo-sub">
                          {f.origin.kind === 'screening'
                            ? screening(f, true)
                            : updateOriginWords(f, then, w, name)}
                        </span>
                      </td>
                      <td>{effect(f)}</td>
                    </tr>
                  )
                })}
                <tr>
                  <th scope="row">{say('bo.grid.proposed')}</th>
                  <td>{say(`bo.grid.level.${before.proposed}`)}</td>
                  <td>
                    <b>{say(`bo.grid.level.${risk.proposed}`)}</b>
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </Region>
        </>
      ) : (
        <>
          <p className="bo-sub" style={{ marginBottom: 8 }}>
            {say('bo.risk.lead')} <b>{proposed ? level(proposed) : say('bo.none.mark')}</b>
            {proposed && say('bo.grid.lead.end')}
          </p>
          {risk ? (
            <Region cls="iv-datatable-wrap iv-flat" by="bo41-facteurs">
              <table className="iv-datatable iv-datatable--compact">
                <caption id="bo41-facteurs" className="iv-sr">
                  {say('bo.risk.factors')}
                  <small>{say('bo.grid.factors.note')}</small>
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '36%' }}>
                      {say('bo.risk.col.factor')}
                    </th>
                    <th scope="col" style={{ width: 116 }}>
                      {say('bo.risk.col.result')}
                    </th>
                    <th scope="col">{say('bo.risk.col.origin')}</th>
                    <th scope="col" style={{ width: 196 }}>
                      {say('bo.risk.col.effect')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {risk.factors.map((f) => (
                    <tr key={f.code}>
                      <td>{say(`bo.grid.factor.${f.code}`) || say('bo.none.mark')}</td>
                      <td className="iv-nowrap">{result(f.raised)}</td>
                      <td>
                        {f.origin.kind === 'screening'
                          ? screening(f, false)
                          : originWords(f.origin, w, name)}
                      </td>
                      <td>{effect(f)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Region>
          ) : (
            <dl className="iv-kv bo-kv-side">
              <dt>{say('bo.risk.level')}</dt>
              <dd>{file.vigilanceLevel ? level(file.vigilanceLevel) : say('bo.none.mark')}</dd>
              {file.riskScore !== null && (
                <>
                  <dt>{say('bo.risk.score')}</dt>
                  <dd>{file.riskScore}</dd>
                </>
              )}
            </dl>
          )}
        </>
      )}
    </section>
  )
}

/**
 * « Note du conseiller pour 1vest » (D3 v100, `BO-41-decision`, `-sans-note`): opens the
 * decision tab, not numbered, for compliance alone; the note as the adviser wrote it, or a line
 * that says they wrote none.
 */
export function AdviserNote({
  note,
  by,
  at,
  w,
}: {
  note: string | null
  by: string
  at: string
  w: Words
}) {
  const { say } = w
  const values = { name: by, date: w.date(at) }
  return (
    <section className="iv-box" aria-labelledby="bo41-note">
      <div className="iv-box__head">
        <h2 className="iv-box__title" id="bo41-note">
          {say('bo.note.title')}
        </h2>
        <span className="iv-badge iv-badge--plain">{say('bo.note.only')}</span>
      </div>
      {note ? (
        <>
          <p className="bo-sub">{say('bo.note.by', values)}</p>
          <div className="bo-subcard">
            {/* The note as written, its line breaks kept. */}
            <p style={{ whiteSpace: 'pre-line' }}>{note}</p>
          </div>
        </>
      ) : (
        <p className="iv-note">
          <Icon name="info" />
          <span>{say('bo.note.none', values)}</span>
        </p>
      )}
    </section>
  )
}
