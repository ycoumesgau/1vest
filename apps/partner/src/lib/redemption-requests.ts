import type { Locale, MessageKey } from '@1vest/i18n'
import type { RedemptionDetail, RedemptionLine } from '@1vest/portal/redemptions/server'
import type { BadgeTone } from '@1vest/ui'
import { day, money, parisDay, say } from './format'
import { unitsText } from './redemption'

/**
 * A request the firm prepared, as a line of PAR-25 « Demandes de rachat » (D2 v180
 * `PAR-25-rachats`, states 1 to 3, #739): the fund and class, its reference, what it asks (units,
 * or an amount for a request by amount), the badge of PAR-21's card and a dated sentence.
 */
export type RequestRow = {
  id: string
  /** In progress (to the top), or ended: paid, not executed, cancelled. */
  ongoing: boolean
  /** « 1vest Capital Europe 3, part A » (the table). */
  fund: string
  /** « VCE 3, part A · 50 parts » (the phone's list). */
  title: string
  reference: string | null
  ask: string
  state: { label: string; tone: BadgeTone }
  sentence: string
  /** Its card on the client's « Synthèse » (PAR-21) while in progress, its panel once ended. */
  href: string | null
  /** `href` opens the panel of an ended request over the page, which keeps its scroll. */
  panel: boolean
}

const OPEN = ['draft', 'awaiting_confirmation', 'requested', 'centralised']

/**
 * The lines, in progress first then ended, each newest first (D2 v180 « Ordre »). A draft the firm
 * withdrew is gone, as on the record (D2 v166 8); `details` gives a draft its last save and a
 * request waiting for the client its last day, one served in part or not at all its reason.
 */
export function requestRows(
  lines: RedemptionLine[],
  details: Map<string, RedemptionDetail>,
  holder: { id: string; female: boolean; company?: boolean },
  locale: Locale,
  /** The tab's own query, kept under the panel (`vue=detaillee`). */
  keep = '',
  /** Now: a payment past its day, in Paris, is late. */
  now = new Date(),
): RequestRow[] {
  const today = parisDay(now)
  const rows = lines
    .filter((l) => !(l.status === 'cancelled' && l.reference === null))
    .map((l) => rowOf(l, details.get(l.id) ?? null, holder, locale, keep, today))
  // The list comes newest first: a stable sort keeps that order within each group.
  return [...rows.filter((r) => r.ongoing), ...rows.filter((r) => !r.ongoing)]
}

const TONES: Record<string, BadgeTone> = {
  draft: 'plain',
  awaiting_confirmation: 'warning',
  requested: 'info',
  centralised: 'info',
  executed: 'success',
  partly_executed: 'warning',
  not_executed: 'error',
  cancelled: 'plain',
}

const BADGES: Record<string, MessageKey> = {
  draft: 'partner.rach.box.draft',
  awaiting_confirmation: 'partner.rach.box.awaiting',
  requested: 'partner.rach.box.confirmed',
  centralised: 'partner.rach.box.centralised',
  executed: 'partner.rq.state.executed',
  partly_executed: 'partner.rq.state.partly_executed',
  not_executed: 'partner.rq.state.not_executed',
  cancelled: 'partner.rq.state.cancelled',
}

/** The badge of a request: PAR-21's card, PAR-25's line and the panel of an ended one. */
export function badgeOf(
  status: string,
  holder: { female: boolean; company?: boolean },
  locale: Locale,
): { label: string; tone: BadgeTone } {
  const badge = BADGES[status]
  const who = holder.company ? '.co' : holder.female ? '.f' : ''
  return {
    label: badge
      ? say((status === 'cancelled' ? `${badge}${who}` : badge) as MessageKey, locale, {})
      : status,
    tone: TONES[status] ?? 'plain',
  }
}

/**
 * The panel of an ended request, over the tab that links it (`?rachat=…`, D2 v182): its row in
 * « Demandes de rachat » and its reference in « Activité ».
 */
export const endedHref = (id: string, keep = '') =>
  `?${keep ? `${keep}&` : ''}rachat=${encodeURIComponent(id)}`

function rowOf(
  l: RedemptionLine,
  d: RedemptionDetail | null,
  holder: { id: string; female: boolean; company?: boolean },
  locale: Locale,
  keep: string,
  today: string,
): RequestRow {
  const f = holder.female ? '.f' : ''
  const decimals = l.shareClass.unitDecimals
  const parts = (scaled: number) =>
    say(scaled === 10 ** decimals ? 'partner.rq.units.one' : 'partner.rq.units', locale, {
      units: unitsText(scaled, decimals, locale),
    })
  const byAmount = l.kind === 'amount' && l.amount !== null
  const ask = byAmount ? money(l.amount ?? 0, locale) : parts(l.unitsScaled ?? 0)
  const executed = l.status === 'executed' || l.status === 'partly_executed'
  const paid = executed && l.paidAt !== null
  const at = (iso: string | null) => (iso ? day(iso, locale) : '')
  const done = {
    date: at(l.executedAt),
    units: parts(l.servedScaled ?? 0),
    amount: money(l.paidAmount ?? 0, locale),
  }
  // « plafond de rachat du fonds » only where the run's cap is why (D2 v180); a request served
  // less for the units she held, or one whose reason the portal could not read, says none.
  const capped = d?.outcome?.reason === 'cap'
  const sentence = (() => {
    switch (l.status) {
      case 'draft':
        return say(`partner.rq.say.draft${f}` as MessageKey, locale, {
          name: l.preparedBy?.name ?? '',
          date: at(d?.updatedAt ?? l.requestedAt),
        })
      case 'awaiting_confirmation':
        // Without its last day (its read failed), the sentence says only when it was sent.
        if (!d?.dates.lastDay)
          return say('partner.rq.say.awaiting.sent', locale, { sent: at(l.requestedAt) })
        return say('partner.rq.say.awaiting', locale, {
          sent: at(l.requestedAt),
          last: at(d?.dates.lastDay ?? null),
          central: at(d?.dates.centralisation ?? l.cutOffDate),
        })
      case 'requested':
        return say(`partner.rq.say.requested${f}` as MessageKey, locale, {
          date: at(l.confirmedAt ?? l.requestedAt),
          central: at(l.cutOffDate),
        })
      case 'centralised':
        return say('partner.rq.say.centralised', locale, { date: at(l.cutOffDate) })
      case 'executed':
        return paid
          ? say('partner.rq.say.paid', locale, { ...done, paid: at(l.paidAt) })
          : // Past its day with nothing sent, D1's mark (D2 v182 10 b).
            l.paymentBy && today > l.paymentBy
            ? say('partner.rq.say.late', locale, { ...done, due: at(l.paymentBy) })
            : say('partner.rq.say.executed', locale, done)
      case 'partly_executed': {
        const cap = capped ? '' : '.held'
        return byAmount
          ? say(`partner.rq.say.partly.amount${cap}` as MessageKey, locale, done)
          : say(`partner.rq.say.partly${cap}` as MessageKey, locale, {
              ...done,
              asked: unitsText(l.unitsScaled ?? 0, decimals, locale),
            })
      }
      case 'not_executed':
        return capped
          ? say(`partner.rq.say.not_executed${f}` as MessageKey, locale, { date: done.date })
          : say('partner.rq.say.not_executed.held', locale, { date: done.date })
      case 'cancelled':
        return say('partner.rq.say.cancelled', locale, { date: at(l.cancelledAt) })
      default:
        return ''
    }
  })()
  const open = OPEN.includes(l.status)
  return {
    id: l.id,
    ongoing: open || (executed && !paid),
    fund: say('partner.share_class', locale, { fund: l.fund.name, code: l.shareClass.code }),
    title: say('partner.rq.phone', locale, {
      line: say('partner.share_class', locale, {
        fund: l.fund.shortName ?? l.fund.name,
        code: l.shareClass.code,
      }),
      ask,
    }),
    reference: l.reference,
    ask,
    state: badgeOf(l.status, holder, locale),
    sentence,
    // PAR-21 draws a card for a request until its execution; an ended one opens its read-only
    // panel over the page (D2 v182 `PAR-21-rachat-fin`).
    href: open ? `/clients/${encodeURIComponent(holder.id)}#rachat-${l.id}` : endedHref(l.id, keep),
    panel: !open,
  }
}
