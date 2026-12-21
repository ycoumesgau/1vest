import { keys, type MessageKey } from '@1vest/i18n'
import { COUNTRIES } from '@1vest/places'
import { notFound, redirect } from 'next/navigation'
import { type DossierFrame, editIn, fillsIn, preparingIn, spaceOf } from '@/lib/dossier-frame'
import { reportMark } from '@/lib/entity-identity'
import { readEntityIdentity } from '@/lib/entity-identity-read'
import { readEntityOwnership } from '@/lib/entity-ownership-read'
import { countryName } from '@/lib/entity-tax'
import { sectionPieces, sectionPiecesTexts } from '@/lib/section-pieces'
import { sayer } from '@/lib/text'
import { readEntityFile } from '@/lib/tunnel'
import { type Texts as IdentityTexts, TEXT_KEYS } from '../identite/texts'
import { OwnershipStep, type Register } from './ownership-step'

const upperFirst = (s: string, locale: string) => s.charAt(0).toLocaleUpperCase(locale) + s.slice(1)

/**
 * INV-63 « Détention et contrôle » (investor PRD 10, D1 v269 `Detention`, `DetentionAjout`, suite
 * v30 #1072, v50 #1145): a section of INV-61's file, opened from it. The graph of who holds the
 * entity up to the natural persons, from the register's officers and the documents read; the team
 * validates, corrects, adds and declares; the rules compute the candidates. A reader reads it; a
 * file gone whole to 1vest reads it too, the section's own state atop it. Outside any order
 * (#1176), the entity's own file, in the space's shell; from INV-71's update, read until
 * « Modifier » opened the card's change, then saved back to it ((suite) v61 4).
 */
export async function OwnershipView({ frame }: { frame: DossierFrame }) {
  const { key: id, dossier } = frame
  const [file, view] = await Promise.all([readEntityFile(id), readEntityOwnership(id)])
  if (!file || !view) notFound()
  const section = file.sections.find((s) => s.key === 'ownership')
  if (!section) redirect(dossier)
  const sentWhole = file.status === 'submitted' || file.status === 'in_review'
  const preparing = preparingIn(frame, file.status)
  if (!preparing && !sentWhole) redirect(dossier)
  // From INV-71's update, filled once « Modifier » opened the card's change, else read ((suite) v61 4).
  const fills = fillsIn(frame, file.canFill, 'ownership')
  // The card's change opened from the update: « Enregistrer » once nothing is owed (v61 4 a-c).
  const editing = fills && !!editIn(frame, 'ownership')
  const mode = sentWhole ? 'sent' : fills ? 'fill' : 'reader'
  const x = await sayer()
  const preparer = file.team.find((m) => m.role === 'preparer' && !m.you)?.name ?? ''

  // The register's officers are reported in INV-62's dialog, « Dirigeants » chosen (v50 11 c).
  const officers = view.links.some((l) => l.origin === 'register')
  const identity = officers && file.fileId ? await readEntityIdentity(id) : null
  const mark = identity ? reportMark(identity, 'officers', x) : null
  const register: Register | null =
    identity && file.fileId
      ? {
          canReport: mode === 'fill' && identity.can.report,
          place: { holderId: file.holderId, fileId: file.fileId },
          texts: Object.fromEntries(
            TEXT_KEYS.map((k) => [k, x.say(`inv.ei.${k}` as MessageKey)]),
          ) as IdentityTexts,
          failedPiece: x.say('inv.ei.cat.request.failed'),
          reported: mark
            ? {
                // « Signalée le … » until 1vest answers; then its answer, as INV-62 reads it.
                text:
                  identity.registry.outcomes?.officers?.state &&
                  identity.registry.outcomes.officers.state !== 'reported'
                    ? mark.text
                    : x.say('inv.ed.mark.reported', {
                        date: x.day(
                          identity.registry.reported.officers ?? new Date().toISOString(),
                        ),
                      }),
                detail: mark.detail,
              }
            : null,
        }
      : null

  // Sent, the bar says why it cannot go when the graph owes nothing (INV-61's rule, #897).
  const missingPieces = section.totals.toProvide + section.totals.refused
  // « Encore 2 documents : organigramme, table de capitalisation » (v30 1): the chart and the
  // table, by name, when they are all that is owed.
  const owedDocs = section.items.filter((i) => i.status === 'requested' || i.status === 'refused')
  const docsOnly =
    owedDocs.length === missingPieces &&
    owedDocs.every((i) => i.kind === 'ownership_chart' || i.kind === 'share_register')
  // From the update nothing is sent: only a piece the section owes holds « Enregistrer » (4 c),
  // in the section's own words.
  // In the file's word, « pièce » (D1 (suite) v67 6 a: « Encore 1 pièce : organigramme du groupe »).
  const owedPieces =
    missingPieces > 0
      ? docsOnly
        ? x.say(`inv.ex.upd.owed.docs.${missingPieces === 1 ? 'one' : 'other'}`, {
            n: missingPieces,
            names: owedDocs.map((i) => x.say(`inv.ex.upd.doc.${i.kind}` as MessageKey)).join(', '),
          })
        : x.say(`inv.ei.foot.missing.${missingPieces === 1 ? 'one' : 'other'}`, {
            n: missingPieces,
          })
      : null
  const refusal = editing
    ? owedPieces
    : section.sendRefusal === 'waiver_pending'
      ? x.say('inv.ei.foot.waiver')
      : section.sendRefusal === 'items_missing' && missingPieces > 0 && docsOnly
        ? x.say(`inv.ed.bar.docs.${missingPieces === 1 ? 'one' : 'other'}`, {
            n: missingPieces,
            names: owedDocs.map((i) => x.say(`inv.ed.bar.doc.${i.kind}` as MessageKey)).join(', '),
          })
        : section.sendRefusal === 'items_missing' && missingPieces > 0
          ? x.say(`inv.ei.foot.missing.${missingPieces === 1 ? 'one' : 'other'}`, {
              n: missingPieces,
            })
          : section.sendRefusal
            ? section.sentAt
              ? x.say('inv.ei.foot.nothing_new.since', { date: x.day(section.sentAt) })
              : x.say('inv.ei.foot.nothing_new')
            : null

  const texts = Object.fromEntries(
    keys
      // « de Hugues », « d’Inès » in the answers' banners (inv.et.of.*).
      .filter(
        (k) =>
          k.startsWith('inv.ed.') || k.startsWith('inv.ep.office.') || k.startsWith('inv.et.of.'),
      )
      .map((k) => [k, x.say(k)]),
  )
  // The countries the graph names, and the list of « Pays ».
  const placed = view.nodes.flatMap((n) =>
    n.kind === 'organisation' && n.place?.country ? [n.place.country] : [],
  )
  const countryNames = Object.fromEntries(placed.map((c) => [c, countryName(c, x)]))
  const countries = COUNTRIES.map((c) => ({ value: c.iso2, label: countryName(c.iso2, x) }))
  // « Fournir » for a piece 1vest asks after a report (D1 (suite) v62 21 d): its drop zone, in
  // the link's box, whichever section holds the item.
  const askedIds = new Set(
    view.links.flatMap((l) =>
      l.answer?.kind === 'piece_requested' && l.answer.itemId ? [l.answer.itemId] : [],
    ),
  )
  const askedPieces = sectionPieces(
    file.sections.flatMap((s) => s.items).filter((i) => askedIds.has(i.id)),
    { ...file, canFill: fills },
    x,
  )
  const contact = frame.contact
  return (
    <OwnershipStep
      id={id}
      dossier={frame.back.href}
      space={spaceOf(frame, x, file.status, { title: x.say('inv.ed.title'), card: 'ownership' })}
      updating={editing}
      phases={frame.phases}
      at={frame.at}
      who={frame.who?.who === 'me' && mode !== 'fill' ? null : frame.who}
      view={fills ? view : { ...view, canFill: false }}
      mode={mode}
      canFill={fills}
      teamRoles={Object.fromEntries(
        file.team.flatMap((m) => {
          const role = x.say(`inv.ef.side.role.${m.role}` as MessageKey)
          return role ? [[m.userId, upperFirst(role, x.l)]] : []
        }),
      )}
      section={{
        state: section.state,
        canSend: section.canSend && (!sentWhole || fills),
        sentAt: section.sentAt ?? null,
        acceptedAt: section.acceptedAt ?? null,
      }}
      refusal={refusal}
      texts={texts}
      countryNames={countryNames}
      countries={countries}
      pieces={sectionPieces(section.items, { ...file, canFill: fills }, x)}
      pieceTexts={sectionPiecesTexts(x)}
      register={register}
      place={file.fileId ? { holderId: file.holderId, fileId: file.fileId } : null}
      askedPieces={askedPieces}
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
      common={{
        back: x.say('inv.ei.back'),
        backToFile: x.say('inv.ei.foot.back'),
        later: x.say('inv.journey.later'),
        mobile: x.say('inv.journey.mobile'),
        handoverTitle: x.say('inv.journey.handover.title'),
        handoverBody: x.say('inv.journey.handover.body'),
        close: x.say('inv.close'),
        helpTitle: x.say('inv.vehicle.help.title'),
        helpBody: x.say(frame.order ? 'inv.vehicle.help.body' : 'inv.ex.help.body'),
        risk: x.say('inv.risk'),
        preparer,
      }}
      locale={x.l}
    />
  )
}
