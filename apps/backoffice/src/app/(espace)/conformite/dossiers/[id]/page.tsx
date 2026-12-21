import { ButtonLink, Icon, PageColumns, StatusBanner, TextArea } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { allSubscriptions, bo, holderName, holderOf } from '../../../../../lib/core'
import { genderOf } from '../../../../../lib/emailed'
import {
  adviserNoteShown,
  adviserSending,
  depositOf,
  type StaffRoles,
} from '../../../../../lib/holders'
import { type Words, words } from '../../../../../lib/say'
import { decisionFor } from '../../../../../lib/second-look'
import { ENDED } from '../../../../../lib/states'
import { adviserOf, fundWords, staff } from '../../../../../lib/subjects'
import { RecordTabs } from '../../../_parts/client'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { HeadActions } from '../../../_parts/head'
import { UrlDialog, UrlPanel } from '../../../_parts/overlay'
import { fileAction, fileDecision, requirementAction } from '../../../actions'
import { History } from '../../../souscriptions/[id]/tabs'
import { CopilotSide } from './copilot'
import { decisionGate } from './decision-gate'
import { FileRequests } from './requests'
import { SharedReason } from './shared-reason'
import './copilot.css'
import { powersTodo } from '../../../../../lib/powers'
import { aroundLink } from '../../../../../lib/relations'
import { escalationOf, LEVELS, type Namer, type Vigilance } from '../../../../../lib/risk'
import { short } from '../../../../../lib/say'
import { sentUpdateOf, showsChanges } from '../../../../../lib/update-review'
import { DecisionFields, type DecisionTexts } from './decision-form'
import {
  AdviserNote,
  FileHead,
  Pieces,
  PiecesAndScreening,
  Points,
  pendingHits,
  RiskBox,
  toDecide,
} from './parts'
import { reviewCounts, UpdateChanges, UpdateHead, UpdateTodo } from './update-parts'
import { HELD_CONFLICT, WaiverRequest } from './waiver'

export const dynamic = 'force-dynamic'

const TABS = ['pieces', 'decision', 'demandes', 'historique'] as const
/** On an update the holder sent, « Ce qui a changé » first (D3 v172 `BO-41-mise-a-jour`). */
const UPDATE_TABS = ['changements', 'pieces', 'decision', 'demandes', 'historique'] as const
type Tab = (typeof UPDATE_TABS)[number]

/**
 * BO-41, the review of a person's file (D3 v92, `BO-41-piece`, `-decision`, `-historique`): the
 * head with its two gates, the pieces beside the fields they carry, the points, the risk and the
 * decision, locked while a match of the screening waits (Q16).
 */
export default async function FileReview({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const file = await bo.file(id)
  if (!file) notFound()
  const [holder, names, risk, subs, timeline] = await Promise.all([
    holderOf(file.holderId),
    staff(),
    bo.risk(id),
    allSubscriptions(),
    bo.fileTimeline(id),
  ])
  const name = holderName(holder)
  const orders = (subs ?? []).filter(
    (s) => s.holderId === file.holderId && !ENDED.includes(s.status),
  )
  const order = orders.find((s) => s.status === 'under_review') ?? orders[0] ?? null
  const fund = order ? await fundWords(order, w) : null
  const adviser = order ? await adviserOf(order) : null
  const isCompliance = (w.me?.staffRoles as string[] | undefined)?.includes('compliance') ?? false
  // BO-94's page is the administrator's: its link is shown to who can open it (D3 v191).
  const isAdmin = (w.me?.staffRoles as string[] | undefined)?.includes('admin') ?? false
  const reviewing = ['in_review', 'info_requested'].includes(file.status)
  const canDecide = isCompliance && reviewing
  // BO-41 (#897, D3 v205 `BO-41-regard-etats` 1): the second look is another person's than who
  // took the first decision; to them the form is closed with its reason, never a refusal after.
  const decision = decisionFor(file, {
    id: w.me?.user.id,
    roles: w.me?.staffRoles as string[] | undefined,
  })
  const selfLook = decision === 'self'
  // The owner's rule (S-A step 9): a request on an approved file, its update due or not, returns
  // it to review (PRD 30, [D]).
  const canAsk = isCompliance && (reviewing || ['approved', 'update_due'].includes(file.status))
  const pending = pendingHits(file)
  const openPieces = file.requirements.filter(toDecide)
  const heldPieces = file.requirements.filter((r) => r.held).length
  const openRequests = file.requests.filter((r) => r.status === 'open')
  const update = sentUpdateOf(file)
  // « Ce qui a changé » also before she sends a new country (D3 v196 state 1); the rest of the
  // page stays the file's until she does.
  const changes = showsChanges(file)
  const tabs: readonly Tab[] = changes ? UPDATE_TABS : TABS
  const open = { pending: pending.length, pieces: openPieces.length, requests: openRequests.length }
  const { toValidate, points, category, ownership, powers, actions, locked } = reviewCounts(
    file,
    open,
  )
  const tab: Tab =
    tabs.find((t) => t === one(query.onglet)) ??
    (changes ? 'changements' : file.requirements.length ? 'pieces' : 'decision')
  const base = `/conformite/dossiers/${id}`
  // BO-46: the copilot beside the review, opened by the head's « Copilote » and kept across tabs.
  const copilot = one(query.copilote) === '1'
  const keep = copilot ? '&copilote=1' : ''
  const closed = `${base}?onglet=${tab}`
  const here = `${closed}${keep}`
  const selected =
    file.requirements.find((r) => r.id === one(query.piece)) ??
    openPieces[0] ??
    file.requirements[0]
  // D3 v100 BO-41-decision: the decision opens once every point is closed, the screening's
  // matches and the file's open requests alike (the points « Points à vérifier » lists).
  // On an update, also its changed blocks, each validated on its own (D3 v172): `reviewCounts`.
  // The decision closed by the screening, or refused by `core` for it (D3 v187 state 4).
  const gate = decisionGate(file, pending, name, one(query.erreur), w)
  const { owed, refused } = gate
  const parts = [
    owed && say('bo.file.todo.owed'),
    points > 0 && say(`bo.file.todo.points.${points === 1 ? 'one' : 'many'}`, { n: points }),
    category > 0 &&
      say(`bo.file.todo.category.${category === 1 ? 'one' : 'many'}`, { n: category }),
    ownership > 0 &&
      say(`bo.file.todo.ownership.${ownership === 1 ? 'one' : 'many'}`, { n: ownership }),
    // « Pouvoirs : la règle demande deux signataires, un seul pouvoir est accepté. » (v216 8)
    powers > 0 && powersTodo(file.review?.signature, w),
    openPieces.length > 0 &&
      say(`bo.file.todo.pieces.${openPieces.length === 1 ? 'one' : 'many'}`, {
        n: openPieces.length,
      }),
    openRequests.length > 0 &&
      say(`bo.file.todo.requests.${openRequests.length === 1 ? 'one' : 'many'}`, {
        n: openRequests.length,
      }),
    pending.length > 0 &&
      say(`bo.file.todo.hits.${pending.length === 1 ? 'one' : 'many'}`, { n: pending.length }),
  ].filter(Boolean)
  // D3 v100: the adviser's note, for compliance alone, once the adviser sent the file to the
  // client; who wrote it and when come from the adviser's sending in the file's history.
  const sent = adviserSending(timeline)
  const deposit = depositOf(timeline)
  const noteShown = adviserNoteShown(w.me?.staffRoles as StaffRoles, file)
  const noteText = file.noteToCompliance?.trim() || null
  const refusing = one(query.refuser)
  const shareable = refusing === '1' ? await bo.refusalTexts({ file: id }) : null
  const noneWhere = aroundLink(say('bo.refusal.shared.none.where', { link: '{{link}}' }))
  const piece =
    (refusing === 'piece' || refusing === 'dispense') && selected?.status !== 'waiver_requested'
      ? selected
      : undefined
  // A waiver the team asked (D3 v210 3 and 4): compliance's, the file in review or not; its
  // panels stay open on their error, said under the field.
  // `dispense`, not `refuser`, which an answer clears: the panel stays open on its error.
  const waiving = one(query.dispense)
  const giving = waiving === 'donner'
  const asked =
    (giving || waiving === 'refuser') && selected?.status === 'waiver_requested'
      ? selected
      : undefined
  const fieldError = asked ? waiverFieldError(one(query.erreur), w) : null
  const fait = one(query.fait)
  const waiverDone =
    fait === 'requirement.waiver_given' || fait === 'requirement.waiver_refused' ? fait : null
  const she = holder?.person?.civility === 'Mme'
  // Who started the review, named in the update's gate (D3 v172 « Conformité, Isabelle K. »).
  const reviewer =
    [...(timeline ?? [])].reverse().find((l) => l.action === 'file.review_started')?.actorUserId ??
    null
  // « Avant la décision : 3 actions. » on an update (D3 v172), « N actions » otherwise.
  const todoLine = !(reviewing || pending.length > 0 || owed) ? null : update ? (
    <UpdateTodo
      file={file}
      open={open}
      piecesHref={`${base}?onglet=pieces${keep}`}
      names={names}
      w={w}
    />
  ) : (
    // BO-42's work still open, said for the guide (J7 step 5): its way to the registers only
    // then, the replay after #1304 sent the visitor back there once they were done.
    <p
      className="iv-todo bo-todo-sep"
      data-registers={points + category + ownership + powers > 0 ? 'open' : undefined}
    >
      <Icon name="flag" className="iv-todo__icon" />
      <span>
        <b>
          {actions === 0
            ? say('bo.file.todo.none')
            : say(actions === 1 ? 'bo.file.todo.one' : 'bo.file.todo.many', { n: actions })}
        </b>{' '}
        {/* D3 v227 state 1: the pieces the client's section holds, named apart, never counted. */}
        {heldPieces === 0
          ? parts.join(', ')
          : say(parts.length ? 'bo.held.todo.after' : 'bo.held.todo.alone', {
              parts: parts.join(', '),
              held: say(heldPieces === 1 ? 'bo.held.todo.one' : 'bo.held.todo.many', {
                n: heldPieces,
              }),
            })}
      </span>
    </p>
  )
  // « Prochaine revue le 12/11/2029, trois ans après, au lieu du 14/03/2027 » (D3 v172), for
  // the level chosen (D3 v181, v185): `core`'s dates by level. Served to compliance only.
  const periods = file.reviewPeriods
  const approveNotes = Object.fromEntries(
    LEVELS.map((l) => {
      const next =
        risk?.nextReview[l] ?? (l === file.vigilanceLevel ? file.nextReviewOnApproval : null)
      if (!next) return [l, '']
      return [
        l,
        update && periods
          ? say('bo.update.decide.approve.note', {
              next: w.date(next),
              years: yearsWords(next, w),
              current: w.date(file.nextReviewAt),
              enhanced: periodWords(periods.enhanced, w),
              standard: periodWords(periods.standard, w),
              simplified: periodWords(periods.simplified, w),
            })
          : say('bo.grid.decide.approve.note', {
              next: w.date(next),
              years: yearsWords(next, w),
              level: say(`bo.grid.level.m.${l}`),
            }),
      ]
    }),
  ) as Record<Vigilance, string>
  // Who did it, as staff read it: « Isabelle K. (vous) ».
  const meId = w.me?.user.id
  const namer: Namer = (userId) => {
    const known = userId ? names.get(userId) : undefined
    if (!userId || !known) return null
    return userId === meId ? say('bo.queue.you', { name: short(known.name) }) : short(known.name)
  }
  // BO-43 of the match the grid's screening line names: the confirmed one first.
  const hits = (file.screening ?? []).filter((h) => h.hitId)
  const named =
    hits.find((h) => h.decision === 'confirmed') ??
    hits.find((h) => h.decision === 'pending') ??
    hits[0]
  const hitHref = named ? `/conformite/correspondances/${named.hitId}?dossier=${id}` : null
  // « Escaladé au responsable conformité » (D3 v185): the escalation of this review, if any.
  const escalated = escalationOf(timeline)
  const confirmedHit = (risk?.factors ?? []).find((f) => f.code === 'screening' && f.raised)
  const texts: DecisionTexts = {
    levelTitle: say('bo.decide.level'),
    levelLabel: say('bo.grid.decide.level'),
    levels: {
      simplified: say('bo.grid.level.simplified'),
      standard: say('bo.grid.level.standard'),
      enhanced: say('bo.grid.level.enhanced'),
    },
    reason: say('bo.grid.decide.reason'),
    reasonHelp: say('bo.grid.decide.reason.help', {
      level: say(`bo.vigilance.${risk?.proposed ?? file.vigilanceLevel ?? 'standard'}`),
    }),
    reasonMissing: say('bo.grid.decide.reason.missing', {
      level: say(`bo.vigilance.${risk?.proposed ?? file.vigilanceLevel ?? 'standard'}`),
    }),
    fileTitle: say(update ? 'bo.update.decide.file' : 'bo.decide.file'),
    choices: [
      {
        value: 'approve',
        label: say(update ? 'bo.update.decide.approve' : 'bo.decide.approve'),
        note: approveNotes,
      },
      { value: 'request', label: say('bo.decide.request'), note: '' },
      {
        value: 'reject',
        label: say('bo.decide.reject'),
        note: say(update && she ? 'bo.grid.decide.reject.note.she' : 'bo.decide.reject.note'),
      },
      {
        value: 'escalate',
        label: say('bo.grid.decide.escalate'),
        note: say('bo.grid.decide.escalate.note'),
      },
    ],
  }
  const review = (
    <>
      {tab === 'changements' && (
        <UpdateChanges
          file={file}
          name={name}
          she={she}
          here={here}
          canDecide={canDecide}
          canAsk={canAsk}
          compliance={isCompliance}
          piecesHref={`${base}?onglet=pieces${keep}`}
          names={names}
          w={w}
        />
      )}
      {tab === 'pieces' && (
        <Pieces
          file={file}
          selected={selected}
          here={here}
          canDecide={canDecide}
          canWaive={isCompliance}
          conflict={one(query.erreur) === HELD_CONFLICT}
          entity={name}
          namer={namer}
          w={w}
        />
      )}
      {tab === 'decision' && (
        <>
          {noteShown && (
            <Alone copilot={copilot}>
              <AdviserNote
                note={noteText}
                by={sent?.actorName ?? adviser?.name ?? ''}
                at={sent?.occurredAt ?? file.sentToHolderAt ?? ''}
                w={w}
              />
            </Alone>
          )}
          {/* D3 v172: an update's decision lists its points only when one is open. */}
          {(!update || pending.length + openRequests.length > 0) && (
            <Points file={file} w={w} short={copilot} />
          )}
          {copilot && (
            <div className="bo-review-beside">
              <PiecesAndScreening file={file} w={w} />
            </div>
          )}
          <Alone copilot={copilot}>
            <RiskBox
              file={file}
              risk={risk}
              w={w}
              update={!!update}
              name={namer}
              hitHref={hitHref}
            />
            <form action={fileDecision} className="iv-box" aria-labelledby="bo41-s3">
              <div className="iv-box__head">
                <h2 className="iv-box__title" id="bo41-s3">
                  {say(update ? 'bo.update.decide.title' : 'bo.decide.title')}
                </h2>
              </div>
              <input type="hidden" name="file" value={id} />
              <input type="hidden" name="back" value={here} />
              {!reviewing ? (
                <p className="iv-note">
                  <Icon name="info" />
                  <span>
                    {file.status === 'approved' && file.approvedAt
                      ? say('bo.decide.approved', {
                          date: w.date(file.approvedAt),
                          next: w.date(file.nextReviewAt),
                        })
                      : say('bo.decide.closed', { status: say(`bo.file.status.${file.status}`) })}
                  </span>
                </p>
              ) : (
                <div className="bo-stack bo-stack--lg">
                  {escalated && (
                    <div className="iv-banner iv-banner--info iv-wide" role="status">
                      <Icon name="info" />
                      <div className="iv-banner__body">
                        <b>
                          {say('bo.grid.escalated', {
                            date: w.date(escalated.at),
                            name:
                              namer(escalated.by) ??
                              (escalated.name ? short(escalated.name) : say('bo.history.auto')),
                          })}
                        </b>
                        {confirmedHit?.origin.kind === 'screening' &&
                          `${say(
                            update && confirmedHit.origin.screenedOn
                              ? 'bo.grid.escalated.hit.run'
                              : 'bo.grid.escalated.hit',
                            {
                              name,
                              date: w.date(
                                confirmedHit.origin.kind === 'screening'
                                  ? confirmedHit.origin.screenedOn
                                  : null,
                              ),
                            },
                          )} `}
                        {say(she ? 'bo.grid.escalated.text.she' : 'bo.grid.escalated.text')}
                      </div>
                    </div>
                  )}
                  {decision === 'staff' && (
                    // States 3 and 4: one sentence atop the box for who is not of compliance.
                    // The lock banner of the blocked decision (D3 v205), as for the first decider.
                    <div className="iv-banner iv-wide" role="status">
                      <Icon name="lock" />
                      <div className="iv-banner__body">
                        <b>{say('bo.look.admin')}</b>
                        {say(file.approvedBy ? 'bo.look.admin.second' : 'bo.look.admin.decision')}
                      </div>
                    </div>
                  )}
                  {selfLook && !locked && (
                    <div className="iv-banner iv-wide" role="status">
                      <Icon name="lock" />
                      <div className="iv-banner__body">
                        <b>{say('bo.look.self.title')}</b>
                        {say('bo.look.self.text', { date: w.date(file.approvedAt) })}
                      </div>
                    </div>
                  )}
                  {gate.banner?.kind === 'error' ? (
                    // D3 v187 state 4: the server refused (a screening came while the page was
                    // open): the error banner, which leads to what to do first.
                    <div className="iv-banner iv-banner--error iv-wide" role="alert">
                      <Icon name="error" />
                      <div className="iv-banner__body">
                        <b>{gate.banner.title}</b>
                        {gate.banner.text}{' '}
                        <Link className="iv-link" href={gate.banner.step.href}>
                          {gate.banner.step.label}
                        </Link>
                      </div>
                    </div>
                  ) : (
                    locked && (
                      <div className="iv-banner iv-wide" role="status">
                        <Icon name="lock" />
                        <div className="iv-banner__body">
                          {gate.banner ? (
                            // D3 v187 state 4: the screening owed first, then a match to review.
                            <>
                              <b>{gate.banner.title}</b>
                              {gate.banner.text}{' '}
                              <Link className="iv-link" href={gate.banner.step.href}>
                                {gate.banner.step.label}
                              </Link>
                            </>
                          ) : toValidate > 0 && openRequests.length === 0 ? (
                            <>
                              <b>{say('bo.update.locked')}</b>
                              {say('bo.update.locked.text')}
                            </>
                          ) : (
                            <>
                              <b>{say('bo.decide.locked.requests')}</b>
                              {say('bo.decide.locked.requests.text')}
                            </>
                          )}
                        </div>
                      </div>
                    )
                  )}
                  <DecisionFields
                    // Escalated, the fields start again: « Escalader » is no longer theirs.
                    key={escalated ? 'escalated' : refused ? 'refused' : 'open'}
                    chosen={refused ? LEVELS.find((l) => l === one(query.niveau)) : undefined}
                    texts={texts}
                    proposed={risk?.proposed ?? (file.vigilanceLevel as Vigilance | null) ?? null}
                    escalated={!!escalated}
                    disabled={locked || !isCompliance || selfLook}
                    // The second look confirms the level the first approver kept (BO-41): enhanced, or one below
                    // an enhanced proposal.
                    held={
                      file.approvedBy
                        ? ((file.vigilanceLevel as Vigilance | null) ?? undefined)
                        : undefined
                    }
                  />
                </div>
              )}
              {reviewing && (
                <div className="iv-box__foot">
                  <button
                    type="submit"
                    className="iv-button iv-button--primary"
                    disabled={locked || !isCompliance || selfLook}
                  >
                    {say('bo.decide.submit')}
                  </button>
                  <p className="iv-note" style={{ flex: 1, minWidth: 240 }}>
                    <Icon name="info" />
                    <span>
                      {/* Escalated, the sentence sits where D3 v185 puts it. */}
                      {!update
                        ? `${escalated ? `${say('bo.grid.decide.escalated.note')} ` : ''}${say('bo.decide.second')}`
                        : say(
                            update.change?.kind === 'country'
                              ? escalated
                                ? 'bo.grid.update.note.country.escalated'
                                : 'bo.update.decide.note.country'
                              : escalated
                                ? 'bo.grid.update.note.escalated'
                                : 'bo.update.decide.note',
                          )}
                    </span>
                  </p>
                </div>
              )}
            </form>
          </Alone>
        </>
      )}
      {tab === 'demandes' && (
        <FileRequests
          file={file}
          holder={name}
          gender={genderOf(holder?.person?.civility)}
          advised={adviser !== null && Boolean(adviser.name)}
          query={query}
          tab={here}
          w={w}
        />
      )}
      {tab === 'historique' && (
        <History
          id={id}
          w={w}
          names={names}
          file
          note={noteShown && noteText ? `${base}?onglet=decision#bo41-note` : null}
        />
      )}
    </>
  )
  return (
    <Page title={say('bo.file.title')}>
      <Outcome
        query={{
          ...(refused || fieldError || (one(query.erreur) === HELD_CONFLICT && selected?.held)
            ? { ...query, erreur: undefined }
            : query),
          ...(waiverDone ? { fait: undefined } : {}),
        }}
        w={w}
      />
      {/* D3 v210 state 6: the toast names the piece and its entity on its second line. */}
      {waiverDone && selected && (
        <StatusBanner tone="success" wide title={say(`bo.done.${waiverDone}`)} locale={locale}>
          {say('bo.waiver.panel.sub', { piece: say(`bo.req.kind.${selected.kind}`), entity: name })}
        </StatusBanner>
      )}
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href="/conformite">
          <Icon name="chevron-left" />
          {say('bo.file.back')}
        </Link>
        <HeadActions
          actions={[
            {
              label: say('bo.copilot.open'),
              href: copilot ? closed : `${closed}&copilote=1`,
              scroll: false,
              // « IA Copilote », saying whether its panel is open (D0 v105, D3 v149 and v150).
              ai: true,
              expanded: copilot,
            },
            ...(canAsk
              ? [{ label: say('bo.sub.request'), href: `${base}/demande`, icon: 'send' as const }]
              : []),
            // BO-42 « 3. Registres » of an entity's file, once consulted (D3 v187).
            ...(file.registers
              ? [{ label: say('bo.decide.registers.link'), href: `/conformite/entites/${file.id}` }]
              : // An entity's category, or its ownership (#889), to decide without registers
                // consulted yet: its way (#897).
                category + ownership + powers > 0
                ? [
                    {
                      label: say(
                        category > 0
                          ? 'bo.decide.category.link'
                          : ownership > 0
                            ? 'bo.decide.ownership.link'
                            : 'bo.decide.powers.link',
                      ),
                      href: `/conformite/entites/${file.id}`,
                    },
                  ]
                : []),
          ]}
          locale={locale}
        />
      </div>
      {update ? (
        <UpdateHead
          file={file}
          name={name}
          adviser={
            adviser?.name
              ? adviser.firm
                ? `${adviser.name}, ${adviser.firm}`
                : adviser.name
              : null
          }
          order={order}
          orderWords={
            order && fund ? `${fund.short}, ${w.money(order.amount, order.currency)}` : ''
          }
          reviewer={reviewer}
          names={names}
          she={she}
          w={w}
          todo={todoLine}
        />
      ) : (
        <FileHead
          file={file}
          name={name}
          adviser={
            adviser?.name
              ? adviser.firm
                ? `${adviser.name}, ${adviser.firm}`
                : adviser.name
              : null
          }
          order={order}
          orderWords={
            order && fund ? `${fund.short}, ${w.money(order.amount, order.currency)}` : ''
          }
          names={names}
          w={w}
          she={she}
          deposit={deposit}
          note={noteShown ? { href: noteText ? `${base}?onglet=decision#bo41-note` : null } : null}
          todo={todoLine}
        />
      )}
      <RecordTabs
        label={say('bo.file.tabs')}
        locale={locale}
        tabs={tabs.map((t) => ({
          href: `${base}?onglet=${t}${keep}`,
          label: say(
            t === 'changements'
              ? 'bo.update.tab.changes'
              : t === 'decision' && update
                ? 'bo.update.tab.decision'
                : `bo.file.tab.${t}`,
          ),
          current: t === tab,
          ...(t === 'changements' && toValidate
            ? { count: toValidate, todo: true }
            : t === 'pieces' && openPieces.length
              ? { count: openPieces.length, todo: true }
              : t === 'decision' && pending.length + openRequests.length
                ? { count: pending.length + openRequests.length, todo: true }
                : // D3 v209 state 6: « Demandes 1 », the requests still open.
                  t === 'demandes' && openRequests.length
                  ? { count: openRequests.length, todo: true }
                  : {}),
        }))}
      />
      {copilot ? (
        // The review's own width decides whether the panel sits beside it (`copilot.css`).
        <div className="bo-review-cols">
          <PageColumns
            sideWidth="420px"
            stay
            main={
              <>
                {review}
                <p className="iv-note">
                  <Icon name="info" />
                  <span>{say('bo.copilot.note')}</span>
                </p>
              </>
            }
            side={
              <CopilotSide
                fileId={id}
                close={closed}
                office={isCompliance ? 'compliance' : 'middle_office'}
                label={say(
                  `assistant.copilot.role.${isCompliance ? 'compliance' : 'middle_office'}.region`,
                )}
                locale={locale}
              />
            }
            sideLabel={say(
              `assistant.copilot.role.${isCompliance ? 'compliance' : 'middle_office'}.region`,
            )}
          />
        </div>
      ) : (
        review
      )}
      {refusing === '1' && canDecide && (
        <UrlDialog
          close={here}
          title={say('bo.refusal.file.title')}
          form="bo41-refus"
          submit={say('bo.refusal.submit')}
          cancel={say('bo.cancel')}
          blocked={
            !shareable
              ? say('bo.refusal.shared.unavailable.why')
              : shareable.shareable.length === 0
                ? say('bo.refusal.shared.none.why')
                : undefined
          }
          danger
          wide
          locale={locale}
        >
          <form id="bo41-refus" action={fileAction} className="bo-stack">
            <p>{say('bo.refusal.file.lead', { name })}</p>
            <input type="hidden" name="file" value={id} />
            <input type="hidden" name="action" value="reject" />
            <input type="hidden" name="back" value={here} />
            <TextArea
              name="reason"
              label={say('bo.refusal.internal')}
              help={say('bo.refusal.internal.help')}
              required
              locale={locale}
            />
            {/* BO-94's shareable reasons (#574; D3 v191 `BO-41-refus-motifs-etats`): picked in
                the list, its text read in the client's language, which `core` stores as written.
                None set, or the list not read, the refusal waits (PRD principle 6; states 2, 3). */}
            {shareable && shareable.shareable.length > 0 ? (
              <SharedReason
                options={shareable.shareable}
                label={say('bo.refusal.shared')}
                help={say('bo.refusal.shared.help')}
                reads={say('bo.refusal.shared.reads', { text: '{{text}}' })}
                choose={say('bo.refusal.shared.choose')}
                locale={locale}
              />
            ) : shareable ? (
              <StatusBanner tone="warning" title={say('bo.refusal.shared.none')} locale={locale}>
                {say('bo.refusal.shared.none.text')}
                {isAdmin && (
                  <>
                    {' '}
                    {noneWhere[0]}
                    <Link className="iv-link" href="/administration/parametres/conformite">
                      {say('bo.refusal.shared.none.link')}
                    </Link>
                    {noneWhere[1]}
                  </>
                )}
              </StatusBanner>
            ) : (
              <StatusBanner
                tone="error"
                title={say('bo.refusal.shared.unavailable')}
                actions={
                  <ButtonLink as={Link} href={`${here}&refuser=1`} variant="secondary" size="sm">
                    {say('bo.refusal.shared.retry')}
                  </ButtonLink>
                }
                locale={locale}
              >
                {say('bo.refusal.shared.unavailable.text')}
              </StatusBanner>
            )}
          </form>
        </UrlDialog>
      )}
      {asked && isCompliance && (
        <UrlPanel
          clear
          close={`${here}&piece=${asked.id}`}
          title={say(giving ? 'bo.piece.waive.title' : 'bo.waiver.refuse')}
          sub={say('bo.waiver.panel.sub', {
            piece: say(`bo.req.kind.${asked.kind}`),
            entity: name,
          })}
          form="bo41-waiver"
          submit={say(giving ? 'bo.waiver.give' : 'bo.waiver.refuse')}
          locale={locale}
        >
          <form id="bo41-waiver" action={requirementAction} className="bo-stack">
            <input type="hidden" name="requirement" value={asked.id} />
            <input type="hidden" name="action" value={giving ? 'waive' : 'reject'} />
            <input type="hidden" name="told" value={giving ? 'waiver_given' : 'waiver_refused'} />
            <input
              type="hidden"
              name="back"
              value={`${here}&piece=${asked.id}&dispense=${waiving}`}
            />
            <input type="hidden" name="after" value={`${here}&piece=${asked.id}`} />
            <WaiverRequest r={asked} entity={name} w={w} />
            <TextArea
              name="reason"
              label={say(giving ? 'bo.waiver.panel.reason' : 'bo.waiver.panel.message')}
              help={
                giving
                  ? say('bo.waiver.panel.reason.help')
                  : fieldError
                    ? say('bo.waiver.panel.message.short')
                    : say('bo.waiver.panel.message.help', {
                        name: asked.waiver?.asked.by ?? name,
                      })
              }
              error={
                fieldError &&
                (fieldError.long
                  ? say('bo.waiver.error.long')
                  : say(giving ? 'bo.waiver.error.reason' : 'bo.waiver.error.message'))
              }
              keepHelp
              maxLength={2000}
              required
              autoFocus={!!fieldError}
              locale={locale}
            />
            <p className="iv-note">
              <Icon name="info" />
              <span>
                {say(giving ? 'bo.waiver.panel.give.after' : 'bo.waiver.panel.refuse.after')}
              </span>
            </p>
          </form>
        </UrlPanel>
      )}
      {piece && canDecide && (
        <UrlPanel
          close={`${here}&piece=${piece.id}`}
          title={say(refusing === 'piece' ? 'bo.piece.reject.title' : 'bo.piece.waive.title')}
          sub={say(`bo.req.kind.${piece.kind}`)}
          form="bo41-piece"
          submit={say(refusing === 'piece' ? 'bo.piece.reject' : 'bo.piece.waive')}
          locale={locale}
        >
          <form id="bo41-piece" action={requirementAction} className="bo-stack">
            <input type="hidden" name="requirement" value={piece.id} />
            <input type="hidden" name="action" value={refusing === 'piece' ? 'reject' : 'waive'} />
            <input type="hidden" name="back" value={`${here}&piece=${piece.id}`} />
            <TextArea
              name="reason"
              label={say('bo.piece.reason')}
              help={say(refusing === 'piece' ? 'bo.piece.reason.reject' : 'bo.piece.reason.waive')}
              required
              locale={locale}
            />
          </form>
        </UrlPanel>
      )}
    </Page>
  )
}

/** The error of a waiver's panel, said under its field (D3 v210 5): empty, or too long. */
function waiverFieldError(code: string | undefined, _w: Words): { long: boolean } | null {
  if (code === 'invalid.reason.required' || code === 'invalid.message.required')
    return { long: false }
  if (code === 'invalid.reason.too_long' || code === 'invalid.message.too_long')
    return { long: true }
  return null
}

/**
 * What BO-41's « Décision » holds only while the copilot is not beside it: with the panel beside
 * the review, the tab shortens (D3 v145 `BO-46-copilote`, v149's note); stacked under it on a
 * narrow screen, the review stays whole (v150). `display: contents` keeps the column's spacing.
 */
function Alone({ copilot, children }: { copilot: boolean; children: ReactNode }) {
  return copilot ? <div className="bo-review-alone">{children}</div> : children
}

/** « trois ans »: the years from today to the next review an approval sets. */
function yearsWords(next: string, w: Words) {
  const n = Number(next.slice(0, 4)) - new Date().getUTCFullYear()
  return w.say(`bo.update.years.${n}`) || w.say('bo.update.years.n', { n })
}

/** « 1 an », « 3 ans »: a review period in the note. */
const periodWords = (n: number, w: Words) =>
  w.say(n === 1 ? 'bo.update.period.one' : 'bo.update.period', { n })
