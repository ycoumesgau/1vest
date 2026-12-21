import type { MessageKey } from '@1vest/i18n'
import type { BadgeTone } from '@1vest/ui'
import type { Fund, Payment, Position, Subscription, TimelineLine } from './core'
import { preparedByAdviser, totalOf, unbroken } from './orders'
import { formOf, partOf } from './positions'
import { cancellerOf, type Step } from './steps'
import type { Texts } from './text'
import { pathOf, type Tunnel, whoActsOf } from './tunnel'

/** The statuses of an order that is over: nothing more is expected of anyone (INV-33). */
export const FINISHED = ['units_issued', 'rejected', 'cancelled']

/**
 * The statuses of an LP team's order kept out of « En cours »: not sent to the team yet
 * (`initiated`), or over (a confirmed commitment is terminal in `core`, as is a finished order).
 */
export const LP_NOT_ONGOING = new Set(['initiated', 'commitment_confirmed', ...FINISHED])

export type OngoingRow = {
  id: string
  name: string
  line: string
  since: string
  amount: string
  /** `reason`: why, under the badge (« Signature impossible », #1009). */
  status: { label: string; tone: BadgeTone; reason?: string }
  owner: { who: 'me' | 'other' | 'none'; label: string }
  href: string
  /** For the order: the newest first. */
  on: string
}

export type FinishedRow = {
  key: string
  name: string
  line: string
  /**
   * « Votre raison : « … » », « Raison donnée par 1vest : … », « Annulée par votre conseiller,
   * … Raison : « … » » or « Annulée par 1vest. Raison : … », on its own line: the text around
   * the reason, and the reason, cut at a word when it is quoted (`cut`, D1 v175, v178). The
   * client's own keeps to one line on a wide screen (`oneLine`); the adviser's, after a longer
   * lead, wraps rather than lose its words where the column is narrow.
   */
  reason: {
    before: string
    quote: string
    after: string
    cut: boolean
    oneLine: boolean
  } | null
  /**
   * The tracking of an order cancelled by the client or their adviser (D1 v175, v178 « Voir la
   * souscription »); none for a refusal or a cancellation by 1vest, as D1 draws them.
   */
  href: string | null
  endedOn: string
  paid: string
  /** « remboursés le 19/02/2026 », under the amount paid. */
  refunded: string
  units: string
  status: { label: string; tone: BadgeTone }
  /** For the order: the newest first. */
  on: string
}

/**
 * Where a row of « En cours » leads (D1 v176 `Souscriptions`): the subscription's tracking, which
 * opens the journey where the client acts in it (`SuiviASigner`, « Relire et signer »).
 */
export const ongoingHref = (sub: Pick<Subscription, 'id'>) => `/souscriptions/${sub.id}`

/** The badge of a status in the list: the shorter word D1 v175 draws, where it draws one. */
const SHORT: Record<string, MessageKey> = { under_review: 'inv.subs.status.under_review' }
const statusLabel = (status: string, x: Texts) =>
  x.say(SHORT[status] ?? (`status.investor.${status}` as MessageKey))

/** The longest a client's own reason shows in the list before « … » (D1 v175 `SouscriptionsFinies`). */
export const REASON_SHOWN = 72

/**
 * The longest the line of a quoted reason is, the text before it included: « Votre raison : « »
 * leaves `REASON_SHOWN` to the reason, « Annulée par votre conseiller, Julien Abadie. Raison : « »
 * leaves less (D1 v178 `SouscriptionsFinies`: « Ordre saisi en double par erreur… »).
 */
const REASON_LINE = 89

/** A reason cut at a word, under `most` characters, with « … » where it was cut. */
export function cutReason(text: string, most = REASON_SHOWN) {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= most) return flat
  // The last end of a word within `most`: a space, or a mark the word stops at.
  const head = flat.slice(0, most + 1)
  const end = Math.max(...[' ', '.', ',', ';', ':', '!', '?'].map((c) => head.lastIndexOf(c)))
  const cut = end > most / 2 ? flat.slice(0, end) : flat.slice(0, most)
  return `${cut.replace(/[\s,;:.!?…-]+$/u, '')}…`
}

/** « Part A », where the order names its class. */
const classOf = (code: string | null | undefined, x: Texts) =>
  code ? x.say('inv.order.class', { code }) : null

/**
 * A row of « En cours »: before the signature « Part A · préparée par votre conseiller ·
 * SOUS-2026-00041 » (`Souscriptions`), after it « Part A · signée par vous le 25/11/2026 »
 * (`SouscriptionsPremiere`). The client's turn is in warning, anyone else's in info.
 */
export function ongoingRow(
  sub: Subscription,
  name: string,
  code: string | null,
  steps: Step[],
  x: Texts,
  me?: string | null,
): OngoingRow {
  const now = steps.find((s) => s.state === 'current')
  const who = now?.owner === 'me' ? 'me' : now ? 'other' : 'none'
  const line = sub.signedAt
    ? [classOf(code, x), x.say('inv.track.signed', { date: x.day(sub.signedAt) })]
    : [
        classOf(code, x),
        // Her own draft, opened from « Souscrire » (D1 v236): never « préparée par votre conseiller ».
        sub.status === 'draft'
          ? x.say('inv.order.own')
          : preparedByAdviser(sub, me)
            ? x.say('inv.order.advised')
            : null,
        unbroken(sub.reference),
      ]
  return {
    id: sub.id,
    name,
    line: line.filter(Boolean).join(' · '),
    since: x.day(sub.createdAt),
    amount: sub.amount != null ? x.money(sub.amount, sub.currency) : '',
    status: { label: statusLabel(sub.status, x), tone: who === 'me' ? 'warning' : 'info' },
    owner: {
      who,
      label: now?.owner === 'adviser' ? x.say('inv.owner.adviser') : x.say('inv.subs.owner.team'),
    },
    href: ongoingHref(sub),
    on: sub.createdAt,
  }
}

/**
 * A row of « En cours » for an LP team's order (D1 (suite) v11 `EntiteAChoisir`, #910): under the
 * fund, its class, its origin (« lancée par vous », « lancée par Hugues Montclar », « proposée par
 * 1vest ») and its entity, or « Groupe Montclar, entité à choisir » before it is chosen (`entity`,
 * as the home's card words it); the amount « — » until it is given; the status as the tunnel's
 * next step, in info whoever acts; « À vous d'agir », « À Paul Estève » or our team. The row opens
 * the tunnel where it stands, never the retail tracking.
 */
export function lpRow(
  sub: Subscription,
  tunnel: Tunnel,
  entity: string,
  x: Texts,
  me?: string | null,
): OngoingRow {
  const started = sub.startedBy
  const origin =
    started?.by === 'client'
      ? started.userId === me
        ? x.say('inv.subs.lp.started.you')
        : x.say('inv.subs.lp.started.by', { name: started.name })
      : started?.by === 'onevest'
        ? x.say('inv.subs.lp.proposed')
        : null
  const share = tunnel.shareClass ?? sub.shareClass ?? null
  const named = tunnel.shareClass?.name
  const who = whoActsOf(tunnel, x)
  const owner: OngoingRow['owner'] =
    who === null
      ? { who: 'none', label: '' }
      : who.who === 'me'
        ? { who: 'me', label: '' }
        : typeof who.who === 'object'
          ? { who: 'other', label: x.say('inv.subs.lp.owner', { name: who.who.name }) }
          : { who: 'other', label: x.say('inv.subs.owner.team') }
  return {
    id: sub.id,
    name: tunnel.fund.name || (sub.fund?.name ?? ''),
    line: [named || classOf(share?.code, x), origin, entity || null].filter(Boolean).join(' · '),
    since: x.day(sub.createdAt),
    amount: sub.amount != null ? x.money(sub.amount, sub.currency) : '—',
    // The entity's file refused (D1 (suite) v19 `SignaturesEntiteRefuse`, « Ailleurs »; #1009).
    status:
      tunnel.expected.party === 'none' && tunnel.expected.suspended === 'file_rejected'
        ? {
            label: x.say('inv.lp.sign.impossible'),
            tone: 'error',
            reason: x.say('inv.lp.sign.impossible.reason'),
          }
        : { label: statusLabel(sub.status, x), tone: 'info' },
    owner,
    href: pathOf(tunnel),
    on: sub.createdAt,
  }
}

const units = (scaled: number, decimals: number, x: Texts) =>
  (scaled / 10 ** decimals).toLocaleString(x.l === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: 3,
  })

/**
 * What an order that ended without units still held, and so sent back as it ended (`core`
 * `refundPayments`): each transfer it refunded, less the surplus already sent back from it
 * before (an outgoing line, `refundSurplus`).
 */
const refundedOf = (payments: Payment[]) => {
  const refunded = payments
    .filter((p) => p.direction !== 'outgoing' && p.status === 'refunded')
    .reduce((n, p) => n + (p.receivedAmount ?? 0), 0)
  const surplus = payments
    .filter((p) => p.direction === 'outgoing' && p.status !== 'cancelled')
    .reduce((n, p) => n + (p.expectedAmount ?? 0), 0)
  return refunded > 0 ? Math.max(0, refunded - surplus) : 0
}

/**
 * « Terminées » (D1 v175 `Souscriptions`, `SouscriptionsFinies`): each subscription that issued
 * units, from the operations of the positions (its date, its units, the amount paid with its
 * entry fee); each order refused or cancelled, with the reason the client may read, what it had
 * paid and sent back (« Aucun » otherwise), « Aucune » unit, and a link to its tracking. An
 * issued order with no operation yet keeps its own amount. The newest first.
 *
 * `core` keeps the shared reason of both on the order (`rejectionReasonShared`): a refusal's as
 * our team wrote it, a cancellation's as its author gave it. Only the client's own cancellation
 * shows its reason (« Votre raison »): D1 draws no row for one by the adviser or our team.
 */
export function finishedRows(
  subs: Subscription[],
  positions: Position[],
  catalogue: Fund[],
  ended: Map<string, { timeline: TimelineLine[]; payments: Payment[] }>,
  x: Texts,
  me?: string | null,
): FinishedRow[] {
  const funds = new Map(catalogue.map((f) => [f.id, f]))
  const byId = new Map(subs.map((s) => [s.id, s]))
  const seen = new Set<string>()
  const issued = { label: x.say('status.investor.units_issued'), tone: 'success' as const }
  const base = { reason: null, href: null, refunded: '', status: issued }
  const rows: FinishedRow[] = positions.flatMap((p) => {
    const fund = funds.get(p.fund.id)
    const line = [
      formOf(fund ?? { legalForm: '', fundType: p.fund.fundType }, x),
      partOf(p, x, fund),
    ]
      .filter(Boolean)
      .join(' · ')
    const ops = p.operations.filter((o) => o.type === 'subscription')
    return ops.map((o) => {
      const sub = o.subscriptionId ? byId.get(o.subscriptionId) : undefined
      if (o.subscriptionId) seen.add(o.subscriptionId)
      // The fee of the order; without one, the position's own when it holds this one only.
      const fee = sub ? totalOf(sub).fee : ops.length === 1 ? p.entryFees : 0
      return {
        ...base,
        key: o.id,
        name: p.fund.name,
        line,
        endedOn: x.day(o.valueDate),
        paid: x.money(o.amount + fee, o.currency),
        units: units(o.unitsScaled, p.shareClass.unitDecimals, x),
        on: o.valueDate,
      }
    })
  })
  for (const sub of subs) {
    if (!FINISHED.includes(sub.status) || seen.has(sub.id)) continue
    const fund = funds.get(sub.fundId)
    const code =
      sub.shareClass?.code ?? fund?.shareClasses.find((c) => c.id === sub.shareClassId)?.code
    const name = sub.fund?.name ?? fund?.name ?? ''
    if (sub.status === 'units_issued') {
      rows.push({
        ...base,
        key: sub.id,
        name,
        line: [formOf(fund, x), classOf(code, x)].filter(Boolean).join(' · '),
        endedOn: x.day(sub.statusChangedAt),
        paid: sub.amount != null ? x.money(totalOf(sub).total, sub.currency) : '',
        units: '',
        on: sub.statusChangedAt,
      })
      continue
    }
    const { timeline = [], payments = [] } = ended.get(sub.id) ?? {}
    // The reason the client may read, as shared: the refusal's, or a cancellation's before the
    // signature, by the client, their adviser or our team (D1 v175, v178); a withdrawal after
    // the signature is not drawn.
    const refusal = sub.status === 'rejected'
    const closing = refusal
      ? undefined
      : [...timeline].reverse().find((l) => l.action === 'subscription.cancelled')
    const unsigned = Boolean(closing && !sub.signedAt)
    // One rule with the tracking (`cancellerOf`); unknown, the row says no reason.
    const who = unsigned ? cancellerOf(closing, sub, me) : null
    const mine = who === 'you'
    const byAdviser = who === 'adviser'
    const byTeam = who === 'onevest'
    const why =
      refusal || mine || byAdviser || byTeam
        ? (sub.rejectionReasonShared ?? closing?.reason ?? '')
        : ''
    const cut = mine || byAdviser
    const key: MessageKey = refusal
      ? 'inv.subs.reason.onevest'
      : mine
        ? 'inv.subs.reason.mine'
        : byAdviser
          ? 'inv.subs.reason.adviser'
          : 'inv.subs.reason.cancelled.onevest'
    const by = closing?.actorName ?? sub.adviser?.name ?? ''
    const lead = x.say(key, { reason: '\u0000', name: by }).indexOf('\u0000')
    const quote = cut ? cutReason(why, Math.max(REASON_LINE - lead, 24)) : why
    const said = why ? x.say(key, { reason: quote, name: by }) : ''
    const at = said.indexOf(quote)
    const back = refundedOf(payments)
    rows.push({
      key: sub.id,
      name,
      line: [classOf(code, x), unbroken(sub.reference)].filter(Boolean).join(' · '),
      reason: why
        ? {
            before: said.slice(0, at),
            quote,
            after: said.slice(at + quote.length),
            cut,
            oneLine: mine,
          }
        : null,
      // D1 links a cancelled order to its tracking (`SuiviAnnulee`, `SuiviAnnuleeConseiller`), but
      // a refusal and our team's cancellation (`SouscriptionsFinies`).
      // An LP order has no retail tracking to show its end (INV-34 opens its tunnel).
      href:
        refusal || byTeam || sub.channel === 'institutional' ? null : `/souscriptions/${sub.id}`,
      endedOn: x.day(sub.statusChangedAt),
      paid: back > 0 ? x.money(back, sub.currency) : x.say('inv.subs.paid.none'),
      // The money goes back in the transaction that ends the order (`core`, `refundPayments`).
      refunded: back > 0 ? x.say('inv.subs.refunded', { date: x.day(sub.statusChangedAt) }) : '',
      units: x.say('inv.subs.units.none'),
      status: { label: statusLabel(sub.status, x), tone: 'neutral' },
      on: sub.statusChangedAt,
    })
  }
  return rows.sort((a, b) => b.on.localeCompare(a.on))
}
