import type { MessageKey } from '@1vest/i18n'
import { IllustrationSlot, KeyFacts, PageColumns, StatusBanner } from '@1vest/ui'
import { notFound } from 'next/navigation'
import { RequestAnswer } from '@/components/request-answer'
import { api } from '@/lib/core'
import { addressFixOf } from '@/lib/dossier-edits'
import { loadOrder } from '@/lib/order'
import { requestCapture } from '@/lib/piece-capture'
import { sayer } from '@/lib/text'
import { answerRequest, type Place, prepareUpload, registerUpload } from '../../actions'

/** The kinds of piece this screen explains (`core`'s person requirements, files/requirements.ts). */
const KINDS = [
  'proof_of_address',
  'identity_document',
  'second_identity_document',
  'bank_statement_header',
  'wealth_origin_evidence',
]

/**
 * INV-56 « Répondre à une demande » (D1 `Demande`): what is asked, why, by when and by whom;
 * the refusal of the previous piece; the piece first (pièce d'abord), dropped then filed on the
 * requirement; the thread of the request. A request of another order, or one the session does
 * not read, is a 404.
 */
export default async function RequestPage({
  params,
}: {
  params: Promise<{ id: string; requestId: string }>
}) {
  const { id, requestId } = await params
  const x = await sayer()
  const [request, order, me] = await Promise.all([api.request(requestId), loadOrder(id), api.me()])
  if (!request || request.subscriptionId !== id) notFound()
  const { sub, fund, owner } = order
  const holder = sub.holderId ?? owner?.id ?? null
  const [file, ofOrder, documents] = await Promise.all([
    holder ? api.file(holder) : null,
    api.orderRequirements(id),
    holder ? api.documents(holder) : [],
  ])
  const requirement = [...ofOrder, ...(file?.requirements ?? [])].find(
    (r) => r.id === request.requirementId,
  )
  const kind = requirement && KINDS.includes(requirement.kind) ? requirement.kind : null
  const k = (suffix: string) => `inv.ask.${kind}.${suffix}` as MessageKey
  const title = kind ? x.say(`inv.req.${kind}` as MessageKey) : request.subject
  const open = request.status === 'open'
  const female = owner?.person?.civility === 'Mme'

  const previous = requirement?.documentId
    ? documents.find((d) => d.id === requirement.documentId)
    : undefined
  const current = requirement?.documentId
    ? {
        name: previous?.title ?? title,
        state:
          requirement.status === 'rejected'
            ? ('error' as const)
            : requirement.status === 'accepted'
              ? ('ok' as const)
              : ('reading' as const),
        message:
          requirement.status === 'rejected'
            ? requirement.rejectionReason
              ? x.say('inv.ask.doc.refused.reason', {
                  date: x.day(requirement.updatedAt),
                  reason: requirement.rejectionReason,
                })
              : x.say('inv.ask.doc.refused', { date: x.day(requirement.updatedAt) })
            : requirement.status === 'accepted'
              ? x.say('inv.ask.doc.accepted', { date: x.day(requirement.updatedAt) })
              : undefined,
      }
    : null

  const place: Place | null =
    holder && requirement
      ? {
          holderId: holder,
          subscriptionId: requirement.subscriptionId,
          investorFileId: requirement.investorFileId,
          requirementId: requirement.id,
          requestId,
          title,
        }
      : null
  // The piece follows its requirement, not the thread: a request answered in words still
  // waits for the piece the requirement asks.
  const canUpload =
    place !== null && ['requested', 'rejected', 'expired'].includes(requirement?.status ?? '')

  const due = request.dueOn ?? requirement?.expiresOn ?? null
  const facts = [
    kind
      ? { label: x.say('inv.ask.what'), value: x.say(k('what')), sub: x.say(k('what.sub')) }
      : { label: x.say('inv.ask.what'), value: request.subject },
    ...(kind
      ? [{ label: x.say('inv.ask.why'), value: x.say(k('why')), sub: x.say(k('why.sub')) }]
      : []),
    {
      label: x.say('inv.ask.when'),
      value: due ? x.say('inv.ask.when.value', { date: x.day(due) }) : x.say('inv.ask.when.none'),
      sub: x.say('inv.ask.when.asked', { date: x.day(request.createdAt) }),
    },
    {
      label: x.say('inv.ask.who'),
      value: x.say('inv.ask.who.value'),
      sub: x.say('inv.ask.who.team'),
    },
  ]

  const messages = request.messages.map((m) => {
    const mine = m.authorUserId === me?.user.id
    return {
      id: m.id,
      who: mine ? x.say('inv.ask.you') : x.say('inv.ask.who.value'),
      time: x.say('inv.ask.time', { date: x.day(m.createdAt), time: x.hour(m.createdAt) }),
      dateTime: m.createdAt,
      mine,
      body: m.body,
    }
  })

  const main = (
    <>
      <div className="inv-facts2">
        <KeyFacts facts={facts} />
      </div>
      {requirement?.status === 'rejected' && (
        <StatusBanner
          tone="error"
          wide
          // D1 `Demande`: the reason in the title (« Document refusé : … »), the advice below.
          title={
            requirement.rejectionReason
              ? x.say('inv.ask.refused.reason', { reason: requirement.rejectionReason })
              : x.say('inv.ask.refused')
          }
          locale={x.l}
        >
          {[
            previous
              ? x.say('inv.ask.refused.doc', {
                  name: previous.title,
                  date: x.day(requirement.updatedAt),
                })
              : null,
            x.say(
              kind === 'proof_of_address' ? 'inv.ask.refused.address' : 'inv.ask.refused.other',
            ),
          ]
            .filter(Boolean)
            .join(' ')}
        </StatusBanner>
      )}
      <RequestAnswer
        current={current}
        upload={canUpload}
        prepare={place ? prepareUpload.bind(null, place) : undefined}
        register={place ? registerUpload.bind(null, place) : undefined}
        reply={open ? answerRequest.bind(null, requestId) : null}
        messages={messages}
        status={
          open
            ? { tone: 'warning', label: x.say('inv.ask.state.open') }
            : request.status === 'answered'
              ? { tone: 'info', label: x.say('inv.ask.state.answered') }
              : { tone: 'neutral', label: x.say('inv.ask.state.closed') }
        }
        closed={
          open || request.status === 'answered'
            ? undefined
            : x.say('inv.ask.closed', { date: x.day(request.answeredAt ?? request.createdAt) })
        }
        // « Corriger mon adresse » where the address can be changed now (#920 INV-A4): not the
        // block of INV-100 while the file is in review, where it cannot.
        addressHref={
          kind === 'proof_of_address' && canUpload
            ? addressFixOf(file?.status, `/souscriptions/${id}/demandes/${requestId}`)
            : undefined
        }
        capture={requestCapture(x, { canUpload, holderId: holder, requirement })}
        texts={{
          doc: x.say('inv.ask.doc'),
          drop: kind ? x.say(k('drop')) : x.say('inv.ask.drop'),
          over: x.say('inv.ask.drop.over'),
          hint: x.say('inv.ask.drop.hint'),
          kept: x.say('inv.ask.kept'),
          address: x.say('inv.ask.address'),
          sent: x.say('inv.ask.sent'),
          failed: x.say('inv.ask.send.failed'),
          type: x.say('inv.ask.send.type'),
          size: x.say('inv.ask.send.size'),
          thread: x.say('inv.ask.thread'),
          threadMeta: due
            ? x.say('inv.ask.thread.meta', {
                date: x.day(request.createdAt),
                due: x.day(due),
              })
            : x.say('inv.ask.thread.meta.nodue', { date: x.day(request.createdAt) }),
          reply: x.say('inv.ask.reply'),
          replyFailed: x.say('inv.ask.reply.failed'),
          you: x.say('inv.ask.you'),
          phone: x.say('inv.file.piece.phone'),
        }}
        locale={x.l}
      />
    </>
  )

  const side = (
    <>
      {kind && (
        <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-acc">
          <h2 className="iv-t-headline" id="h-acc">
            {x.say('inv.ask.accepted')}
          </h2>
          <ul className="iv-t-footnote inv-bullets">
            {x
              .say(k('list'))
              .split('\n')
              .map((item) => (
                <li key={item}>{item}</li>
              ))}
          </ul>
          <p className="iv-t-caption iv-muted inv-flat">{x.say(k('note'))}</p>
        </section>
      )}
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-apres">
        <h2 className="iv-t-headline" id="h-apres">
          {x.say('inv.ask.next')}
        </h2>
        <p className="iv-t-footnote">
          {x.say(female ? 'inv.ask.next.body.f' : 'inv.ask.next.body')}
        </p>
      </section>
    </>
  )

  return (
    <div className="inv-page">
      <div className="iv-illuhead inv-illuhead">
        <IllustrationSlot state="idle" size="md" />
        <h2>{title}</h2>
        <p>{x.say('inv.ask.for', { fund: fund?.name ?? '', reference: sub.reference })}</p>
      </div>
      <PageColumns main={main} side={side} sideWidth="300px" stay />
    </div>
  )
}
