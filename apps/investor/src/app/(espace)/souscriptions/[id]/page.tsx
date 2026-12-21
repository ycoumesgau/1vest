import type { MessageKey } from '@1vest/i18n'
import {
  AdviserCard,
  ButtonLink,
  DocumentRow,
  IllustrationSlot,
  List,
  OwnerBadge,
  PageColumns,
  PaymentCard,
  RequestThread,
  RequirementItem,
  type RequirementState,
  Requirements,
  StatusBanner,
  StatusTimeline,
} from '@1vest/ui'
import NextLink from 'next/link'
import { redirect } from 'next/navigation'
import { AppOffer, offersOnTracking } from '@/components/app-offer'
import { DeleteDraft } from '@/components/delete-draft'
import { TermIn } from '@/components/lexicon'
import { ReasonDialog } from '@/components/reason-dialog'
import { SignSuspended } from '@/components/sign-suspended'
import { api, type FundDocument, type Request, type Requirement } from '@/lib/core'
import { nextDealingOf, ruleOf } from '@/lib/dealing'
import { isFresh, typeOf } from '@/lib/documents'
import { deletedHref } from '@/lib/drafts'
import { refusedSaid, UNSIGNED, writeHref } from '@/lib/file-refused'
import { resumeAt } from '@/lib/journey'
import { loadOrder } from '@/lib/order'
import { totalOf, unbroken } from '@/lib/orders'
import { payCardOf } from '@/lib/payment'
import { heldOnTracking, type signSuspended, signSuspendedFor } from '@/lib/sign-suspended'
import { type Step, stepsOf } from '@/lib/steps'
import type { Texts } from '@/lib/text'
import { sayer } from '@/lib/text'
import { type CancelledBy, trackingOf } from '@/lib/tracking'
import { institutionalPath } from '@/lib/tunnel'
import { cancelOrder, deleteDraft } from './actions'

/** The statuses past the signature in which the client may still ask to cancel (D1 `Suivi`). */
const SIGNED = ['under_review', 'info_requested', 'approved']

/** A requirement's state as the kit's line draws it (D0 `RequirementItem`). */
const STATE: Record<string, RequirementState> = {
  requested: 'todo',
  received: 'received',
  in_review: 'checking',
  accepted: 'accepted',
  rejected: 'refused',
  waived: 'waived',
}

const REQ_KINDS = [
  'proof_of_address',
  'identity_document',
  'second_identity_document',
  'bank_statement_header',
  'wealth_origin_evidence',
  'source_of_funds_statement',
]

/**
 * INV-34 « Suivi de votre souscription » (D1 `Suivi`, `SuiviReglement`, `MSuivi`): where the
 * order stands, what is asked of the client, its documents; before the approval its summary,
 * once approved the payment card. The head (title and back link) is the shell's (`HEADS`).
 */
export default async function Tracking({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const { sub, fund, shareClass, timeline, owner, prepared } = await loadOrder(id)
  // An institutional order is followed in its own five phases (INV-60 to INV-68), never in the
  // retail steps: its tracking opens its tunnel where it stands.
  if (sub.channel === 'institutional') redirect(await institutionalPath(id))
  // Her own draft (« Souscrire », INV-31), sent to no one: she resumes it or deletes it (D1 v236
  // `SuiviBrouillon`); `core` shows a draft to its initiator only.
  const draft = sub.status === 'draft'
  const direct = sub.channel === 'direct'
  const female = owner?.person?.civility === 'Mme'
  const holder = sub.holderId ?? owner?.id ?? null
  const [me, requests, file, documents, payments] = await Promise.all([
    api.me(),
    api.requests(id),
    holder ? api.file(holder) : null,
    holder ? api.documents(holder) : [],
    api.payments(id),
  ])
  const {
    changeAsked,
    ready,
    checking,
    resume,
    canCancel,
    cancelledByYou,
    cancelledByOther,
    cancelledBy,
    cancelReason,
  } = trackingOf(sub, timeline, me?.user.id)
  // A file 1vest refused takes no signature (D1 suite v18 `DossierRefuseAppels`, #981): the
  // order waits unsigned, its step « Bloqué », and the banner says why before any click.
  const refused =
    file?.status === 'rejected' && UNSIGNED.includes(sub.status)
      ? refusedSaid(
          file.rejectedAt,
          owner?.referent || owner?.adviserFirm || sub.channel === 'advised'
            ? {
                name: sub.adviser?.name ?? owner?.referent?.name ?? null,
                write: writeHref(owner, 'subscription', sub.id),
              }
            : null,
          1,
          x,
        )
      : null
  // The steps to come say what the client will learn there (D1 `Suivi`, `SuiviReglement`); a
  // direct order not finished names none (D1 v178 `SuiviDirect`).
  const steps = stepsOf(sub, timeline, x, me?.user.id).map((s): Step => {
    if (refused && s.state === 'current')
      return { ...s, blocked: true, meta: x.say('inv.track.refused.step'), owner: undefined }
    // A debit is taken without the client: nothing is expected of them (D1 `ReglementPrelevement`).
    if (
      s.state === 'current' &&
      s.key === 'approved' &&
      sub.paymentMethod.method === 'direct_debit'
    )
      return { ...s, owner: 'onevest' }
    if (s.state !== 'todo' || resume) return s
    if (s.key === 'approved' && sub.paymentMethod.method === 'direct_debit')
      return { ...s, meta: x.say('inv.step.approved.debit.todo') }
    if (s.key === 'funded')
      return {
        ...s,
        meta: sub.status === 'approved' ? nextDealingOf(sub.dealing, x) : ruleOf(sub.dealing, x),
      }
    return s
  })
  const { amount, fee, total } = totalOf(sub)
  const debit = sub.paymentMethod.method === 'direct_debit'
  const holderName = owner?.person ? `${owner.person.firstNames} ${owner.person.lastName}` : ''

  // What is asked of the client: the open requests addressed to them, each with its piece.
  const requirements = [...(await api.orderRequirements(id)), ...(file?.requirements ?? [])]
  // Open, or answered and not closed yet: the client still follows it (D1 `Suivi`).
  const asked = requests.filter(
    (r) => (r.status === 'open' || r.status === 'answered') && r.addresseeRole === 'investor',
  )
  // The banner asks for what still waits on the client: a piece sent is the team's to check.
  const first = asked.find((r) => {
    const item = requirements.find((q) => q.id === r.requirementId)
    return !item || ['requested', 'rejected', 'expired'].includes(item.status)
  })

  const card =
    sub.status === 'approved'
      ? payCardOf(sub, payments, fund, holderName, x, false, timeline)
      : null
  const adviser = sub.adviser?.name ?? owner?.referent?.name
  const firm = sub.firm?.name ?? owner?.adviserFirm?.name

  const line = [
    shareClass ? x.say('inv.order.class', { code: shareClass.code }) : null,
    sub.amount != null ? x.money(sub.amount, sub.currency) : null,
    x.say('inv.track.reference', { reference: unbroken(sub.reference) }),
    sub.signedAt ? x.say('inv.track.signed', { date: x.day(sub.signedAt) }) : null,
    (changeAsked || ready || checking || cancelledByYou || cancelledByOther) && prepared
      ? x.say('inv.track.prepared', { date: x.day(prepared.at) })
      : null,
    resume
      ? x.say(draft ? 'inv.track.started.you' : 'inv.track.started', { date: x.day(sub.createdAt) })
      : null,
    sub.status === 'cancelled'
      ? x.say('inv.track.cancelled.on', { date: x.day(sub.statusChangedAt) })
      : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const own = documents.filter((d) => d.subscriptionId === id)
  const kid = fund?.documents?.find(
    (d) => d.category === 'kid' && (!d.shareClassId || d.shareClassId === sub.shareClassId),
  )
  const docs = [...own, ...(kid && sub.kidOpenedAt ? [kid] : [])]

  const signedCancel = SIGNED.includes(sub.status) && (
    <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-ann">
      <h2 className="iv-t-headline" id="h-ann">
        {x.say('inv.track.cancel')}
      </h2>
      <p className="iv-t-footnote">
        {sub.withdrawalEndsAt && Date.parse(sub.withdrawalEndsAt) > Date.now()
          ? x.say('inv.track.cancel.until', { date: x.day(sub.withdrawalEndsAt) })
          : sub.withdrawalEndsAt || (fund?.withdrawalPeriodDays ?? 0) > 0
            ? // The fund has a withdrawal period, and it has ended: never « none ».
              sub.withdrawalEndsAt
              ? x.say('inv.track.cancel.ended', { date: x.day(sub.withdrawalEndsAt) })
              : x.say('inv.track.cancel.ended.any')
            : x.say(
                sub.status === 'approved' ? 'inv.track.cancel.approved' : 'inv.track.cancel.signed',
              )}
      </p>
    </section>
  )

  // Before the signature (D1 v174 `SuiviModification`, v176 `SuiviASigner`): the client cancels
  // with a reason, at no cost; `core` says whether they still may.
  const unsignedCancel = canCancel && !draft && (
    <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-ann">
      <h2 className="iv-t-headline" id="h-ann">
        {x.say('inv.track.cancel')}
      </h2>
      <p className="iv-t-footnote inv-flat">{x.say('inv.cancel.card')}</p>
      <p className="inv-flat">
        <ReasonDialog
          send={cancelOrder.bind(null, id)}
          next={`/souscriptions/${id}`}
          trigger="link"
          danger
          rows={4}
          texts={{
            ask: x.say('inv.cancel.go'),
            title: x.say('inv.cancel.title'),
            body: x.say('inv.cancel.body', {
              fund: fund?.name ?? '',
              amount: x.money(sub.amount ?? 0, sub.currency),
            }),
            message: x.say('inv.cancel.reason'),
            count: x.say('inv.change.count'),
            most: x.say('inv.change.most'),
            missing: x.say('inv.cancel.missing'),
            long: x.say('inv.cancel.long'),
            note:
              sub.channel === 'direct'
                ? x.say('inv.cancel.note.direct')
                : adviser
                  ? x.say('inv.cancel.note', { name: adviser })
                  : x.say('inv.cancel.note.adviser'),
            send: x.say('inv.cancel.go'),
            retry: x.say('inv.cancel.retry'),
            cancel: x.say('inv.cancel.keep'),
            failedTitle: x.say('inv.cancel.failed.title'),
            failed: x.say('inv.cancel.failed'),
          }}
          locale={x.l}
        />
      </p>
    </section>
  )
  // Her draft, sent to no one, is deleted rather than cancelled (D1 v236 `SuiviBrouillon`): in
  // the side column, in place of « Annuler ma souscription ».
  const deleteBox = draft && (
    <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-sup">
      <h2 className="iv-t-headline" id="h-sup">
        {x.say('inv.draft.delete.heading')}
      </h2>
      <p className="iv-t-footnote inv-flat">{x.say('inv.draft.delete.card')}</p>
      <p className="inv-flat">
        <DeleteDraft
          remove={deleteDraft.bind(null, id)}
          next={deletedHref(sub)}
          texts={{
            go: x.say('inv.draft.delete.go'),
            title: x.say('inv.draft.delete.title'),
            body: x.say('inv.draft.delete.body', {
              fund: fund?.name ?? '',
              date: x.day(sub.createdAt),
            }),
            note: x.say('inv.draft.delete.note'),
            keep: x.say('inv.draft.delete.keep'),
            confirm: x.say('inv.draft.delete.confirm'),
            failed: x.say('inv.draft.delete.failed'),
          }}
          locale={x.l}
        />
      </p>
    </section>
  )
  const cancel = signedCancel || unsignedCancel || deleteBox

  const city = owner?.adviserFirm?.city
  // A direct order names our investor services, not an adviser (D1 v178 `SuiviDirect`); her own
  // draft of an advised order, her adviser (v236 `SuiviBrouillon`).
  const adviserCard = !(resume && direct) && adviser && firm && (
    <AdviserCard
      name={adviser}
      title={city ? x.say('inv.adviser.title.city', { city }) : x.say('inv.adviser.title')}
      firm={firm}
      color={
        firm === owner?.adviserFirm?.name ? (owner?.adviserFirm?.color ?? undefined) : undefined
      }
      locale={x.l}
    />
  )

  // A direct order's contact, our investor services (D1 v178 `SuiviDirect`).
  const contact = resume && direct && (
    <AdviserCard
      label={x.say('inv.contact.band')}
      name={x.say('inv.contact.name')}
      initials={x.say('inv.contact.initials')}
      title={x.say('inv.contact.hours')}
      firm={x.say('inv.contact.firm')}
      locale={x.l}
    />
  )

  // The documents: in the side column once a change is asked; for an order to sign, in the main
  // column on a wide screen and after the summary on a phone (D1 v176 `MSuiviASigner`), drawn
  // twice and shown once.
  const docsOf = (heading: string, className: string) =>
    docs.length > 0 && (
      <section className={`inv-stack inv-gap8 ${className}`} aria-labelledby={heading}>
        <h2 className="iv-t-headline" id={heading}>
          {x.say('inv.track.docs')}
        </h2>
        <List>
          {docs.map((d) => (
            <DocumentRow
              key={d.id}
              title={docTitle(d, x, shareClass?.code)}
              type={typeOf(d)}
              meta={docMeta(d, x, sub.signedAt, sub.kidOpenedAt)}
              href={`/documents/${d.id}?depuis=${encodeURIComponent(`/souscriptions/${id}`)}`}
              linkAs={NextLink}
              fresh={d.category !== 'kid' && d.category !== 'signed_form' && isFresh(d)}
              locale={x.l}
            />
          ))}
        </List>
        {(refused || changeAsked || ready || checking || resume) && (
          <p className="iv-t-caption iv-muted inv-flat">
            {x.say(
              refused
                ? 'inv.track.refused.form'
                : changeAsked
                  ? 'inv.track.change.form'
                  : checking
                    ? 'inv.track.checking.form'
                    : 'inv.track.ready.form',
            )}
          </p>
        )}
      </section>
    )
  // Before the signature, the summary comes before the documents on a phone (D1 v176, v178).
  const unsignedLayout = ready || checking || resume
  const docsSection = changeAsked
    ? docsOf('h-docs', 'inv-docs-narrow')
    : docsOf('h-docs', unsignedLayout ? 'inv-wide-only' : '')

  // The client's message, as sent to the adviser (D1 v171 `SuiviModification`): first under 600 px.
  const thread = changeAsked && (
    <div className="inv-first-narrow">
      <RequestThread
        id="h-modif"
        title={x.say('inv.track.change.thread')}
        meta={
          adviser
            ? x.say('inv.track.change.sent', {
                name: adviser,
                date: x.day(changeAsked.occurredAt),
                time: x.hour(changeAsked.occurredAt),
              })
            : x.say('inv.track.change.sent.adviser', {
                date: x.day(changeAsked.occurredAt),
                time: x.hour(changeAsked.occurredAt),
              })
        }
        status={{ tone: 'neutral', label: x.say('inv.track.change.at') }}
        messages={[
          {
            id: changeAsked.id,
            who: x.say('inv.track.change.you'),
            time: x.say('inv.ask.time', {
              date: x.day(changeAsked.occurredAt),
              time: x.hour(changeAsked.occurredAt),
            }),
            dateTime: changeAsked.occurredAt,
            mine: true,
            body: changeAsked.reason ?? '',
          },
        ]}
        locale={x.l}
      />
    </div>
  )

  // The client's reason, as the adviser and our team read it (D1 v174 `SuiviAnnulee`).
  const reasonThread = cancelledByYou && cancelReason && (
    <div className="inv-first-narrow">
      <RequestThread
        id="h-annul"
        title={x.say('inv.track.cancelled.reason')}
        meta={x.say('inv.track.cancelled.read')}
        status={{ tone: 'neutral', label: x.say('inv.track.cancelled.badge') }}
        messages={[
          {
            id: cancelledByYou.id,
            who: x.say('inv.track.change.you'),
            time: x.say('inv.ask.time', {
              date: x.day(cancelledByYou.occurredAt),
              time: x.hour(cancelledByYou.occurredAt),
            }),
            dateTime: cancelledByYou.occurredAt,
            mine: true,
            body: cancelReason,
          },
        ]}
        locale={x.l}
      />
    </div>
  )

  // The reason the adviser or our team gave (D1 v178 `SuiviAnnuleeConseiller`): first under 600 px.
  const otherThread = cancelledByOther && cancelledBy && cancelReason && (
    <div className="inv-first-narrow">
      <RequestThread
        id="h-annul"
        title={x.say('inv.track.cancelled.other.reason')}
        meta={x.say(`inv.track.cancelled.by.${cancelledBy}.meta` as MessageKey)}
        status={{ tone: 'neutral', label: x.say('inv.track.cancelled.badge') }}
        messages={[
          {
            id: cancelledByOther.id,
            who:
              cancelledBy === 'adviser'
                ? x.say('inv.track.cancelled.by.adviser.who', {
                    name: cancelledByOther.actorName ?? adviser ?? '',
                  })
                : x.say('inv.track.cancelled.by.onevest.who'),
            // 1vest's avatar reads « 1V », as on the contact card (D1 `SuiviDirect`).
            initials: cancelledBy === 'onevest' ? x.say('inv.contact.initials') : undefined,
            time: x.say('inv.ask.time', {
              date: x.day(cancelledByOther.occurredAt),
              time: x.hour(cancelledByOther.occurredAt),
            }),
            dateTime: cancelledByOther.occurredAt,
            mine: false,
            body: cancelReason,
          },
        ]}
        locale={x.l}
      />
    </div>
  )
  const ended = cancelledByYou || cancelledByOther

  const main = (
    <>
      <section className="iv-box inv-stack inv-gap16" aria-labelledby="h-etapes">
        <h2 className="iv-t-headline" id="h-etapes">
          {x.say('inv.track.steps')}
        </h2>
        <StatusTimeline flat steps={steps.map((s) => timelineStep(s, x))} locale={x.l} />
      </section>
      {thread}
      {reasonThread}
      {otherThread}

      {asked.length > 0 && (
        <section className="inv-stack" aria-labelledby="h-dem">
          <h2 className="iv-t-headline" id="h-dem">
            {x.say('inv.track.requests')}
          </h2>
          <Requirements>
            {asked.map((r) => (
              <Asked
                key={r.id}
                id={id}
                request={r}
                requirement={requirements.find((q) => q.id === r.requirementId)}
                x={x}
              />
            ))}
          </Requirements>
        </section>
      )}

      {!changeAsked && !ended && docsSection}

      {card && cancel}
    </>
  )

  // PRD 1.13: the app card at the foot of the side column, while the sent order is checked, paid
  // or waits for its units (D1 v239, #397).
  const appCard = offersOnTracking(sub.status, Boolean(ended)) ? <AppOffer x={x} /> : null
  const side = card ? (
    <>
      <PaymentCard id="py-suivi" {...card} locale={x.l} />
      <ButtonLink href={`/souscriptions/${id}/reglement`} variant="secondary" block as={NextLink}>
        {x.say('inv.track.all.pay')}
      </ButtonLink>
      {adviserCard}
      {appCard}
    </>
  ) : (
    <>
      <section
        className={changeAsked ? 'iv-box inv-stack inv-summary-narrow' : 'iv-box inv-stack'}
        aria-labelledby="h-res"
      >
        <h2 className="iv-t-headline" id="h-res">
          {x.say('inv.track.summary')}
        </h2>
        {draft && !direct ? (
          // Her own draft of an advised order: the amount if entered, the fee is her adviser's
          // to set (D1 v236 `SuiviBrouillon`).
          <dl className="iv-kv inv-kv-end">
            <dt>{x.say('inv.amount.amount')}</dt>
            {sub.amount == null ? (
              <dd className="iv-muted">{x.say('inv.track.amount.none')}</dd>
            ) : (
              <dd className="iv-tnum">{x.money(amount, sub.currency)}</dd>
            )}
            <dt>{x.say('inv.fact.entry')}</dt>
            <dd>{x.say('inv.track.fee.adviser')}</dd>
          </dl>
        ) : sub.amount == null ? (
          <dl className="iv-kv inv-kv-end">
            <dt>{x.say('inv.amount.amount')}</dt>
            <dd className="iv-muted">{x.say('inv.track.amount.none')}</dd>
          </dl>
        ) : (
          <dl className="iv-kv inv-kv-end">
            <dt>{x.say('inv.amount.amount')}</dt>
            <dd className="iv-tnum">{x.money(amount, sub.currency)}</dd>
            <dt>{x.say('inv.track.fee', { rate: x.rate(sub.entryFeeBp ?? 0) })}</dt>
            <dd className="iv-tnum">{x.money(fee, sub.currency)}</dd>
            <dt>{x.say(ended ? 'inv.track.cancelled.total' : 'inv.amount.total')}</dt>
            <dd className="iv-tnum">
              <b>{x.money(total, sub.currency)}</b>
            </dd>
            <dt>{x.say('inv.track.method')}</dt>
            <dd>{x.say(debit ? 'inv.track.method.direct_debit' : 'inv.track.method.transfer')}</dd>
          </dl>
        )}
        {changeAsked || ready || checking || ended ? (
          <p className="iv-t-caption iv-muted inv-flat">
            {x.say(
              changeAsked
                ? 'inv.track.change.summary'
                : ready || checking
                  ? 'inv.track.ready.summary'
                  : 'inv.track.cancelled.summary',
            )}
          </p>
        ) : (
          [
            'draft',
            'under_review',
            'info_requested',
            'awaiting_investor',
            'awaiting_signature',
            'awaiting_adviser',
          ].includes(sub.status) && (
            <p className="iv-t-caption iv-muted inv-flat">
              {x.say(debit ? 'inv.track.note.debit' : 'inv.track.note.transfer')}
            </p>
          )
        )}
      </section>
      {unsignedLayout && docsOf('h-docs-narrow', 'inv-narrow-only')}
      {adviserCard}
      {/* A direct order's contact comes before the cancel card on a wide screen, after it on a
          phone (D1 v178 `SuiviDirect`, `MSuiviDirect`). */}
      {contact && <div className="inv-wide-only">{contact}</div>}
      {cancel}
      {contact && <div className="inv-narrow-only">{contact}</div>}
      {changeAsked && docsSection}
      {appCard}
    </>
  )

  return (
    <div className="inv-page">
      <div className="iv-illuhead inv-illuhead">
        <IllustrationSlot
          state={sub.status === 'units_issued' ? 'resolved' : 'progress'}
          size="md"
        />
        <h2>{fund?.name ?? ''}</h2>
        <p>{line}</p>
      </div>

      <Banner
        refused={refused}
        held={await signSuspendedFor(file, owner)}
        status={sub.status}
        changeAsked={Boolean(changeAsked)}
        ready={ready ? (prepared?.at ?? null) : null}
        checking={checking}
        resume={resume ? x.say(`inv.journey.step.${resumeAt(sub)}` as MessageKey) : null}
        resumeHref={`/souscrire/${id}/${resumeAt(sub)}`}
        cancelledAt={cancelledByYou?.occurredAt ?? null}
        cancelledBy={
          cancelledByOther && cancelledBy
            ? {
                by: cancelledBy,
                name: cancelledByOther.actorName ?? adviser ?? null,
                at: cancelledByOther.occurredAt,
                reason: Boolean(cancelReason),
              }
            : null
        }
        adviser={adviser ?? null}
        female={female}
        id={id}
        debit={debit}
        first={first}
        reason={sub.rejectionReasonShared}
        x={x}
      />

      <PageColumns
        main={main}
        side={side}
        sideWidth={card || changeAsked || unsignedLayout || ended ? '380px' : '300px'}
        stay={!card}
      />

      <p className="iv-t-caption iv-muted inv-flat">{x.say('inv.risk')}</p>
    </div>
  )
}

/** A step as the kit's timeline draws it: the owner badge under the client's own current step. */
function timelineStep(s: Step, x: Texts) {
  return {
    label: s.label,
    // « …parts émises à la prochaine date de prise en compte », the term marked (D1 v141 `Suivi`).
    shown:
      s.key === 'funded' ? (
        <TermIn slug="date-de-prise-en-compte" text={s.label} locale={x.l} />
      ) : undefined,
    state: s.state,
    meta: s.meta,
    blocked: s.blocked,
    extra:
      s.state === 'current' && s.owner === 'me' ? (
        <OwnerBadge owner="me" locale={x.l} />
      ) : s.state === 'current' && s.owner === 'adviser' ? (
        <OwnerBadge owner="other" label={x.say('inv.owner.adviser')} locale={x.l} />
      ) : undefined,
  }
}

/** The banner of the order's state (D1 `Suivi`, `SuiviReglement`): what to do, or what comes. */
function Banner({
  refused,
  held,
  status,
  changeAsked,
  ready,
  checking,
  resume,
  resumeHref,
  cancelledAt,
  cancelledBy,
  adviser,
  female,
  id,
  debit,
  first,
  reason,
  x,
}: {
  /** A file 1vest refused: no signature, said before any click (D1 suite v18, #981). */
  refused: {
    title: string
    order: string
    write: { href: string; label: string } | null
  } | null
  /** A restricted file holds the signature (D1 suite v10 `SignatureRestreinte`, #897). */
  held: ReturnType<typeof signSuspended>
  status: string
  changeAsked: boolean
  /** An advised order to sign: the day the adviser prepared it (D1 v176 `SuiviASigner`). */
  ready: string | null
  /** An advised order the adviser checks, no change asked (D1 v178 `SuiviConseiller`). */
  checking: boolean
  /** A direct order not finished: the step it resumes at, named, and where (`SuiviDirect`). */
  resume: string | null
  resumeHref: string
  /** When the client cancelled it before signing (D1 v174 `SuiviAnnulee`). */
  cancelledAt: string | null
  /** Cancelled before the signature by the adviser or our team (D1 v178). */
  cancelledBy: { by: CancelledBy; name: string | null; at: string; reason: boolean } | null
  adviser: string | null
  female: boolean
  id: string
  debit: boolean
  first: Request | undefined
  reason: string | null
  x: Texts
}) {
  const go = (href: string, key: MessageKey) => (
    <ButtonLink href={href} size="sm" as={NextLink}>
      {x.say(key)}
    </ButtonLink>
  )
  // Unsigned on a file 1vest refused (D1 suite v18 `DossierRefuseAppels`): why, and INV-101.
  if (refused)
    return (
      <StatusBanner
        tone="error"
        icon="info"
        role="status"
        wide
        title={refused.title}
        actions={
          <>
            <ButtonLink
              href="/profil/dossier"
              variant="secondary"
              as={NextLink}
              className="inv-block-narrow"
            >
              {x.say('inv.profile.identity.see')}
            </ButtonLink>
            {/* D1 suite v66 3 b (#1258): her adviser explains, she can write to them here. */}
            {refused.write && (
              <ButtonLink
                href={refused.write.href}
                variant="tertiary"
                as={NextLink}
                className="inv-block-narrow"
              >
                {refused.write.label}
              </ButtonLink>
            )}
          </>
        }
        locale={x.l}
      >
        {refused.order}
      </StatusBanner>
    )
  // The order went back to the adviser at the client's request (D1 v171 `SuiviModification`).
  if (changeAsked)
    return (
      <StatusBanner wide title={x.say('inv.track.change.title')} locale={x.l}>
        {x.say(female ? 'inv.track.change.body.f' : 'inv.track.change.body.m', {
          name: adviser ?? x.say('inv.track.change.adviser'),
        })}
      </StatusBanner>
    )
  // To sign while the file is restricted: neither « Signer » nor « Relire et signer », the box's
  // sentence under « À signer » (D1 suite v10 `SignatureRestreinte`, #897).
  const holding = heldOnTracking(held, status, Boolean(ready))
  if (holding) return <SignSuspended state={holding} x={x} />
  // Ready to read and sign, prepared by the adviser (D1 v176 `SuiviASigner`, v178 also before
  // the client completed it).
  if (ready && (status === 'awaiting_signature' || status === 'awaiting_investor'))
    return (
      <StatusBanner
        tone="warning"
        icon="signature"
        wide
        title={x.say('inv.track.ready.title')}
        actions={
          <ButtonLink
            href={`/souscrire/${id}/informations`}
            as={NextLink}
            className="inv-block-narrow"
          >
            {x.say('inv.track.ready.go')}
          </ButtonLink>
        }
        locale={x.l}
      >
        {adviser
          ? x.say('inv.track.ready.body', { name: adviser, date: x.day(ready) })
          : x.say('inv.track.ready.body.adviser', { date: x.day(ready) })}
      </StatusBanner>
    )
  // The adviser checks what the client completed (D1 v178 `SuiviConseiller`).
  if (checking)
    return (
      <StatusBanner wide title={x.say('status.investor.awaiting_adviser')} locale={x.l}>
        {x.say(female ? 'inv.track.checking.body.f' : 'inv.track.checking.body.m', {
          name: adviser ?? x.say('inv.track.change.adviser'),
        })}
      </StatusBanner>
    )
  // A direct order not finished (D1 v178 `SuiviDirect`): everything is kept, pick it up.
  if (resume)
    return (
      <StatusBanner
        tone="warning"
        icon="signature"
        wide
        title={x.say('inv.track.resume.title')}
        actions={
          <ButtonLink href={resumeHref} as={NextLink} className="inv-block-narrow">
            {x.say('inv.track.resume.go')}
          </ButtonLink>
        }
        locale={x.l}
      >
        {x.say(female ? 'inv.track.resume.body.f' : 'inv.track.resume.body.m', { step: resume })}
      </StatusBanner>
    )
  // Cancelled before the signature by the adviser or our team (D1 v178 `SuiviAnnuleeConseiller`).
  if (status === 'cancelled' && cancelledBy) {
    const when = { date: x.day(cancelledBy.at), time: x.hour(cancelledBy.at) }
    const by = cancelledBy.by
    return (
      <StatusBanner
        wide
        title={x.say(`inv.track.cancelled.by.${by}.title` as MessageKey)}
        locale={x.l}
      >
        {[
          x.say(`inv.track.cancelled.by.${by}.body` as MessageKey, {
            ...when,
            name: cancelledBy.name ?? x.say('inv.track.change.adviser'),
          }),
          cancelledBy.reason ? x.say(`inv.track.cancelled.by.${by}.below` as MessageKey) : null,
        ]
          .filter(Boolean)
          .join(' ')}
      </StatusBanner>
    )
  }
  // Cancelled by the client before the signature (D1 v174 `SuiviAnnulee`).
  if (status === 'cancelled' && cancelledAt) {
    const when = { date: x.day(cancelledAt), time: x.hour(cancelledAt) }
    return (
      <StatusBanner wide title={x.say('inv.track.cancelled.title')} locale={x.l}>
        {adviser
          ? x.say('inv.track.cancelled.you', { ...when, name: adviser })
          : x.say('inv.track.cancelled.you.adviser', when)}
      </StatusBanner>
    )
  }
  switch (status) {
    case 'info_requested':
      return first ? (
        <StatusBanner
          tone="warning"
          wide
          title={x.say('inv.track.asked.title')}
          actions={go(`/souscriptions/${id}/demandes/${first.id}`, 'inv.track.answer')}
          locale={x.l}
        >
          {first.dueOn
            ? x.say('inv.track.asked.due', { subject: first.subject, date: x.day(first.dueOn) })
            : first.subject}
        </StatusBanner>
      ) : null
    case 'approved':
      return (
        <StatusBanner tone="success" wide title={x.say('inv.track.approved.title')} locale={x.l}>
          {x.say(debit ? 'inv.track.approved.debit' : 'inv.track.approved.transfer')}
        </StatusBanner>
      )
    case 'awaiting_signature':
      return (
        <StatusBanner
          wide
          title={x.say('inv.track.sign.title')}
          actions={go(`/souscrire/${id}/signature`, 'inv.track.sign.go')}
          locale={x.l}
        >
          {x.say('inv.track.sign.body')}
        </StatusBanner>
      )
    case 'awaiting_investor':
      return (
        <StatusBanner
          wide
          title={x.say('inv.track.complete.title')}
          actions={go(`/souscrire/${id}/informations`, 'inv.track.complete.go')}
          locale={x.l}
        >
          {x.say('inv.track.complete.body')}
        </StatusBanner>
      )
    case 'awaiting_adviser':
      return (
        <StatusBanner wide title={x.say('inv.track.adviser.title')} locale={x.l}>
          {x.say('inv.track.adviser.body')}
        </StatusBanner>
      )
    case 'funded':
      return (
        <StatusBanner tone="success" wide title={x.say('inv.track.funded.title')} locale={x.l}>
          {x.say('inv.track.funded.body')}
        </StatusBanner>
      )
    case 'units_issued':
      return (
        <StatusBanner
          tone="success"
          wide
          title={x.say('inv.track.issued.title')}
          actions={go('/portefeuille', 'inv.track.issued.go')}
          locale={x.l}
        >
          {x.say('inv.track.issued.body')}
        </StatusBanner>
      )
    case 'rejected':
      return (
        <StatusBanner tone="error" wide title={x.say('inv.track.rejected.title')} locale={x.l}>
          {reason
            ? `${reason} ${x.say('inv.track.rejected.body')}`
            : x.say('inv.track.rejected.body')}
        </StatusBanner>
      )
    case 'cancelled':
      return (
        <StatusBanner wide title={x.say('inv.track.cancelled.title')} locale={x.l}>
          {x.say('inv.track.cancelled.body')}
        </StatusBanner>
      )
    default:
      return null
  }
}

/** One open request, with the state of the piece it asks for and its refusal (D0 v56). */
function Asked({
  id,
  request,
  requirement,
  x,
}: {
  id: string
  request: Request
  requirement: Requirement | undefined
  x: Texts
}) {
  const state: RequirementState = requirement ? (STATE[requirement.status] ?? 'todo') : 'todo'
  const due = request.dueOn ?? requirement?.expiresOn
  const refusal = requirement?.status === 'rejected' ? requirement.rejectionReason : null
  // « Adresse différente. Le document indique… »: the first sentence in bold (D1 `Suivi`).
  const cut = refusal ? refusal.indexOf('. ') : -1
  return (
    <RequirementItem
      icon={requirement?.kind === 'proof_of_address' ? 'home' : 'document'}
      title={
        requirement && REQ_KINDS.includes(requirement.kind)
          ? x.say(`inv.req.${requirement.kind}` as MessageKey)
          : request.subject
      }
      meta={
        due
          ? x.say('inv.track.asked.meta', { date: x.day(due) })
          : x.say('inv.track.asked.meta.nodate')
      }
      state={state}
      reason={
        refusal
          ? cut > 0
            ? { title: refusal.slice(0, cut + 1), text: refusal.slice(cut + 2) }
            : { title: refusal, text: '' }
          : undefined
      }
      action={
        <ButtonLink href={`/souscriptions/${id}/demandes/${request.id}`} size="sm" as={NextLink}>
          {x.say(state === 'refused' ? 'inv.track.replace' : 'inv.track.answer')}
        </ButtonLink>
      }
      locale={x.l}
    />
  )
}

/** A document of the order by its category (« Bulletin de souscription signé »), never a file name. */
function docTitle(d: FundDocument, x: Texts, code?: string) {
  if (d.category === 'kid' && code) return x.say('inv.kid.class', { code })
  const known = [
    'signed_form',
    'mandate',
    'subscription_form',
    'statement',
    'proof',
    'contract_note',
  ]
  return known.includes(d.category) ? x.say(`inv.doc.cat.${d.category}` as MessageKey) : d.title
}

function docMeta(d: FundDocument, x: Texts, signedAt: string | null, kidOpenedAt: string | null) {
  if (d.category === 'signed_form' && signedAt)
    return x.say('inv.track.doc.signed', { date: x.day(signedAt), time: x.hour(signedAt) })
  if (d.category === 'kid') {
    const version = d.publishedAt
      ? x.say('inv.doc.version', {
          version: new Intl.DateTimeFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
            month: 'long',
            year: 'numeric',
          }).format(new Date(d.publishedAt)),
        })
      : null
    const opened = kidOpenedAt ? x.say('inv.track.kid.opened', { date: x.day(kidOpenedAt) }) : null
    return [version, opened].filter(Boolean).join(' · ')
  }
  return d.publishedAt ? x.day(d.publishedAt) : typeOf(d)
}
