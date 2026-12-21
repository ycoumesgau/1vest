import { keys, type MessageKey } from '@1vest/i18n'
import { COUNTRIES } from '@1vest/places'
import { notFound, redirect } from 'next/navigation'
import {
  type DossierFrame,
  editIn,
  fillsIn,
  heldIn,
  preparingIn,
  spaceOf,
} from '@/lib/dossier-frame'
import { cardAnchor } from '@/lib/entity-people'
import { basisOf, countryName, leftOf, ofPersonKey } from '@/lib/entity-tax'
import { readEntityTax } from '@/lib/entity-tax-read'
import { sectionPieces, sectionPiecesTexts } from '@/lib/section-pieces'
import { sayer } from '@/lib/text'
import { readEntityFile } from '@/lib/tunnel'
import { type Bar, TaxStep, type TaxTexts } from './tax-step'

/**
 * INV-65 « Auto-certification fiscale » (investor PRD 10, D1 v269 `Fiscalite`, v247
 * `FiscaliteEtats`, (suite) v29 points 16 to 20, v31 points 19 to 21, v46 `FiscaliteEtatsRestants`):
 * a section of INV-61's file, opened from it. The entity's tax residences, the register's country
 * first with its SIREN; « Entité américaine ? », which stops the section; the three questions the
 * register and the accounts propose, and the status they lead to, confirmed; for a passive entity,
 * the persons who control it, from « Détention et contrôle »; the form, sent to the legal
 * representative who signs it. « Envoyer pour revue » once the form is signed. A reader reads the
 * section, and the legal representative signs from it; a file gone whole to 1vest says so atop.
 */
export async function TaxView({ frame }: { frame: DossierFrame }) {
  const { key: id, dossier } = frame
  const [file, read] = await Promise.all([readEntityFile(id), readEntityTax(id)])
  if (!file || !read) notFound()
  const view = heldIn(frame, read, 'tax')
  const sentWhole = file.status === 'submitted' || file.status === 'in_review'
  const preparing = preparingIn(frame, file.status)
  if (!preparing && !sentWhole) redirect(dossier)
  // From INV-71's update, filled once « Modifier » opened the card's change, else read ((suite) v61 4).
  const fills = fillsIn(frame, file.canFill, 'tax')
  // The card's change opened from the update: « Enregistrer » once nothing is owed (v61 4 a-c).
  const editing = fills && !!editIn(frame, 'tax')
  const mode = sentWhole ? 'sent' : fills ? 'fill' : 'reader'
  if (mode === 'fill' && !view.can.fill) redirect(dossier)
  const x = await sayer()
  const preparer = file.team.find((m) => m.role === 'preparer' && !m.you)?.name

  const section = view.section
  const left = leftOf(view, x)
  const signer = view.form.signer
  const missingPieces = section.totals.toProvide + section.totals.refused
  // What the form waits for, once every answer is given ((suite) v50 2, v51 1 to 3): to send (with
  // « Suivant : le formulaire à signer »), her powers validated, her signature, a new invitation.
  const invitation = view.form.invitation
  const of: Record<string, string> = signer
    ? { ofName: x.say(ofPersonKey(signer.name), { name: signer.name }) }
    : {}
  const formBar: Bar = !signer
    ? { kind: 'form', say: x.say('inv.et.bar.to_send'), next: true }
    : view.form.state === 'sent'
      ? invitation?.expired
        ? { kind: 'form', say: x.say('inv.et.bar.expired', of), next: false }
        : { kind: 'form', say: x.say('inv.et.bar.waiting', of), next: false }
      : !signer.reachable && signer.powers === 'in_review'
        ? { kind: 'form', say: x.say('inv.et.bar.powers', of), next: false }
        : !signer.reachable && signer.powers === 'to_correct'
          ? {
              kind: 'form',
              say: x.say('inv.et.bar.powers.correct', of),
              next: false,
            }
          : { kind: 'form', say: x.say('inv.et.bar.to_send'), next: true }
  // The bar: what is still to answer; an American entity stopped; what the form still waits for;
  // else « Envoyer pour revue », or why it cannot go.
  const bar: Bar = left
    ? left.kind === 'us'
      ? { kind: 'say', say: left.say }
      : { kind: 'left', n: left.n, say: left.say, href: left.href, name: left.name }
    : view.form.state !== 'signed' && section.state === 'open'
      ? formBar
      : (editing ? missingPieces === 0 : section.canSend && (!sentWhole || fills))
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
    keys.filter((k) => k.startsWith('inv.et.')).map((k) => [k, x.say(k)]),
  ) as TaxTexts
  const countries = COUNTRIES.map((c) => ({ value: c.iso2, label: countryName(c.iso2, x) }))
  const contact = frame.contact
  const persons =
    view.controlling.state === 'list'
      ? view.controlling.persons.map((p) => ({
          ...p,
          countryName: countryName(p.country, x),
          meta: basisOf(p, x),
          card: `${dossier}/personnes#${cardAnchor(p.personId)}`,
        }))
      : []
  const office = (o: string | null) =>
    o && ['president', 'chief_executive', 'manager'].includes(o)
      ? x.say(`inv.ep.office.${o}` as MessageKey)
      : ''
  return (
    <TaxStep
      id={id}
      dossier={frame.back.href}
      people={`${dossier}/personnes`}
      phases={frame.phases}
      at={frame.at}
      who={(() => {
        const w = frame.who
        return w?.who === 'me' && mode !== 'fill' && !view.can.sign ? null : w
      })()}
      saved={mode === 'fill' && view.savedAt ? x.hour(view.savedAt) : null}
      view={view}
      residenceNames={view.residences.map((r) => countryName(r.country, x))}
      persons={persons}
      offices={Object.fromEntries(
        view.form.representatives.map((r) => [r.personId, office(r.office)]),
      )}
      countries={countries}
      typedBy={
        view.answeredBy
          ? view.answeredBy.you
            ? x.say('inv.ei.typed.you')
            : x.say('inv.ei.typed.by', { name: view.answeredBy.name })
          : null
      }
      dates={{
        confirmed: view.confirmed ? x.day(view.confirmed.at) : null,
        callback: view.callback ? x.day(view.callback.at) : null,
        sent: view.form.sent
          ? { date: x.day(view.form.sent.at), time: x.hour(view.form.sent.at) }
          : null,
        signed: view.form.signed
          ? { date: x.day(view.form.signed.at), time: x.hour(view.form.signed.at) }
          : null,
        today: x.day(new Date().toISOString()),
        invited:
          invitation && view.form.sent
            ? {
                date: x.day(invitation.at),
                time: x.hour(invitation.at),
                until: x.day(invitation.expiresAt),
                opened: invitation.openedAt
                  ? { date: x.day(invitation.openedAt), time: x.hour(invitation.openedAt) }
                  : null,
              }
            : null,
        // An answer changed after the signature: when it was signed, and when that answer changed.
        previous: view.form.previous?.changedAt
          ? {
              signed: x.day(view.form.previous.at),
              changed: x.day(view.form.previous.changedAt),
            }
          : null,
        sectionSent: section.sentAt ? x.day(section.sentAt) : null,
      }}
      pieces={sectionPieces(
        section.items.filter((i) => i.kind !== 'tax_self_certification'),
        { ...file, canFill: fills },
        x,
      )}
      pieceTexts={sectionPiecesTexts(x)}
      mode={mode}
      preparer={preparer ?? null}
      note={
        file.canFill
          ? null
          : view.form.signer?.you && view.form.state === 'sent'
            ? x.say('inv.et.form.reader.note', { name: view.form.sent?.by.name ?? preparer ?? '' })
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
        reviewState: x.say('inv.ef.state.review'),
        sentBar: x.say('inv.ei.sent.bar', { date: x.day(new Date().toISOString()) }),
        sentToast: x.say('inv.ei.sent.toast'),
        edit: x.say('inv.ei.review.edit'),
        readerAnswers: x.say('inv.es.reader.answers'),
        readerBadge: x.say('inv.es.reader.badge'),
        sentBadge: x.say('inv.es.sent.badge'),
        unanswered: x.say('inv.es.unanswered'),
      }}
      // Outside an order: the space's shell (D1 (suite) v61, #1214).
      space={spaceOf(frame, x, file.status, { title: x.say('inv.et.title'), card: 'tax' })}
      locale={x.l}
    />
  )
}
