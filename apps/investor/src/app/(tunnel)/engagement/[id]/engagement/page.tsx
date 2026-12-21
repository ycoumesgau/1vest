import type { MessageKey } from '@1vest/i18n'
import { formatAmount } from '@1vest/ui'
import { notFound, redirect } from 'next/navigation'
import {
  acceptanceOf,
  amountByOnevest,
  amountViewOf,
  COMMITMENT_GROUPS,
  COMMITMENT_OPEN,
  type CommitmentDocument,
  kidAsked,
  leftOf,
  openingsOf,
  originsOf,
  startedByOnevest,
} from '@/lib/commitment'
import { api } from '@/lib/core'
import { typeOf } from '@/lib/documents'
import { savedAt } from '@/lib/journey'
import { pagesOf } from '@/lib/pdf'
import { sayer } from '@/lib/text'
import { indexOf, phasePath, phasesOf, readTunnel, readVehicle, whoActsOf } from '@/lib/tunnel'
import { type Amount, type CommitmentDoc, CommitmentStep } from './commitment-step'

/** The entity file's states in which 1vest's compliance reviews it (D1 v248, the aside). */
const IN_REVIEW = new Set(['submitted', 'in_review'])

/**
 * INV-67 « Engagement » (investor PRD 10.1, D1 v248 `Engagement` and `EngagementEtats`, answer
 * 6.137): phase 3 of an institutional subscription, filled while the entity's file is reviewed.
 * The fund and class 1vest set, the amount (pre-filled by 1vest, or empty and asked when the
 * LP team started the subscription), the fund's documents to open (the KID only when it is
 * asked), the six groups of declarations accepted on behalf of the entity, where the file stands,
 * and the foot: what is left, then why phase 4 is not open yet, or the way to it. A phase not
 * open yet goes back to the tunnel's current screen.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [tunnel, sub] = await Promise.all([readTunnel(id), api.subscription(id)])
  if (!tunnel || !sub) notFound()
  const phase = tunnel.phases.find((p) => p.key === 'commitment')
  if (!phase || phase.state === 'locked')
    redirect((tunnel.current && phasePath(id, tunnel.current)) || '/')
  const [vehicle, lines, fund] = await Promise.all([
    readVehicle(id),
    api.timeline(id),
    api.fund(sub.fundId),
  ])
  const x = await sayer()
  const missing = tunnel.commitment?.missing ?? []
  const complete = tunnel.commitment?.complete ?? missing.length === 0
  const opened = openingsOf(sub)
  // The KID follows the entity's category, as `core` decides it (#721 point 20.4); an older read
  // without it falls back on what is missing or opened.
  const category = tunnel.commitment?.category
  const kid = category ? category === 'retail' : kidAsked(missing, opened)
  const asked: CommitmentDocument[] = kid ? ['regulation', 'kid'] : ['regulation']

  // The fund's documents asked, as the fund publishes them; a class's KID goes with its class.
  const published = fund?.documents ?? []
  const docs: CommitmentDoc[] = (
    await Promise.all(
      asked.map(async (category) => {
        const d = published.find(
          (p) =>
            p.category === category &&
            (category !== 'kid' || !p.shareClassId || p.shareClassId === sub.shareClassId),
        )
        if (!d) return null
        const pages = await pagesOf(d.id)
        const type = typeOf(d)
        const open = opened[category]
        const size = [type, pages ? x.say('inv.doc.pages', { n: pages }) : null]
          .filter(Boolean)
          .join(' · ')
        return {
          category,
          id: d.id,
          title: x.say(`inv.doc.cat.${category}`),
          type,
          version: d.publishedAt ?? d.id,
          pages,
          meta: open
            ? x.say('inv.commitment.doc.opened.at', { date: x.day(open.at), time: x.hour(open.at) })
            : size,
          opened: Boolean(open),
          viewerMeta: size,
        }
      }),
    )
  ).filter((d): d is CommitmentDoc => d !== null)

  const allOpened = asked.every((category) => opened[category])
  // A document asked and never opened that the page cannot offer leaves « Documents » blocked:
  // the page says so rather than send the reader to nothing.
  const lacking = asked.filter((c) => !opened[c] && !docs.some((d) => d.category === c))
  // Group 5 names the origins the entity file declares (#721 point 25.1, v248), when read.
  const funds = originsOf(tunnel.commitment?.sourceOfFunds)
  const declared = funds?.origins.length
    ? new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' }).format(
        funds.origins.map((o) => x.say(`inv.commitment.origin.${o}`).toLocaleLowerCase(x.l)),
      )
    : null
  const groups = COMMITMENT_GROUPS.map((key) => {
    const accepted = acceptanceOf(sub, lines, key)
    const summary =
      key === 'documents' && !kid
        ? 'inv.commitment.decl.documents.summary.rules'
        : key === 'investor_category' && !kid
          ? 'inv.commitment.decl.investor_category.summary.any'
          : (`inv.commitment.decl.${key}.summary` as MessageKey)
    return {
      key,
      title: x.say(`inv.commitment.decl.${key}`),
      summary:
        key === 'source_of_funds' && declared
          ? x.say(
              (funds?.origins.length ?? 0) > 1
                ? 'inv.commitment.decl.source_of_funds.summary.named.other'
                : 'inv.commitment.decl.source_of_funds.summary.named',
              { origins: declared },
            )
          : x.say(summary),
      accepted: accepted
        ? accepted.name
          ? x.say('inv.commitment.decl.by', {
              name: accepted.name,
              date: x.day(accepted.at),
              time: x.hour(accepted.at),
            })
          : x.say('inv.commitment.decl.at', {
              date: x.day(accepted.at),
              time: x.hour(accepted.at),
            })
        : null,
      blocked: key === 'documents' && !allOpened,
    }
  })

  // The class as `core`'s tunnel gives it (#721 point 20.2), never from a second read that may fail.
  const shareClass = tunnel.shareClass ?? null
  const entity = vehicle?.entities.find((e) => e.holderId === vehicle.chosen)
  const file = entity?.file ?? null
  const signatures = tunnel.phases.find((p) => p.key === 'signatures')
  const signaturesOpen = Boolean(signatures && signatures.state !== 'locked')
  const left = leftOf(missing)
  const can = tunnel.commitment?.can ?? { fill: false, sign: false, frozen: false }
  // The amount against 1vest's (D1 (suite) v11 `EngagementMontant`, #721 point 26). A `core`
  // that does not give 1vest's amount yet: the amount held, when its history says 1vest's.
  const given = tunnel.commitment?.amountByOnevest
  const byOnevest = given !== undefined ? given : amountByOnevest(sub, lines) ? sub.amount : null
  const view = amountViewOf(sub.amount, byOnevest, lines)
  const preparer = tunnel.commitment?.preparer
  const euros = (cents: number) =>
    formatAmount(cents / 100, { locale: x.l, currency: sub.currency, decimals: 2 })
  const mark: Amount['mark'] =
    view.kind === 'to_confirm'
      ? {
          icon: 'entity',
          // Another member reads who is to confirm it; whoever prepares it, « à confirmer ».
          text:
            !can.fill && preparer && !preparer.you
              ? x.say('inv.commitment.by_onevest.to_confirm.by', { name: preparer.name })
              : x.say('inv.commitment.by_onevest.to_confirm'),
        }
      : view.kind === 'confirmed'
        ? {
            icon: 'entity',
            text: view.name
              ? x.say('inv.commitment.by_onevest.confirmed', {
                  name: view.name,
                  date: x.day(view.at),
                })
              : x.say('inv.commitment.by_onevest.confirmed.plain', { date: x.day(view.at) }),
          }
        : view.kind === 'changed'
          ? {
              icon: 'edit',
              text:
                view.name && view.at
                  ? x.say('inv.commitment.amount.changed', {
                      name: view.name,
                      date: x.day(view.at),
                      amount: euros(view.instead),
                    })
                  : x.say('inv.commitment.amount.changed.plain', { amount: euros(view.instead) }),
            }
          : null
  // The box, to whoever fills the commitment, while the amount is 1vest's (a changed amount
  // has none: it is the team's own, reported to its contact).
  const confirm: Amount['confirm'] =
    can.fill && (view.kind === 'to_confirm' || view.kind === 'confirmed')
      ? {
          checked: view.kind === 'confirmed',
          note:
            view.kind !== 'confirmed'
              ? null
              : view.name
                ? x.say('inv.commitment.amount.confirmed.by', {
                    name: view.name,
                    date: x.day(view.at),
                    time: x.hour(view.at),
                  })
                : x.say('inv.commitment.amount.confirmed.at', {
                    date: x.day(view.at),
                    time: x.hour(view.at),
                  }),
        }
      : null
  const names = new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' })
  const count = (key: 'docs' | 'groups', n: number) =>
    n === 1
      ? x.say(`inv.commitment.left.${key}.one`)
      : x.say(`inv.commitment.left.${key}.other`, { n: String(n) })
  const what = [
    left.shareClass ? x.say('inv.commitment.left.share_class') : null,
    left.confirm ? x.say('inv.commitment.left.confirm') : null,
    left.amount ? x.say('inv.commitment.left.amount') : null,
    left.docs > 0 ? count('docs', left.docs) : null,
    left.groups > 0 ? count('groups', left.groups) : null,
  ].filter((w): w is string => w !== null)

  const who = whoActsOf(tunnel, x)
  const mine = tunnel.expected.party === 'you' && tunnel.expected.phase === 'commitment'
  const contact = tunnel.contact
  return (
    <CommitmentStep
      key={`${sub.amount ?? ''}`}
      id={id}
      unavailable={
        lacking.length > 0
          ? x.say('inv.commitment.doc.unavailable', {
              docs: new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
                type: 'conjunction',
              }).format(lacking.map((c) => x.say(`inv.doc.cat.${c}`))),
            })
          : null
      }
      phases={phasesOf(tunnel, x)}
      at={indexOf('commitment')}
      who={
        who && {
          ...who,
          // « Voir le premier »: the first point the reader is asked, on this page (D1 v248).
          ...(mine && left.first
            ? { link: { label: x.say('inv.commitment.first'), href: `#${left.first}` } }
            : {}),
        }
      }
      saved={savedAt(sub, x)}
      complete={
        complete
          ? {
              title: x.say('inv.commitment.complete.title'),
              body:
                signaturesOpen && file?.approvedAt
                  ? x.say('inv.commitment.complete.approved', { date: x.day(file.approvedAt) })
                  : x.say('inv.commitment.complete.review'),
            }
          : null
      }
      fund={{
        name: tunnel.fund.name,
        className: shareClass
          ? x.say('inv.commitment.class.code', { code: shareClass.code })
          : null,
        byOnevest: startedByOnevest(lines),
      }}
      amount={{
        cents: sub.amount,
        currency: sub.currency,
        mark,
        confirm,
        // A reader who may not fill the commitment reads the amount, no field (`EngagementMontant`).
        plain: !can.fill && sub.amount != null,
      }}
      docs={docs}
      groups={groups}
      status={
        file && IN_REVIEW.has(file.status)
          ? { since: file.sentAt, fileHref: phasePath(id, 'entity_file') }
          : null
      }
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
      left={
        !complete && what.length > 0
          ? {
              say: x.say('inv.commitment.left.one', { what: names.format(what) }),
              first: left.first ?? 'h-decl',
            }
          : complete && !signaturesOpen
            ? {
                say: x.say('inv.tunnel.locked.file_approval'),
                // « Où en est le dossier » is drawn only while the file is reviewed.
                first: file && IN_REVIEW.has(file.status) ? 'h-st' : 'h-decl',
              }
            : null
      }
      next={signaturesOpen ? phasePath(id, 'signatures') : null}
      // The commitment is open to change until phase 4's first signature. `core` says whether the reader may fill it, and whether a signature froze it (#721 point
      // 20): a reader who may not, or a frozen commitment, is never offered a change it refuses.
      editable={COMMITMENT_OPEN.includes(sub.status) && can.fill && !can.frozen}
      // Without a class, `core` refuses the amount alone (`wrong_status`): the documents and the
      // declarations stay open.
      amountOpen={!left.shareClass}
      texts={{
        title: x.say('inv.tunnel.phase.commitment'),
        fundTitle: x.say('inv.commitment.fund.title'),
        fund: x.say('inv.commitment.fund'),
        class: x.say('inv.commitment.class'),
        byOnevest: x.say('inv.commitment.by_onevest'),
        byOnevestF: x.say('inv.commitment.by_onevest.f'),
        amount: x.say('inv.commitment.amount'),
        amountHelp: can.frozen
          ? x.say('inv.commitment.amount.frozen')
          : left.shareClass
            ? x.say('inv.commitment.amount.no_class')
            : // INV-67, D1 v278 (#790 point 5): the class waives its minimum for an AIF the entity
              // declared; once compliance confirms it, the usual help (no other state is drawn).
              shareClass?.aifWaiver === 'declared'
              ? x.say('inv.commitment.amount.aif')
              : contact?.name
                ? x.say('inv.commitment.amount.help', { name: contact.name })
                : x.say('inv.commitment.amount.help.unnamed'),
        amountMissing: x.say('inv.commitment.amount.missing'),
        amountInvalid: x.say('inv.amount.entry.invalid'),
        amountBelow: x.say('inv.commitment.amount.below', { code: shareClass?.code ?? '' }),
        amountBelowFloor: x.say('inv.amount.entry.belowFloor'),
        amountAbove: x.say('inv.commitment.amount.above', { code: shareClass?.code ?? '' }),
        amountUnknown: x.say('inv.commitment.amount.unknown', { code: shareClass?.code ?? '' }),
        amountFrozen: x.say('inv.commitment.amount.frozen'),
        amountFailed: x.say('inv.amount.entry.failed'),
        confirm: x.say('inv.commitment.amount.confirm'),
        confirmFailed: x.say('inv.commitment.amount.confirm.failed'),
        docsTitle: x.say('inv.commitment.docs.title'),
        docsCaption: kid
          ? `${x.say('inv.commitment.docs.kid')} ${x.say('inv.commitment.docs.recorded')}`
          : x.say('inv.commitment.docs.recorded'),
        docOpened: x.say('inv.commitment.doc.opened'),
        docOpen: x.say('inv.commitment.doc.open'),
        docReopen: x.say('inv.commitment.doc.reopen'),
        docFailed: x.say('inv.commitment.doc.failed'),
        declTitle: x.say('inv.commitment.decl.title'),
        declIntro: x.say('inv.commitment.decl.intro'),
        accept: x.say('inv.commitment.decl.accept'),
        accepted: x.say('inv.commitment.decl.accepted'),
        todo: x.say('inv.commitment.decl.todo'),
        documentsFirst: x.say('inv.commitment.decl.documents.first'),
        documentsGo: x.say('inv.commitment.decl.documents.go'),
        declFailed: x.say('inv.commitment.decl.failed'),
        statusTitle: x.say('inv.commitment.status.title'),
        review: x.say('inv.tunnel.onevest.compliance'),
        statusBody: x.say('inv.commitment.status.body'),
        statusFile: x.say('inv.commitment.status.file'),
        helpTitle: x.say('inv.vehicle.help.title'),
        helpBody: x.say('inv.vehicle.help.body'),
        risk: x.say('inv.risk'),
        later: x.say('inv.journey.later'),
        mobile: x.say('inv.journey.mobile'),
        next: x.say('inv.commitment.next'),
        handoverTitle: x.say('inv.journey.handover.title'),
        handoverBody: x.say('inv.journey.handover.body'),
        close: x.say('inv.close'),
      }}
      locale={x.l}
    />
  )
}
