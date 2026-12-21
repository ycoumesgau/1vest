import { inCountry, keys } from '@1vest/i18n'
import { groupIban } from '@1vest/ui'
import { notFound, redirect } from 'next/navigation'
import {
  type DossierFrame,
  editIn,
  fillsIn,
  heldIn,
  preparingIn,
  spaceOf,
} from '@/lib/dossier-frame'
import { leftOf } from '@/lib/entity-funds'
import { readEntityFunds } from '@/lib/entity-funds-read'
import { countryName } from '@/lib/entity-tax'
import { requestCapture } from '@/lib/piece-capture'
import { sectionPieces, sectionPiecesTexts } from '@/lib/section-pieces'
import { sayer } from '@/lib/text'
import { readEntityFile } from '@/lib/tunnel'
import { type Bar, FundsStep, type FundsTexts } from './funds-step'

/** The section's two pieces, drawn in their blocks; any other item 1vest asks, listed below. */
const OWN = ['source_of_funds_statement', 'bank_statement_header']

/**
 * INV-66 « Origine des fonds et compte » (investor PRD 10, D1 v269 `OrigineFonds`,
 * `OrigineFondsEtats`, (suite) v29 points 22 to 25, v46 `OrigineFondsEtatsRestants`): a section of
 * INV-61's file, opened from it. Where the commitment's money comes from, its details and its
 * evidence; the entity's account, its RIB first; the entity of the group that pays, if another.
 * A reader reads the section; a file gone whole to 1vest says so atop it (v29 points 2, 3).
 */
export async function FundsView({ frame }: { frame: DossierFrame }) {
  const { key: id, dossier } = frame
  const [file, read] = await Promise.all([readEntityFile(id), readEntityFunds(id)])
  if (!file || !read) notFound()
  const view = heldIn(frame, read, 'funds_and_account')
  const sentWhole = file.status === 'submitted' || file.status === 'in_review'
  const preparing = preparingIn(frame, file.status)
  if (!preparing && !sentWhole) redirect(dossier)
  // From INV-71's update, filled once « Modifier » opened the card's change, else read ((suite) v61 4).
  const fills = fillsIn(frame, file.canFill, 'funds_and_account')
  // The card's change opened from the update: « Enregistrer » once nothing is owed (v61 4 a-c).
  const editing = fills && !!editIn(frame, 'funds_and_account')
  const mode = sentWhole ? 'sent' : fills ? 'fill' : 'reader'
  if (mode === 'fill' && !view.can.fill) redirect(dossier)
  const x = await sayer()
  const preparer = file.team.find((m) => m.role === 'preparer' && !m.you)?.name

  const section = view.section
  const left = leftOf(view, x)
  const missingPieces = section.totals.toProvide + section.totals.refused
  // The bar: what is still owed, « à revoir » first; else « Envoyer pour revue », or why not.
  const bar: Bar = left
    ? { kind: 'left', ...left }
    : // Never to a reader of a file gone whole: `core` refuses his send (v29 point 2, #897).
      (editing ? missingPieces === 0 : section.canSend && (!sentWhole || fills))
      ? { kind: 'send' }
      : !editing && section.state === 'complete'
        ? { kind: 'say', say: x.say('inv.ei.foot.complete') }
        : !editing && section.sendRefusal === 'waiver_pending'
          ? { kind: 'say', say: x.say('inv.ei.foot.waiver') }
          : (editing || section.sendRefusal === 'items_missing') && missingPieces > 0
            ? {
                kind: 'say',
                say: x.say(`inv.ei.foot.missing.${missingPieces === 1 ? 'one' : 'other'}`, {
                  n: missingPieces,
                }),
              }
            : {
                kind: 'say',
                say: section.sentAt
                  ? x.say('inv.ei.foot.nothing_new.since', { date: x.day(section.sentAt) })
                  : x.say('inv.ei.foot.nothing_new'),
              }

  const texts = Object.fromEntries(
    keys.filter((k) => k.startsWith('inv.eo.')).map((k) => [k, x.say(k)]),
  ) as FundsTexts
  const none = x.say(mode === 'reader' ? 'inv.es.unanswered' : 'inv.eo.summary.none')
  const a = view.answers
  const account = view.account
  const payerName = a.otherPayer?.entityId
    ? (view.payers.find((p) => p.id === a.otherPayer?.entityId)?.name ??
      view.payerProblem?.name ??
      null)
    : null
  // Sent, the answers as a list (v29 point 7, v248's box); outside an order, the account alone
  // (D1 (suite) v61 3 b).
  const all = [
    {
      label: x.say('inv.eo.origin.title'),
      value: a.origin ? x.say(`inv.eo.origin.${a.origin}`) : none,
      missing: !a.origin,
    },
    { label: x.say('inv.eo.explanation'), value: a.explanation ?? none, missing: !a.explanation },
    {
      label: x.say('inv.eo.evidence'),
      value: view.evidence?.document?.name ?? none,
      missing: !view.evidence?.document,
    },
    {
      label: x.say('inv.eo.summary.account'),
      value: account.iban
        ? [groupIban(account.iban), account.accountHolder].filter(Boolean).join(' · ')
        : none,
      missing: !account.iban,
    },
    {
      label: x.say('inv.eo.summary.payer'),
      value: a.otherPayer
        ? (payerName ?? none)
        : x.say('inv.eo.summary.self', { entity: view.legalName }),
      missing: Boolean(a.otherPayer && !payerName),
    },
  ]
  const summary = frame.order ? all : all.filter((r) => r.label === x.say('inv.eo.summary.account'))
  const capture = (itemId: string | undefined) =>
    itemId && mode === 'fill'
      ? requestCapture(x, {
          canUpload: true,
          holderId: file.holderId,
          requirement: { id: itemId, investorFileId: view.fileId },
        })
      : undefined
  const evidenceCapture = capture(view.evidence?.itemId)
  const ribCapture = capture(view.rib?.itemId)
  const contact = frame.contact
  return (
    <FundsStep
      id={id}
      dossier={frame.back.href}
      phases={frame.phases}
      at={frame.at}
      who={(() => {
        const w = frame.who
        return w?.who === 'me' && mode !== 'fill' ? null : w
      })()}
      saved={mode === 'fill' && view.savedAt ? x.hour(view.savedAt) : null}
      view={view}
      typedBy={
        view.answeredBy
          ? view.answeredBy.you
            ? x.say('inv.ei.typed.you')
            : x.say('inv.ei.typed.by', { name: view.answeredBy.name })
          : null
      }
      dates={{
        evidence: view.evidence?.document ? x.day(view.evidence.document.receivedAt) : null,
        rib: view.rib?.document ? x.day(view.rib.document.receivedAt) : null,
        callback: view.callback ? x.day(view.callback.at) : null,
        problem: view.payerProblem ? x.day(view.payerProblem.at) : null,
      }}
      where={
        account.outside ? inCountry(account.outside, countryName(account.outside, x), x.l) : null
      }
      captures={{
        ...(evidenceCapture ? { evidence: evidenceCapture } : {}),
        ...(ribCapture ? { rib: ribCapture } : {}),
      }}
      pieceTexts={{
        over: x.say('inv.es.drop.over'),
        phone: x.say('inv.es.phone'),
        camera: x.say('inv.es.camera'),
        received: x.say('inv.file.piece.received'),
        kept: '',
        failed: x.say('inv.ask.send.failed'),
        type: x.say('inv.ask.send.type'),
        size: x.say('inv.ask.send.size'),
      }}
      pieces={sectionPieces(
        section.items.filter((i) => !OWN.includes(i.kind)),
        { ...file, canFill: fills },
        x,
      )}
      sectionTexts={sectionPiecesTexts(x)}
      mode={mode}
      note={
        file.canFill
          ? null
          : preparer
            ? x.say('inv.es.reader.note.named', { name: preparer })
            : x.say('inv.es.reader.note')
      }
      sentBanner={
        sentWhole
          ? {
              title: file.submittedAt
                ? x.say('inv.es.sent.title', { date: x.day(file.submittedAt) })
                : x.say('inv.es.sent.title.undated'),
              body: x.say('inv.es.sent.body'),
            }
          : null
      }
      review={
        section.state === 'in_review'
          ? {
              title: section.sentAt
                ? x.say('inv.ei.review.title', { date: x.day(section.sentAt) })
                : x.say('inv.ef.state.review'),
              body: x.say('inv.ei.review.body'),
            }
          : null
      }
      summary={summary}
      bar={bar}
      contact={
        contact
          ? {
              name: contact.name,
              role: contact.position || x.say('inv.group.contact.role'),
              email: contact.email,
              phone: contact.phone ?? '',
              tel: contact.phone ? `+33${contact.phone.replace(/\D/g, '').slice(1)}` : '',
            }
          : undefined
      }
      texts={texts}
      common={{
        helpTitle: x.say('inv.vehicle.help.title'),
        helpBody: x.say(frame.order ? 'inv.vehicle.help.body' : 'inv.ex.help.body'),
        risk: x.say('inv.risk'),
        later: x.say('inv.journey.later'),
        back: x.say('inv.ei.back'),
        backToFile: x.say('inv.ei.foot.back'),
        mobile: x.say('inv.journey.mobile'),
        handoverTitle: x.say('inv.journey.handover.title'),
        handoverBody: x.say('inv.journey.handover.body'),
        close: x.say('inv.close'),
        reviewState: x.say('inv.ef.state.review'),
        sentBar: x.say('inv.ei.sent.bar', { date: x.day(new Date().toISOString()) }),
        sentToast: x.say('inv.ei.sent.toast'),
        complete: x.say('inv.ei.complete'),
        send: x.say('inv.ei.send'),
        sendFailed: x.say('inv.ei.send.failed'),
        saveFailed: x.say('inv.ei.save.failed'),
        edit: x.say('inv.ei.review.edit'),
        reviewBadge: x.say('inv.ei.review.badge'),
        completeBadge: x.say('inv.ei.complete.badge'),
        readerAnswers: x.say('inv.es.reader.answers'),
        readerBadge: x.say('inv.es.reader.badge'),
        sentBadge: x.say('inv.es.sent.badge'),
        planned: x.say('inv.file.planned'),
        callback: x.say('inv.et.us.callback'),
        callbackDone: x.say('inv.et.us.callback.done'),
        callbackFailed: x.say('inv.et.us.callback.failed'),
        ibanError: x.say('inv.file.bank.iban.error'),
        received: x.say('inv.file.piece.received'),
        hint: x.say('inv.es.hint'),
        readSource: x.say('inv.read.source'),
        accountLead: x.say('inv.ex.account.lead'),
      }}
      // Outside an order: the space's shell, the section named « Compte de l'entité » (v61 3 b).
      space={spaceOf(frame, x, file.status, {
        title: x.say(frame.order ? 'inv.eo.title' : 'inv.ex.account.title'),
        card: 'funds_and_account',
      })}
      locale={x.l}
    />
  )
}
