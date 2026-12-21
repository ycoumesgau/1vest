import type { MessageKey } from '@1vest/i18n'
import { notFound, redirect } from 'next/navigation'
import {
  type DossierFrame,
  editIn,
  fillsIn,
  heldIn,
  preparingIn,
  spaceOf,
} from '@/lib/dossier-frame'
import {
  categoryOf,
  decidedOf,
  leftOf,
  registryRows,
  reportMark,
  summaryOf,
} from '@/lib/entity-identity'
import { readEntityIdentity } from '@/lib/entity-identity-read'
import { sectionPieces, sectionPiecesTexts } from '@/lib/section-pieces'
import { sayer } from '@/lib/text'
import { readEntityFile } from '@/lib/tunnel'
import { type Bar, IdentityStep } from './identity-step'
import type { NatureBlockProps } from './nature-block'
import { TEXT_KEYS, type Texts } from './texts'

/**
 * INV-62 « Identité de l'entité » (investor PRD 10, D1 v269 `IdentiteEntite`, v248
 * `IdentiteEntiteEtats`): a section of INV-61's file, opened from it. What the public register
 * holds, read only, with « Signaler une erreur »; what it does not say, saved as it is typed; the
 * three thresholds the accounts propose; the category the answers propose, which 1vest decides,
 * and the request to be treated as professional; the section's pieces; « Envoyer pour revue »,
 * locked with what is still to answer. Sent, the answers as a list, « Modifier » while the file
 * is open to the team. Each piece deposited on its line ((suite) v29 point 1). A reader of the
 * file reads the section (v29 point 2); a file gone whole to 1vest says so atop it (point 3).
 * A file past 1vest's review, which D1 does not draw here, goes back to the file, as does an
 * order whose phase 2 is not open.
 */
export async function IdentityView({ frame }: { frame: DossierFrame }) {
  const { key: id, dossier } = frame
  const [file, read] = await Promise.all([readEntityFile(id), readEntityIdentity(id)])
  if (!file || !read) notFound()
  const view = heldIn(frame, read, 'identity')
  // The file in preparation, or gone whole to 1vest (v29 points 2 and 3); past its review, the
  // file's own page says where it stands.
  const sentWhole = file.status === 'submitted' || file.status === 'in_review'
  const preparing = preparingIn(frame, file.status)
  if (!preparing && !sentWhole) redirect(dossier)
  // From INV-71's update, filled once « Modifier » opened the card's change, else read ((suite) v61 4).
  const fills = fillsIn(frame, file.canFill, 'identity')
  // The card's change opened from the update: « Enregistrer » once nothing is owed (v61 4 a-c).
  const editing = fills && !!editIn(frame, 'identity')
  const mode = sentWhole ? 'sent' : fills ? 'fill' : 'reader'
  if (mode === 'fill' && !view.can.fill) redirect(dossier)
  const x = await sayer()
  // Who prepares the file, named to a reader (v29 point 2).
  const preparer = file.team.find((m) => m.role === 'preparer' && !m.you)?.name

  const section = view.section
  const left = leftOf(view, x)
  const missingPieces = section.totals.toProvide + section.totals.refused
  // The bar (v269): what is still to answer; else « Section complète » and « Envoyer pour revue »;
  // else why the section cannot go, with « Revenir au dossier » ((suite) v20 state 5).
  const bar: Bar = left
    ? { kind: 'left', n: left.n, say: left.say, href: left.href, name: left.name }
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
    TEXT_KEYS.map((k) => [k, x.say(`inv.ei.${k}` as MessageKey)]),
  ) as Texts
  const contact = frame.contact
  const category = categoryOf(view, x)
  const who = frame.who
  // « Voir la première » (v269's band): the first piece left to the reader, on INV-61's page.
  // A piece to replace before one to provide, as the band counts them ((suite) v29 1g).
  const owedItems = file.sections
    .flatMap((s) => s.items)
    .filter((i) => i.addressee?.you && (i.status === 'requested' || i.status === 'refused'))
  const firstItem = owedItems.find((i) => i.status === 'refused') ?? owedItems[0]
  // On this page when it is one of this section's, where it is deposited (v29 point 1).
  const first = firstItem
    ? firstItem.section === 'identity'
      ? `#piece-${firstItem.id}`
      : // A person's piece, on their card (v29 point 11 a).
        firstItem.kind === 'people_identity_documents' && firstItem.status === 'requested'
        ? `${dossier}/personnes#piece-${firstItem.id}`
        : `${dossier}#piece-${firstItem.id}`
    : null
  // « Nature de l'entité » (#1298, D1 (suite) v68): the nature read only, a fund's type.
  const nature = view.nature
  const fund = nature?.fund ?? null
  const fundMark = !fund
    ? ''
    : fund.decision?.value === 'confirmed'
      ? fund.decision.at
        ? x.say('inv.en.fund.verified', { date: x.day(fund.decision.at) })
        : x.say('inv.en.fund.verified.undated')
      : fund.decision?.value === 'not_retained' && fund.decision.at
        ? x.say('inv.en.fund.not_retained', { date: x.day(fund.decision.at) })
        : x.say('inv.en.fund.declared')
  // A type not decided yet is the team's to choose: a reader sees the nature alone, as state 2.
  const fundShown = fund && (fund.decision || (fund.open && mode === 'fill')) ? fund : null
  const typeLabel = (v: string | null) => (v ? x.say(`inv.vehicle.fund.${v}` as MessageKey) : '')
  const natureProps: NatureBlockProps | null = nature?.kind
    ? {
        id,
        title: x.say('inv.en.title'),
        kind: {
          label: x.say('inv.en.kind'),
          value: x.say(`inv.vehicle.kind.${nature.kind}` as MessageKey),
          // Who chose it, only where `core` names them: none for a choice made by 1vest's staff.
          mark: nature.chosen?.by
            ? nature.chosen.by.you
              ? x.say('inv.en.chosen', { date: x.day(nature.chosen.at) })
              : x.say('inv.en.chosen.by', {
                  name: nature.chosen.by.name,
                  date: x.day(nature.chosen.at),
                })
            : null,
          note: x.say('inv.en.kind.note'),
        },
        fund: fundShown
          ? {
              // Never a write the page would not send: the team's page only (v29 point 2).
              open: fundShown.open && mode === 'fill',
              value: fundShown.type,
              options: (['aif', 'ucits', 'other'] as const).map((v) => ({
                value: v,
                label: x.say(`inv.vehicle.fund.${v}`),
                description: x.say(`inv.vehicle.fund.${v}.help`),
              })),
              legend: x.say('inv.vehicle.fund'),
              help: x.say('inv.vehicle.fund.help'),
              label: x.say('inv.en.fund'),
              mark: fundMark,
              verified: fundShown.decision?.value === 'confirmed',
              closed: fundShown.decision ? x.say('inv.en.fund.closed') : null,
              setAside:
                fundShown.decision?.value === 'not_retained'
                  ? {
                      // Set aside, the entity is treated as another fund (D3 v186 BO-42).
                      title: x.say('inv.en.fund.retained', { type: typeLabel('other') }),
                      body: `${
                        fundShown.decision.reason
                          ? x.say('inv.en.fund.reason', { reason: fundShown.decision.reason })
                          : x.say('inv.en.fund.reason.ask')
                      } ${x.say('inv.en.fund.minimum')}`,
                    }
                  : null,
              request:
                fundShown.open && fundShown.request
                  ? { title: x.say('inv.en.request.title'), message: fundShown.request }
                  : null,
              failed: x.say('inv.en.fund.failed'),
            }
          : null,
        locale: x.l,
      }
    : null
  return (
    <IdentityStep
      nature={natureProps}
      id={id}
      dossier={frame.back.href}
      place={{ holderId: file.holderId, fileId: view.fileId }}
      phases={frame.phases}
      at={frame.at}
      // « À vous : … » only where something on the page is the reader's to act on: never to a
      // reader, nor on a file gone whole with no piece reopened (v29 points 2 and 3).
      who={who?.who === 'me' && mode !== 'fill' && !firstItem ? null : who}
      first={first}
      // « Enregistré à … » to the team only (v29 point 2).
      saved={mode === 'fill' && view.savedAt ? x.hour(view.savedAt) : null}
      registry={{
        rows: registryRows(view, x),
        // Nothing to report to a reader or once sent: the caption ends after the date (v29 2, 3).
        note: view.registry.consultedOn
          ? x.say(mode === 'fill' ? 'inv.ei.registry.note' : 'inv.es.registry.note', {
              date: x.day(view.registry.consultedOn),
            })
          : x.say(mode === 'fill' ? 'inv.ei.registry.note.typed' : 'inv.es.registry.note.typed'),
        otherReported: reportMark(view, 'other', x),
      }}
      answers={view.answers}
      typedBy={
        view.answeredBy
          ? view.answeredBy.you
            ? x.say('inv.ei.typed.you')
            : x.say('inv.ei.typed.by', { name: view.answeredBy.name })
          : null
      }
      accounts={view.accounts}
      proposedLine={
        view.accounts ? x.say('inv.ei.size.proposed', { year: view.accounts.year }) : null
      }
      category={category}
      // 1vest's answer to the request on option, once it has answered the file (D1 (suite) v47).
      decided={decidedOf(view, x)}
      // « Demander à être traité en professionnel » where the proposal is not already professional
      // (#1069 point 6, proposed).
      mayAsk={view.proposal?.category === 'retail'}
      requestPieces={view.requestPieces}
      pieces={sectionPieces(section.items, { ...file, canFill: fills }, x)}
      pieceTexts={sectionPiecesTexts(x)}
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
      state={section.state}
      canSend={section.canSend}
      owes={view.missing.length > 0}
      fill={fills && view.can.fill}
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
      summary={summaryOf(view, x, mode === 'reader' ? x.say('inv.es.unanswered') : undefined)}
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
        back: x.say('inv.ei.foot.back'),
        mobile: x.say('inv.journey.mobile'),
        handoverTitle: x.say('inv.journey.handover.title'),
        handoverBody: x.say('inv.journey.handover.body'),
        close: x.say('inv.close'),
        first: x.say('inv.ef.first'),
        reviewState: x.say('inv.ef.state.review'),
        pieceFailed: x.say('inv.ei.cat.request.failed'),
        fixLei: x.say('inv.ei.fix.one', { name: x.say('inv.ei.missing.lei') }),
        sentBar: x.say('inv.ei.sent.bar', { date: x.day(new Date().toISOString()) }),
        readerAnswers: x.say('inv.es.reader.answers'),
        readerBadge: x.say('inv.es.reader.badge'),
        sentBadge: x.say('inv.es.sent.badge'),
      }}
      // Outside an order: the space's shell (D1 (suite) v61, #1214).
      space={spaceOf(frame, x, file.status, { title: x.say('inv.ei.title'), card: 'identity' })}
      locale={x.l}
    />
  )
}
