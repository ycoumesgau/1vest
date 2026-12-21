import { Icon, Select, TextArea } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Fragment } from 'react'
import {
  type CheckCounts,
  canMarkSeen,
  checkNote,
  checkText,
  checkTitle,
  countsOf,
  leftToDo,
  lineActionsOf,
  pointsOf,
  readyToCheck,
  resultOf,
} from '../../../../lib/checks'
import {
  bo,
  fileOf,
  holderName,
  holderOf,
  type Requirement,
  subscriptionOf,
} from '../../../../lib/core'
import { genderOf } from '../../../../lib/emailed'
import { fundOffice } from '../../../../lib/funds'
import { offPathMenu } from '../../../../lib/offpath'
import { NO_PAPER, paperStory } from '../../../../lib/paper'
import { pieceMessage } from '../../../../lib/refusal-params'
import {
  itemsOf,
  pieceLinks,
  piecesToDecide,
  REFUSAL_REASONS,
  refusable,
  refusalWords,
  requestsTab,
} from '../../../../lib/requests'
import { sayer, type Words, words } from '../../../../lib/say'
import { adviserOf, staff } from '../../../../lib/subjects'
import { RecordTabs, SubmitOnce } from '../../_parts/client'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { HeadActions } from '../../_parts/head'
import { UrlDialog, UrlRowPanel } from '../../_parts/overlay'
import { PieceGlance } from '../../_parts/piece-preview'
import { pieceTexts } from '../../_parts/piece-texts'
import { PieceRefusal } from '../../_parts/refusal'
import { requirementAction, seeCheck, subscriptionAction } from '../../actions'
import { EnterOpenDialog, EnterSaved, enterEntries, enterOpen, enterSaid } from './enter'
import { ProgressBox, ruleOf, SignaturesBox } from './institutional'
import { OffPathDialogs, OffPathLegend, offPathOpen } from './offpath'
import { PaperBanner, PaperTab, RecordPaper, RecordPaperHeld } from './paper'
import { CheckLines, RecordHead } from './parts'
import { Declarations, Documents, History, Order, Payment, Requests } from './tabs'

export const dynamic = 'force-dynamic'

const TABS = [
  'controle',
  'ordre',
  'declarations',
  'paiement',
  'demandes',
  'documents',
  'historique',
] as const
type Tab = (typeof TABS)[number]

/** The shared reasons of a refusal (Q12): the list the canvas says « vient des paramètres ». */
const SHARED_REASONS = [
  'incomplete',
  'eligibility',
  'minimum',
  'suitability',
  'payer',
  'other',
] as const

/**
 * BO-21, a retail subscription (D3 v92, `BO-21-controle` and its states): the head with the two
 * gates, the control's lines and the decision, the order, the declarations and the signature, the
 * payment, the requests, the documents and the history.
 */
/** The shared reason goes to `core` in French, the investors' language by default, whatever
 * the staff member's language: `core` stores it as written and the investor reads it. */
const shared = sayer('fr')

export default async function SubscriptionRecord({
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
  const s = await subscriptionOf(id)
  if (!s) notFound()
  const tab: Tab = TABS.find((t) => t === one(query.onglet)) ?? 'controle'
  const [holder, checks, names] = await Promise.all([
    s.holderId ? holderOf(s.holderId) : null,
    bo.checks(id),
    staff(),
  ])
  const file = holder?.file ? await fileOf(holder.file.id) : null
  // BO-22: an LP order before its entity is named by its client group (D3 v208).
  const institutional = s.channel === 'institutional'
  const name =
    s.holderName ??
    (institutional && !s.holderId ? (s.clientGroup?.name ?? '') : holderName(holder))
  const lines = checks?.lines ?? null
  const counts = lines ? countsOf(lines) : null
  const context = {
    channel: s.channel,
    shareClass: lines?.find((l) => l.n === 1)?.params?.class ?? null,
  }
  // A blocking line's own action (D3 v165): the session's rights on the fund read only then.
  const actions = lines
    ? await lineActionsOf(
        lines,
        async () => fundOffice(s.fundId),
        s.fundId,
        context.shareClass,
        say,
        // BO-42 is served to compliance only: the entity's file link where it is (D3 v186).
        file && 'registers' in file ? file.id : null,
      )
    : {}
  const base = `/souscriptions/${id}`
  const here = `${base}?onglet=${tab}`
  // Once the middle office has checked, the order waits for the file: nothing left to decide here.
  const checked = !!s.middleOfficeCheckedAt
  const canCheck = s.actions.includes('check') && !checked
  // BO-22's decision (#721 point 29): « Accepter l'engagement » once signed, when no line blocks
  // and every line to look at is seen; `core` holds the same gate.
  const canAccept = institutional && s.actions.includes('confirm_commitment')
  const acceptReady = canAccept && !!counts && counts.block === 0 && counts.seen === counts.look
  const canReject = s.actions.includes('reject')
  const ready = readyToCheck(canCheck, counts, s.channel)
  const looked = one(query.voir)
  const line = lines?.find((l) => String(l.n) === looked)
  const lineText = line ? checkText(line, w, context) : null
  // « Vu » is the middle office's, on a line to look at of an order it checks (`core` holds it).
  const canSee = canMarkSeen(s, line)
  const lookLines = (lines ?? []).filter((l) => resultOf(l) === 'look').sort((a, b) => a.n - b.n)
  const at = line ? lookLines.findIndex((l) => l.n === line.n) : -1
  const method = lines?.find((l) => l.n === 9)?.params?.paymentMethod
  const pay = method ? say(`bo.look.pay.${method}`) : ''
  // A form signed on paper, filed by the adviser (#243): `core` says it waits; the timeline
  // tells who filed it, what voided it once the order was corrected, or who recorded it.
  const story =
    s.paperSignature || s.status === 'awaiting_signature' || s.signedAt
      ? paperStory(s, (await bo.timeline(id)) ?? [])
      : NO_PAPER
  const paper =
    story.waiting ?? story.held?.filing ?? story.voided?.filing ?? story.recorded?.filing ?? null
  // Recorded, the tab keeps the paper's story while the middle office checks the order (D3 v109
  // `BO-21-papier-enregistree`); later on, the declarations tab says it was signed on paper.
  const onPaper = !!(
    story.waiting ||
    story.held ||
    story.closed ||
    story.voided ||
    (story.recorded && s.status === 'under_review')
  )
  const paperDocs = onPaper && s.holderId ? ((await bo.holderDocuments(s.holderId)) ?? []) : []
  const paperNames = {
    adviser: paper?.by.name ?? (onPaper ? ((await adviserOf(s)).name ?? '') : ''),
    holder: name,
  }
  // BO-22's side column: the signatures of the form and the progress.
  const [signatories, events] = institutional
    ? await Promise.all([bo.signatories(id), bo.timeline(id)])
    : [null, null]
  // A list that could not be read is said, not shown empty.
  const requests = await bo.requests(id)
  // The items whose pieces the requests' messages carry: the holder's file's and the order's.
  // `null` when one could not be read: the tab says so rather than drop verdicts or buttons.
  const orderItems = await bo.orderRequirements(id)
  const items = itemsOf(file, !!holder?.file, orderItems)
  // The tab counts the pieces sent in the requests that the viewer has to decide (D3 v123).
  const threads = await Promise.all((requests ?? []).map((r) => bo.request(r.id)))
  const toDecide = piecesToDecide(threads, items ?? [], w.me?.staffRoles ?? []).length
  // « Refuser » on a piece that waits (D3 v121): its panel asks the reason, as BO-41's does.
  const refusingPiece = refusable(items ?? [], one(query['refuser-piece']), w.me?.staffRoles ?? [])
  // The panel names the piece, who sent it and when, and writes to them (D3 v123).
  const refusal = refusingPiece
    ? refusalWords(
        refusingPiece,
        threads,
        (s.holderId ? await bo.holderDocuments(s.holderId) : null) ?? [],
        say,
        (at) => w.date(at),
        s.adviserUserId ?? null,
      )
    : null
  // The texts compliance set in BO-94 (#574), in the language of whoever reads the refusal: the
  // reason's name and its message go to them as they read their space.
  const texts = refusingPiece ? await bo.refusalTexts({ requirement: refusingPiece.id }) : null
  const reader = sayer(texts?.locale ?? 'fr')
  const canRecord = !!story.waiting && s.actions.includes('record_offline_signature')
  // Recorded too late: the file was refused while the dialog was open (D3 v211, 409 `file_rejected`).
  const heldWhileOpen =
    !!story.held &&
    one(query.signer) !== undefined &&
    one(query.erreur) === 'conflict.wrong_status.file_rejected'
  // While the form waits, the order's next step is the middle office's task « Enregistrer une
  // signature papier » (`paper_signature`, opened by `core` with the filing): its role and its
  // holder say who acts, not the order's owner, which stays the client's until it moves.
  // Once held by the file's refusal (D3 v211), it is « Décider des ordres ouverts ».
  // So once the online signature is closed by it (D3 v217).
  const taskKind = story.waiting
    ? 'paper_signature'
    : story.held || story.closed
      ? 'decide_open_orders'
      : null
  const task = taskKind
    ? ((await bo.tasks()) ?? []).find(
        (t) => t.kind === taskKind && t.subscriptionId === id && t.status === 'open',
      )
    : undefined
  const head = task
    ? { ...s, ownerRole: task.role ?? 'middle_office', ownerUserId: task.assigneeUserId }
    : s
  return (
    <Page title={say('bo.sub.title', { reference: s.reference })}>
      {/* A refusal of a dialog is said in the dialog, with what was typed (D3 v109). */}
      <Outcome
        query={{
          ...query,
          ...((one(query.signer) && canRecord) ||
          heldWhileOpen ||
          offPathOpen(s, query) ||
          enterOpen(s, file, !!story.waiting, query)
            ? { erreur: undefined }
            : {}),
          // A saved entry is said in a toast (D3 v127 `BO-21-saisir-enregistree`).
          ...(enterSaid(query) ? { fait: undefined } : {}),
        }}
        w={w}
      />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href="/souscriptions">
          <Icon name="chevron-left" />
          {say('bo.sub.back')}
        </Link>
        <HeadActions
          actions={
            s.actions.includes('request_info')
              ? [{ label: say('bo.sub.request'), href: `${base}/demande`, icon: 'send' }]
              : []
          }
          // « Autres actions » (D3 v111): the paper signature (also the banner's button),
          // « Reprendre la main » and « Annuler », as `core` offers them.
          more={offPathMenu(
            s,
            {
              here,
              paper: canRecord ? `${base}?onglet=declarations&signer=1` : null,
              enter: enterEntries(s, file).length === 0 ? null : story.waiting ? 'held' : 'open',
            },
            say,
          )}
          locale={locale}
        />
      </div>
      <RecordHead
        s={head}
        holder={name}
        file={file}
        names={names}
        w={w}
        paper={story}
        reviewLink={!!file && 'registers' in file}
        remaining={
          counts && ((s.status === 'under_review' && canCheck) || canAccept) ? (
            <div className="bo-todo-sep-wrap">
              <LeftToDo counts={counts} w={w} />
            </div>
          ) : null
        }
      />
      <PaperBanner
        story={story}
        names={paperNames}
        record={canRecord ? `${base}?onglet=declarations&signer=1` : null}
        reject={(story.held || story.closed) && canReject ? `${here}&refuser=1` : null}
        w={w}
      />
      <RecordTabs
        label={say('bo.sub.tabs')}
        locale={locale}
        tabs={TABS.map((t) => ({
          href: `${base}?onglet=${t}`,
          label: say(`bo.sub.tab.${t}`),
          current: t === tab,
          ...(t === 'controle' && counts ? { points: pointsOf(counts) } : {}),
          ...(t === 'declarations' && canRecord
            ? { count: 1, todo: true, said: say('bo.paper.tab.todo') }
            : {}),
          // D3 v120 `BO-21-demandes`: the tab counts the requests still waiting.
          ...requestsTab(t, requests ?? [], say, toDecide),
        }))}
      />
      {tab === 'controle' && (
        <div className={institutional ? 'iv-pagecols' : undefined}>
          <div className={institutional ? 'iv-pagecols__main' : undefined}>
            {lines ? (
              <CheckLines
                id="bo21-checks"
                lines={lines}
                w={w}
                base={here}
                context={context}
                ask={s.actions.includes('request_info') ? `${base}/demande` : null}
                actions={actions}
                open={line ? line.n : null}
                panel="bo21-point"
              />
            ) : (
              // An LP order before its entity and class has no line yet (BO-22); any other failed to read.
              <p className="iv-note">
                <Icon name="info" />
                <span>
                  {say(
                    s.channel === 'institutional'
                      ? 'bo.check.institutional'
                      : 'bo.check.unavailable',
                  )}
                </span>
              </p>
            )}
            {checked && s.status === 'under_review' && (
              <p className="iv-note" style={{ marginTop: 12 }}>
                <Icon name="check" />
                <span>{say('bo.sub.checked.wait', { date: w.date(s.middleOfficeCheckedAt) })}</span>
              </p>
            )}
            {(canCheck || canReject) && !canAccept && (
              <div className="iv-box__foot" style={{ marginTop: 12 }}>
                {canCheck && (
                  <form action={subscriptionAction}>
                    <input type="hidden" name="subscription" value={id} />
                    <input type="hidden" name="action" value="check" />
                    <input type="hidden" name="back" value={here} />
                    {/* Once: pressed again before the page came back, « L'état a changé » (J3's
                      replay). */}
                    <SubmitOnce
                      label={say('bo.sub.check')}
                      className="iv-button iv-button--primary"
                      disabled={!ready}
                    />
                  </form>
                )}
                {canReject && (
                  <Link
                    className="iv-button iv-button--secondary"
                    href={`${here}&refuser=1`}
                    scroll={false}
                  >
                    {say('bo.sub.reject')}
                  </Link>
                )}
                {canCheck && (
                  <p className="iv-note" style={{ flex: 1, minWidth: 240 }}>
                    <Icon name="info" />
                    <span>{counts ? checkNote(counts, ready, say) : say('bo.sub.check.rule')}</span>
                  </p>
                )}
              </div>
            )}
            {canAccept && (
              <div className="iv-box__foot" style={{ marginTop: 12 }}>
                <form action={subscriptionAction}>
                  <input type="hidden" name="subscription" value={id} />
                  <input type="hidden" name="action" value="confirm_commitment" />
                  <input type="hidden" name="back" value={here} />
                  <SubmitOnce
                    label={say('bo.inst.accept')}
                    className="iv-button iv-button--primary"
                    disabled={!acceptReady}
                    describedBy="bo22-effet"
                  />
                </form>
                {canReject && (
                  <Link
                    className="iv-button iv-button--secondary"
                    href={`${here}&refuser=1`}
                    scroll={false}
                  >
                    {say('bo.sub.reject')}
                  </Link>
                )}
                <p className="iv-note" id="bo22-effet" style={{ flex: 1, minWidth: 240 }}>
                  <Icon name="info" />
                  <span>{say(acceptReady ? 'bo.inst.accept.rule' : 'bo.inst.accept.wait')}</span>
                </p>
              </div>
            )}
            <OffPathLegend
              paper={canRecord}
              enter={enterEntries(s, file).length > 0 && !story.waiting}
              s={s}
              w={w}
            />
          </div>
          {institutional && (
            <aside className="iv-pagecols__side" aria-label={say('bo.inst.side')}>
              <SignaturesBox view={signatories} rule={ruleOf(lines)} w={w} />
              <ProgressBox
                s={s}
                events={events ?? []}
                holder={name}
                approvedAt={file?.approvedAt ?? null}
                lastSignatureAt={s.signedAt}
                w={w}
              />
            </aside>
          )}
        </div>
      )}
      {tab === 'ordre' && <Order s={s} w={w} />}
      {tab === 'declarations' &&
        (onPaper ? (
          <PaperTab s={s} story={story} names={paperNames} docs={paperDocs} w={w} />
        ) : (
          <Declarations s={s} holder={name} w={w} />
        ))}
      {tab === 'paiement' && <Payment s={s} holder={name} w={w} />}
      {tab === 'demandes' && (
        <Requests
          s={s}
          w={w}
          list={requests}
          holder={name}
          formWaits={!!story.waiting}
          items={items}
          fileBy={file?.approvedBy ?? null}
          query={query}
          tab={here}
          gender={genderOf(holder?.person?.civility)}
        />
      )}
      {tab === 'documents' && <Documents s={s} w={w} />}
      {tab === 'historique' && <History id={id} w={w} names={names} />}
      {one(query.signer) && canRecord && story.waiting && (
        <UrlDialog
          close={here}
          title={say('bo.paper.dlg.title')}
          form="bo21-papier"
          submit={say(
            one(query.erreur) && !one(query.erreur)?.startsWith('invalid.signedOn.')
              ? 'bo.paper.dlg.retry'
              : 'bo.paper.dlg.submit',
          )}
          cancel={say('bo.cancel')}
          wide
          locale={locale}
        >
          <RecordPaper
            s={s}
            f={story.waiting}
            story={story}
            names={paperNames}
            docs={paperDocs}
            back={here}
            again={{
              error: one(query.erreur) ?? null,
              signedOn: one(query.signe) ?? null,
              reason: one(query.motif) ?? null,
            }}
            w={w}
          />
        </UrlDialog>
      )}
      {heldWhileOpen && story.held && (
        <UrlDialog
          close={here}
          title={say('bo.paper.dlg.title')}
          form="bo21-papier-refuse"
          submit=""
          cancel={say('bo.close')}
          closeOnly
          wide
          locale={locale}
        >
          <RecordPaperHeld s={s} h={story.held} names={paperNames} docs={paperDocs} w={w} />
        </UrlDialog>
      )}
      {refusingPiece && refusal && (
        <PieceRefusal
          close={pieceLinks(id, refusingPiece.id).back}
          title={say('bo.piece.reject.title')}
          sub={refusal.sub}
          submit={say('bo.piece.reject.title')}
          legend={say('bo.req.refuse.legend')}
          messageLabel={refusal.to}
          help={say('bo.req.refuse.help')}
          // What the sender reads is written in their language, the texts as BO-94 holds them.
          compose={reader('bo.req.refuse.with')}
          reasons={REFUSAL_REASONS.map((key) => ({
            value: key,
            label: say(`bo.req.refuse.reason.${key}`),
            shared: reader(`bo.req.refuse.reason.${key}`),
            // « Autre » writes nothing: the person says why.
            message: key === 'other' ? '' : pieceMessage(texts, key, reader),
          }))}
          requirement={refusingPiece.id}
          back={pieceLinks(id, refusingPiece.id).back}
          action={requirementAction}
          locale={locale}
        />
      )}
      <OffPathDialogs s={s} holder={holder} name={name} here={here} query={query} w={w} />
      {file && enterOpen(s, file, !!story.waiting, query) && (
        <EnterOpenDialog
          s={s}
          holder={holder}
          file={file}
          name={name}
          here={here}
          query={query}
          w={w}
        />
      )}
      <EnterSaved s={s} holder={holder} file={file} name={name} here={here} query={query} w={w} />
      {one(query.refuser) && canReject && (
        <UrlDialog
          close={here}
          title={say('bo.refusal.title')}
          form="bo21-refus"
          submit={say('bo.refusal.submit')}
          cancel={say('bo.cancel')}
          danger
          wide
          locale={locale}
        >
          <form id="bo21-refus" action={subscriptionAction} className="bo-stack">
            <p>
              {say(story.closed ? 'bo.sigclosed.refusal.lead' : 'bo.refusal.lead', {
                reference: s.reference,
                name,
              })}
            </p>
            <input type="hidden" name="subscription" value={id} />
            <input type="hidden" name="action" value="reject" />
            <input type="hidden" name="back" value={here} />
            <TextArea
              name="reason"
              label={say('bo.refusal.internal')}
              help={say('bo.refusal.internal.help')}
              required
              locale={locale}
            />
            <Select
              name="sharedReason"
              label={say('bo.refusal.shared')}
              help={say('bo.refusal.shared.help')}
              required
              defaultValue=""
              placeholder={say('bo.refusal.shared.choose')}
              options={[
                ...SHARED_REASONS.map((key) => ({
                  value: shared(`bo.refusal.reason.${key}`),
                  label: say(`bo.refusal.reason.${key}`),
                })),
              ]}
              locale={locale}
            />
            {story.closed && (
              <p className="iv-note">
                <Icon name="warning" />
                <span>{say('bo.sigclosed.refusal.warning')}</span>
              </p>
            )}
            <p className="iv-note">
              <span>{say(story.closed ? 'bo.sigclosed.refusal.note' : 'bo.refusal.note')}</span>
            </p>
          </form>
        </UrlDialog>
      )}
      {line && lineText && (
        <UrlRowPanel
          id="bo21-point"
          row={String(line.n)}
          close={here}
          title={`${line.n}. ${checkTitle(line, say)}`}
          sub={
            pay
              ? say('bo.look.sub.pay', { reference: s.reference, name, pay })
              : say('bo.look.sub', { reference: s.reference, name })
          }
          position={at >= 0 ? say('bo.look.position', { n: at + 1, total: lookLines.length }) : ''}
          previous={{
            label: say('bo.look.previous'),
            href: at > 0 ? `${here}&voir=${lookLines[at - 1]?.n}` : null,
          }}
          next={{
            label: say('bo.look.next'),
            href:
              at >= 0 && at < lookLines.length - 1 ? `${here}&voir=${lookLines[at + 1]?.n}` : null,
          }}
          keysLabel={say('bo.look.keys')}
          of="list"
          form={canSee ? 'bo21-vu' : undefined}
          actions={
            canSee ? (
              // `data-seen`: a line seen already, which a guided journey does not mark again (J1).
              <button
                type="submit"
                form="bo21-vu"
                className="iv-button iv-button--primary"
                data-seen={line.seen ? '' : undefined}
              >
                {say(line.seen ? 'bo.look.again' : 'bo.look.submit')}
              </button>
            ) : undefined
          }
          wide
          locale={locale}
        >
          <form id="bo21-vu" action={seeCheck} className="bo-contents">
            <section className="iv-sidepanel__sec">
              <h3>{say('bo.look.what')}</h3>
              <p>{lineText.see}</p>
              {lineText.compare.map((pair) => (
                <div className="iv-compare" key={pair.map((v) => v.label).join()}>
                  {pair.map((v) => (
                    <div key={v.label}>
                      <span className="iv-compare__src">
                        <Icon name={v.icon} />
                        {v.label}
                      </span>
                      <span className="iv-compare__val">{v.value}</span>
                    </div>
                  ))}
                </div>
              ))}
              {lineText.facts.length > 0 && (
                <dl className="iv-kv iv-kv--stacked">
                  {lineText.facts.map((fact) => (
                    <Fragment key={fact.label}>
                      <dt>{fact.label}</dt>
                      <dd>{fact.value}</dd>
                    </Fragment>
                  ))}
                </dl>
              )}
            </section>
            {lineText.piece && (
              <PieceOf
                id={lineText.piece}
                requirement={file?.requirements.find((r) => r.documentId === lineText.piece)}
                w={w}
              />
            )}
            <input type="hidden" name="subscription" value={id} />
            <input type="hidden" name="line" value={line.n} />
            <input type="hidden" name="back" value={here} />
            {canSee && (
              <section className="iv-sidepanel__sec">
                <TextArea
                  name="comment"
                  label={say('bo.look.comment')}
                  help={say('bo.look.comment.help')}
                  optional
                  maxLength={1000}
                  defaultValue={line.seen?.comment ?? ''}
                  className="bo-fill"
                  locale={locale}
                />
              </section>
            )}
          </form>
        </UrlRowPanel>
      )}
    </Page>
  )
}

/**
 * Line 9's piece (D3 `BO-21-regarder`, « La pièce »): the holder's bank statement, opened full
 * screen as on BO-41 (`/piece/:id`, the read logged by `core`), and where compliance stands on it.
 */
function PieceOf({
  id,
  requirement,
  w,
}: {
  id: string
  requirement: Requirement | undefined
  w: Words
}) {
  const { say } = w
  const status = requirement?.status
  const caption =
    status === 'accepted' && requirement?.decidedAt
      ? say('bo.look.piece.accepted', { date: w.date(requirement.decidedAt) })
      : status === 'received' || status === 'in_review'
        ? say('bo.look.piece.received')
        : say('bo.look.piece.other')
  return (
    <section className="iv-sidepanel__sec">
      <div className="bo-row">
        <h3 style={{ flex: 1, margin: 0 }}>{say('bo.look.piece')}</h3>
        <a
          aria-haspopup="dialog"
          className="iv-button iv-button--tertiary iv-button--sm"
          href={`/piece/${encodeURIComponent(id)}`}
          data-title={say('bo.look.piece')}
          title={say('bo.piece.open')}
        >
          <Icon name="fullscreen" />
          {say('bo.look.piece.full')}
        </a>
      </div>
      <PieceGlance
        documentId={id}
        title={say('bo.look.piece')}
        region={say('bo.piece.page')}
        texts={pieceTexts(w)}
        locale={w.locale}
      />
      <span className="bo-sub">{caption}</span>
    </section>
  )
}

/** What is left before the decision, in the head (`leftToDo`). */
function LeftToDo({ counts, w }: { counts: CheckCounts; w: Words }) {
  const left = leftToDo(counts, w.say)
  return (
    <p className={left.done ? 'iv-todo iv-todo--done' : 'iv-todo'}>
      <Icon name={left.done ? 'check-circle' : 'flag'} className="iv-todo__icon" />
      <span>
        <b>{left.title}</b> {left.text}
      </span>
    </p>
  )
}
