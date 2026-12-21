import type { MessageKey } from '@1vest/i18n'
import { IllustrationSlot, KeyFacts, PageColumns, StatusBanner } from '@1vest/ui'
import { notFound } from 'next/navigation'
import { RequestAnswer } from '@/components/request-answer'
import { api, holderId } from '@/lib/core'
import { addressFixOf } from '@/lib/dossier-edits'
import { askPage, PIECE_KINDS } from '@/lib/file-asks'
import { requestCapture } from '@/lib/piece-capture'
import { sayer } from '@/lib/text'
import {
  answerFileRequest,
  answerWithDocument,
  type FilePlace,
  prepareFileUpload,
  registerFileUpload,
  sayEmailed,
} from './actions'

/** The kinds of piece this screen explains (`core`'s person requirements, files/requirements.ts). */
const KINDS = [
  'proof_of_address',
  'identity_document',
  'second_identity_document',
  'bank_statement_header',
  'wealth_origin_evidence',
]

/**
 * « Répondre à une demande » on her file (D1 suite v11 `DossierDemande`, #934): the page of INV-56
 * for what 1vest asks on the file, back to « Mon dossier investisseur ». `id` is the request's
 * (BO-24, N2; a refused piece asked again, N3) or, for a piece asked with no request (N2), the
 * piece's; then the block « Échanges » is left out. A request of another file, or one the
 * session does not read, is a 404.
 */
export default async function FileRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const x = await sayer()
  const holder = await holderId()
  const [file, request, me, owner] = await Promise.all([
    holder ? api.file(holder) : null,
    api.request(id),
    api.me(),
    holder ? api.holder(holder) : null,
  ])
  if (!holder || !file) notFound()
  // Hers alone: a request of her file addressed to her, not to her adviser nor to another
  // member of the holder (`core` would take her answer all the same).
  const ofFile =
    request?.investorFileId === file.id &&
    request.addresseeRole === 'investor' &&
    request.addresseeUserId === me?.user.id
      ? request
      : null
  const requirement = file.requirements.find((r) =>
    ofFile
      ? r.id === ofFile.requirementId
      : r.id === id && r.investorFileId === file.id && r.addresseeRole === 'investor',
  )
  if (!ofFile && !requirement) notFound()
  const documents = await api.documents(holder)
  const kind = requirement && KINDS.includes(requirement.kind) ? requirement.kind : null
  const k = (suffix: string) => `inv.ask.${kind}.${suffix}` as MessageKey
  // Named as the home and INV-101 name it; a request on a piece never shows its subject (a code).
  const title =
    requirement && PIECE_KINDS.includes(requirement.kind)
      ? x.say(`inv.req.${requirement.kind}` as MessageKey)
      : requirement || !ofFile
        ? x.say('inv.asks.piece')
        : ofFile.subject
  const open = ofFile ? ofFile.status === 'open' : true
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

  const place: FilePlace = {
    holderId: holder,
    investorFileId: file.id,
    requirementId: requirement?.id ?? null,
    title,
  }
  // The piece follows its requirement, not the thread: a request answered in words still
  // waits for the piece the requirement asks. A request with no piece takes a document while
  // it is open, attached to an answer (D1 suite v11 `DossierDemande`).
  const canUpload = requirement
    ? ['requested', 'rejected', 'expired'].includes(requirement.status)
    : open
  const asked = ofFile?.createdAt ?? requirement?.createdAt ?? ''
  const due = ofFile?.dueOn ?? null
  // « Je l'ai envoyé par e-mail » (D1 suite v18 `DossierEnvoyeEmail`, #985): said on an open
  // request that asks a piece; « Pièce introuvable » puts it back as before, with the fixed
  // sentence.
  const emailedOn = open ? (ofFile?.sentByEmailAt ?? null) : null
  const missing = open && !emailedOn && Boolean(ofFile?.emailNotFoundAt)
  const canEmail = Boolean(ofFile && open && requirement && canUpload && !emailedOn)

  const facts = [
    kind
      ? { label: x.say('inv.ask.what'), value: x.say(k('what')), sub: x.say(k('what.sub')) }
      : { label: x.say('inv.ask.what'), value: title },
    ...(kind
      ? [{ label: x.say('inv.ask.why'), value: x.say(k('why')), sub: x.say(k('why.sub')) }]
      : []),
    // Said sent by e-mail, « Pour quand » becomes « Votre réponse » (v18).
    emailedOn
      ? {
          label: x.say('inv.ask.emailed.answer'),
          value: x.say('inv.ask.emailed.answer.value'),
          sub: x.say('inv.ask.emailed.answer.small', { date: x.day(emailedOn) }),
        }
      : {
          label: x.say('inv.ask.when'),
          value: due
            ? x.say('inv.ask.when.value', { date: x.day(due) })
            : x.say('inv.ask.when.none'),
          sub: x.say('inv.ask.when.asked', { date: x.day(asked) }),
        },
    {
      label: x.say('inv.ask.who'),
      value: x.say('inv.ask.who.value'),
      sub: x.say('inv.ask.who.team'),
    },
  ]

  const messages = (ofFile?.messages ?? []).map((m) => {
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
        prepare={canUpload ? prepareFileUpload.bind(null, place) : undefined}
        register={
          !canUpload
            ? undefined
            : requirement
              ? registerFileUpload.bind(null, place)
              : ofFile
                ? answerWithDocument.bind(null, ofFile.id, place)
                : undefined
        }
        reply={ofFile && open ? answerFileRequest.bind(null, ofFile.id) : null}
        messages={messages}
        emailed={
          emailedOn
            ? {
                title: x.say('inv.ask.emailed.title', { date: x.day(emailedOn) }),
                body: x.say('inv.ask.emailed.body'),
                thread: x.say('inv.ask.emailed.thread'),
              }
            : null
        }
        notFound={
          missing
            ? { title: x.say('inv.ask.notfound.title'), body: x.say('request.email_not_found') }
            : null
        }
        sendByEmail={canEmail && ofFile ? sayEmailed.bind(null, ofFile.id) : undefined}
        status={
          emailedOn
            ? { tone: 'info', label: x.say('inv.ask.emailed.state') }
            : open
              ? { tone: 'warning', label: x.say('inv.ask.state.open') }
              : ofFile?.status === 'answered'
                ? { tone: 'info', label: x.say('inv.ask.state.answered') }
                : { tone: 'neutral', label: x.say('inv.ask.state.closed') }
        }
        closed={
          !ofFile || open || ofFile.status === 'answered'
            ? undefined
            : x.say('inv.ask.closed', { date: x.day(ofFile.answeredAt ?? ofFile.createdAt) })
        }
        // « Corriger mon adresse » opens that one block (v11): on an approved file, « Modifier vos
        // coordonnées »; while an item is asked, the file's step « Coordonnées », which `core`
        // takes then (`OPEN_TO_HOLDER`), and back here.
        addressHref={
          kind !== 'proof_of_address' || !canUpload
            ? undefined
            : addressFixOf(file.status, askPage(id))
        }
        capture={requestCapture(x, { canUpload, holderId: holder, requirement })}
        thread={ofFile !== null}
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
          threadMeta: emailedOn
            ? `${x.say('inv.ask.thread.meta.nodue', { date: x.day(asked) })} ${x.say('inv.ask.emailed.meta', { date: x.day(emailedOn) })}`
            : due
              ? x.say('inv.ask.thread.meta', {
                  date: x.day(asked),
                  due: x.day(due),
                })
              : x.say('inv.ask.thread.meta.nodue', { date: x.day(asked) }),
          reply: x.say('inv.ask.reply'),
          replyFailed: x.say('inv.ask.reply.failed'),
          you: x.say('inv.ask.you'),
          phone: x.say('inv.file.piece.phone'),
          emailed: { go: x.say('inv.ask.emailed.go'), failed: x.say('inv.ask.emailed.failed') },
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
          {
            // On an approved file a piece is checked with no review (v11 draws the review's).
            x.say(
              file.status === 'approved'
                ? female
                  ? 'inv.asks.page.next.valid.f'
                  : 'inv.asks.page.next.valid'
                : female
                  ? 'inv.asks.page.next.f'
                  : 'inv.asks.page.next',
            )
          }
        </p>
      </section>
    </>
  )

  return (
    <div className="inv-page">
      <div className="iv-illuhead inv-illuhead">
        <IllustrationSlot state="idle" size="md" />
        <h2>{title}</h2>
        <p>{x.say('inv.asks.page.for')}</p>
      </div>
      <PageColumns main={main} side={side} sideWidth="300px" stay />
    </div>
  )
}
