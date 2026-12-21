import type { MessageKey } from '@1vest/i18n'
import type { BadgeTone, RequirementState } from '@1vest/ui'
import { notFound } from 'next/navigation'
import { type DossierFrame, ENTITIES, SECTION_SLUGS, spaceOf, updateOf } from '@/lib/dossier-frame'
import {
  allAccepted,
  assignableOf,
  mineEmptyOf,
  ordered,
  readerLineOf,
  remainsOf,
  restOf,
  sectionView,
  teamOf,
} from '@/lib/entity-file'
import { cardAnchor, REFUSAL_ANCHOR } from '@/lib/entity-people'
import { sayer, type Texts } from '@/lib/text'
import {
  ENTITY_KINDS,
  type EntityKind,
  phasePath,
  readEntityFile,
  readVehicle,
  whoActsOf,
} from '@/lib/tunnel'
import {
  EntityFileStep,
  type EntityFileTexts,
  type OutsideView,
  type Row,
} from './entity-file-step'

/** The pieces still to provide or to replace: what « À moi » lists and the menu acts on. */
const OWED = new Set(['requested', 'refused'])

/** A state's Badge in the thread's window, as RequirementItem draws it (D1 (suite) v20 state 4). */
const TONE: Record<RequirementState, BadgeTone> = {
  accepted: 'success',
  refused: 'error',
  todo: 'warning',
  received: 'info',
  checking: 'info',
  expired: 'warning',
  waived: 'neutral',
  waiver_requested: 'plain',
}

/**
 * INV-61 « Dossier de l'entité » (investor PRD 10.1, D1 v269 `DossierEntite` and
 * `MDossierEntite`, D1 (suite) v20 `DossierEntiteEtats`, #723 point 22): phase 2 of an
 * institutional subscription. The file's progress and what remains, its five sections, each
 * piece with its state, who it is given to, why it is asked and its thread; « Attribuer » and
 * « Non applicable » on a piece still to provide; a file 1vest already validated says so and
 * leads on. A section is sent from its own page (INV-62 to INV-66): « Ouvrir la section » leads to
 * INV-62's, and its pieces' « Fournir », « Remplacer » and « Voir la première » to the piece there
 * ((suite) v29 point 1); until the others are built, this screen offers no way to them (#897). A phase not open yet goes back to the tunnel's current
 * screen.
 */
export async function EntityFileView({
  frame,
  sent,
}: {
  frame: DossierFrame
  /** Outside an order, `?envoye=`: the section a page just sent, named in a toast (v61 3 c). */
  sent?: unknown
}) {
  const { key: id, order } = frame
  const [read, vehicle] = await Promise.all([
    readEntityFile(id),
    order ? readVehicle(order.id) : null,
  ])
  if (!read) notFound()
  // Outside an order, a file 1vest holds (in review, validated, refused) is read only: no
  // button that changes it, no « À vous » (v61 1 c, 1 d, 2).
  const file = order ? read : stillIn(read)
  const x = await sayer()

  const sections = ordered(file.sections.map((s) => sectionView(s, file, x)))
  const items = file.sections.flatMap((s) => s.items)
  const entity = vehicle?.entities.find((e) => e.holderId === (vehicle.chosen ?? file.holderId))
  const name = entity?.name ?? frame.name ?? ''
  const kind = (ENTITY_KINDS as readonly string[]).includes(file.kind ?? '')
    ? x.say(`inv.vehicle.kind.${file.kind as EntityKind}` as MessageKey)
    : null
  // INV-62's, INV-64's, INV-65's and INV-66's pages, while the file is in preparation or gone whole
  // to 1vest ((suite) v29 points 2 and 3); INV-63's too, in an order or under the entity's address.
  const shown = ['draft', 'info_requested', 'update_due', 'submitted', 'in_review']
  const pageOf = (slug: string) =>
    shown.includes(file.status ?? '') ? `${frame.dossier}/${slug}` : null
  const identityPage = pageOf('identite')
  const peoplePage = pageOf('personnes')
  const taxPage = pageOf('fiscalite')
  const fundsPage = pageOf('origine')
  const ownershipPage = pageOf('detention')
  // A person's piece is deposited on their card (v29 point 11 a): the link opens the first owed.
  // The people's other items (powers, the managers' list) have no line on that page yet (#1090).
  const goOf = (i: (typeof items)[number]) => {
    if (!file.canFill) return null
    // The organigram read with links still to validate: « Ouvrir le graphe » (v269).
    if (
      i.section === 'ownership' &&
      ownershipPage &&
      i.status === 'received' &&
      i.linksProposed > 0
    )
      return { href: ownershipPage, label: x.say('inv.ed.open.graph'), primary: false }
    // Asked after a report on a link: « Fournir » leads to the link, where the piece is dropped
    // (D1 (suite) v62 21 d'). One drop answers both.
    if (i.askedForLink && ownershipPage && i.status === 'requested')
      return i.can.provide
        ? {
            href: `${ownershipPage}#lien-${i.askedForLink.linkId}`,
            label: x.say('inv.es.provide'),
            primary: true,
          }
        : null
    // INV-66's two pieces are deposited on its page, the RIB read there (v29 points 22, 25); the
    // ownership section's on INV-63's.
    const onPage =
      i.section === 'identity'
        ? identityPage
        : i.section === 'funds_and_account'
          ? fundsPage
          : i.section === 'ownership'
            ? ownershipPage
            : null
    // v269: on « Détention et contrôle », no « Fournir » for a piece someone else gives (the vote
    // clause, to the counsel) nor for one owed once the graph is validated (the declaration).
    const elsewhere =
      i.section === 'ownership' &&
      (i.dueWhen === 'graph_validated' || (i.addressee !== null && !i.addressee.you))
    if (onPage)
      return i.status === 'requested' && i.can.provide && !elsewhere
        ? { href: `${onPage}#piece-${i.id}`, label: x.say('inv.es.provide'), primary: true }
        : i.status === 'refused' && i.can.replace
          ? {
              href: `${onPage}#piece-${i.id}`,
              label: x.say('inv.es.replace'),
              primary: false,
            }
          : null
    // Asked after a report on a card: « Fournir » leads to that card, where the piece is given
    // (v33 2 b). One deposit answers both.
    if (i.askedFor && peoplePage && i.status === 'requested')
      return i.can.provide
        ? {
            href: `${peoplePage}#${cardAnchor(i.askedFor.personId)}`,
            label: x.say('inv.es.provide'),
            primary: true,
          }
        : null
    if (i.kind === 'people_identity_documents' && peoplePage && i.status === 'requested')
      return i.can.provide
        ? { href: `${peoplePage}#piece-${i.id}`, label: x.say('inv.es.provide'), primary: true }
        : null
    // Refused, the item is replaced from a card, never here: « Voir les personnes », on the
    // refusal's banner ((suite) v32 2 a).
    if (i.kind === 'people_identity_documents' && peoplePage && i.status === 'refused')
      return i.can.replace
        ? {
            href: `${peoplePage}#${REFUSAL_ANCHOR}`,
            label: x.say('inv.ep.refused.see'),
            primary: false,
          }
        : null
    return null
  }
  const rows: Record<string, Row> = {}
  for (const s of file.sections)
    for (const i of s.items) {
      const view = sections.flatMap((v) => v.items).find((v) => v.id === i.id)
      if (!view) continue
      const who = i.addressee
        ? i.addressee.you
          ? x.say('inv.ef.thread.you')
          : i.addressee.name
        : null
      const due = view.dueOn ? ` ${x.say('inv.ef.thread.due', { date: x.day(view.dueOn) })}` : ''
      rows[i.id] = {
        ...view,
        owed: OWED.has(i.status),
        badge: {
          tone: TONE[view.state],
          label: view.stateLabel ?? x.say(`ui.req.${view.state}` as MessageKey),
        },
        addresseeId: i.addressee?.userId ?? null,
        threadMeta:
          (who
            ? x.say('inv.ef.thread.meta', { section: view.sectionName, who })
            : x.say('inv.ef.thread.meta.free', { section: view.sectionName })) + due,
        go: goOf(i),
      }
    }

  // A file 1vest validated, with nothing left to provide nor to send (v20 state 7).
  const approvedAt = entity?.file?.approvedAt ?? frame.approvedAt
  const approved =
    file.status === 'approved' &&
    allAccepted(file) &&
    !items.some((i) => OWED.has(i.status) || i.status === 'received')
  // « Continuer » (v269): on to the commitment once it is open; a validated file first sends the
  // order to 1vest's review of the entity (`start_kyb`), from `vehicle_selected` only, by whoever
  // may fill it (`subscription.fill`, as `file.fill`); for a reader it stays locked with why (#897).
  // Outside an order (INV-71, #1176) there is no commitment: the foot only leads back (#1214).
  const next = order
    ? nextOf(order, approved, file.canFill, x)
    : ({ kind: 'none', href: ENTITIES } as const)

  const contact = frame.contact
  const team = teamOf(file, x)
  const texts: EntityFileTexts = {
    pieces: x.say('inv.ef.pieces'),
    open: x.say('inv.ef.open'),
    filter: x.say('inv.ef.filter'),
    all: x.say('inv.ef.filter.all'),
    mineLabel: x.say('inv.ef.filter.mine'),
    sections: x.say('inv.ef.sections'),
    mineEmpty: x.say('inv.ef.mine.empty'),
    mineAll: x.say('inv.ef.mine.all'),
    menuAssign: x.say('inv.ef.menu.assign'),
    menuNa: x.say('inv.ef.menu.na'),
    menuNaHint: x.say('inv.ef.menu.na.hint'),
    assignTitle: x.say('inv.ef.assign.title'),
    assignBody: x.say('inv.ef.assign.body'),
    assignLegend: x.say('inv.ef.assign.legend'),
    assignNote: x.say('inv.ef.assign.note'),
    assignCancel: x.say('inv.ef.assign.cancel'),
    assignGo: x.say('inv.ef.assign.go'),
    assignDone: x.say('inv.ef.assign.done'),
    assignFailed: x.say('inv.ef.assign.failed'),
    naTitle: x.say('inv.ef.na.title'),
    naBody: x.say('inv.ef.na.body'),
    naLabel: x.say('inv.ef.na.label'),
    naMissing: x.say('inv.ef.na.missing'),
    naCountOne: x.say('inv.ef.na.count.one'),
    naCountOther: x.say('inv.ef.na.count.other'),
    naSend: x.say('inv.ef.na.send'),
    naFailed: x.say('inv.ef.na.failed'),
    // Who only reads the file never writes in a thread (v20 state 8): no promise of a reply.
    threadNone: x.say(file.canFill ? 'inv.ef.thread.none' : 'inv.ef.thread.none.reader'),
    loading: x.say('ui.loading'),
    first: x.say('inv.ef.first'),
    threadReply: x.say('inv.ef.thread.reply'),
    threadFailed: x.say('inv.ef.thread.failed'),
    threadSentFailed: x.say('inv.ef.thread.sent.failed'),
    threadSend: x.say('ui.thread.send'),
    retry: x.say('ui.retry'),
    read: x.say('inv.ef.item.read'),
    orderTitle: x.say('inv.ef.side.order.title'),
    orderBody: x.say('inv.ef.side.order.body'),
    naSideTitle: x.say('inv.ef.side.na.title'),
    naSideBody: x.say('inv.ef.side.na.body'),
    teamTitle: team.title,
    teamBody: team.body,
    helpTitle: x.say('inv.vehicle.help.title'),
    helpBody: x.say(order ? 'inv.vehicle.help.body' : 'inv.ex.help.body'),
    approvedFoot: x.say('inv.ef.approved.foot'),
    approvedFailed: x.say('inv.ef.approved.failed'),
    risk: x.say('inv.risk'),
    later: x.say('inv.journey.later'),
    mobile: x.say('inv.journey.mobile'),
    next: x.say('inv.journey.next'),
    handoverTitle: x.say('inv.journey.handover.title'),
    handoverBody: x.say('inv.journey.handover.body'),
    close: x.say('inv.close'),
  }
  // Outside an order, « À vous » from the file itself: the pieces given to the reader still to
  // replace or to provide (D1 (suite) v61 1 a, 1 b); none to a reader, nor once nothing is owed.
  const who = order ? frame.who : ownWho(file, x)
  return (
    <EntityFileStep
      id={id}
      phases={frame.phases}
      at={frame.at}
      who={who}
      reader={file.canFill ? null : readerLineOf(file, x)}
      title={x.say('inv.ef.title', { name })}
      // Outside an order, the save's time only while the team may still change the file (v61).
      saved={
        file.savedAt && (order || (file.canFill && OPEN_FILE.includes(file.status ?? '')))
          ? x.hour(file.savedAt)
          : null
      }
      approved={
        approved
          ? {
              title: approvedAt
                ? x.say('inv.ef.approved.title', { date: x.day(approvedAt) })
                : x.say('inv.ef.approved.foot'),
              // Outside an order: the next review, and that the file is confirmed at the next
              // subscription (v61 2). Inside: « Il a servi à la souscription de … à … » when
              // `core` names the earlier order.
              body: !order
                ? [
                    frame.nextReviewAt
                      ? x.say('inv.ex.approved.next', { date: x.day(frame.nextReviewAt) })
                      : null,
                    x.say('inv.ex.approved.body'),
                  ]
                    .filter(Boolean)
                    .join(' ')
                : file.servedFor
                  ? `${x.say('inv.ef.approved.served', {
                      entity: name,
                      fund: file.servedFor.fund,
                    })} ${x.say('inv.ef.approved.body')}`
                  : x.say('inv.ef.approved.body'),
            }
          : null
      }
      head={{
        done: file.totals.provided,
        total: file.totals.total,
        rest: restOf(file, x),
        note: kind ? `${kind}.` : null,
        remains: remainsOf(file, x),
      }}
      // « À moi » only for who may be given a piece (v20 point 8).
      filter={file.canFill}
      mineEmpty={mineEmptyOf(file, x)}
      nothingLeft={file.totals.toProvide + file.totals.refused === 0}
      sections={sections.map((s) => ({
        key: s.key,
        // Outside an order, the account alone: « Compte de l'entité » (v61 3 b).
        title: !order && s.key === 'funds_and_account' ? x.say('inv.ex.account.title') : s.title,
        icon: s.icon,
        meta: s.meta,
        state: s.state,
        due: s.due,
        foot: s.foot,
        href:
          s.key === 'identity'
            ? identityPage
            : s.key === 'people'
              ? peoplePage
              : s.key === 'tax'
                ? taxPage
                : s.key === 'funds_and_account'
                  ? fundsPage
                  : s.key === 'ownership'
                    ? ownershipPage
                    : null,
        items: s.items.map((i) => rows[i.id]).filter((r): r is Row => Boolean(r)),
      }))}
      assignable={assignableOf(file, x)}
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
      next={next}
      texts={texts}
      // Outside an order: the space's shell (D1 (suite) v61, #1214).
      space={spaceOf(frame, x, file.status)}
      outside={order ? null : outsideOf(file, frame, approved, x, sent)}
      locale={x.l}
    />
  )
}

/**
 * INV-61 outside an order (D1 (suite) v61 1 a to 2): « Reprendre plus tard » while the file is the
 * team's to fill, else « Revenir aux entités »; « Mettre à jour » once validated, to whoever may
 * fill it, never during a review or a request (#938); 1vest's banner; the toast of a section a
 * page just sent (`?envoye=`, one of the four with a page).
 */
function outsideOf(
  file: NonNullable<Awaited<ReturnType<typeof readEntityFile>>>,
  frame: DossierFrame,
  approved: boolean,
  x: Texts,
  sent: unknown,
): OutsideView {
  const holderId = file.holderId
  // « Écrire à 1vest »: the contact page on the file (INV-105, `AideContactInstit`), as the
  // frames draw it (v61 1 c, 1 d).
  const write = { href: '/profil/aide?sujet=investor_file', label: x.say('inv.ex.write') }
  const status = file.status ?? ''
  const refused = file.sections
    .flatMap((s) => s.items)
    .find((i) => i.status === 'refused' && i.rejection?.message)
  // « Corriger »: the page of the section that holds the piece, at the piece; on INV-61 itself
  // for a section with no page (« Détention et contrôle »), never another section.
  const slug = refused && (SECTION_SLUGS as Record<string, string>)[refused.section]
  const fix = refused
    ? `${slug ? `${frame.dossier}/${slug}` : ''}#piece-${refused.id}`
    : `${frame.dossier}?section=next`
  const correcting =
    file.canFill && (status === 'info_requested' || (status === 'draft' && Boolean(refused)))
  const banner: OutsideView['banner'] =
    status === 'submitted' || status === 'in_review'
      ? {
          tone: 'info',
          icon: 'hourglass',
          title: file.submittedAt
            ? x.say('inv.ex.review.title', { date: x.day(file.submittedAt) })
            : x.say('inv.ex.review.title.undated'),
          body: x.say('inv.ex.review.body'),
          action: write,
        }
      : status === 'rejected'
        ? {
            tone: 'error',
            title: x.say('inv.ex.rejected.title'),
            // « Le 12/12/2026. », when `core` names the day of the decision (v61 1 d).
            body: [
              file.rejectedAt
                ? x.say('inv.ex.rejected.on', { date: x.day(file.rejectedAt) })
                : null,
              x.say('inv.ex.rejected.body'),
            ]
              .filter(Boolean)
              .join(' '),
            action: write,
          }
        : correcting
          ? {
              tone: 'warning',
              title: x.say('inv.ex.correct.title'),
              body: refused?.rejection?.message ?? '',
              action: { href: fix, label: x.say('inv.ex.correct') },
            }
          : null
  const toast =
    typeof sent === 'string' && Object.hasOwn(SECTION_SLUGS, sent)
      ? x.say(`inv.ex.sent.${sent as keyof typeof SECTION_SLUGS}`)
      : null
  return {
    // Something to resume, to whoever may fill the file; else the way back alone.
    later: x.say(
      file.canFill && OPEN_FILE.includes(status) ? 'inv.journey.later' : 'inv.ex.foot.entities',
    ),
    update:
      approved && file.canFill
        ? { href: updateOf(holderId), label: x.say('inv.ex.foot.update'), holderId }
        : null,
    banner,
    toast,
  }
}

/** INV-61's foot inside an order: on to the commitment, or locked with why. */
function nextOf(
  order: NonNullable<DossierFrame['order']>,
  approved: boolean,
  canFill: boolean,
  x: Texts,
): Parameters<typeof EntityFileStep>[0]['next'] {
  const { id, tunnel } = order
  const commitment = tunnel.phases.find((p) => p.key === 'commitment')
  const commitmentPath = phasePath(id, 'commitment')
  const commitmentOpen = Boolean(commitment && commitment.state !== 'locked' && commitmentPath)
  return approved && canFill && tunnel.status === 'vehicle_selected' && commitmentPath
    ? { kind: 'start', href: commitmentPath }
    : commitmentOpen && commitmentPath
      ? { kind: 'go', href: commitmentPath }
      : { kind: 'locked', say: x.say('inv.tunnel.locked.commitment') }
}

/** « À vous : … » on INV-61 outside an order: the reader's pieces to replace, then to provide. */
function ownWho(file: NonNullable<Awaited<ReturnType<typeof readEntityFile>>>, x: Texts) {
  if (!file.canFill || !OPEN_FILE.includes(file.status ?? '')) return null
  const mine = file.sections.flatMap((s) => s.items).filter((i) => i.addressee?.you)
  const toReplace = mine.filter((i) => i.status === 'refused').length
  const toProvide = mine.filter((i) => i.status === 'requested').length
  if (toReplace + toProvide === 0) return null
  return whoActsOf(
    {
      expected: {
        party: 'you',
        phase: 'entity_file',
        items: { ...(toReplace ? { toReplace } : {}), ...(toProvide ? { toProvide } : {}) },
      },
    },
    x,
  )
}

/** The statuses in which the entity's team still changes its file outside an order (v61). */
const OPEN_FILE = ['draft', 'info_requested', 'update_due']

/** A file 1vest holds, outside an order: every piece's gesture off; the file itself unchanged. */
function stillIn<T extends { status: string | null; sections: { items: { can: object }[] }[] }>(
  file: T,
): T {
  if (OPEN_FILE.includes(file.status ?? '')) return file
  return {
    ...file,
    sections: file.sections.map((s) => ({
      ...s,
      items: s.items.map((i) => ({
        ...i,
        can: Object.fromEntries(Object.keys(i.can).map((k) => [k, false])),
      })),
    })),
  } as T
}
